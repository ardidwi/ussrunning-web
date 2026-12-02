import { pathToFileURL } from 'node:url';
import { neon } from '@neondatabase/serverless';
import { loadMigrations, migrate } from '../database/migrations.mjs';
import { readRuntimePrivileges } from '../../lib/system-health/runtime-privileges.mjs';
import { validateProductionEnv } from '../../lib/system-health/env-validators.mjs';

// Validators are shared with the read-only System Health view (lib/system-health) so both agree.
export { validateProductionEnv };

async function databaseReadiness(env) {
  const migrationUrl = env.DATABASE_URL_UNPOOLED?.trim() || env.DATABASE_URL.trim();
  const sql = neon(migrationUrl);
  const db = { query: (text, params = []) => sql.query(text, params), transaction: statements => sql.transaction(statements.map(statement => sql.query(statement.text, statement.params)), { isolationLevel: 'ReadCommitted', readOnly: false }) };
  const migrations = await loadMigrations(new URL('../../database/migrations/', import.meta.url));
  const status = await migrate(db, migrations, { statusOnly: true });
  if (status.pending.length) throw new Error(`Database has ${status.pending.length} pending migration(s): ${status.pending.map(m => m.filename).join(', ')}`);

  const runtime = neon(env.DATABASE_URL.trim());
  const privileges = await readRuntimePrivileges((text, params = []) => runtime.query(text, params));
  if (privileges.missing || privileges.denied || privileges.broadWrites) {
    throw new Error('Runtime database grants failed the required routine and least-privilege checks.');
  }
  await runtime.query('SELECT 1 FROM uss.accounts LIMIT 0');
}

export async function runReadiness(env = process.env) {
  const errors = validateProductionEnv(env);
  if (errors.length) throw new Error(`Production configuration is not ready:\n- ${errors.join('\n- ')}`);
  await databaseReadiness(env);
  return { ok: true };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  runReadiness().then(() => console.info('Production readiness PASS: configuration, migration history, runtime grants, storage configuration and database connectivity are ready.')).catch(error => {
    console.error(error instanceof Error ? error.message : 'Production readiness failed.');
    process.exitCode = 1;
  });
}
