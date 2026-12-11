-- 036: attendance corrections (super admin, reasoned, audited, never destructive) and 12-month
-- Event Crew retention. Owner decisions 2026-12-11. Additive: existing attendance is untouched.

-- 1. A check-in can be voided (marked not attended) but never deleted or rewritten. The original
--    row keeps every value; the void columns say who voided it, when and through which correction.
ALTER TABLE uss.check_ins
  ADD COLUMN voided_at timestamptz,
  ADD COLUMN voided_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  ADD COLUMN void_correction_id uuid,
  ADD CONSTRAINT checkin_void_shape CHECK (
    (voided_at IS NULL AND voided_by IS NULL AND void_correction_id IS NULL)
    OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_correction_id IS NOT NULL));

-- 2. Append-only correction history: full before/after snapshots, actor, time and reason.
CREATE TABLE uss.check_in_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES uss.events(id) ON DELETE RESTRICT,
  registration_id uuid NOT NULL,
  check_in_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('void','attend')),
  before_state jsonb CHECK (before_state IS NULL OR jsonb_typeof(before_state)='object'),
  after_state jsonb NOT NULL CHECK (jsonb_typeof(after_state)='object'),
  actor_account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500 AND reason !~ '[<>[:cntrl:]]'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (registration_id, event_id) REFERENCES uss.event_registrations(id, event_id) ON DELETE RESTRICT
);
CREATE INDEX checkin_corrections_event_idx ON uss.check_in_corrections(event_id, created_at DESC);
CREATE TRIGGER checkin_correction_append_only BEFORE UPDATE OR DELETE ON uss.check_in_corrections
  FOR EACH ROW EXECUTE FUNCTION uss.reject_history_mutation();
CREATE TRIGGER checkin_correction_no_truncate BEFORE TRUNCATE ON uss.check_in_corrections
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.check_in_corrections FROM PUBLIC;

-- Void columns change only inside the correction routine, for the row it declared.
CREATE FUNCTION uss.guard_check_in_void() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF (NEW.voided_at, NEW.voided_by, NEW.void_correction_id) IS DISTINCT FROM (OLD.voided_at, OLD.voided_by, OLD.void_correction_id)
    AND COALESCE(current_setting('uss.check_in_correction', true), '') <> OLD.id::text THEN
    RAISE EXCEPTION 'Attendance changes only through a correction' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER checkin_void_guard BEFORE UPDATE ON uss.check_ins FOR EACH ROW EXECUTE FUNCTION uss.guard_check_in_void();

-- 3. The only way to correct attendance. Operations, per registration of the run:
--    void   - the participant did not attend (or the wrong member was scanned): marks the row voided.
--    attend - the participant did attend: restores a voided row, or records attendance if none exists.
--    A wrong-member scan is corrected with 'void' on the wrong member and 'attend' on the right one.
--    attended_at (optional, 'attend' creating a new record only): when the person actually attended,
--    e.g. from a paper list. It must fall inside the run's check-in window and not be in the future.
--    Left empty, the record uses the entry time, flagged as timeSource 'recorded' (shown as "recorded at").
CREATE FUNCTION uss.correct_attendance(
  actor uuid, run_id uuid, registration uuid, operation text, reason text, attended_at timestamptz
) RETURNS TABLE(code text, correction_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE
  row_before uss.check_ins; row_after uss.check_ins; reg uss.event_registrations;
  new_id uuid := gen_random_uuid(); opens timestamptz; closes timestamptz; entered timestamptz := clock_timestamp();
BEGIN
  IF actor IS NULL OR run_id IS NULL OR registration IS NULL OR operation IS NULL OR operation NOT IN ('void','attend')
    OR reason IS NULL OR length(btrim(reason))<5 OR length(reason)>500 OR reason ~ '[<>[:cntrl:]]' THEN
    RETURN QUERY SELECT 'CORRECTION_INVALID'::text, NULL::uuid; RETURN;
  END IF;
  PERFORM a.id FROM uss.accounts a WHERE a.id=actor FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id=a.id JOIN uss.roles r ON r.id=ar.role_id
    WHERE a.id=actor AND a.status='active' AND a.email_verified_at IS NOT NULL AND r.code='super_admin') THEN
    RETURN QUERY SELECT 'CORRECTION_FORBIDDEN'::text, NULL::uuid; RETURN;
  END IF;
  SELECT COALESCE(e.checkin_opens_at, e.starts_at), COALESCE(e.checkin_closes_at, e.ends_at) INTO opens, closes
    FROM uss.events e WHERE e.id=run_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'CORRECTION_RUN_UNAVAILABLE'::text, NULL::uuid; RETURN; END IF;
  IF entered < opens THEN RETURN QUERY SELECT 'CORRECTION_NOT_OPEN'::text, NULL::uuid; RETURN; END IF;
  IF attended_at IS NOT NULL AND (NOT isfinite(attended_at) OR closes IS NULL OR attended_at < opens
    OR attended_at >= closes OR attended_at > entered) THEN
    RETURN QUERY SELECT 'CORRECTION_TIME_OUTSIDE_WINDOW'::text, NULL::uuid; RETURN;
  END IF;
  SELECT * INTO reg FROM uss.event_registrations r WHERE r.id=registration AND r.event_id=run_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'CORRECTION_REGISTRATION_UNAVAILABLE'::text, NULL::uuid; RETURN; END IF;
  SELECT * INTO row_before FROM uss.check_ins c WHERE c.registration_id=registration AND c.event_id=run_id FOR UPDATE;

  IF attended_at IS NOT NULL AND (operation='void' OR row_before.id IS NOT NULL) THEN
    -- A void has no time, and a restore keeps the original record's own time.
    RETURN QUERY SELECT 'CORRECTION_TIME_NOT_APPLICABLE'::text, NULL::uuid; RETURN;
  END IF;
  IF operation='void' THEN
    IF row_before.id IS NULL OR row_before.voided_at IS NOT NULL THEN
      RETURN QUERY SELECT 'CORRECTION_NOT_ATTENDED'::text, NULL::uuid; RETURN;
    END IF;
    PERFORM set_config('uss.check_in_correction', row_before.id::text, true);
    UPDATE uss.check_ins SET voided_at=clock_timestamp(), voided_by=actor, void_correction_id=new_id
      WHERE id=row_before.id RETURNING * INTO row_after;
  ELSIF row_before.id IS NOT NULL THEN
    IF row_before.voided_at IS NULL THEN RETURN QUERY SELECT 'CORRECTION_ALREADY_ATTENDED'::text, NULL::uuid; RETURN; END IF;
    PERFORM set_config('uss.check_in_correction', row_before.id::text, true);
    UPDATE uss.check_ins SET voided_at=NULL, voided_by=NULL, void_correction_id=NULL
      WHERE id=row_before.id RETURNING * INTO row_after;
  ELSE
    IF reg.status <> 'confirmed' THEN RETURN QUERY SELECT 'CORRECTION_REGISTRATION_INELIGIBLE'::text, NULL::uuid; RETURN; END IF;
    INSERT INTO uss.check_ins(registration_id, event_id, checked_in_by, checked_in_at, metadata)
      VALUES (registration, run_id, actor, COALESCE(attended_at, entered), jsonb_build_object('source','correction','correctionId',new_id,
        'timeSource', CASE WHEN attended_at IS NULL THEN 'recorded' ELSE 'reported' END, 'recordedAt', entered))
      RETURNING * INTO row_after;
  END IF;
  PERFORM set_config('uss.check_in_correction', '', true);

  INSERT INTO uss.check_in_corrections(id, event_id, registration_id, check_in_id, operation, before_state, after_state, actor_account_id, reason)
    VALUES (new_id, run_id, registration, row_after.id, operation,
      CASE WHEN row_before.id IS NULL THEN NULL ELSE to_jsonb(row_before) END, to_jsonb(row_after), actor, btrim(reason));
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'check_in.corrected', 'check_in', row_after.id, jsonb_build_object(
      'eventId', run_id, 'registrationId', registration, 'correctionId', new_id, 'operation', operation, 'reason', btrim(reason), 'recordedAt', entered,
      'timeSource', CASE WHEN attended_at IS NOT NULL THEN 'reported' WHEN operation='attend' AND row_before.id IS NULL THEN 'recorded' ELSE NULL END,
      'before', CASE WHEN row_before.id IS NULL THEN jsonb_build_object('attended', false)
        ELSE jsonb_build_object('attended', row_before.voided_at IS NULL, 'checkedInAt', row_before.checked_in_at, 'voidedAt', row_before.voided_at) END,
      'after', jsonb_build_object('attended', row_after.voided_at IS NULL, 'checkedInAt', row_after.checked_in_at, 'voidedAt', row_after.voided_at)));
  RETURN QUERY SELECT 'OK'::text, new_id;
END $$;
REVOKE ALL ON FUNCTION uss.correct_attendance(uuid,uuid,uuid,text,text,timestamptz) FROM PUBLIC;

-- 4. Retention: 12 months after an Event Crew assignment ended (revoked, else expired), delete the
--    assignment and its crew-assignment audit history. Nothing else: check-ins, corrections,
--    'check_in.created' attendance audits and member records are never touched.
--    The audit log stays append-only except for these crew actions, inside this routine only.
CREATE FUNCTION uss.guard_audit_log_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF TG_OP='DELETE' AND COALESCE(current_setting('uss.retention_purge', true), '')='event_crew'
    AND OLD.action IN ('event_crew.assigned','event_crew.revoked','event_crew.participant_lookup','event_crew.confirmation_attempt')
    AND OLD.created_at < clock_timestamp() - interval '12 months' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'History is append-only' USING ERRCODE='23514';
END $$;
DROP TRIGGER append_only ON uss.audit_logs;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON uss.audit_logs FOR EACH ROW EXECUTE FUNCTION uss.guard_audit_log_mutation();

-- Every call leaves one summary audit row: 'retention.event_crew_purged' for a deleting run (even when
-- nothing was due), 'retention.event_crew_reported' for a report-only (dry) run. Counts, cutoff, job run id.
CREATE FUNCTION uss.purge_event_crew_history(dry_run boolean, job_run_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE cutoff timestamptz := clock_timestamp() - interval '12 months'; n_assign integer; n_audit integer; result jsonb;
BEGIN
  IF dry_run IS NULL THEN RAISE EXCEPTION 'dry_run is required' USING ERRCODE='22004'; END IF;
  IF job_run_id IS NULL OR job_run_id !~ '^[A-Za-z0-9_.:-]{1,100}$' THEN RAISE EXCEPTION 'job_run_id is required' USING ERRCODE='22004'; END IF;
  SELECT count(*) INTO n_assign FROM uss.event_crew_assignments x WHERE COALESCE(x.revoked_at, x.expires_at) < cutoff;
  SELECT count(*) INTO n_audit FROM uss.audit_logs l WHERE l.created_at < cutoff
    AND l.action IN ('event_crew.assigned','event_crew.revoked','event_crew.participant_lookup','event_crew.confirmation_attempt');
  result := jsonb_build_object('dryRun', dry_run, 'cutoff', cutoff, 'jobRunId', job_run_id, 'assignments', n_assign, 'auditRows', n_audit);
  IF NOT dry_run THEN
    PERFORM set_config('uss.retention_purge', 'event_crew', true);
    DELETE FROM uss.event_crew_assignments x WHERE COALESCE(x.revoked_at, x.expires_at) < cutoff;
    DELETE FROM uss.audit_logs l WHERE l.created_at < cutoff
      AND l.action IN ('event_crew.assigned','event_crew.revoked','event_crew.participant_lookup','event_crew.confirmation_attempt');
    PERFORM set_config('uss.retention_purge', '', true);
  END IF;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (NULL, CASE WHEN dry_run THEN 'retention.event_crew_reported' ELSE 'retention.event_crew_purged' END, 'retention', NULL, result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION uss.purge_event_crew_history(boolean,text) FROM PUBLIC;
