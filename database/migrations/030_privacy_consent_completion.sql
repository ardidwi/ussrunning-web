-- System audit 2026-12 (AUDIT-01, P1): privacy acknowledgment is part of a complete member profile.
-- /join records it (lib/auth/cutover-account.ts), but an account provisioned through any other sign-up path
-- (the Neon Auth pass-through exposes the provider's full API) previously became "complete" with
-- privacy_consent_at NULL and so received a Member Card, RSVP, Event Pass and avatar processing.
--
-- uss.member_privacy_acknowledged is the owner-level predicate used by the avatar upload decision
-- (lib/member/identity-repository.ts) so photo processing waits for the acknowledgment; it is also the 030
-- schema marker (lib/system-health/checks/platform.ts).
-- Signature, volatility (STABLE) and search_path of uss.member_profile_missing are unchanged; every caller
-- (021 issue_event_pass_for_job, registration/pass repositories, profile reads) only tests cardinality or
-- lists the names, so adding 'privacyConsent' is additive.

CREATE FUNCTION uss.member_privacy_acknowledged(target uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,uss AS $$
  SELECT EXISTS (SELECT 1 FROM uss.member_profiles p WHERE p.account_id=target AND p.privacy_consent_at IS NOT NULL);
$$;

CREATE OR REPLACE FUNCTION uss.member_profile_missing(target uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,uss AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN coalesce(length(btrim(p.full_name)),0)<2 THEN 'fullName' END,
    CASE WHEN p.phone IS NULL OR p.phone !~ '^[+]?[0-9]{7,15}$' THEN 'phone' END,
    CASE WHEN coalesce(length(btrim(p.emergency_contact_name)),0)<2
      OR p.emergency_contact_phone IS NULL OR p.emergency_contact_phone !~ '^[+]?[0-9]{7,15}$'
      THEN 'emergencyContact' END,
    CASE WHEN p.avatar_status IS DISTINCT FROM 'approved' OR NOT EXISTS (
      SELECT 1 FROM uss.media_assets m WHERE m.id=p.avatar_media_id
      AND m.uploaded_by=target AND m.purpose='member_avatar' AND m.status='active'
    ) THEN 'avatar' END,
    CASE WHEN p.privacy_consent_at IS NULL THEN 'privacyConsent' END
  ],NULL) FROM (SELECT target AS id) requested LEFT JOIN uss.member_profiles p ON p.account_id=requested.id;
$$;
