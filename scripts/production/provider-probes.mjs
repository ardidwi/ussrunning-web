import { S3Client, HeadBucketCommand, GetBucketCorsCommand } from '@aws-sdk/client-s3';
import { Resend } from 'resend';

/**
 * Opt-in, READ-ONLY provider probes for scripts/production/readiness.mjs. They never send email,
 * upload, delete or change provider configuration, and report variable names / status words only
 * (no keys, hostnames or bucket names). A probe that cannot prove a capability returns
 * INCONCLUSIVE or FAIL - never PASS.
 */
const httpStatus = error => (error && typeof error === 'object' && error.$metadata?.httpStatusCode) || null;

/** Resend: lists domains (GET /domains) and checks the sender domain is verified. */
export async function probeResend(env, client = new Resend(env.RESEND_API_KEY.trim())) {
  const senderDomain = env.EMAIL_FROM_ADDRESS.trim().split('@').pop().toLowerCase();
  const response = await client.domains.list();
  if (response?.error) {
    const name = String(response.error.name ?? '');
    if (name === 'restricted_api_key') return { status: 'INCONCLUSIVE', details: ['RESEND_API_KEY is send-only, so connectivity cannot be shown without sending. Use the owner email acceptance test.'] };
    if (['invalid_api_key', 'missing_api_key', 'validation_error'].includes(name)) return { status: 'FAIL', details: ['Resend rejected RESEND_API_KEY.'] };
    return { status: 'FAIL', details: ['Resend could not be reached or returned an error.'] };
  }
  const domains = Array.isArray(response?.data?.data) ? response.data.data : Array.isArray(response?.data) ? response.data : [];
  const match = domains.find(d => typeof d?.name === 'string' && (senderDomain === d.name.toLowerCase() || senderDomain.endsWith('.' + d.name.toLowerCase())));
  if (!match) return { status: 'FAIL', details: ['The EMAIL_FROM_ADDRESS domain is not in this Resend account.'] };
  if (match.status !== 'verified') return { status: 'FAIL', details: [`The sender domain status is "${String(match.status).replace(/[^a-z_]/gi, '')}", not verified.`] };
  return { status: 'PASS', details: ['API key accepted and the sender domain is verified. This is NOT inbox delivery evidence.'] };
}

/** True when one CORS rule lets the app origin PUT with a Content-Type header (presigned uploads). */
export function corsAllowsUpload(rules, appOrigin) {
  return (rules ?? []).some(rule => {
    const origins = rule.AllowedOrigins ?? [], methods = (rule.AllowedMethods ?? []).map(m => String(m).toUpperCase()), headers = (rule.AllowedHeaders ?? []).map(h => String(h).toLowerCase());
    return origins.some(o => o === '*' || o === appOrigin) && methods.includes('PUT') && headers.some(h => h === '*' || h === 'content-type');
  });
}

/** Storage: HeadBucket + GetBucketCors on the public and private media buckets. No object is touched. */
export async function probeStorage(env, client = new S3Client({
  region: env.AWS_REGION.trim(), endpoint: env.AWS_ENDPOINT_URL_S3.trim(), forcePathStyle: true,
  credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID.trim(), secretAccessKey: env.AWS_SECRET_ACCESS_KEY.trim() },
})) {
  const appOrigin = env.APP_BASE_URL ? new URL(env.APP_BASE_URL.trim()).origin : null;
  const details = [];
  let status = 'PASS';
  const worst = next => { const order = ['PASS', 'INCONCLUSIVE', 'FAIL']; if (order.indexOf(next) > order.indexOf(status)) status = next; };
  for (const [label, name] of [['Public bucket', 'MEDIA_PUBLIC_BUCKET_NAME'], ['Private bucket', 'MEDIA_PRIVATE_BUCKET_NAME']]) {
    const Bucket = env[name].trim();
    try { await client.send(new HeadBucketCommand({ Bucket })); }
    catch (error) {
      const code = httpStatus(error);
      worst('FAIL');
      details.push(`${label} (${name}) is not reachable${code === 403 ? ': access denied' : code === 404 ? ': not found' : ''}.`);
      continue;
    }
    try {
      const cors = await client.send(new GetBucketCorsCommand({ Bucket }));
      if (!appOrigin) { worst('INCONCLUSIVE'); details.push(`${label}: reachable; CORS not evaluated because APP_BASE_URL is unset.`); }
      else if (corsAllowsUpload(cors.CORSRules, appOrigin)) details.push(`${label}: reachable; CORS allows browser PUT from APP_BASE_URL.`);
      else { worst('FAIL'); details.push(`${label}: reachable; CORS does not allow browser PUT with Content-Type from APP_BASE_URL.`); }
    } catch (error) {
      const code = httpStatus(error);
      if (code === 404 || error?.name === 'NoSuchCORSConfiguration') { worst('FAIL'); details.push(`${label}: reachable; no CORS configuration.`); }
      else { worst('INCONCLUSIVE'); details.push(`${label}: reachable; the provider did not return its CORS configuration.`); }
    }
  }
  return { status, details };
}
