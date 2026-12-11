-- Event Crew is a check-in role. Adding the reference role grants no account or event access.
INSERT INTO uss.roles(code,name,description)
VALUES ('event_crew','Event Crew','Check in participants for assigned runs');

CREATE TABLE uss.event_crew_assignments (
  event_id uuid NOT NULL REFERENCES uss.events(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  granted_by uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  granted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (event_id,account_id),
  CHECK (isfinite(expires_at) AND expires_at > granted_at),
  CHECK (revoked_at IS NULL OR revoked_at >= granted_at),
  CHECK (revoked_by IS NULL OR revoked_at IS NOT NULL)
);
CREATE INDEX event_crew_account_idx ON uss.event_crew_assignments(account_id,event_id);

-- Preserve existing pass links and legacy attendance. New crew writes identify the card or USS ID evidence.
ALTER TABLE uss.check_ins ADD COLUMN crew_credential text CHECK (
  crew_credential IS NULL OR (crew_credential IN ('member_card','uss_id') AND event_pass_id IS NULL AND checked_in_by IS NOT NULL)
);
CREATE TRIGGER checkin_crew_proof_guard BEFORE UPDATE ON uss.check_ins FOR EACH ROW
  EXECUTE FUNCTION uss.guard_event_relation_identity('crew_credential');
REVOKE ALL ON uss.event_crew_assignments FROM PUBLIC;

-- Authority belongs to the active, verified super admin in the session. Only this routine
-- changes assignments. An explicit expiry and version are required for grants.
CREATE FUNCTION uss.manage_event_crew_assignment(
  actor uuid, target uuid, run_id uuid, operation text, expected_version integer, expiry timestamptz, reason text
) RETURNS TABLE(code text, assignment_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE
  current_assignment uss.event_crew_assignments;
  current_time_value timestamptz;
  new_version integer;
BEGIN
  IF actor IS NULL OR target IS NULL OR actor=target OR run_id IS NULL
    OR operation IS NULL OR operation NOT IN ('grant','revoke')
    OR expected_version IS NULL OR expected_version<0 OR expected_version>=2147483647
    OR (operation='grant' AND (expiry IS NULL OR NOT isfinite(expiry)))
    OR (operation='revoke' AND expiry IS NOT NULL)
    OR reason IS NULL OR length(btrim(reason))<5 OR length(reason)>500 OR reason ~ '[<>[:cntrl:]]'
  THEN
    RETURN QUERY SELECT 'CREW_ASSIGNMENT_INVALID'::text,NULL::integer;
    RETURN;
  END IF;
  -- Account locks precede role checks and the event lock, as in registration and check-in.
  PERFORM a.id FROM uss.accounts a WHERE a.id IN(actor,target) ORDER BY a.id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id=a.id
    JOIN uss.roles r ON r.id=ar.role_id
    WHERE a.id=actor AND a.status='active' AND a.email_verified_at IS NOT NULL AND r.code='super_admin'
  ) THEN
    RETURN QUERY SELECT 'CREW_ASSIGNMENT_FORBIDDEN'::text,NULL::integer;
    RETURN;
  END IF;
  IF operation='grant' AND NOT EXISTS (
    SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id=a.id
    JOIN uss.roles r ON r.id=ar.role_id
    WHERE a.id=target AND a.status='active' AND a.email_verified_at IS NOT NULL AND r.code='event_crew'
  ) THEN
    RETURN QUERY SELECT 'CREW_TARGET_INELIGIBLE'::text,NULL::integer;
    RETURN;
  END IF;
  PERFORM e.id FROM uss.events e WHERE e.id=run_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'CREW_RUN_UNAVAILABLE'::text,NULL::integer;
    RETURN;
  END IF;
  SELECT a.* INTO current_assignment FROM uss.event_crew_assignments a
  WHERE a.event_id=run_id AND a.account_id=target FOR UPDATE;
  IF COALESCE(current_assignment.version,0)<>expected_version THEN
    RETURN QUERY SELECT 'CREW_ASSIGNMENT_CONFLICT'::text,NULL::integer;
    RETURN;
  END IF;
  current_time_value := clock_timestamp();
  IF operation='grant' THEN
    IF expiry<=current_time_value THEN
      RETURN QUERY SELECT 'CREW_ASSIGNMENT_INVALID'::text,NULL::integer;
      RETURN;
    END IF;
    IF current_assignment.version IS NOT NULL AND current_assignment.revoked_at IS NULL
      AND current_assignment.expires_at>current_time_value
    THEN
      RETURN QUERY SELECT 'CREW_ALREADY_ASSIGNED'::text,NULL::integer;
      RETURN;
    END IF;
    INSERT INTO uss.event_crew_assignments AS a(event_id,account_id,granted_by,granted_at,expires_at)
    VALUES(run_id,target,actor,current_time_value,expiry)
    ON CONFLICT(event_id,account_id) DO UPDATE SET
      granted_by=excluded.granted_by,granted_at=excluded.granted_at,expires_at=excluded.expires_at,
      revoked_by=NULL,revoked_at=NULL,version=a.version+1
    RETURNING a.version INTO new_version;
  ELSE
    IF current_assignment.version IS NULL OR current_assignment.revoked_at IS NOT NULL THEN
      RETURN QUERY SELECT 'CREW_NOT_ASSIGNED'::text,NULL::integer;
      RETURN;
    END IF;
    UPDATE uss.event_crew_assignments a
    SET revoked_by=actor,revoked_at=current_time_value,version=a.version+1
    WHERE a.event_id=run_id AND a.account_id=target RETURNING a.version INTO new_version;
  END IF;
  INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
  VALUES (actor, CASE WHEN operation='grant' THEN 'event_crew.assigned' ELSE 'event_crew.revoked' END,
    'event',run_id,jsonb_build_object('accountId',target,'reason',btrim(reason),'version',new_version,'expiresAt',expiry));
  RETURN QUERY SELECT 'OK'::text,new_version;
END;
$$;
REVOKE ALL ON FUNCTION uss.manage_event_crew_assignment(uuid,uuid,uuid,text,integer,timestamptz,text) FROM PUBLIC;

-- Removing the role closes any remaining assignments, including on erasure. Re-granting the
-- role cannot reactivate old assignments. Role administration retains its existing audit.
CREATE FUNCTION uss.revoke_event_crew_on_role_removal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM uss.roles r WHERE r.id=OLD.role_id AND r.code='event_crew') THEN
    UPDATE uss.event_crew_assignments a SET revoked_at=clock_timestamp(),version=a.version+1
    WHERE a.account_id=OLD.account_id AND a.revoked_at IS NULL;
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION uss.revoke_event_crew_on_role_removal() FROM PUBLIC;
CREATE TRIGGER revoke_event_crew_after_role_delete AFTER DELETE ON uss.account_roles
  FOR EACH ROW EXECUTE FUNCTION uss.revoke_event_crew_on_role_removal();

-- Extend the existing versioned role routine. Its caller, self-grant and last-super-admin
-- protections and audit contract are unchanged.
CREATE OR REPLACE FUNCTION uss.manage_role(
  actor uuid,
  target uuid,
  operation text,
  role_code text,
  expected_version integer,
  reason text
) RETURNS TABLE(code text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,uss AS $$
DECLARE
  actor_account uss.accounts;
  target_account uss.accounts;
  managed_role uss.roles;
  assigned boolean;
  usable_super_admins integer;
  next_version integer;
BEGIN
  IF actor IS NULL OR target IS NULL OR actor=target
    OR operation IS NULL OR operation NOT IN ('grant','revoke')
    OR role_code IS NULL OR role_code NOT IN ('admin','super_admin','event_crew')
    OR expected_version IS NULL OR expected_version<1
    OR reason IS NULL OR length(btrim(reason))<5 OR length(reason)>500
    OR reason ~ '[<>[:cntrl:]]' THEN
    RETURN QUERY SELECT CASE WHEN actor=target THEN 'ROLE_SELF_ACTION_FORBIDDEN' ELSE 'ROLE_INVALID_INPUT' END::text;
    RETURN;
  END IF;

  -- Global account ordering matches BE-17 and prevents opposing actor/target deadlocks.
  PERFORM id FROM uss.accounts WHERE id IN(actor,target) ORDER BY id FOR UPDATE;
  SELECT * INTO actor_account FROM uss.accounts WHERE id=actor;
  SELECT * INTO target_account FROM uss.accounts WHERE id=target;
  IF actor_account.id IS NULL OR actor_account.status<>'active' OR actor_account.email_verified_at IS NULL
    OR NOT EXISTS(
      SELECT 1 FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id
      WHERE ar.account_id=actor AND r.code='super_admin'
    ) THEN
    RETURN QUERY SELECT 'ROLE_FORBIDDEN'::text; RETURN;
  END IF;
  IF target_account.id IS NULL THEN RETURN QUERY SELECT 'ROLE_TARGET_NOT_FOUND'::text; RETURN; END IF;
  IF target_account.version<>expected_version THEN RETURN QUERY SELECT 'ROLE_CONFLICT'::text; RETURN; END IF;

  -- Qualify the role-code column because RETURNS TABLE(code text) creates an output variable named
  -- code inside PL/pgSQL. Leaving the column unqualified makes PostgreSQL treat the reference as
  -- ambiguous and fails the function at runtime.
  SELECT r.* INTO managed_role FROM uss.roles AS r WHERE r.code=role_code FOR UPDATE;
  IF managed_role.id IS NULL OR managed_role.system_locked IS DISTINCT FROM true THEN
    RETURN QUERY SELECT 'ROLE_UNAVAILABLE'::text; RETURN;
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM uss.account_roles WHERE account_id=target AND role_id=managed_role.id
  ) INTO assigned;

  IF operation='grant' THEN
    IF target_account.status<>'active' OR target_account.email_verified_at IS NULL THEN
      RETURN QUERY SELECT 'ROLE_TARGET_INELIGIBLE'::text; RETURN;
    END IF;
    IF assigned THEN RETURN QUERY SELECT 'ROLE_ALREADY_ASSIGNED'::text; RETURN; END IF;
    INSERT INTO uss.account_roles(account_id,role_id,granted_by) VALUES(target,managed_role.id,actor);
  ELSE
    IF NOT assigned THEN RETURN QUERY SELECT 'ROLE_NOT_ASSIGNED'::text; RETURN; END IF;
    IF role_code='super_admin' THEN
      SELECT count(*)::integer INTO usable_super_admins
      FROM uss.accounts a
      JOIN uss.account_roles ar ON ar.account_id=a.id
      JOIN uss.roles r ON r.id=ar.role_id
      WHERE r.code='super_admin' AND a.status='active' AND a.email_verified_at IS NOT NULL;
      IF usable_super_admins<=1 THEN
        RETURN QUERY SELECT 'ROLE_LAST_SUPER_ADMIN'::text; RETURN;
      END IF;
    END IF;
    DELETE FROM uss.account_roles WHERE account_id=target AND role_id=managed_role.id;
  END IF;

  -- Explicitly request the optimistic version advance. BE-17's BEFORE UPDATE trigger also
  -- normalizes NEW.version to OLD.version+1, so this remains exactly one increment on current
  -- schemas while preserving the intended version change on compatible upgrade paths.
  UPDATE uss.accounts
    SET version=version+1, updated_at=clock_timestamp()
    WHERE id=target
    RETURNING version INTO next_version;
  INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
    VALUES(
      actor,
      CASE WHEN operation='grant' THEN 'role.granted' ELSE 'role.revoked' END,
      'account',
      target,
      jsonb_build_object(
        'changedFields',ARRAY['roles'],
        'role',role_code,
        'operation',operation,
        'reason',btrim(reason),
        'version',next_version
      )
    );
  RETURN QUERY SELECT 'OK'::text;
END;
$$;
