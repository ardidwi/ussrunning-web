// Shared, pure production-configuration validators.
// Used by scripts/production/readiness.mjs (CLI gate) and lib/system-health (read-only admin view),
// so both always agree. Messages name variables only and never include values.

/**
 * Runtime database URL: USS_RUNTIME_DATABASE_URL (least-privilege role) when set, otherwise DATABASE_URL.
 * Must stay identical to the rule in lib/db/client.ts (parity-tested in tests/runtime-database-url.test.mjs).
 */
export function runtimeDatabaseUrl(env) {
  const preferred = typeof env?.USS_RUNTIME_DATABASE_URL === 'string' ? env.USS_RUNTIME_DATABASE_URL.trim() : '';
  if (preferred) return preferred;
  return typeof env?.DATABASE_URL === 'string' ? env.DATABASE_URL.trim() : '';
}

export const CONFIG_GROUPS = Object.freeze({
  database: Object.freeze(['DATABASE_URL']),
  auth: Object.freeze(['NEON_AUTH_BASE_URL', 'NEON_AUTH_COOKIE_SECRET']),
  bootstrap: Object.freeze(['USS_SUPER_ADMIN_EMAIL']),
  email: Object.freeze(['RESEND_API_KEY', 'EMAIL_FROM_ADDRESS', 'APP_BASE_URL']),
  passes: Object.freeze(['EVENT_PASS_TOKEN_KEYS', 'EVENT_PASS_TOKEN_KEY_ID']),
  storage: Object.freeze(['AWS_ENDPOINT_URL_S3', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY',
    'MEDIA_PUBLIC_BUCKET_NAME', 'MEDIA_PRIVATE_BUCKET_NAME', 'MEDIA_PRIVATE_URL_TTL_SECONDS']),
  scheduler: Object.freeze(['CRON_SECRET']),
});

export const REQUIRED = Object.freeze([
  'DATABASE_URL',
  'NEON_AUTH_BASE_URL',
  'NEON_AUTH_COOKIE_SECRET',
  'USS_SUPER_ADMIN_EMAIL',
  'RESEND_API_KEY',
  'EMAIL_FROM_ADDRESS',
  'APP_BASE_URL',
  'EVENT_PASS_TOKEN_KEYS',
  'EVENT_PASS_TOKEN_KEY_ID',
  'AWS_ENDPOINT_URL_S3',
  'AWS_REGION',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'MEDIA_PUBLIC_BUCKET_NAME',
  'MEDIA_PRIVATE_BUCKET_NAME',
  'MEDIA_PRIVATE_URL_TTL_SECONDS',
  'CRON_SECRET'
]);

const text = (env, name) => (typeof env[name] === 'string' ? env[name].trim() : '');

export function validUrl(value, protocols, { allowCredentials = false } = {}) {
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) && (allowCredentials || (!url.username && !url.password)) && !url.hash;
  } catch { return false; }
}
export function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
export function validBucket(value) { return /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(value); }

/** Names of required variables in a group that are missing or blank. */
export function missingVariables(env, names = REQUIRED) {
  return names.filter(name => !text(env, name));
}

/** Syntax/shape problems for one group, assuming its required variables are present. */
export function validateGroup(group, env) {
  const errors = [];
  switch (group) {
    case 'database':
      if (!validUrl(text(env, 'DATABASE_URL'), ['postgres:', 'postgresql:'], { allowCredentials: true })) errors.push('DATABASE_URL must be a PostgreSQL URL.');
      if (text(env, 'DATABASE_URL_UNPOOLED') && !validUrl(text(env, 'DATABASE_URL_UNPOOLED'), ['postgres:', 'postgresql:'], { allowCredentials: true })) errors.push('DATABASE_URL_UNPOOLED must be a PostgreSQL URL when set.');
      if (text(env, 'USS_RUNTIME_DATABASE_URL') && !validUrl(text(env, 'USS_RUNTIME_DATABASE_URL'), ['postgres:', 'postgresql:'], { allowCredentials: true })) errors.push('USS_RUNTIME_DATABASE_URL must be a PostgreSQL URL when set.');
      break;
    case 'auth':
      if (!validUrl(text(env, 'NEON_AUTH_BASE_URL'), ['https:'])) errors.push('NEON_AUTH_BASE_URL must be an HTTPS URL without credentials or fragments.');
      if (text(env, 'NEON_AUTH_COOKIE_SECRET').length < 32) errors.push('NEON_AUTH_COOKIE_SECRET must be at least 32 characters.');
      break;
    case 'bootstrap':
      if (!validEmail(text(env, 'USS_SUPER_ADMIN_EMAIL'))) errors.push('USS_SUPER_ADMIN_EMAIL must be a valid email address.');
      break;
    case 'email':
      if (!validUrl(text(env, 'APP_BASE_URL'), ['https:'])) errors.push('APP_BASE_URL must be an HTTPS URL without credentials or fragments.');
      else { const app = new URL(text(env, 'APP_BASE_URL')); if (app.pathname !== '/' || app.search) errors.push('APP_BASE_URL must be an origin only, without path or query.'); }
      if (!validEmail(text(env, 'EMAIL_FROM_ADDRESS'))) errors.push('EMAIL_FROM_ADDRESS must be a valid email address.');
      break;
    case 'storage': {
      const s3Url = validUrl(text(env, 'AWS_ENDPOINT_URL_S3'), ['https:']) ? new URL(text(env, 'AWS_ENDPOINT_URL_S3')) : null;
      if (!s3Url || s3Url.pathname !== '/' || s3Url.search) errors.push('AWS_ENDPOINT_URL_S3 must be an HTTPS origin only.');
      if (!/^[a-z0-9-]{3,32}$/.test(text(env, 'AWS_REGION'))) errors.push('AWS_REGION is invalid.');
      if (!validBucket(text(env, 'MEDIA_PUBLIC_BUCKET_NAME')) || !validBucket(text(env, 'MEDIA_PRIVATE_BUCKET_NAME'))) errors.push('Media bucket names are invalid.');
      if (text(env, 'MEDIA_PUBLIC_BUCKET_NAME') === text(env, 'MEDIA_PRIVATE_BUCKET_NAME')) errors.push('Public and private media buckets must differ.');
      const mediaTtl = Number(env.MEDIA_PRIVATE_URL_TTL_SECONDS);
      if (!Number.isInteger(mediaTtl) || mediaTtl < 60 || mediaTtl > 900) errors.push('MEDIA_PRIVATE_URL_TTL_SECONDS must be an integer from 60 to 900.');
      break;
    }
    case 'scheduler':
      if (text(env, 'CRON_SECRET').length < 32) errors.push('CRON_SECRET must be at least 32 characters.');
      break;
    case 'passes': {
      let keys;
      try { keys = JSON.parse(env.EVENT_PASS_TOKEN_KEYS); }
      catch { errors.push('EVENT_PASS_TOKEN_KEYS must be valid JSON.'); }
      if (keys) {
        if (Array.isArray(keys) || typeof keys !== 'object') errors.push('EVENT_PASS_TOKEN_KEYS must be a JSON object.');
        else {
          for (const [id, key] of Object.entries(keys)) if (!id || typeof key !== 'string' || !/^[0-9a-fA-F]{64}$/.test(key)) errors.push(`EVENT_PASS_TOKEN_KEYS contains an invalid key for ${id ? 'one key id' : '<empty>'}.`);
          if (!(text(env, 'EVENT_PASS_TOKEN_KEY_ID') in keys)) errors.push('EVENT_PASS_TOKEN_KEY_ID must reference a configured key.');
        }
      }
      break;
    }
    default:
      throw new Error('Unknown configuration group');
  }
  return errors;
}

/** Per-group status: not_configured (required variable missing), failing (invalid shape) or ok. */
export function configurationStatus(group, env) {
  const missing = missingVariables(env, CONFIG_GROUPS[group]);
  if (missing.length) return { state: 'not_configured', missing, errors: [] };
  const errors = validateGroup(group, env);
  return { state: errors.length ? 'failing' : 'ok', missing: [], errors };
}

export function validateProductionEnv(env = process.env) {
  const errors = [];
  for (const name of missingVariables(env)) errors.push(`${name} is required.`);
  if (errors.length) return errors;
  for (const group of Object.keys(CONFIG_GROUPS)) errors.push(...validateGroup(group, env));
  return errors;
}
