import { CONFIG_GROUPS, missingVariables, validateProductionEnv } from "../env-validators.mjs";
import { readRuntimePrivileges } from "../runtime-privileges.mjs";
import type { HealthCheck } from "../types";

/** Highest migration file in database/migrations; a test keeps this in sync with the repository. */
export const REPO_LATEST_MIGRATION = "041";

/**
 * One read-only schema marker per migration (table/index, column or uss function). The runtime role
 * cannot read the migration ledger by design (database/runtime-grants.sql), so markers are the
 * runtime evidence; the ledger is consulted only when readable. 006 and 008 change constraints and
 * triggers only and are covered by later markers. 032 seeds data only: its marker is a seeded story type.
 */
export const MIGRATION_MARKERS: readonly { version: string; kind: "rel" | "col" | "fn" | "story_type"; name: string }[] = [
  { version: "001", kind: "fn", name: "touch_updated_at" },
  { version: "002", kind: "rel", name: "uss.accounts" },
  { version: "003", kind: "rel", name: "uss.member_profiles" },
  { version: "004", kind: "rel", name: "uss.events" },
  { version: "005", kind: "rel", name: "uss.notification_deliveries" },
  { version: "007", kind: "fn", name: "guard_event_relation_identity" },
  { version: "009", kind: "col", name: "uss.email_verification_tokens:email_hash" },
  { version: "010", kind: "col", name: "uss.event_passes:token_key_id" },
  { version: "011", kind: "col", name: "uss.check_ins:event_pass_id" },
  { version: "012", kind: "col", name: "uss.media_assets:visibility" },
  { version: "013", kind: "rel", name: "uss.stories_managed_page_idx" },
  { version: "014", kind: "rel", name: "uss.galleries" },
  { version: "015", kind: "col", name: "uss.partners:partner_type" },
  { version: "016", kind: "col", name: "uss.site_content:schema_version" },
  { version: "017", kind: "col", name: "uss.notification_deliveries:template_key" },
  { version: "018", kind: "fn", name: "version_account" },
  { version: "019", kind: "fn", name: "manage_role" },
  { version: "020", kind: "col", name: "uss.accounts:member_number" },
  { version: "021", kind: "fn", name: "claim_notification_for_job" },
  { version: "022", kind: "rel", name: "uss.newsletter_subscriptions" },
  { version: "023", kind: "fn", name: "guard_cms_media_reference" },
  { version: "024", kind: "rel", name: "uss.media_upload_intents" },
  { version: "025", kind: "rel", name: "uss.member_profiles_avatar_review_queue_idx" },
  { version: "026", kind: "rel", name: "uss.data_deletion_requests" },
  { version: "027", kind: "fn", name: "ensure_member_role" },
  { version: "028", kind: "fn", name: "publish_email_copy" },
  { version: "029", kind: "fn", name: "consume_rate_limit" },
  { version: "030", kind: "fn", name: "member_privacy_acknowledged" },
  { version: "031", kind: "fn", name: "welcome_display_name" },
  { version: "032", kind: "story_type", name: "race-report" },
  { version: "033", kind: "col", name: "uss.events:allow_walk_ins" },
  { version: "034", kind: "fn", name: "capture_photo_rejected" },
  { version: "035", kind: "rel", name: "uss.event_crew_assignments" },
  { version: "036", kind: "rel", name: "uss.check_in_corrections" },
  { version: "037", kind: "rel", name: "uss.account_session_epochs" },
  { version: "038", kind: "rel", name: "uss.offline_operation_receipts" },
  { version: "039", kind: "rel", name: "uss.race_entries" },
  { version: "040", kind: "fn", name: "guard_race_target_revision_mutation" },
  { version: "041", kind: "fn", name: "appearance_feature_state" },
];

const MARKER_SQL = `SELECT m->>'version' AS version, CASE m->>'kind'
    WHEN 'rel' THEN to_regclass(m->>'name') IS NOT NULL
    WHEN 'fn' THEN EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='uss' AND p.proname=m->>'name')
    WHEN 'story_type' THEN EXISTS (SELECT 1 FROM uss.story_content_types t WHERE t.code=m->>'name')
    ELSE EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass(split_part(m->>'name',':',1))
      AND a.attname=split_part(m->>'name',':',2) AND a.attnum>0 AND NOT a.attisdropped)
  END AS present FROM jsonb_array_elements($1::jsonb) m`;

export const configurationCheck: HealthCheck = {
  id: "configuration",
  label: "Configuration readiness",
  area: "configuration",
  async run({ env }) {
    const missing = missingVariables(env);
    if (missing.length) {
      return { state: "not_configured", evidence: "configuration", summary: `${missing.length} required variable(s) are not set.`, details: missing };
    }
    const errors = validateProductionEnv(env);
    if (errors.length) return { state: "failing", evidence: "configuration", summary: "Some variables are set but invalid.", details: errors };
    return { state: "ok", evidence: "configuration", summary: `All ${Object.values(CONFIG_GROUPS).flat().length} required variables are present and well-formed.` };
  },
};

export const databaseCheck: HealthCheck = {
  id: "database",
  label: "Database connectivity",
  area: "database",
  async run({ env, read }) {
    if (missingVariables(env, CONFIG_GROUPS.database).length) return { state: "not_configured", evidence: "configuration", summary: "DATABASE_URL is not set.", details: ["DATABASE_URL"] };
    try {
      await read("SELECT 1 FROM uss.accounts LIMIT 0");
      return { state: "ok", evidence: "runtime", summary: "A read-only query succeeded with the runtime role." };
    } catch {
      return { state: "failing", evidence: "runtime", summary: "A read-only query failed." };
    }
  },
};

export const migrationsCheck: HealthCheck = {
  id: "migrations",
  label: "Migration status",
  area: "database",
  async run({ read }) {
    let rows: { version: string; present: boolean }[];
    try {
      rows = await read(MARKER_SQL, [JSON.stringify(MIGRATION_MARKERS)]);
    } catch {
      return { state: "unknown", evidence: "none", summary: "Schema markers could not be read." };
    }
    if (rows.length !== MIGRATION_MARKERS.length) {
      return { state: "unknown", evidence: "none", summary: "The schema marker response was incomplete." };
    }
    const missing = rows.filter(row => !row.present).map(row => row.version).sort();
    let prefix = "000";
    for (const marker of MIGRATION_MARKERS) {
      if (missing.includes(marker.version)) break;
      prefix = marker.version;
    }
    if (missing.length) {
      return { state: "failing", evidence: "runtime", summary: "Schema is applied through " + prefix + "; repository expects " + REPO_LATEST_MIGRATION + ".", details: missing.map(version => "Migration " + version + " not detected") };
    }
    return { state: "ok", evidence: "runtime", summary: "Expected schema markers are present through " + REPO_LATEST_MIGRATION + "." };
  },
};

export const migrationLedgerCheck: HealthCheck = {
  id: "migration-ledger",
  label: "Migration ledger",
  area: "database",
  async run({ env, read }) {
    if (missingVariables(env, CONFIG_GROUPS.database).length) {
      return { state: "not_configured", evidence: "configuration", summary: "DATABASE_URL is not set." };
    }
    try {
      const expected = Array.from({ length: Number(REPO_LATEST_MIGRATION) }, (_, i) => String(i + 1).padStart(3, "0"));
      const rows = await read<{ version: string }>("SELECT version FROM uss_migrations.schema_migrations ORDER BY version LIMIT $1", [expected.length + 1]);
      const valid = rows.every((row, i) => row.version === expected[i]);
      if (!valid) return { state: "failing", evidence: "runtime", summary: "The ledger does not match the expected ordered version prefix." };
      if (rows.length !== expected.length) {
        return { state: "failing", evidence: "runtime", summary: (expected.length - rows.length) + " migration(s) are pending." };
      }
      return { state: "ok", evidence: "runtime", summary: "Applied versions match the repository. The release CLI also checks migration checksums." };
    } catch {
      return { state: "unknown", evidence: "none", summary: "The runtime role could not read the ledger. Use the read-only release CLI for the authoritative checksum check." };
    }
  },
};

export const runtimePrivilegesCheck: HealthCheck = {
  id: "runtime-privileges",
  label: "Runtime database privileges",
  area: "database",
  async run({ env, read }) {
    if (missingVariables(env, CONFIG_GROUPS.database).length) {
      return { state: "not_configured", evidence: "configuration", summary: "DATABASE_URL is not set." };
    }
    const result = await readRuntimePrivileges(read);
    const details = [
      ...(result.missing ? [result.missing + " required routine(s) are missing."] : []),
      ...(result.denied ? [result.denied + " required routine(s) lack runtime EXECUTE."] : []),
      ...(result.broadWrites ? ["The runtime role has table-wide write privileges on protected tables."] : []),
    ];
    return details.length
      ? { state: "failing", evidence: "runtime", summary: "The runtime database grants need review.", details }
      : { state: "ok", evidence: "runtime", summary: "Required routines are executable and protected tables lack table-wide runtime write grants." };
  },
};
