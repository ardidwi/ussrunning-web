-- 033: per-event walk-in policy (owner decision 2026-12-09).
-- "Allow walk-ins" defaults OFF. When an admin turns it on for a run, staff at check-in may add a verified member
-- with a complete profile and no registration as a confirmed walk-in (source 'walk_in'), only while check-in is
-- open and a place is free. No existing row changes: every event starts with walk-ins off.
ALTER TABLE uss.events ADD COLUMN allow_walk_ins boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN uss.events.allow_walk_ins IS 'Staff may add confirmed walk-ins at check-in (capacity still enforced). Default off.';

-- Walk-ins send no email: the registration and its internal pass are created at the check-in table, so the
-- "you're confirmed" and "you're set for check-in" messages would only arrive after the member is already in.
-- Same function as 017 with two source='walk_in' early returns; every other row behaves exactly as before.
CREATE OR REPLACE FUNCTION uss.capture_application_notification() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
DECLARE r uss.event_registrations%ROWTYPE; e uss.events%ROWTYPE; a uss.accounts%ROWTYPE;
 v_type text; v_pass uuid; v_key text;
BEGIN
 IF TG_TABLE_NAME='event_registrations' THEN
  IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
  r:=NEW;
  -- 033: a walk-in is added by staff with the member present; no registration email.
  IF r.source='walk_in' THEN RETURN NEW; END IF;
  IF r.status NOT IN ('confirmed','waitlisted','cancelled') THEN RETURN NEW; END IF;
  v_type:='registration_'||r.status;
  v_key:='app/registration/'||r.id::text||'/'||r.status||'/'||extract(epoch FROM r.updated_at)::text;
  -- Superseded pending intents are retained, never sent as if still current.
  UPDATE uss.notification_deliveries SET cancelled_at=clock_timestamp(),retryable=false,next_attempt_at=NULL,last_error_code='NOTIFICATION_SUPERSEDED'
   WHERE schema_version=1 AND registration_id=r.id AND cancelled_at IS NULL AND status IN ('queued','failed');
 ELSE
  IF NEW.format_version<>1 OR NEW.status<>'active' THEN RETURN NEW; END IF;
  SELECT * INTO r FROM uss.event_registrations WHERE id=NEW.registration_id AND event_id=NEW.event_id;
  IF NOT FOUND OR r.status<>'confirmed' OR r.cancelled_at IS NOT NULL OR r.source='walk_in' THEN RETURN NEW; END IF;
  v_type:='event_pass_available'; v_pass:=NEW.id; v_key:='app/pass/'||NEW.id::text||'/available/v1';
 END IF;
 SELECT * INTO a FROM uss.accounts WHERE id=r.account_id;
 SELECT * INTO e FROM uss.events WHERE id=r.event_id;
 IF a.status<>'active' OR a.email_verified_at IS NULL THEN RETURN NEW; END IF;
 INSERT INTO uss.notification_deliveries(notification_type,account_id,event_id,registration_id,pass_id,recipient,idempotency_key,
  schema_version,template_key,template_version,payload,next_attempt_at)
 VALUES(v_type,a.id,r.event_id,r.id,v_pass,a.email::text,v_key,1,v_type,1,
  jsonb_build_object('eventName',e.title,'eventSlug',CASE WHEN e.visibility='public' THEN e.slug ELSE NULL END,'displayName',COALESCE((SELECT full_name FROM uss.member_profiles WHERE account_id=a.id),a.display_name),'venue',NULLIF(concat_ws(', ',e.venue_name,e.location_text),''),'instructions',e.meeting_point_instructions,'startsAt',to_char(e.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'timezone',e.timezone,'registrationId',r.id,'registrationStatus',r.status),clock_timestamp())
 ON CONFLICT(idempotency_key) DO NOTHING;
 RETURN NEW;
END;$$;

