-- 037: member sessions. Owner decisions 2026-12-11. Additive only: no existing row or object changes.
-- Sessions live in managed Neon Auth; the app cannot revoke another account's provider session there.
-- Instead each account gets a "sessions valid after" time; the app refuses any session that started
-- before it. Kept in its own table so the accounts row (and its edit version) is never touched.

-- 1. Session cutoff per account.
CREATE TABLE uss.account_session_epochs (
  account_id uuid PRIMARY KEY REFERENCES uss.accounts(id) ON DELETE CASCADE,
  valid_after timestamptz NOT NULL,
  reason text NOT NULL CHECK (reason IN ('sign_out_all','status_change')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON uss.account_session_epochs FROM PUBLIC;

-- 2. Leaving 'active' (suspend, deactivate, erasure; any path) ends every existing session, and so does
--    a reactivation from suspended/deactivated, so old sessions are never revived. The first activation
--    (pending_verification -> active, email verified) keeps the member's current session.
CREATE FUNCTION uss.expire_sessions_on_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status <> 'pending_verification' THEN
    INSERT INTO uss.account_session_epochs(account_id, valid_after, reason, updated_at)
      VALUES (NEW.id, clock_timestamp(), 'status_change', clock_timestamp())
      ON CONFLICT (account_id) DO UPDATE SET valid_after = EXCLUDED.valid_after, reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION uss.expire_sessions_on_status() FROM PUBLIC;
CREATE TRIGGER account_session_expiry AFTER UPDATE OF status ON uss.accounts
  FOR EACH ROW EXECUTE FUNCTION uss.expire_sessions_on_status();

-- 3. "Sign out all devices" for the signed-in account. Audited with the account id only.
CREATE FUNCTION uss.revoke_account_sessions(actor uuid)
RETURNS TABLE(code text, valid_after timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE at timestamptz := clock_timestamp();
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM uss.accounts a WHERE a.id = actor AND a.status = 'active') THEN
    RETURN QUERY SELECT 'SESSION_ACCOUNT_UNAVAILABLE'::text, NULL::timestamptz; RETURN;
  END IF;
  INSERT INTO uss.account_session_epochs(account_id, valid_after, reason, updated_at)
    VALUES (actor, at, 'sign_out_all', at)
    ON CONFLICT (account_id) DO UPDATE SET valid_after = EXCLUDED.valid_after, reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'session.revoked_all', 'account', actor, jsonb_build_object('validAfter', at));
  RETURN QUERY SELECT 'OK'::text, at;
END $$;
REVOKE ALL ON FUNCTION uss.revoke_account_sessions(uuid) FROM PUBLIC;

-- 4. Admin idle timeout: 2 hours without CMS activity ends the admin session. One row per account and
--    session start time; the session token is never stored. Touched at most every 5 minutes.
CREATE TABLE uss.admin_session_activity (
  account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE CASCADE,
  session_started_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, session_started_at)
);
REVOKE ALL ON uss.admin_session_activity FROM PUBLIC;

-- Returns OK (activity recorded or still fresh), IDLE (over 2 hours since the last CMS activity) or
-- SESSION_INVALID (bad input). IDLE rows are kept so every later request in that session stays IDLE.
CREATE FUNCTION uss.touch_admin_session(actor uuid, started timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE now_at timestamptz := clock_timestamp(); seen timestamptz;
BEGIN
  IF actor IS NULL OR started IS NULL OR started > now_at + interval '1 minute' THEN RETURN 'SESSION_INVALID'; END IF;
  SELECT s.last_seen_at INTO seen FROM uss.admin_session_activity s
    WHERE s.account_id = actor AND s.session_started_at = started FOR UPDATE;
  IF NOT FOUND THEN
    DELETE FROM uss.admin_session_activity s WHERE s.account_id = actor AND s.last_seen_at < now_at - interval '1 day';
    INSERT INTO uss.admin_session_activity(account_id, session_started_at, last_seen_at) VALUES (actor, started, now_at)
      ON CONFLICT DO NOTHING;
    RETURN 'OK';
  END IF;
  IF seen < now_at - interval '2 hours' THEN RETURN 'IDLE'; END IF;
  IF seen < now_at - interval '5 minutes' THEN
    UPDATE uss.admin_session_activity s SET last_seen_at = now_at WHERE s.account_id = actor AND s.session_started_at = started;
  END IF;
  RETURN 'OK';
END $$;
REVOKE ALL ON FUNCTION uss.touch_admin_session(uuid, timestamptz) FROM PUBLIC;
