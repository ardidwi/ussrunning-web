/**
 * Shared read-only evidence for the 027 role-authority contract (System Health view and release CLI).
 * Legitimate member provisioning: uss.ensure_member_role(uuid) exists, is SECURITY DEFINER and is
 * executable by the runtime role. Direct role mutation is blocked: the runtime role has no INSERT or
 * DELETE on uss.roles / uss.account_roles, is not (a member of) their owner, and both 027 update
 * guard triggers are enabled. Catalog reads only; nothing is executed or written.
 */
export async function readRoleAuthority(read) {
  const [row] = await read(
    "WITH fn AS (SELECT to_regprocedure('uss.ensure_member_role(uuid)') AS oid)" +
    " SELECT (SELECT oid IS NOT NULL FROM fn) AS present," +
    " COALESCE((SELECT p.prosecdef FROM pg_proc p, fn WHERE p.oid=fn.oid),false) AS definer," +
    " COALESCE((SELECT has_function_privilege(current_user,fn.oid,'EXECUTE') FROM fn WHERE fn.oid IS NOT NULL),false) AS can_provision," +
    " (SELECT count(*)::int FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgenabled<>'D' AND (" +
    "   (t.tgrelid=to_regclass('uss.account_roles') AND t.tgname='account_roles_update_guard') OR" +
    "   (t.tgrelid=to_regclass('uss.roles') AND t.tgname='roles_update_guard'))) AS guards," +
    " (has_table_privilege(current_user,'uss.account_roles','INSERT') OR has_table_privilege(current_user,'uss.roles','INSERT')" +
    "   OR has_table_privilege(current_user,'uss.account_roles','DELETE') OR has_table_privilege(current_user,'uss.roles','DELETE')) AS direct_writes," +
    " pg_has_role(current_user,(SELECT c.relowner FROM pg_class c WHERE c.oid='uss.account_roles'::regclass),'USAGE') AS owner_role",
  );
  if (!row || typeof row.present !== "boolean" || !Number.isInteger(row.guards) || typeof row.owner_role !== "boolean") {
    throw new Error("Role authority evidence unavailable.");
  }
  const problems = [];
  if (!row.present) problems.push("uss.ensure_member_role(uuid) is missing (migration 027).");
  else {
    if (!row.definer) problems.push("uss.ensure_member_role(uuid) is not SECURITY DEFINER.");
    if (!row.can_provision) problems.push("The runtime role lacks EXECUTE on uss.ensure_member_role(uuid); member provisioning would fail.");
  }
  if (row.guards !== 2) problems.push("A 027 role-table update guard trigger is missing or disabled.");
  if (row.owner_role) problems.push("The runtime role owns the role tables, so the 027 guards do not apply to it.");
  else if (row.direct_writes) problems.push("The runtime role can insert or delete role assignments directly.");
  return { provisioning: row.present && row.definer && row.can_provision, directMutationBlocked: row.guards === 2 && !row.owner_role && !row.direct_writes, problems };
}
