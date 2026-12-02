-- 029 Hardening (D5.1 / D5.3). Additive; never run against a remote database from a lane.
-- 1. Durable, serverless-safe request rate limiting. Counters live in PostgreSQL so every function
--    instance shares one authority; no process-local counter is ever trusted. Subjects are keyed
--    HMAC/SHA-256 hex digests computed by the server (hashed client network key, hashed email or
--    account id) - raw IP addresses, emails and tokens are never stored here.
--    The runtime role receives EXECUTE on uss.consume_rate_limit only (database/runtime-grants.sql);
--    it cannot read, reset or delete counters directly. Existing quotas are untouched: the 009
--    verification cooldown/per-account quota and the audit-derived 30/minute member lookup quota and
--    media/avatar upload quotas keep their own semantics and are not double counted here.
CREATE TABLE uss.rate_limit_counters (
  scope text NOT NULL CHECK (scope ~ '^[a-z][a-z0-9_.-]{0,63}$'),
  subject_hash text NOT NULL CHECK (subject_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits BETWEEN 1 AND 1000000),
  expires_at timestamptz NOT NULL CHECK (expires_at > window_start),
  PRIMARY KEY (scope, subject_hash, window_start)
);
-- Bounded opportunistic cleanup scans expired rows only.
CREATE INDEX rate_limit_counters_expiry_idx ON uss.rate_limit_counters(expires_at);
REVOKE ALL ON uss.rate_limit_counters FROM PUBLIC;

-- Sliding-window approximation over two fixed windows: estimate = previous_hits * remaining_fraction
-- + current_hits. The upsert takes the counter row lock, so concurrent callers for one subject are
-- serialized and every attempt is counted exactly once (denied attempts are counted too, so a
-- client that keeps hammering stays limited). SECURITY DEFINER with a pinned search_path: the
-- runtime role needs no table privilege.
CREATE FUNCTION uss.consume_rate_limit(p_scope text, p_subject_hash text, p_limit integer, p_window_seconds integer)
RETURNS TABLE(allowed boolean, hits integer, retry_after_seconds integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE
  v_now timestamptz; v_epoch bigint; v_start timestamptz; v_current integer; v_previous integer;
  v_elapsed numeric; v_estimate numeric;
BEGIN
  IF p_scope IS NULL OR p_scope !~ '^[a-z][a-z0-9_.-]{0,63}$'
    OR p_subject_hash IS NULL OR p_subject_hash !~ '^[0-9a-f]{64}$'
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100000
    OR p_window_seconds IS NULL OR p_window_seconds NOT BETWEEN 1 AND 86400 THEN
    RAISE EXCEPTION 'Invalid rate limit policy' USING ERRCODE='22023';
  END IF;
  v_now := clock_timestamp();
  v_epoch := floor(extract(epoch FROM v_now))::bigint;
  v_start := to_timestamp((v_epoch / p_window_seconds) * p_window_seconds);
  INSERT INTO uss.rate_limit_counters AS c(scope,subject_hash,window_start,hits,expires_at)
    VALUES(p_scope,p_subject_hash,v_start,1,v_start+make_interval(secs=>2*p_window_seconds))
    ON CONFLICT(scope,subject_hash,window_start) DO UPDATE SET hits=LEAST(c.hits+1,1000000)
    RETURNING c.hits INTO v_current;
  SELECT c.hits INTO v_previous FROM uss.rate_limit_counters c
    WHERE c.scope=p_scope AND c.subject_hash=p_subject_hash AND c.window_start=v_start-make_interval(secs=>p_window_seconds);
  v_elapsed := extract(epoch FROM v_now-v_start);
  v_estimate := COALESCE(v_previous,0) * GREATEST(0, 1 - v_elapsed/p_window_seconds) + v_current;
  -- Opportunistic, bounded cleanup; SKIP LOCKED never waits on another caller.
  DELETE FROM uss.rate_limit_counters c USING (
    SELECT e.scope,e.subject_hash,e.window_start FROM uss.rate_limit_counters e
    WHERE e.expires_at<v_now ORDER BY e.expires_at LIMIT 20 FOR UPDATE SKIP LOCKED
  ) old WHERE c.scope=old.scope AND c.subject_hash=old.subject_hash AND c.window_start=old.window_start;
  IF v_estimate <= p_limit THEN
    RETURN QUERY SELECT true, v_current, 0;
  ELSE
    RETURN QUERY SELECT false, v_current,
      GREATEST(1, ceil(extract(epoch FROM v_start+make_interval(secs=>p_window_seconds)-v_now)))::integer;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION uss.consume_rate_limit(text,text,integer,integer) FROM PUBLIC;

-- 2. Measured list-query indexes (D5.5). Evidence: scripts/performance/query-plans.mjs on a synthetic
--    PGlite dataset (docs/PERFORMANCE-BUDGET.md). Both list pages had no index matching their keyset
--    order, so every page read and sorted the whole table.
-- Notification operations list: WHERE schema_version=1 ORDER BY queued_at DESC, id (keyset cursor).
CREATE INDEX notification_v1_list_idx ON uss.notification_deliveries(queued_at DESC, id) WHERE schema_version = 1;
-- Managed stories page without a status filter: ORDER BY created_at DESC, id DESC (keyset cursor).
-- stories_managed_page_idx leads with status, so it only serves status-filtered pages.
CREATE INDEX stories_managed_recent_idx ON uss.stories(created_at DESC, id DESC);
