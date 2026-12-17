/** Shared read-only privilege test for the Super Admin view and the release CLI. */
const REQUIRED_ROUTINES = [
  "uss.issue_email_verification(uuid,text,integer,integer,integer,integer)",
  "uss.consume_email_verification(text)",
  "uss.mutate_gallery(uuid,uuid,text,integer,jsonb,text)",
  "uss.mutate_partner(uuid,uuid,text,integer,jsonb,text)",
  "uss.mutate_sponsorship(uuid,uuid,text,jsonb)",
  "uss.mutate_site_content(uuid,text,text,integer,jsonb)",
  "uss.claim_application_notification(uuid,uuid,text,text,integer)",
  "uss.claim_notification_for_job(uuid,text,text,integer,integer)",
  "uss.manage_account(uuid,uuid,text,integer,text)",
  "uss.manage_role(uuid,uuid,text,text,integer,text)",
  "uss.manage_event_crew_assignment(uuid,uuid,uuid,text,integer,timestamptz,text)",
  "uss.correct_attendance(uuid,uuid,uuid,text,text,timestamptz)",
  "uss.purge_event_crew_history(boolean,text)",
  "uss.revoke_account_sessions(uuid,uuid,text)",
  "uss.touch_admin_session(uuid,timestamptz)",
  "uss.offline_check_in_state()",
  "uss.set_offline_check_in(uuid,boolean,integer,text)",
  "uss.prepare_offline_run(uuid,uuid,uuid,timestamptz)",
  "uss.consume_offline_budget(uuid,uuid,uuid,text,integer)",
  "uss.process_offline_operation(uuid,uuid,uuid,uuid,text,text,timestamptz,timestamptz)",
  "uss.read_offline_receipts(uuid,uuid,uuid,uuid[])",
  "uss.purge_offline_receipts(boolean,text)",
  "uss.ensure_member_role(uuid)",
  "uss.appearance_feature_state()",
  "uss.set_appearance_feature(uuid,text,boolean,integer,text)",
  "uss.publish_email_copy(uuid,text,integer,jsonb)",
  "uss.consume_rate_limit(text,text,integer,integer)",
];

export async function readRuntimePrivileges(read) {
  const [report] = await read(
    "WITH routines AS (SELECT signature,to_regprocedure(signature) AS oid" +
    " FROM jsonb_array_elements_text($1::jsonb) AS signature)" +
    " SELECT (SELECT count(*)::int FROM routines WHERE oid IS NULL) AS missing," +
    " (SELECT count(*)::int FROM routines WHERE oid IS NOT NULL AND NOT has_function_privilege(current_user,oid,'EXECUTE')) AS denied," +
    " EXISTS(SELECT 1 FROM (VALUES ('uss.roles'),('uss.account_roles'),('uss.notification_templates'),('uss.rate_limit_counters'),('uss.event_crew_assignments'),('uss.check_in_corrections'),('uss.account_session_epochs'),('uss.admin_session_activity'),('uss.offline_check_in_switch'),('uss.offline_preparations'),('uss.offline_operation_receipts'),('uss.offline_sync_limits'),('uss.appearance_feature_switches')) AS protected(name)" +
    " WHERE has_table_privilege(current_user,to_regclass(name),'INSERT,UPDATE,DELETE,TRUNCATE')) AS broad_writes",
    [JSON.stringify(REQUIRED_ROUTINES)],
  );
  if (!report || !Number.isInteger(report.missing) || !Number.isInteger(report.denied) || typeof report.broad_writes !== "boolean") {
    throw new Error("Runtime privilege evidence unavailable.");
  }
  return { missing: report.missing, denied: report.denied, broadWrites: report.broad_writes };
}
