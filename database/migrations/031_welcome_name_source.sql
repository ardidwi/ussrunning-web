-- Welcome greeting name source (docs/investigations/welcome-email-name.md, owner-approved 2026-12-08).
-- 028's capture_member_welcome saved the account display_name (the provider name copied at first sign-in)
-- in the welcome payload, so a provider name such as "USS ..." became the greeting.
-- From now on the name saved with a NEW welcome is chosen in this order:
--   1. the member's profile full name, trimmed, when it is not blank;
--   2. the account display name, trimmed, when it is not blank;
--   3. nothing (NULL): the renderer then sends the neutral subject and greeting.
-- Unchanged: trigger, idempotency key (one welcome per account), payload keys (displayName, memberId),
-- the 160-character limit and SECURITY DEFINER search_path. Deliveries queued before this migration are
-- not rewritten: a retry must send the identical message (028 retry fingerprint).
-- uss.welcome_display_name is the 031 schema marker (lib/system-health/checks/platform.ts).

CREATE FUNCTION uss.welcome_display_name(target uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, uss AS $$
  SELECT left(COALESCE(
    (SELECT NULLIF(btrim(p.full_name), '') FROM uss.member_profiles p WHERE p.account_id = target),
    (SELECT NULLIF(btrim(a.display_name), '') FROM uss.accounts a WHERE a.id = target)
  ), 160)
$$;
REVOKE ALL ON FUNCTION uss.welcome_display_name(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION uss.capture_member_welcome() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
BEGIN
  INSERT INTO uss.notification_deliveries (
    notification_type, account_id, recipient, idempotency_key,
    schema_version, template_key, template_version, payload, next_attempt_at
  ) VALUES (
    'member_welcome', NEW.id, NEW.email::text, 'app/member/' || NEW.id::text || '/welcome',
    1, 'member_welcome', 2,
    jsonb_build_object('displayName', uss.welcome_display_name(NEW.id), 'memberId', uss.format_member_number(NEW.member_number)),
    clock_timestamp()
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uss.capture_member_welcome() FROM PUBLIC;
