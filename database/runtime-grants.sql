-- Optional deployment privilege template, NOT an automatic migration.
-- Apply with psql using a pre-created non-owner server role:
-- psql "$DATABASE_URL_UNPOOLED" -v app_role=uss_app -f database/runtime-grants.sql
-- psql's identifier quoting is required; never concatenate a role from public input.
GRANT USAGE ON SCHEMA uss TO :"app_role";
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA uss TO :"app_role";
REVOKE UPDATE ON uss.site_content_revisions,uss.story_revisions,uss.partner_revisions,uss.event_revisions,uss.audit_logs,uss.check_ins FROM :"app_role";
-- AUDIT P2-3 (027): no direct role administration. Role rows change only through uss.ensure_member_role
-- (baseline member at provisioning), uss.manage_role (SECURITY DEFINER, BE-18) and owner-only bootstrap.
-- One lock-only UPDATE column each keeps runtime FOR SHARE locks working; 027 triggers reject real updates.
REVOKE INSERT, UPDATE ON uss.roles, uss.account_roles FROM :"app_role";
GRANT UPDATE (description) ON uss.roles TO :"app_role";
GRANT UPDATE (granted_at) ON uss.account_roles TO :"app_role";
GRANT EXECUTE ON FUNCTION uss.ensure_member_role(uuid) TO :"app_role";
-- Accounts: provisioning inserts identity columns (keys/member number come from defaults); lifecycle and email
-- verification update status/verification only. Identity, email and erasure changes are owner/definer-only.
REVOKE INSERT, UPDATE ON uss.accounts FROM :"app_role";
GRANT INSERT (auth_provider_user_id, email, display_name) ON uss.accounts TO :"app_role";
GRANT UPDATE (status, email_verified_at) ON uss.accounts TO :"app_role";
-- No DELETE/TRUNCATE, schema CREATE, migration-ledger writes or credential grants.
-- New migrations must deliberately grant needed privileges on their new tables.

-- BE-03 operations are invoker functions, requiring the table privileges above.
GRANT EXECUTE ON FUNCTION uss.issue_email_verification(uuid,text,integer,integer,integer,integer),uss.consume_email_verification(text) TO :"app_role";

-- BE-13 gallery history is append-only; invoker mutation needs no DELETE.
REVOKE UPDATE ON uss.gallery_revisions FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.mutate_gallery(uuid,uuid,text,integer,jsonb,text) TO :"app_role";

-- BE-14 invoker writes use existing partner/event relation privileges, no DELETE.
GRANT EXECUTE ON FUNCTION uss.mutate_partner(uuid,uuid,text,integer,jsonb,text),uss.mutate_sponsorship(uuid,uuid,text,jsonb) TO :"app_role";

-- BE-15 invoker mutations retain append-only history privileges.
GRANT EXECUTE ON FUNCTION uss.site_content_references_valid(jsonb,boolean),uss.mutate_site_content(uuid,text,text,integer,jsonb) TO :"app_role";

-- BE-16 invoker claim; no provider/auth credential or history privileges.
GRANT EXECUTE ON FUNCTION uss.claim_application_notification(uuid,uuid,text,text,integer) TO :"app_role";

-- BE-17 invoker account lifecycle; no role grants or provider/session privileges.
GRANT EXECUTE ON FUNCTION uss.manage_account(uuid,uuid,text,integer,text) TO :"app_role";

-- BE-18 runtime role management is intentionally narrow. Bootstrap remains DB-owner-only.
GRANT EXECUTE ON FUNCTION uss.manage_role(uuid,uuid,text,text,integer,text) TO :"app_role";

-- Event Crew assignments are read for scoped lookups and changed only by the guarded routine.
REVOKE INSERT, UPDATE ON uss.event_crew_assignments FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.manage_event_crew_assignment(uuid,uuid,uuid,text,integer,timestamptz,text) TO :"app_role";
-- 036: corrections are read-only to the app; writes go through the guarded routines only.
REVOKE INSERT, UPDATE ON uss.check_in_corrections FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.correct_attendance(uuid,uuid,uuid,text,text,timestamptz) TO :"app_role";
GRANT EXECUTE ON FUNCTION uss.purge_event_crew_history(boolean,text) TO :"app_role";
-- 037: session cutoffs are read-only to the app; the idle clock is not readable at all. Writes go through the guarded routines.
REVOKE INSERT, UPDATE ON uss.account_session_epochs FROM :"app_role";
REVOKE SELECT, INSERT, UPDATE ON uss.admin_session_activity FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.revoke_account_sessions(uuid,uuid,text) TO :"app_role";
-- 038: offline check-in tables are reachable only through the guarded routines (switch, prepare, budget, process,
-- status read, retention). The app role can neither read nor write them directly.
REVOKE ALL ON uss.offline_check_in_switch,uss.offline_preparations,uss.offline_operation_receipts,uss.offline_sync_limits FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.offline_check_in_state(),uss.set_offline_check_in(uuid,boolean,integer,text),uss.prepare_offline_run(uuid,uuid,uuid,timestamptz),uss.consume_offline_budget(uuid,uuid,uuid,text,integer),uss.process_offline_operation(uuid,uuid,uuid,uuid,text,text,timestamptz,timestamptz),uss.read_offline_receipts(uuid,uuid,uuid,uuid[]),uss.purge_offline_receipts(boolean,text) TO :"app_role";
GRANT EXECUTE ON FUNCTION uss.touch_admin_session(uuid,timestamptz) TO :"app_role";
-- 039: race switches change only through the guarded routine; target history is append-only. Catalog, proposals,
-- sources, entries and preferences use the table template above (no DELETE); the Race Hub aggregate is staff-guarded.
REVOKE ALL ON uss.race_feature_switches FROM :"app_role";
REVOKE UPDATE ON uss.race_target_revisions FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.race_feature_state(),uss.set_race_feature(uuid,text,boolean,integer,text),uss.race_hub_month(uuid,date,text,text) TO :"app_role";

-- 041: appearance switch writes stay inside its audited setter.
REVOKE ALL ON uss.appearance_feature_switches FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.appearance_feature_state(),uss.set_appearance_feature(uuid,text,boolean,integer,text) TO :"app_role";

-- Member Identity: issuance by account provisioning. The bootstrap function remains owner-only.
GRANT USAGE ON SEQUENCE uss.member_number_sequence TO :"app_role";

-- D2.6/D4.1 (021): scheduled delivery claim and automatic pass issuance are invoker functions over existing table grants.
GRANT EXECUTE ON FUNCTION uss.claim_notification_for_job(uuid,text,text,integer,integer),uss.issue_event_pass_for_job(uuid,uuid,text,text) TO :"app_role";
-- 022: uss.newsletter_subscriptions is covered by the table grant above (SELECT/INSERT/UPDATE, no DELETE). Backfill stays owner-only.
-- D3 CMS media: taxonomy records may be deleted only when unreferenced (FK RESTRICT + service check).
-- Upload intents and media rows stay append-only (no DELETE grant); the CMS purpose guard is an invoker trigger.
GRANT DELETE ON uss.categories,uss.tags,uss.story_bylines,uss.story_tags TO :"app_role";
GRANT EXECUTE ON FUNCTION uss.jsonb_media_ids(jsonb) TO :"app_role";
-- D1.6 data rights (026). Member/queue functions are invoker; execute_account_deletion is SECURITY
-- DEFINER (erasure needs DELETE, which the runtime role never receives) and re-checks super_admin itself.
GRANT EXECUTE ON FUNCTION uss.data_rights_utc(timestamptz),uss.data_rights_has_role(uuid,text),uss.data_rights_authorized(uuid,text[]),uss.data_rights_usable_super_admins(),uss.data_deletion_request_json(uss.data_deletion_requests),uss.format_member_number(bigint) TO :"app_role";
GRANT EXECUTE ON FUNCTION uss.request_account_deletion(uuid,text[],text,text),uss.cancel_account_deletion(uuid,text[],uuid,integer),uss.decide_account_deletion(uuid,text[],uuid,text,integer,text),uss.execute_account_deletion(uuid,uuid,integer),uss.record_erasure_followup(uuid,uuid,text,uuid,text,text) TO :"app_role";
REVOKE UPDATE ON uss.data_erasure_objects FROM :"app_role";
GRANT UPDATE (status,attempts,last_error_code,last_attempt_at,deleted_at) ON uss.data_erasure_objects TO :"app_role";

-- D2.9 (028): runtime publishes versioned email copy only through the settings routine.
REVOKE INSERT, UPDATE ON uss.notification_templates FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.publish_email_copy(uuid,text,integer,jsonb) TO :"app_role";

-- D5.1 (029): durable rate limiting. The counter table is reachable only through the SECURITY DEFINER
-- routine; the runtime role can neither read nor reset counters (the table-wide grant above is revoked).
REVOKE ALL ON uss.rate_limit_counters FROM :"app_role";
GRANT EXECUTE ON FUNCTION uss.consume_rate_limit(text,text,integer,integer) TO :"app_role";

-- F1-02: System Health and the release CLI read the migration ledger (lib/system-health/checks/platform.ts).
-- Read-only: the runtime role can never insert, update or delete ledger rows.
GRANT USAGE ON SCHEMA uss_migrations TO :"app_role";
GRANT SELECT ON uss_migrations.schema_migrations TO :"app_role";

-- F1-01: lib/auth/legacy-cutover.ts reads public.user_profiles(auth_user_id) before provisioning a new account, when that
-- legacy table exists (it does in the original production database). Grant only that one column, and only if the table
-- exists, so fresh databases are unaffected. The role name reaches the DO block through a session setting because psql
-- does not substitute variables inside dollar-quoted bodies. Keep each statement on one line.
SET uss.runtime_grants_role TO :"app_role";
DO $$ BEGIN IF to_regclass('public.user_profiles') IS NOT NULL THEN EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', current_setting('uss.runtime_grants_role')); EXECUTE format('GRANT SELECT (auth_user_id) ON public.user_profiles TO %I', current_setting('uss.runtime_grants_role')); END IF; END $$;
RESET uss.runtime_grants_role;
