-- 038: offline check-in (Event Crew). Owner decisions D1-D8 (2026-12-11) and docs/design/OFFLINE-CHECK-IN-QUEUE.md
-- section 17. Additive only: no existing row changes. The rollout switch is OFF after apply, so nothing new can
-- be prepared or uploaded until a super admin turns it on.

-- 1. Rollout switch: one row, off by default. Changed only through set_offline_check_in (super admin, reasoned).
CREATE TABLE uss.offline_check_in_switch (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  changed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  changed_at timestamptz
);
INSERT INTO uss.offline_check_in_switch(id, enabled) VALUES (true, false);
CREATE TRIGGER offline_switch_no_delete BEFORE DELETE ON uss.offline_check_in_switch
  FOR EACH ROW EXECUTE FUNCTION uss.reject_history_mutation();
CREATE TRIGGER offline_switch_no_truncate BEFORE TRUNCATE ON uss.offline_check_in_switch
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.offline_check_in_switch FROM PUBLIC;

-- 2. Preparations: the server record behind a device's offline run. The snapshot never changes after issue;
--    only status moves forward (current -> closed | superseded). One current preparation per (run, account, device).
CREATE TABLE uss.offline_preparations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES uss.events(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  operator_ref uuid NOT NULL,
  device_ref uuid NOT NULL,
  assignment_version integer NOT NULL CHECK (assignment_version > 0),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  run_ends_at timestamptz NOT NULL,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  clock_offset_ms integer NOT NULL CHECK (abs(clock_offset_ms) <= 600000),
  fingerprint_salt bytea NOT NULL DEFAULT decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') CHECK (octet_length(fingerprint_salt) = 32),
  status text NOT NULL DEFAULT 'current' CHECK (status IN ('current','closed','superseded')),
  closed_at timestamptz,
  CHECK (isfinite(opens_at) AND isfinite(closes_at) AND isfinite(run_ends_at) AND isfinite(issued_at) AND isfinite(expires_at)),
  CHECK (opens_at < closes_at AND closes_at <= run_ends_at AND issued_at < expires_at),
  CHECK ((status = 'current') = (closed_at IS NULL)),
  UNIQUE (id, event_id, account_id)
);
CREATE UNIQUE INDEX offline_preparation_current_idx ON uss.offline_preparations(event_id, account_id, device_ref) WHERE status = 'current';
CREATE INDEX offline_preparation_event_idx ON uss.offline_preparations(event_id, status);
CREATE INDEX offline_preparation_account_idx ON uss.offline_preparations(account_id);

CREATE FUNCTION uss.guard_offline_preparation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF COALESCE(current_setting('uss.retention_purge', true), '') = 'offline_receipts' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Offline preparations are removed only by retention' USING ERRCODE='23514';
  END IF;
  IF (NEW.id, NEW.event_id, NEW.account_id, NEW.operator_ref, NEW.device_ref, NEW.assignment_version, NEW.opens_at,
      NEW.closes_at, NEW.run_ends_at, NEW.issued_at, NEW.expires_at, NEW.clock_offset_ms, NEW.fingerprint_salt)
     IS DISTINCT FROM (OLD.id, OLD.event_id, OLD.account_id, OLD.operator_ref, OLD.device_ref, OLD.assignment_version,
      OLD.opens_at, OLD.closes_at, OLD.run_ends_at, OLD.issued_at, OLD.expires_at, OLD.clock_offset_ms, OLD.fingerprint_salt)
     OR (OLD.status <> 'current' AND (NEW.status, NEW.closed_at) IS DISTINCT FROM (OLD.status, OLD.closed_at)) THEN
    RAISE EXCEPTION 'Offline preparation snapshot is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER offline_preparation_guard BEFORE UPDATE OR DELETE ON uss.offline_preparations
  FOR EACH ROW EXECUTE FUNCTION uss.guard_offline_preparation();
CREATE TRIGGER offline_preparation_no_truncate BEFORE TRUNCATE ON uss.offline_preparations
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.offline_preparations FROM PUBLIC;

-- 3. Attendance provenance. Existing rows stay 'server'. An offline row carries its operation id and crew proof, and
--    can be inserted only by process_offline_operation for that operation. Both columns are immutable.
ALTER TABLE uss.check_ins
  ADD COLUMN time_source text NOT NULL DEFAULT 'server' CHECK (time_source IN ('server','offline_reported')),
  ADD COLUMN offline_operation_id uuid UNIQUE,
  ADD CONSTRAINT checkin_offline_source_shape CHECK (
    (time_source = 'offline_reported') = (offline_operation_id IS NOT NULL)
    AND (time_source = 'server' OR crew_credential IS NOT NULL));
CREATE TRIGGER checkin_offline_source_guard BEFORE UPDATE ON uss.check_ins FOR EACH ROW
  EXECUTE FUNCTION uss.guard_event_relation_identity('time_source','offline_operation_id');
CREATE FUNCTION uss.guard_offline_check_in_insert() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF NEW.time_source <> 'server' AND COALESCE(current_setting('uss.offline_operation', true), '') <> NEW.offline_operation_id::text THEN
    RAISE EXCEPTION 'Offline attendance is written only by its operation' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER checkin_offline_insert_guard BEFORE INSERT ON uss.check_ins FOR EACH ROW
  EXECUTE FUNCTION uss.guard_offline_check_in_insert();

-- 4. Operation receipts: one per operation id, written in the same transaction as any attendance. No raw credential:
--    the fingerprint is a salted SHA-256 used only to spot a reused id with different content. Only the review
--    fields may be set, once. Receipts leave only through retention (30 days, D6), never while a review is open.
CREATE TABLE uss.offline_operation_receipts (
  operation_id uuid PRIMARY KEY,
  preparation_id uuid NOT NULL,
  event_id uuid NOT NULL,
  account_id uuid NOT NULL,
  payload_fingerprint bytea NOT NULL CHECK (octet_length(payload_fingerprint) = 32),
  credential_kind text NOT NULL CHECK (credential_kind IN ('member_card','uss_id')),
  captured_at timestamptz NOT NULL CHECK (isfinite(captured_at)),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sync_offset_ms bigint NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('CONFIRMED','ALREADY_CHECKED_IN','REVIEW','REJECTED')),
  reason text,
  registration_id uuid,
  check_in_id uuid REFERENCES uss.check_ins(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_decision text CHECK (review_decision IN ('attended','not_attended')),
  review_reason text CHECK (review_reason IS NULL OR (length(btrim(review_reason)) BETWEEN 5 AND 500 AND review_reason !~ '[<>[:cntrl:]]')),
  FOREIGN KEY (preparation_id, event_id, account_id) REFERENCES uss.offline_preparations(id, event_id, account_id) ON DELETE RESTRICT,
  FOREIGN KEY (registration_id, event_id) REFERENCES uss.event_registrations(id, event_id) ON DELETE RESTRICT,
  CONSTRAINT offline_receipt_shape CHECK (
    (outcome IN ('CONFIRMED','ALREADY_CHECKED_IN') AND reason IS NULL AND check_in_id IS NOT NULL AND registration_id IS NOT NULL)
    OR (outcome = 'REVIEW' AND reason IN ('UNKNOWN_CREDENTIAL','INELIGIBLE','NOT_REGISTERED','NO_PLACE','OUTSIDE_WINDOW','LATE_SYNC','CLOCK','CORRECTED')
        AND (reason = 'CORRECTED') = (check_in_id IS NOT NULL))
    OR (outcome = 'REJECTED' AND reason = 'EVENT_CANCELLED' AND check_in_id IS NULL)),
  CONSTRAINT offline_receipt_review_shape CHECK (
    (reviewed_by IS NULL) = (reviewed_at IS NULL) AND (reviewed_at IS NULL) = (review_decision IS NULL)
    AND (review_decision IS NULL) = (review_reason IS NULL) AND (reviewed_at IS NULL OR outcome = 'REVIEW'))
);
CREATE INDEX offline_receipt_event_idx ON uss.offline_operation_receipts(event_id, outcome, received_at);
CREATE INDEX offline_receipt_preparation_idx ON uss.offline_operation_receipts(preparation_id);
CREATE INDEX offline_receipt_received_idx ON uss.offline_operation_receipts(received_at);

CREATE FUNCTION uss.guard_offline_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF COALESCE(current_setting('uss.retention_purge', true), '') = 'offline_receipts'
      AND OLD.received_at < clock_timestamp() - interval '30 days' AND NOT (OLD.outcome = 'REVIEW' AND OLD.reviewed_at IS NULL) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'History is append-only' USING ERRCODE='23514';
  END IF;
  IF OLD.reviewed_at IS NOT NULL
     OR (NEW.operation_id, NEW.preparation_id, NEW.event_id, NEW.account_id, NEW.payload_fingerprint, NEW.credential_kind,
         NEW.captured_at, NEW.received_at, NEW.sync_offset_ms, NEW.outcome, NEW.reason, NEW.registration_id, NEW.check_in_id)
        IS DISTINCT FROM (OLD.operation_id, OLD.preparation_id, OLD.event_id, OLD.account_id, OLD.payload_fingerprint,
         OLD.credential_kind, OLD.captured_at, OLD.received_at, OLD.sync_offset_ms, OLD.outcome, OLD.reason, OLD.registration_id, OLD.check_in_id) THEN
    RAISE EXCEPTION 'History is append-only' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER offline_receipt_guard BEFORE UPDATE OR DELETE ON uss.offline_operation_receipts
  FOR EACH ROW EXECUTE FUNCTION uss.guard_offline_receipt();
CREATE TRIGGER offline_receipt_no_truncate BEFORE TRUNCATE ON uss.offline_operation_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.offline_operation_receipts FROM PUBLIC;

-- 5. Per-operator, per-run budgets, counted per item. Separate from the online scanner's budget.
CREATE TABLE uss.offline_sync_limits (
  account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES uss.events(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('sync','status')),
  window_started_at timestamptz NOT NULL,
  units integer NOT NULL CHECK (units >= 0),
  PRIMARY KEY (account_id, event_id, kind)
);
REVOKE ALL ON uss.offline_sync_limits FROM PUBLIC;

-- Shared predicates. Crew authority: active, verified, holding event_crew (an admin role never substitutes).
CREATE FUNCTION uss.offline_crew_authorized(actor uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,uss AS $$
  SELECT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id = a.id JOIN uss.roles r ON r.id = ar.role_id
    WHERE a.id = actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code = 'event_crew')
$$;
REVOKE ALL ON FUNCTION uss.offline_crew_authorized(uuid) FROM PUBLIC;

CREATE FUNCTION uss.offline_preparation_json(p uss.offline_preparations) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('preparationRef', p.id, 'operatorRef', p.operator_ref, 'eventId', p.event_id, 'deviceRef', p.device_ref,
    'assignmentVersion', p.assignment_version, 'issuedAt', p.issued_at, 'opensAt', p.opens_at, 'closesAt', p.closes_at,
    'runEndsAt', p.run_ends_at, 'expiresAt', p.expires_at)
$$;
REVOKE ALL ON FUNCTION uss.offline_preparation_json(uss.offline_preparations) FROM PUBLIC;

-- 6. Switch: read (runtime) and change (active, verified super admin; reason 5-500; optimistic version; audited).
CREATE FUNCTION uss.offline_check_in_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
  SELECT jsonb_build_object('enabled', s.enabled, 'version', s.version, 'changedAt', s.changed_at) FROM uss.offline_check_in_switch s
$$;
REVOKE ALL ON FUNCTION uss.offline_check_in_state() FROM PUBLIC;

CREATE FUNCTION uss.set_offline_check_in(actor uuid, enable boolean, expected_version integer, reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE sw uss.offline_check_in_switch; at timestamptz := clock_timestamp();
BEGIN
  IF actor IS NULL OR enable IS NULL OR expected_version IS NULL OR reason IS NULL
    OR length(btrim(reason)) < 5 OR length(reason) > 500 OR reason ~ '[<>[:cntrl:]]' THEN
    RETURN jsonb_build_object('code', 'OFFLINE_SWITCH_INVALID');
  END IF;
  PERFORM a.id FROM uss.accounts a WHERE a.id = actor FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id = a.id JOIN uss.roles r ON r.id = ar.role_id
      WHERE a.id = actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code = 'super_admin') THEN
    RETURN jsonb_build_object('code', 'OFFLINE_SWITCH_FORBIDDEN');
  END IF;
  SELECT * INTO sw FROM uss.offline_check_in_switch s WHERE s.id FOR UPDATE;
  IF sw.version <> expected_version THEN RETURN jsonb_build_object('code', 'OFFLINE_SWITCH_CONFLICT', 'version', sw.version); END IF;
  UPDATE uss.offline_check_in_switch s SET enabled = enable, version = s.version + 1, changed_by = actor, changed_at = at WHERE s.id
    RETURNING * INTO sw;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'offline_check_in.switch_changed', 'setting', NULL,
      jsonb_build_object('enabled', sw.enabled, 'version', sw.version, 'reason', btrim(reason)));
  RETURN jsonb_build_object('code', 'OK', 'enabled', sw.enabled, 'version', sw.version, 'changedAt', sw.changed_at);
END $$;
REVOKE ALL ON FUNCTION uss.set_offline_check_in(uuid,boolean,integer,text) FROM PUBLIC;

-- 7. Prepare (17.3). Idempotent while current: same record, never extended. A changed assignment version
--    supersedes the old record; an expired current record is refused (pending scans go through sync or review).
CREATE FUNCTION uss.prepare_offline_run(actor uuid, run_id uuid, device uuid, client_time timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE
  now_at timestamptz := clock_timestamp(); offset_ms bigint; ev uss.events; asg uss.event_crew_assignments;
  opens timestamptz; closes timestamptz; prep uss.offline_preparations; op_ref uuid;
BEGIN
  IF actor IS NULL OR run_id IS NULL OR device IS NULL OR client_time IS NULL OR NOT isfinite(client_time) THEN
    RETURN jsonb_build_object('code', 'OFFLINE_INVALID_REQUEST');
  END IF;
  IF NOT (SELECT s.enabled FROM uss.offline_check_in_switch s) THEN RETURN jsonb_build_object('code', 'OFFLINE_DISABLED'); END IF;
  offset_ms := round(extract(epoch FROM now_at - client_time) * 1000);
  IF abs(offset_ms) > 600000 THEN RETURN jsonb_build_object('code', 'OFFLINE_CLOCK', 'serverTime', now_at); END IF;
  -- Lock order as the online crew path: account, roles, event, then the assignment.
  PERFORM a.id FROM uss.accounts a WHERE a.id = actor FOR SHARE;
  PERFORM ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id = ar.role_id WHERE ar.account_id = actor FOR SHARE OF ar, r;
  IF NOT uss.offline_crew_authorized(actor) THEN RETURN jsonb_build_object('code', 'OFFLINE_FORBIDDEN'); END IF;
  SELECT * INTO ev FROM uss.events e WHERE e.id = run_id FOR SHARE;
  SELECT * INTO asg FROM uss.event_crew_assignments x WHERE x.event_id = run_id AND x.account_id = actor FOR SHARE;
  IF ev.id IS NULL OR asg.event_id IS NULL OR asg.revoked_at IS NOT NULL OR asg.expires_at <= now_at THEN
    RETURN jsonb_build_object('code', 'OFFLINE_FORBIDDEN');
  END IF;
  opens := COALESCE(ev.checkin_opens_at, ev.starts_at);
  closes := LEAST(COALESCE(ev.checkin_closes_at, ev.ends_at), ev.ends_at);
  IF ev.archived_at IS NOT NULL OR NOT ev.checkin_enabled OR ev.visibility = 'private' OR ev.eligibility_config <> '{}'::jsonb
    OR ev.status NOT IN ('published','registration_open','registration_closed') OR ev.ends_at IS NULL
    OR opens IS NULL OR closes IS NULL OR opens >= closes THEN
    RETURN jsonb_build_object('code', 'OFFLINE_RUN_UNAVAILABLE');
  END IF;
  IF closes <= now_at THEN RETURN jsonb_build_object('code', 'OFFLINE_WINDOW_CLOSED'); END IF;
  SELECT * INTO prep FROM uss.offline_preparations p
    WHERE p.event_id = run_id AND p.account_id = actor AND p.device_ref = device AND p.status = 'current' FOR UPDATE;
  IF prep.id IS NOT NULL AND prep.assignment_version <> asg.version THEN
    UPDATE uss.offline_preparations p SET status = 'superseded', closed_at = now_at WHERE p.id = prep.id;
    prep := NULL;
  ELSIF prep.id IS NOT NULL AND prep.expires_at <= now_at THEN
    RETURN jsonb_build_object('code', 'PREPARATION_EXPIRED');
  ELSIF prep.id IS NOT NULL THEN
    RETURN jsonb_build_object('code', 'OK', 'serverTime', now_at) || uss.offline_preparation_json(prep);
  END IF;
  SELECT p.operator_ref INTO op_ref FROM uss.offline_preparations p WHERE p.event_id = run_id AND p.account_id = actor LIMIT 1;
  INSERT INTO uss.offline_preparations(event_id, account_id, operator_ref, device_ref, assignment_version, opens_at, closes_at,
      run_ends_at, issued_at, expires_at, clock_offset_ms)
    VALUES (run_id, actor, COALESCE(op_ref, gen_random_uuid()), device, asg.version, opens, closes, ev.ends_at, now_at,
      LEAST(asg.expires_at, closes + interval '3 hours'), offset_ms)
    ON CONFLICT (event_id, account_id, device_ref) WHERE status = 'current' DO NOTHING
    RETURNING * INTO prep;
  IF prep.id IS NULL THEN
    SELECT * INTO prep FROM uss.offline_preparations p
      WHERE p.event_id = run_id AND p.account_id = actor AND p.device_ref = device AND p.status = 'current';
    RETURN jsonb_build_object('code', 'OK', 'serverTime', now_at) || uss.offline_preparation_json(prep);
  END IF;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'offline_check_in.prepared', 'event', run_id, jsonb_build_object('preparationId', prep.id, 'expiresAt', prep.expires_at));
  RETURN jsonb_build_object('code', 'OK', 'serverTime', now_at) || uss.offline_preparation_json(prep);
END $$;
REVOKE ALL ON FUNCTION uss.prepare_offline_run(uuid,uuid,uuid,timestamptz) FROM PUBLIC;

-- 8. Budget, counted per item, called once per request before any item. sync: 300 items/min; status: 600 ids/min.
CREATE FUNCTION uss.consume_offline_budget(actor uuid, preparation uuid, device uuid, budget text, amount integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE now_at timestamptz := clock_timestamp(); run_id uuid; cap integer; row_now uss.offline_sync_limits;
BEGIN
  IF actor IS NULL OR preparation IS NULL OR device IS NULL OR budget IS NULL OR budget NOT IN ('sync','status')
    OR amount IS NULL OR amount < 1 OR amount > 25 THEN
    RETURN jsonb_build_object('code', 'OFFLINE_INVALID_REQUEST');
  END IF;
  SELECT p.event_id INTO run_id FROM uss.offline_preparations p WHERE p.id = preparation AND p.account_id = actor AND p.device_ref = device;
  IF run_id IS NULL THEN RETURN jsonb_build_object('code', 'PREPARATION_UNKNOWN'); END IF;
  cap := CASE budget WHEN 'sync' THEN 300 ELSE 600 END;
  INSERT INTO uss.offline_sync_limits AS l(account_id, event_id, kind, window_started_at, units)
    VALUES (actor, run_id, budget, now_at, 0)
    ON CONFLICT (account_id, event_id, kind) DO UPDATE
      SET window_started_at = CASE WHEN l.window_started_at <= now_at - interval '1 minute' THEN now_at ELSE l.window_started_at END,
          units = CASE WHEN l.window_started_at <= now_at - interval '1 minute' THEN 0 ELSE l.units END
    RETURNING * INTO row_now;
  IF row_now.units + amount > cap THEN
    RETURN jsonb_build_object('code', 'RATE_LIMITED',
      'retryAfterSeconds', GREATEST(1, ceil(extract(epoch FROM row_now.window_started_at + interval '1 minute' - now_at))::integer));
  END IF;
  UPDATE uss.offline_sync_limits l SET units = l.units + amount WHERE l.account_id = actor AND l.event_id = run_id AND l.kind = budget;
  RETURN jsonb_build_object('code', 'OK');
END $$;
REVOKE ALL ON FUNCTION uss.consume_offline_budget(uuid,uuid,uuid,text,integer) FROM PUBLIC;

-- Current attendance for a registration: none, effective or voided.
CREATE FUNCTION uss.offline_attendance_json(registration uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,uss AS $$
  SELECT COALESCE((SELECT jsonb_build_object('attendance', CASE WHEN c.voided_at IS NULL THEN 'effective' ELSE 'voided' END,
      'checkedInAt', CASE WHEN c.voided_at IS NULL THEN c.checked_in_at END)
    FROM uss.check_ins c WHERE c.registration_id = registration), jsonb_build_object('attendance', 'none', 'checkedInAt', NULL))
$$;
REVOKE ALL ON FUNCTION uss.offline_attendance_json(uuid) FROM PUBLIC;

-- 9. Process one operation (17.5, sections 7-9). Request-level codes write nothing. Otherwise exactly one receipt
--    and one audit row, and at most one check-in, all in this transaction. A repeat with the same content returns
--    the stored outcome and current attendance; a reused id with other content or scope is a CONFLICT (not stored).
CREATE FUNCTION uss.process_offline_operation(actor uuid, preparation uuid, device uuid, operation uuid,
    credential_kind text, credential text, captured timestamptz, client_sent timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE
  now_at timestamptz := clock_timestamp(); prep uss.offline_preparations; ev uss.events; asg uss.event_crew_assignments;
  prior uss.offline_operation_receipts; target uuid; reg uss.event_registrations; att uss.check_ins;
  fp bytea; sync_ms bigint; effective_at timestamptz; cur_opens timestamptz; cur_closes timestamptz;
  result_outcome text; result_reason text; check_in uuid; eligible boolean;
BEGIN
  IF actor IS NULL OR preparation IS NULL OR device IS NULL OR operation IS NULL OR captured IS NULL OR client_sent IS NULL
    OR NOT isfinite(captured) OR NOT isfinite(client_sent) OR credential_kind IS NULL OR credential IS NULL
    OR (credential_kind = 'member_card' AND (length(credential) NOT BETWEEN 1 AND 128 OR credential ~ '[[:space:][:cntrl:]]'))
    OR (credential_kind = 'uss_id' AND credential !~ '^[1-9][0-9]{0,17}$')
    OR credential_kind NOT IN ('member_card','uss_id') THEN
    RETURN jsonb_build_object('code', 'OFFLINE_INVALID_REQUEST');
  END IF;
  IF NOT (SELECT s.enabled FROM uss.offline_check_in_switch s) THEN RETURN jsonb_build_object('code', 'OFFLINE_DISABLED'); END IF;
  SELECT * INTO prep FROM uss.offline_preparations p WHERE p.id = preparation AND p.account_id = actor AND p.device_ref = device;
  IF prep.id IS NULL THEN RETURN jsonb_build_object('code', 'PREPARATION_UNKNOWN'); END IF;

  -- Resolve the member first (unlocked), then lock in the online crew order: accounts, roles, event, assignment.
  SELECT a.id INTO target FROM uss.accounts a
    WHERE (credential_kind = 'member_card' AND a.barcode_value = credential)
       OR (credential_kind = 'uss_id' AND a.member_number = credential::bigint);
  PERFORM a.id FROM uss.accounts a WHERE a.id IN (actor, target) ORDER BY a.id FOR SHARE;
  PERFORM ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id = ar.role_id WHERE ar.account_id = actor FOR SHARE OF ar, r;
  SELECT * INTO ev FROM uss.events e WHERE e.id = prep.event_id FOR UPDATE;
  SELECT * INTO asg FROM uss.event_crew_assignments x WHERE x.event_id = prep.event_id AND x.account_id = actor FOR SHARE;
  IF prep.status <> 'current' OR NOT uss.offline_crew_authorized(actor) OR asg.event_id IS NULL OR asg.revoked_at IS NOT NULL
    OR asg.expires_at <= now_at OR asg.version <> prep.assignment_version THEN
    RETURN jsonb_build_object('code', 'AUTHORIZATION_CONFLICT');
  END IF;

  fp := sha256(prep.fingerprint_salt || convert_to(credential_kind || ':' || credential || '|'
          || (extract(epoch FROM captured) * 1000000)::bigint::text, 'UTF8'));
  SELECT * INTO prior FROM uss.offline_operation_receipts r WHERE r.operation_id = operation;
  IF prior.operation_id IS NOT NULL THEN
    IF prior.preparation_id = prep.id AND prior.payload_fingerprint = fp THEN
      RETURN jsonb_build_object('code', 'OK', 'outcome', prior.outcome, 'reason', prior.reason, 'processedAt', prior.received_at, 'repeat', true)
        || CASE WHEN prior.registration_id IS NULL THEN jsonb_build_object('attendance', 'none', 'checkedInAt', NULL)
                ELSE uss.offline_attendance_json(prior.registration_id) END;
    END IF;
    INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
      VALUES (actor, 'offline_check_in.operation_processed', 'event', prep.event_id,
        jsonb_build_object('preparationId', prep.id, 'operationId', operation, 'outcome', 'CONFLICT'));
    RETURN jsonb_build_object('code', 'OK', 'outcome', 'CONFLICT', 'reason', NULL, 'processedAt', now_at);
  END IF;

  sync_ms := round(extract(epoch FROM now_at - client_sent) * 1000);
  effective_at := captured + make_interval(secs => prep.clock_offset_ms / 1000.0);
  cur_opens := COALESCE(ev.checkin_opens_at, ev.starts_at);
  cur_closes := LEAST(COALESCE(ev.checkin_closes_at, ev.ends_at), ev.ends_at);

  IF ev.status = 'cancelled' THEN
    result_outcome := 'REJECTED'; result_reason := 'EVENT_CANCELLED';
  ELSIF abs(sync_ms) > 600000 OR abs(sync_ms - prep.clock_offset_ms) > 600000
    OR effective_at < prep.issued_at - interval '10 minutes' OR effective_at > now_at + interval '10 minutes' THEN
    result_outcome := 'REVIEW'; result_reason := 'CLOCK';
  ELSIF ev.archived_at IS NOT NULL OR NOT ev.checkin_enabled OR ev.visibility = 'private' OR ev.eligibility_config <> '{}'::jsonb
    OR ev.status NOT IN ('published','registration_open','registration_closed','completed') OR ev.ends_at IS NULL
    OR cur_opens IS NULL OR cur_closes IS NULL
    OR effective_at < prep.opens_at OR effective_at >= prep.closes_at OR effective_at >= prep.expires_at
    OR effective_at < cur_opens OR effective_at >= cur_closes THEN
    result_outcome := 'REVIEW'; result_reason := 'OUTSIDE_WINDOW';
  ELSIF now_at > ev.ends_at + interval '24 hours' THEN
    result_outcome := 'REVIEW'; result_reason := 'LATE_SYNC';
  ELSIF target IS NULL THEN
    result_outcome := 'REVIEW'; result_reason := 'UNKNOWN_CREDENTIAL';
  ELSE
    SELECT * INTO reg FROM uss.event_registrations r WHERE r.event_id = prep.event_id AND r.account_id = target;
    IF reg.id IS NULL THEN
      result_outcome := 'REVIEW'; result_reason := 'NOT_REGISTERED';
    ELSE
      SELECT * INTO att FROM uss.check_ins c WHERE c.registration_id = reg.id;
      IF att.id IS NOT NULL AND att.voided_at IS NOT NULL THEN
        result_outcome := 'REVIEW'; result_reason := 'CORRECTED'; check_in := att.id;
      ELSIF att.id IS NOT NULL THEN
        result_outcome := 'ALREADY_CHECKED_IN'; check_in := att.id;
      ELSIF reg.status <> 'confirmed' OR reg.cancelled_at IS NOT NULL THEN
        result_outcome := 'REVIEW'; result_reason := 'NO_PLACE';
      ELSE
        SELECT a.status = 'active' AND a.email_verified_at IS NOT NULL AND
            CASE WHEN p.id IS NULL THEN cardinality(uss.member_profile_missing(a.id)) = 0
              ELSE p.status = 'active' AND p.format_version = 1 AND (p.expires_at IS NULL OR p.expires_at > now_at) END
          INTO eligible
          FROM uss.accounts a LEFT JOIN uss.event_passes p ON p.registration_id = reg.id AND p.event_id = reg.event_id
          WHERE a.id = target;
        IF NOT COALESCE(eligible, false) THEN
          result_outcome := 'REVIEW'; result_reason := 'INELIGIBLE';
        ELSE
          PERFORM set_config('uss.offline_operation', operation::text, true);
          INSERT INTO uss.check_ins(event_id, registration_id, checked_in_by, checked_in_at, crew_credential, time_source, offline_operation_id)
            VALUES (prep.event_id, reg.id, actor, effective_at, credential_kind, 'offline_reported', operation)
            RETURNING id INTO check_in;
          PERFORM set_config('uss.offline_operation', '', true);
          result_outcome := 'CONFIRMED';
        END IF;
      END IF;
    END IF;
  END IF;

  INSERT INTO uss.offline_operation_receipts(operation_id, preparation_id, event_id, account_id, payload_fingerprint, credential_kind,
      captured_at, received_at, sync_offset_ms, outcome, reason, registration_id, check_in_id)
    VALUES (operation, prep.id, prep.event_id, actor, fp, credential_kind, captured, now_at, sync_ms, result_outcome, result_reason,
      CASE WHEN result_outcome IN ('CONFIRMED','ALREADY_CHECKED_IN') OR result_reason IN ('CORRECTED','NO_PLACE','INELIGIBLE') THEN reg.id END,
      check_in);
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'offline_check_in.operation_processed', 'event', prep.event_id,
      jsonb_build_object('preparationId', prep.id, 'operationId', operation, 'outcome', result_outcome, 'reason', result_reason,
        'checkInId', CASE WHEN result_outcome = 'CONFIRMED' THEN check_in END));
  RETURN jsonb_build_object('code', 'OK', 'outcome', result_outcome, 'reason', result_reason, 'processedAt', now_at, 'repeat', false)
    || CASE WHEN result_outcome IN ('CONFIRMED','ALREADY_CHECKED_IN') THEN uss.offline_attendance_json(reg.id)
            ELSE jsonb_build_object('attendance', CASE WHEN result_reason = 'CORRECTED' THEN 'voided' ELSE 'none' END, 'checkedInAt', NULL) END;
END $$;
REVOKE ALL ON FUNCTION uss.process_offline_operation(uuid,uuid,uuid,uuid,text,text,timestamptz,timestamptz) FROM PUBLIC;

-- 10. Status read (17.5): 1-25 distinct ids, scoped to the caller's own preparation and device. Works with the switch
--     off and after the assignment ends, so a device can always reconcile. Foreign ids read as NOT_RECEIVED.
CREATE FUNCTION uss.read_offline_receipts(actor uuid, preparation uuid, device uuid, operation_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE prep_id uuid;
BEGIN
  IF actor IS NULL OR preparation IS NULL OR device IS NULL OR operation_ids IS NULL
    OR cardinality(operation_ids) NOT BETWEEN 1 AND 25 OR array_position(operation_ids, NULL) IS NOT NULL
    OR (SELECT count(DISTINCT x) FROM unnest(operation_ids) x) <> cardinality(operation_ids) THEN
    RETURN jsonb_build_object('code', 'OFFLINE_INVALID_REQUEST');
  END IF;
  SELECT p.id INTO prep_id FROM uss.offline_preparations p JOIN uss.accounts a ON a.id = p.account_id
    WHERE p.id = preparation AND p.account_id = actor AND p.device_ref = device AND a.status = 'active' AND a.email_verified_at IS NOT NULL;
  IF prep_id IS NULL THEN RETURN jsonb_build_object('code', 'PREPARATION_UNKNOWN'); END IF;
  RETURN jsonb_build_object('code', 'OK', 'items', (
    SELECT jsonb_agg(CASE WHEN r.operation_id IS NULL THEN jsonb_build_object('operationId', ids.id, 'status', 'NOT_RECEIVED')
      ELSE jsonb_build_object('operationId', ids.id, 'status', 'RECEIVED', 'outcome', r.outcome, 'reason', r.reason, 'processedAt', r.received_at)
        || CASE WHEN r.registration_id IS NULL THEN jsonb_build_object('attendance', 'none', 'checkedInAt', NULL)
                ELSE uss.offline_attendance_json(r.registration_id) END END ORDER BY ids.ord)
    FROM unnest(operation_ids) WITH ORDINALITY AS ids(id, ord)
    LEFT JOIN uss.offline_operation_receipts r ON r.operation_id = ids.id AND r.preparation_id = prep_id));
END $$;
REVOKE ALL ON FUNCTION uss.read_offline_receipts(uuid,uuid,uuid,uuid[]) FROM PUBLIC;

-- 11. Retention (D6): receipts older than 30 days without an open review, then preparations left with no receipts
--     whose expiry is past the same cutoff, plus stale budget rows. One summary audit row per call (036 pattern).
CREATE FUNCTION uss.purge_offline_receipts(dry_run boolean, job_run_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE cutoff timestamptz := clock_timestamp() - interval '30 days'; n_receipts integer; n_preps integer; result jsonb;
BEGIN
  IF dry_run IS NULL THEN RAISE EXCEPTION 'dry_run is required' USING ERRCODE='22004'; END IF;
  IF job_run_id IS NULL OR job_run_id !~ '^[A-Za-z0-9_.:-]{1,100}$' THEN RAISE EXCEPTION 'job_run_id is required' USING ERRCODE='22004'; END IF;
  SELECT count(*) INTO n_receipts FROM uss.offline_operation_receipts r
    WHERE r.received_at < cutoff AND NOT (r.outcome = 'REVIEW' AND r.reviewed_at IS NULL);
  SELECT count(*) INTO n_preps FROM uss.offline_preparations p
    WHERE GREATEST(p.expires_at, COALESCE(p.closed_at, p.expires_at)) < cutoff
      AND NOT EXISTS (SELECT 1 FROM uss.offline_operation_receipts r WHERE r.preparation_id = p.id
        AND (r.received_at >= cutoff OR (r.outcome = 'REVIEW' AND r.reviewed_at IS NULL)));
  result := jsonb_build_object('dryRun', dry_run, 'cutoff', cutoff, 'jobRunId', job_run_id, 'receipts', n_receipts, 'preparations', n_preps);
  IF NOT dry_run THEN
    PERFORM set_config('uss.retention_purge', 'offline_receipts', true);
    DELETE FROM uss.offline_operation_receipts r WHERE r.received_at < cutoff AND NOT (r.outcome = 'REVIEW' AND r.reviewed_at IS NULL);
    DELETE FROM uss.offline_preparations p WHERE GREATEST(p.expires_at, COALESCE(p.closed_at, p.expires_at)) < cutoff
      AND NOT EXISTS (SELECT 1 FROM uss.offline_operation_receipts r WHERE r.preparation_id = p.id);
    PERFORM set_config('uss.retention_purge', '', true);
    DELETE FROM uss.offline_sync_limits l WHERE l.window_started_at < clock_timestamp() - interval '1 day';
  END IF;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (NULL, CASE WHEN dry_run THEN 'retention.offline_receipts_reported' ELSE 'retention.offline_receipts_purged' END, 'retention', NULL, result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION uss.purge_offline_receipts(boolean,text) FROM PUBLIC;
