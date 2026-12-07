import { pathToFileURL } from 'node:url';
import { neon } from '@neondatabase/serverless';
import { loadMigrations, migrate } from '../database/migrations.mjs';
import { readRuntimePrivileges } from '../../lib/system-health/runtime-privileges.mjs';
import { readRoleAuthority } from '../../lib/system-health/role-authority.mjs';
import { validateProductionEnv, configurationStatus, runtimeDatabaseUrl } from '../../lib/system-health/env-validators.mjs';
import { probeResend, probeStorage } from './provider-probes.mjs';

// Validators are shared with the read-only System Health view (lib/system-health) so both agree.
export { validateProductionEnv };

/**
 * Release readiness, reported as seven SEPARATE states (D5.x / orchestrator 7.4). Nothing here
 * writes to a database or storage bucket, and nothing sends email:
 * - database checks are catalog/ledger reads (the migration runner in status-only mode);
 * - provider probes are opt-in (--probe-resend, --probe-storage) and read-only (Resend domain list,
 *   S3 HeadBucket + GetBucketCors);
 * - actual email delivery and authenticated end-to-end acceptance can only be evidenced by the
 *   owner (docs/EMAIL-ACCEPTANCE-TEST.md, docs/SETTINGS-OPS-VALIDATION.md), so this command reports
 *   them as PENDING_OWNER_EVIDENCE and never PASS.
 * There is deliberately no write or send probe in this command.
 */
export const READINESS_STATES = Object.freeze([
  { id: 'configuration', label: 'Configuration presence and syntax' },
  { id: 'schema', label: 'Database schema and migration prefix' },
  { id: 'runtime-privileges', label: 'Runtime database privileges' },
  { id: 'resend', label: 'Resend provider connectivity (no send)' },
  { id: 'storage', label: 'Storage connectivity and CORS (read-only)' },
  { id: 'email-delivery', label: 'Actual email delivery' },
  { id: 'e2e-acceptance', label: 'Authenticated end-to-end acceptance' },
]);
export const STATUS = Object.freeze({ PASS: 'PASS', FAIL: 'FAIL', BLOCKED: 'BLOCKED', NOT_TESTED: 'NOT_TESTED', INCONCLUSIVE: 'INCONCLUSIVE', PENDING: 'PENDING_OWNER_EVIDENCE' });

const defaultDeps = {
  async migrationStatus(env) {
    const sql = neon(env.DATABASE_URL_UNPOOLED?.trim() || env.DATABASE_URL.trim());
    const db = { query: (text, params = []) => sql.query(text, params), transaction: () => { throw new Error('Readiness never applies migrations.'); } };
    const migrations = await loadMigrations(new URL('../../database/migrations/', import.meta.url));
    const status = await migrate(db, migrations, { statusOnly: true });
    return { applied: status.applied.length, expected: migrations.length, pending: status.pending.map(m => m.filename), latest: migrations.at(-1).version };
  },
  runtimeRead(env) {
    // The runtime role is what the deployed app uses: USS_RUNTIME_DATABASE_URL when set, else DATABASE_URL.
    const runtime = neon(runtimeDatabaseUrl(env));
    return (text, params = []) => runtime.query(text, params);
  },
  probeResend,
  probeStorage,
};

const safeMessage = error => (error instanceof Error && /^[\w .,:;()'/-]{1,200}$/.test(error.message) && !/:\/\/|@/.test(error.message) ? error.message : 'The check could not complete.');

export async function runReadiness(env = process.env, { probes = {}, deps = defaultDeps } = {}) {
  const states = new Map(READINESS_STATES.map(s => [s.id, { ...s, status: STATUS.NOT_TESTED, details: [] }]));
  const set = (id, status, ...details) => Object.assign(states.get(id), { status, details: details.flat().filter(Boolean) });

  const configErrors = validateProductionEnv(env);
  set('configuration', configErrors.length ? STATUS.FAIL : STATUS.PASS, configErrors);

  const database = configurationStatus('database', env);
  if (database.state !== 'ok') {
    set('schema', STATUS.BLOCKED, 'DATABASE_URL is missing or invalid.');
    set('runtime-privileges', STATUS.BLOCKED, 'DATABASE_URL is missing or invalid.');
  } else {
    try {
      const m = await deps.migrationStatus(env);
      set('schema', m.pending.length ? STATUS.FAIL : STATUS.PASS,
        m.pending.length ? `${m.pending.length} pending migration(s): ${m.pending.join(', ')}` : `Ledger is an ordered prefix with matching checksums through ${m.latest}.`);
    } catch (error) { set('schema', STATUS.FAIL, safeMessage(error)); }
    try {
      const read = deps.runtimeRead(env);
      await read('SELECT 1 FROM uss.accounts LIMIT 0');
      const privileges = await readRuntimePrivileges(read);
      const roles = await readRoleAuthority(read);
      const details = [
        ...(privileges.missing ? [`${privileges.missing} required routine(s) are missing.`] : []),
        ...(privileges.denied ? [`${privileges.denied} required routine(s) lack runtime EXECUTE.`] : []),
        ...(privileges.broadWrites ? ['The runtime role has table-wide write privileges on protected tables.'] : []),
        ...roles.problems,
      ];
      set('runtime-privileges', details.length ? STATUS.FAIL : STATUS.PASS,
        details.length ? details : 'Required routines executable (incl. uss.ensure_member_role, uss.consume_rate_limit); 027 role guards active; no direct role writes.');
    } catch (error) { set('runtime-privileges', STATUS.FAIL, safeMessage(error)); }
  }

  for (const [id, flag, group, run] of [['resend', 'resend', 'email', deps.probeResend], ['storage', 'storage', 'storage', deps.probeStorage]]) {
    const config = configurationStatus(group, env);
    if (!probes[flag]) set(id, STATUS.NOT_TESTED, `Not probed. Run with --probe-${flag} (read-only).`);
    else if (config.state !== 'ok') set(id, STATUS.BLOCKED, `${group} configuration is ${config.state === 'not_configured' ? 'missing' : 'invalid'}.`);
    else {
      try { const r = await run(env); set(id, r.status, r.details); }
      catch (error) { set(id, STATUS.FAIL, safeMessage(error)); }
    }
  }

  set('email-delivery', STATUS.PENDING, 'This command never sends email. Provider acceptance is not inbox delivery; follow docs/EMAIL-ACCEPTANCE-TEST.md with owner approval.');
  set('e2e-acceptance', STATUS.PENDING, 'Requires an owner-approved signed-in run against the deployed environment (docs/SETTINGS-OPS-VALIDATION.md).');

  const list = [...states.values()];
  return { states: list, failed: list.some(s => s.status === STATUS.FAIL), ready: list.every(s => s.status === STATUS.PASS) };
}

export function formatReport(result) {
  const lines = ['Production readiness (read-only: nothing is written and no email is sent)'];
  result.states.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.label} ... ${s.status}`);
    for (const d of s.details) lines.push(`   - ${d}`);
  });
  const open = result.states.filter(s => s.status !== STATUS.PASS).length;
  lines.push(result.failed ? 'Result: FAIL - fix the failing state(s) above.' : result.ready ? 'Result: READY - all seven states passed.' : `Result: NO FAILURES, NOT GO-LIVE READY - ${open} state(s) are untested or await owner evidence.`);
  return lines.join('\n');
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const args = new Set(process.argv.slice(2));
  runReadiness(process.env, { probes: { resend: args.has('--probe-resend'), storage: args.has('--probe-storage') } }).then(result => {
    console.info(formatReport(result));
    process.exitCode = result.failed ? 1 : args.has('--strict') && !result.ready ? 2 : 0;
  }).catch(() => {
    console.error('Production readiness could not complete.');
    process.exitCode = 1;
  });
}
