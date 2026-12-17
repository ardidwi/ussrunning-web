-- 041: USS HER appearance (owner master brief 17 Dec 2026, pp. 3-6 and 10). Presentation only: no change to rights,
-- race availability, auth, Control Room, public pages or any existing row. Additive: three defaulted profile columns
-- (metadata-only ALTER, no table rewrite) and one release switch that starts OFF.

-- 1. Own appearance preference, stored with the member's own profile so account erasure (040 deletes the
--    member_profiles row) removes it with no extra routine. 'automatic' = saved Female -> HER, everything else
--    Classic (resolved in the app, never inferred from name or photo). The cursor toggle is independent.
ALTER TABLE uss.member_profiles
  ADD COLUMN appearance_theme text NOT NULL DEFAULT 'automatic'
    CONSTRAINT member_profiles_appearance_theme_check CHECK (appearance_theme IN ('automatic','classic','her')),
  ADD COLUMN cursor_effects boolean NOT NULL DEFAULT true,
  ADD COLUMN appearance_notice_seen_at timestamptz;

COMMENT ON COLUMN uss.member_profiles.appearance_notice_seen_at IS
  'First view of the general Appearance notice, offered independently of stored gender and theme.';

-- 2. Release switch: one row, OFF by default; changed only through uss.set_appearance_feature (super admin, audited).
--    While OFF every member renders Classic and the Appearance control is hidden (staff preview only).
CREATE TABLE uss.appearance_feature_switches (
  feature text PRIMARY KEY CHECK (feature IN ('uss_her')),
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  changed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  changed_at timestamptz
);
INSERT INTO uss.appearance_feature_switches(feature) VALUES ('uss_her');
CREATE TRIGGER appearance_feature_switches_no_delete BEFORE DELETE ON uss.appearance_feature_switches
  FOR EACH ROW EXECUTE FUNCTION uss.reject_history_mutation();
CREATE TRIGGER appearance_feature_switches_no_truncate BEFORE TRUNCATE ON uss.appearance_feature_switches
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.appearance_feature_switches FROM PUBLIC;

CREATE FUNCTION uss.appearance_feature_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
  SELECT jsonb_object_agg(s.feature, jsonb_build_object('enabled', s.enabled, 'version', s.version, 'changedAt', s.changed_at))
  FROM uss.appearance_feature_switches s
$$;
REVOKE ALL ON FUNCTION uss.appearance_feature_state() FROM PUBLIC;

CREATE FUNCTION uss.set_appearance_feature(actor uuid, feature_key text, enable boolean, expected_version integer, reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE sw uss.appearance_feature_switches; at timestamptz := clock_timestamp();
BEGIN
  IF actor IS NULL OR feature_key IS NULL OR enable IS NULL OR expected_version IS NULL OR reason IS NULL
    OR length(btrim(reason)) < 5 OR length(reason) > 500 OR reason ~ '[<>[:cntrl:]]' THEN
    RETURN jsonb_build_object('code', 'APPEARANCE_SWITCH_INVALID');
  END IF;
  PERFORM a.id FROM uss.accounts a WHERE a.id = actor FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id = a.id JOIN uss.roles r ON r.id = ar.role_id
      WHERE a.id = actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code = 'super_admin') THEN
    RETURN jsonb_build_object('code', 'APPEARANCE_SWITCH_FORBIDDEN');
  END IF;
  SELECT * INTO sw FROM uss.appearance_feature_switches s WHERE s.feature = feature_key FOR UPDATE;
  IF sw.feature IS NULL THEN RETURN jsonb_build_object('code', 'APPEARANCE_SWITCH_INVALID'); END IF;
  IF sw.version <> expected_version THEN RETURN jsonb_build_object('code', 'APPEARANCE_SWITCH_CONFLICT', 'version', sw.version); END IF;
  UPDATE uss.appearance_feature_switches s SET enabled = enable, version = s.version + 1, changed_by = actor, changed_at = at
    WHERE s.feature = feature_key RETURNING * INTO sw;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'appearance.feature_changed', 'setting', NULL,
      jsonb_build_object('feature', sw.feature, 'enabled', sw.enabled, 'version', sw.version, 'reason', btrim(reason)));
  RETURN jsonb_build_object('code', 'OK', 'feature', sw.feature, 'enabled', sw.enabled, 'version', sw.version, 'changedAt', sw.changed_at);
END $$;
REVOKE ALL ON FUNCTION uss.set_appearance_feature(uuid,text,boolean,integer,text) FROM PUBLIC;
