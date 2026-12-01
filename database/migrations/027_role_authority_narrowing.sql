-- AUDIT P2-3: role administration is routine-only for the runtime role.
-- database/runtime-grants.sql revokes runtime INSERT/UPDATE on uss.roles and uss.account_roles and narrows
-- uss.accounts writes to the columns the application owns. Elevated roles stay with uss.manage_role and the
-- owner-only bootstrap (both pre-existing); account erasure stays with uss.execute_account_deletion (SECURITY DEFINER).

-- Baseline membership for account provisioning. Authority: it can only ever assign the 'member' baseline role,
-- to an existing account, idempotently. A missing reference role fails NOT NULL instead of committing an
-- account without its baseline role (same contract as the former direct INSERT).
CREATE FUNCTION uss.ensure_member_role(target uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE inserted integer;
BEGIN
  IF target IS NULL OR NOT EXISTS(SELECT 1 FROM uss.accounts WHERE id=target) THEN RETURN false; END IF;
  INSERT INTO uss.account_roles(account_id,role_id)
    VALUES(target,(SELECT r.id FROM uss.roles r WHERE r.code='member'))
    ON CONFLICT(account_id,role_id) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted>0;
END;
$$;
REVOKE ALL ON FUNCTION uss.ensure_member_role(uuid) FROM PUBLIC;

-- Runtime code takes FOR SHARE row locks on uss.roles/uss.account_roles, which PostgreSQL only permits with an
-- UPDATE privilege on at least one column. The template grants one lock-only column; this guard rejects every
-- actual UPDATE of those rows unless the current user is (a member of) the table owner, i.e. migrations and
-- SECURITY DEFINER routines.
CREATE FUNCTION uss.guard_role_table_update() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,uss AS $$
BEGIN
  IF NOT pg_has_role(current_user,(SELECT c.relowner FROM pg_class c WHERE c.oid=TG_RELID),'USAGE') THEN
    RAISE EXCEPTION 'Role assignments change only through role administration routines' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uss.guard_role_table_update() FROM PUBLIC;
CREATE TRIGGER account_roles_update_guard BEFORE UPDATE ON uss.account_roles
  FOR EACH ROW EXECUTE FUNCTION uss.guard_role_table_update();
CREATE TRIGGER roles_update_guard BEFORE UPDATE ON uss.roles
  FOR EACH ROW EXECUTE FUNCTION uss.guard_role_table_update();
