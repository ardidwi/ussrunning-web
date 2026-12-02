-- 028 Settings & ops (D2.9 / 6.2). Additive; never run against a remote database from a lane.
-- 1. notification_templates gains versioned, plain-text editable_copy (CMS hero copy only).
-- 2. Every new v1-schema delivery snapshots the published copy and the public footer links
--    into payload.presentation at enqueue time and is rendered with branded template_version 2,
--    so a retry always replays the exact first envelope. Rows queued before 028 stay version 1.
-- 3. T2 welcome: exactly one intent per account, captured in the same transaction as the
--    authoritative pending_verification -> active transition (009 verify_email). Uniqueness is
--    the existing UNIQUE idempotency_key 'app/member/<account id>/welcome'.
-- 4. The protected job claim accepts welcome intents (no event eligibility); the staff
--    resend/cancel claim stays limited to event intents.
ALTER TABLE uss.notification_templates
  ADD COLUMN editable_copy jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(editable_copy) = 'object'),
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);

ALTER TABLE uss.notification_deliveries
  DROP CONSTRAINT notification_deliveries_template_version_check,
  DROP CONSTRAINT notification_v1_shape,
  ADD CONSTRAINT notification_deliveries_template_version_check CHECK (template_version IN (1,2)),
  ADD CONSTRAINT notification_v1_shape CHECK (
    schema_version = 0 OR (
      channel = 'email' AND status IN ('queued','sending','sent','failed')
      AND account_id IS NOT NULL AND template_key IS NOT NULL AND template_key = notification_type
      AND template_version IS NOT NULL AND payload IS NOT NULL AND idempotency_key IS NOT NULL
      AND (
        (notification_type = 'member_welcome' AND template_version = 2
          AND registration_id IS NULL AND event_id IS NULL AND pass_id IS NULL)
        OR (
          notification_type IN ('registration_confirmed','registration_waitlisted','registration_cancelled','event_pass_available')
          AND registration_id IS NOT NULL AND event_id IS NOT NULL
          AND (notification_type <> 'event_pass_available' OR pass_id IS NOT NULL)
        )
      )
    )
  );

CREATE FUNCTION uss.snapshot_notification_presentation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE copy jsonb; footer jsonb;
BEGIN
  IF NEW.schema_version <> 1 THEN RETURN NEW; END IF;
  SELECT t.editable_copy INTO copy
    FROM uss.notification_templates t
    WHERE t.key = NEW.notification_type AND t.status = 'active';
  SELECT jsonb_strip_nulls(jsonb_build_object('instagram',r.content->>'instagram',
      'strava',r.content->>'strava','contactEmail',r.content->>'contactEmail'))
    INTO footer
    FROM uss.site_content c
    JOIN uss.site_content_revisions r ON r.id = c.published_revision_id AND r.site_content_id = c.id
    WHERE c.key = 'footer.global' AND c.schema_version = 1 AND c.status = 'published'
      AND r.status = 'published' AND r.created_at <= statement_timestamp();
  NEW.template_version := 2;
  NEW.payload := NEW.payload || jsonb_build_object('presentation',
    jsonb_build_object('copy',COALESCE(copy,'{}'::jsonb),'footer',COALESCE(footer,'{}'::jsonb)));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uss.snapshot_notification_presentation() FROM PUBLIC;
CREATE TRIGGER notification_presentation_snapshot BEFORE INSERT ON uss.notification_deliveries
  FOR EACH ROW EXECUTE FUNCTION uss.snapshot_notification_presentation();

CREATE FUNCTION uss.capture_member_welcome() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
BEGIN
  INSERT INTO uss.notification_deliveries (
    notification_type, account_id, recipient, idempotency_key,
    schema_version, template_key, template_version, payload, next_attempt_at
  ) VALUES (
    'member_welcome', NEW.id, NEW.email::text, 'app/member/' || NEW.id::text || '/welcome',
    1, 'member_welcome', 2,
    jsonb_build_object('displayName', left(NEW.display_name,160), 'memberId', uss.format_member_number(NEW.member_number)),
    clock_timestamp()
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uss.capture_member_welcome() FROM PUBLIC;
CREATE TRIGGER account_welcome_intent AFTER UPDATE OF status ON uss.accounts
  FOR EACH ROW WHEN (OLD.status = 'pending_verification' AND NEW.status = 'active' AND NEW.email_verified_at IS NOT NULL)
  EXECUTE FUNCTION uss.capture_member_welcome();

-- D2.9: only settings.manage (Super Admin: active, verified, super_admin role) publishes
-- plain-text hero copy. T1 verification is not publishable. Every rule in
-- lib/notifications/email-copy.ts is enforced again here so a direct call cannot bypass it:
-- known fields only, length limits, no markup/control characters, nothing a mail client
-- could turn into a link, and only the placeholders allowed for that template.
-- The version check rejects stale editors; each publish is audited.
CREATE FUNCTION uss.publish_email_copy(p_actor uuid, p_key text, p_version integer, p_copy jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE template_id uuid; next_version integer; allowed_variable text;
BEGIN
  PERFORM id FROM uss.accounts WHERE id = p_actor FOR SHARE;
  PERFORM ar.account_id FROM uss.account_roles ar JOIN uss.roles r ON r.id = ar.role_id
    WHERE ar.account_id = p_actor FOR SHARE OF ar,r;
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM uss.accounts a
    JOIN uss.account_roles ar ON ar.account_id = a.id
    JOIN uss.roles r ON r.id = ar.role_id
    WHERE a.id = p_actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code = 'super_admin'
  ) THEN RETURN 'SETTINGS_FORBIDDEN'; END IF;
  IF p_key IS NULL OR p_key NOT IN ('member_welcome','registration_confirmed','registration_waitlisted','registration_cancelled')
    OR p_version IS NULL OR p_version < 0 OR p_copy IS NULL OR jsonb_typeof(p_copy) IS DISTINCT FROM 'object'
    THEN RETURN 'SETTINGS_INVALID'; END IF;
  allowed_variable := CASE WHEN p_key = 'member_welcome' THEN '\{firstName\}' ELSE '\{eventTitle\}' END;
  IF EXISTS (
      SELECT 1 FROM jsonb_each(p_copy) AS field(key, value)
      WHERE field.key NOT IN ('headline','introduction','story','ctaLabel')
        OR jsonb_typeof(field.value) <> 'string'
        OR length(btrim(field.value #>> '{}')) > CASE field.key
          WHEN 'headline' THEN 70 WHEN 'ctaLabel' THEN 45 ELSE 280 END
        OR (field.value #>> '{}') ~ '[<>@[:cntrl:]]'
        OR (field.value #>> '{}') ~* '([a-z][a-z0-9+.-]*://|\m(javascript|data|vbscript|mailto|file|tel|sms):|www\.|\m[a-z0-9][a-z0-9-]+\.[a-z]{2,24}\M)'
        OR regexp_replace(field.value #>> '{}', allowed_variable, '', 'g') ~ '[{}]'
    ) THEN RETURN 'SETTINGS_INVALID'; END IF;
  IF p_version = 0 THEN
    INSERT INTO uss.notification_templates (key,notification_type,subject_template,body_template,updated_by,editable_copy)
      VALUES (p_key,p_key,'code-owned','code-owned',p_actor,p_copy)
      ON CONFLICT (key) DO NOTHING RETURNING id,version INTO template_id,next_version;
  ELSE
    UPDATE uss.notification_templates SET editable_copy = p_copy, version = version + 1,
      updated_at = clock_timestamp(), updated_by = p_actor
      WHERE key = p_key AND status = 'active' AND version = p_version
      RETURNING id,version INTO template_id,next_version;
  END IF;
  IF template_id IS NULL THEN RETURN 'SETTINGS_CONFLICT'; END IF;
  INSERT INTO uss.audit_logs (actor_account_id,action,entity_type,entity_id,change_summary)
    VALUES (p_actor,'email_template.published','email_template',template_id,
      jsonb_build_object('template',p_key,'version',next_version,
        'changedFields',COALESCE((SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(p_copy) k),'[]'::jsonb)));
  RETURN 'SETTINGS_PUBLISHED';
END;
$$;
REVOKE ALL ON FUNCTION uss.publish_email_copy(uuid,text,integer,jsonb) FROM PUBLIC;

-- Welcome uses the same locked, idempotent job claim without event eligibility.
CREATE OR REPLACE FUNCTION uss.claim_notification_for_job(p_id uuid,p_hash text,p_provider text,p_lease_seconds integer,p_max_attempts integer)
RETURNS TABLE(code text,record jsonb) LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
DECLARE d uss.notification_deliveries%ROWTYPE; a uss.accounts%ROWTYPE; r uss.event_registrations%ROWTYPE; e uss.events%ROWTYPE; p uss.event_passes%ROWTYPE;
BEGIN
 IF p_hash IS NULL OR p_provider IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_provider !~ '^[a-z0-9_-]{1,40}$'
 OR p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 60 AND 3600 OR p_max_attempts IS NULL OR p_max_attempts NOT BETWEEN 1 AND 3 THEN
  RAISE EXCEPTION 'Invalid notification job claim' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM uss.notification_deliveries WHERE id=p_id AND schema_version=1;
 IF NOT FOUND THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_FOUND',NULL::jsonb; RETURN; END IF;
 -- Same lock order as the managed claim: account, event, registration, pass, then the delivery row.
 SELECT * INTO a FROM uss.accounts WHERE id=d.account_id FOR SHARE;
 SELECT * INTO e FROM uss.events WHERE id=d.event_id FOR SHARE;
 SELECT * INTO r FROM uss.event_registrations WHERE id=d.registration_id AND event_id=d.event_id AND account_id=d.account_id FOR SHARE;
 IF d.pass_id IS NOT NULL THEN SELECT * INTO p FROM uss.event_passes WHERE id=d.pass_id AND registration_id=r.id AND event_id=e.id FOR SHARE; END IF;
 SELECT * INTO d FROM uss.notification_deliveries WHERE id=p_id FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN QUERY SELECT 'NOTIFICATION_LOCKED',NULL::jsonb; RETURN; END IF;
 IF d.status='sent' THEN RETURN QUERY SELECT 'NOTIFICATION_ALREADY_SENT',NULL::jsonb; RETURN; END IF;
 IF d.cancelled_at IS NOT NULL THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN; END IF;
 IF a.id IS NULL OR a.status<>'active' OR a.email_verified_at IS NULL OR a.email::text<>d.recipient
 OR (d.notification_type<>'member_welcome' AND (r.id IS NULL
 OR r.status<>d.payload->>'registrationStatus' OR e.status IN ('draft','archived') OR e.visibility='private'
 OR (e.status='cancelled' AND d.notification_type<>'registration_cancelled')
 OR (d.notification_type='event_pass_available' AND (p.id IS NULL OR p.status<>'active' OR p.format_version<>1 OR e.status NOT IN ('published','registration_open','registration_closed') OR e.eligibility_config<>'{}'::jsonb OR (e.ends_at IS NOT NULL AND e.ends_at<=clock_timestamp()) OR (p.expires_at IS NOT NULL AND p.expires_at<=clock_timestamp()))))) THEN
  UPDATE uss.notification_deliveries SET cancelled_at=clock_timestamp(),retryable=false,next_attempt_at=NULL,last_error_code='NOTIFICATION_SUPERSEDED' WHERE id=p_id;
  RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN;
 END IF;
 IF d.status='sending' AND d.claimed_at>clock_timestamp()-make_interval(secs=>p_lease_seconds) THEN RETURN QUERY SELECT 'NOTIFICATION_LOCKED',NULL::jsonb; RETURN; END IF;
 IF d.status='failed' AND NOT d.retryable THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN; END IF;
 IF d.status<>'sending' AND d.next_attempt_at>clock_timestamp() THEN RETURN QUERY SELECT 'NOTIFICATION_RATE_LIMITED',NULL::jsonb; RETURN; END IF;
 -- Attempt cap and provider idempotency window (Resend keeps keys 24h; 20h leaves margin). Terminal state stays visible as failed.
 IF d.attempt_count>=p_max_attempts OR (d.first_attempt_at IS NOT NULL AND d.first_attempt_at<clock_timestamp()-interval '20 hours') THEN
  UPDATE uss.notification_deliveries SET status='failed',retryable=false,next_attempt_at=NULL,failed_at=COALESCE(failed_at,clock_timestamp()),
   last_error_code=CASE WHEN d.status='sending' THEN 'EMAIL_DELIVERY_UNCERTAIN' ELSE COALESCE(d.last_error_code,'NOTIFICATION_RETRY_EXHAUSTED') END WHERE id=p_id;
  RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN;
 END IF;
 -- A retry must replay the exact first envelope; a changed one would defeat provider idempotency.
 IF d.envelope_hash IS NOT NULL AND (d.envelope_hash<>p_hash OR d.provider<>p_provider) THEN
  UPDATE uss.notification_deliveries SET status='failed',retryable=false,next_attempt_at=NULL,failed_at=clock_timestamp(),last_error_code='NOTIFICATION_ENVELOPE_CHANGED' WHERE id=p_id;
  RETURN QUERY SELECT 'NOTIFICATION_CONFLICT',NULL::jsonb; RETURN;
 END IF;
 UPDATE uss.notification_deliveries SET status='sending',provider=p_provider,envelope_hash=p_hash,claimed_at=clock_timestamp(),first_attempt_at=COALESCE(first_attempt_at,clock_timestamp()),claim_id=gen_random_uuid(),
  attempt_count=attempt_count+1,retryable=false,next_attempt_at=NULL WHERE id=p_id RETURNING * INTO d;
 IF d.attempt_count>1 THEN INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary) VALUES(NULL,'notification.retry_requested','notification',d.id,jsonb_build_object('attemptCount',d.attempt_count,'initiator','system')); END IF;
 RETURN QUERY SELECT 'OK',to_jsonb(d);
END;$$;

-- Event operators retain authority only over event announcements.
CREATE OR REPLACE FUNCTION uss.claim_application_notification(p_actor uuid,p_id uuid,p_hash text,p_provider text,p_version integer)
RETURNS TABLE(code text,record jsonb) LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
DECLARE d uss.notification_deliveries%ROWTYPE; a uss.accounts%ROWTYPE; r uss.event_registrations%ROWTYPE; e uss.events%ROWTYPE; p uss.event_passes%ROWTYPE;
BEGIN
 IF p_hash IS NULL OR p_provider IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_provider !~ '^[a-z0-9_-]{1,40}$' THEN RAISE EXCEPTION 'Invalid notification claim' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM uss.notification_deliveries WHERE id=p_id AND schema_version=1 AND registration_id IS NOT NULL;
 IF NOT FOUND THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_FOUND',NULL::jsonb; RETURN; END IF;
 PERFORM id FROM uss.accounts WHERE id IN (p_actor,d.account_id) ORDER BY id FOR SHARE;
 PERFORM ar.account_id FROM uss.account_roles ar JOIN uss.roles role ON role.id=ar.role_id WHERE ar.account_id=p_actor FOR SHARE OF ar,role;
 IF NOT EXISTS(SELECT 1 FROM uss.accounts WHERE id=p_actor AND status='active' AND email_verified_at IS NOT NULL)
 OR NOT EXISTS(SELECT 1 FROM uss.account_roles ar JOIN uss.roles role ON role.id=ar.role_id WHERE ar.account_id=p_actor AND role.code IN ('admin','super_admin')) THEN
  RETURN QUERY SELECT 'NOTIFICATION_FORBIDDEN',NULL::jsonb; RETURN; END IF;
 SELECT * INTO a FROM uss.accounts WHERE id=d.account_id FOR SHARE;
 SELECT * INTO e FROM uss.events WHERE id=d.event_id FOR SHARE;
 SELECT * INTO r FROM uss.event_registrations WHERE id=d.registration_id AND event_id=d.event_id AND account_id=d.account_id FOR SHARE;
 IF d.pass_id IS NOT NULL THEN SELECT * INTO p FROM uss.event_passes WHERE id=d.pass_id AND registration_id=r.id AND event_id=e.id FOR SHARE; END IF;
 SELECT * INTO d FROM uss.notification_deliveries WHERE id=p_id FOR UPDATE;
 IF d.status='sent' THEN RETURN QUERY SELECT 'NOTIFICATION_ALREADY_SENT',NULL::jsonb; RETURN; END IF;
 IF p_version IS NULL OR d.version<>p_version THEN RETURN QUERY SELECT 'NOTIFICATION_CONFLICT',NULL::jsonb; RETURN; END IF;
 IF d.cancelled_at IS NOT NULL THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN; END IF;
 IF a.status<>'active' OR a.email_verified_at IS NULL OR a.email::text<>d.recipient OR r.id IS NULL
 OR r.status<>d.payload->>'registrationStatus' OR e.status IN ('draft','archived') OR e.visibility='private'
 OR (e.status='cancelled' AND d.notification_type<>'registration_cancelled')
 OR (d.notification_type='event_pass_available' AND (p.id IS NULL OR p.status<>'active' OR p.format_version<>1 OR e.status NOT IN ('published','registration_open','registration_closed') OR e.eligibility_config<>'{}'::jsonb OR (e.ends_at IS NOT NULL AND e.ends_at<=clock_timestamp()) OR (p.expires_at IS NOT NULL AND p.expires_at<=clock_timestamp()))) THEN
  UPDATE uss.notification_deliveries SET cancelled_at=clock_timestamp(),retryable=false,next_attempt_at=NULL,last_error_code='NOTIFICATION_SUPERSEDED' WHERE id=p_id;
  RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN;
 END IF;
 IF d.attempt_count>=3 OR (d.first_attempt_at IS NOT NULL AND d.first_attempt_at<clock_timestamp()-interval '20 hours') THEN
  RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN; END IF;
 IF d.status='sending' AND d.claimed_at>clock_timestamp()-interval '5 minutes' THEN RETURN QUERY SELECT 'NOTIFICATION_CONFLICT',NULL::jsonb; RETURN; END IF;
 IF d.status='failed' AND NOT d.retryable THEN RETURN QUERY SELECT 'NOTIFICATION_NOT_RETRYABLE',NULL::jsonb; RETURN; END IF;
 IF d.next_attempt_at>clock_timestamp() THEN RETURN QUERY SELECT 'NOTIFICATION_RATE_LIMITED',NULL::jsonb; RETURN; END IF;
 IF d.envelope_hash IS NOT NULL AND (d.envelope_hash<>p_hash OR d.provider<>p_provider) THEN RETURN QUERY SELECT 'NOTIFICATION_CONFLICT',NULL::jsonb; RETURN; END IF;
 UPDATE uss.notification_deliveries SET status='sending',provider=p_provider,envelope_hash=p_hash,claimed_at=clock_timestamp(),first_attempt_at=COALESCE(first_attempt_at,clock_timestamp()),claim_id=gen_random_uuid(),
  attempt_count=attempt_count+1,retryable=false,next_attempt_at=NULL WHERE id=p_id RETURNING * INTO d;
 IF d.attempt_count>1 THEN INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary) VALUES(p_actor,'notification.retry_requested','notification',d.id,jsonb_build_object('attemptCount',d.attempt_count)); END IF;
 RETURN QUERY SELECT 'OK',to_jsonb(d);
END;$$;
