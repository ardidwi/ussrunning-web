-- 034 Photo-rejected email (owner-approved 2026-12-11). Additive; no backfill here (the owner approves any send).
-- 1. notification_v1_shape accepts 'member_photo_rejected': account-scoped like member_welcome (no event,
--    registration or pass), branded template_version 2.
-- 2. One intent per rejection, captured in the same transaction as the review that rejects the photo:
--    status moves to 'rejected' (from anything else) or a different photo is rejected. A reason correction on the
--    same rejected photo changes neither, so it queues nothing. Idempotency key app/member/<id>/photo-rejected/<asset>.
-- 3. The protected job claim treats it like the welcome (no event eligibility) and supersedes it when the member
--    has replaced the photo or it is no longer rejected at send time. Account state checks are unchanged
--    (active, verified, same recipient), so suspended/deactivated members are never emailed.
ALTER TABLE uss.notification_deliveries
  DROP CONSTRAINT notification_v1_shape,
  ADD CONSTRAINT notification_v1_shape CHECK (
    schema_version = 0 OR (
      channel = 'email' AND status IN ('queued','sending','sent','failed')
      AND account_id IS NOT NULL AND template_key IS NOT NULL AND template_key = notification_type
      AND template_version IS NOT NULL AND payload IS NOT NULL AND idempotency_key IS NOT NULL
      AND (
        (notification_type IN ('member_welcome','member_photo_rejected') AND template_version = 2
          AND registration_id IS NULL AND event_id IS NULL AND pass_id IS NULL)
        OR (
          notification_type IN ('registration_confirmed','registration_waitlisted','registration_cancelled','event_pass_available')
          AND registration_id IS NOT NULL AND event_id IS NOT NULL
          AND (notification_type <> 'event_pass_available' OR pass_id IS NOT NULL)
        )
      )
    )
  );

CREATE FUNCTION uss.capture_photo_rejected() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE a uss.accounts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM uss.accounts WHERE id = NEW.account_id;
  IF NOT FOUND OR NEW.avatar_media_id IS NULL THEN RETURN NEW; END IF;
  INSERT INTO uss.notification_deliveries (
    notification_type, account_id, recipient, idempotency_key,
    schema_version, template_key, template_version, payload, next_attempt_at
  ) VALUES (
    'member_photo_rejected', a.id, a.email::text,
    'app/member/' || a.id::text || '/photo-rejected/' || NEW.avatar_media_id::text,
    1, 'member_photo_rejected', 2,
    jsonb_build_object('displayName', uss.welcome_display_name(a.id),
      'reason', NULLIF(left(btrim(NEW.avatar_rejection_reason), 280), ''),
      'assetId', NEW.avatar_media_id::text),
    clock_timestamp()
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uss.capture_photo_rejected() FROM PUBLIC;
CREATE TRIGGER member_photo_rejected_intent AFTER UPDATE OF avatar_status, avatar_media_id ON uss.member_profiles
  FOR EACH ROW WHEN (NEW.avatar_status = 'rejected'
    AND (OLD.avatar_status IS DISTINCT FROM 'rejected' OR OLD.avatar_media_id IS DISTINCT FROM NEW.avatar_media_id))
  EXECUTE FUNCTION uss.capture_photo_rejected();

-- Same function as 028 with the photo-rejected rule; every other branch is unchanged.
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
 OR (d.notification_type='member_photo_rejected' AND NOT EXISTS(SELECT 1 FROM uss.member_profiles mp
   WHERE mp.account_id=d.account_id AND mp.avatar_status='rejected' AND mp.avatar_media_id::text=d.payload->>'assetId'))
 OR (d.notification_type NOT IN ('member_welcome','member_photo_rejected') AND (r.id IS NULL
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
