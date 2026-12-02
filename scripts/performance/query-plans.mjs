// D5.5 query-plan measurement on a synthetic, in-memory PGlite database. NEVER points at Neon or any
// remote database: there is no connection-string input. It loads the real repository modules (same
// SQL as production), seeds a large synthetic dataset, and captures EXPLAIN (ANALYZE) for each list
// query twice: on the pre-hardening schema (migrations <= 028) and with 029 applied.
//
//   node --liftoff-only --wasm-num-compilation-tasks=1 scripts/performance/query-plans.mjs [--scale=1]
//
// Results are relative (PGlite is single-process WASM Postgres); use them to compare plans and to
// spot sequential scans + sorts on growing tables, not as production latency numbers.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { migrate, loadMigrations } from "../database/migrations.mjs";

const require = createRequire(import.meta.url), ts = require("typescript");
const scale = Number(process.argv.find(a => a.startsWith("--scale="))?.slice(8) ?? 1);
const N = {
  accounts: 20000 * scale, events: 200 * scale, registrationsPerEvent: 250, checkInRatio: 0.5,
  notifications: 60000 * scale, media: 6000 * scale, stories: 3000 * scale, audit: 150000 * scale,
};

function loaderFor(query, overrides = {}) {
  const modules = new Map();
  return function load(file) {
    file = resolve(file);
    if (modules.has(file)) return modules.get(file).exports;
    const m = { exports: {} };
    modules.set(file, m);
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const req = s => {
      if (Object.hasOwn(overrides, s)) return overrides[s];
      if (s === "server-only") return {};
      if (s === "@/lib/db") return { query, querySafe: query, getSql: () => { throw new Error("transactions are not measured here"); } };
      if (s.endsWith(".mjs")) return require(resolve(dirname(file), s));
      if (s.startsWith("@/")) return load(resolve(s.slice(2) + ".ts"));
      if (s.startsWith(".")) return load(resolve(dirname(file), s + ".ts"));
      return require(s);
    };
    vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(req, m, m.exports);
    return m.exports;
  };
}

async function seed(pg) {
  const q = (text, params) => pg.query(text, params);
  // Bulk load: skip triggers/FK checks (synthetic data is generated consistent); CHECKs still apply.
  await q("SET session_replication_role = replica");
  await q(`INSERT INTO uss.accounts(auth_provider_user_id,email,display_name,status,email_verified_at,created_at)
    SELECT 'perf-'||g,'perf-'||g||'@example.test','Runner '||g,CASE WHEN g%50=0 THEN 'suspended' ELSE 'active' END,now(),now()-make_interval(mins=>g)
    FROM generate_series(1,$1) g`, [N.accounts]);
  await q(`INSERT INTO uss.member_profiles(account_id,full_name) SELECT id,display_name FROM uss.accounts`);
  await q(`INSERT INTO uss.account_roles(account_id,role_id) SELECT a.id,r.id FROM uss.accounts a,uss.roles r WHERE r.code='member' ON CONFLICT DO NOTHING`);
  const staff = (await q("SELECT id FROM uss.accounts ORDER BY created_at DESC LIMIT 1")).rows[0].id;
  await q("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code='super_admin' ON CONFLICT DO NOTHING", [staff]);
  await q(`INSERT INTO uss.events(slug,title,starts_at,status) SELECT 'perf-event-'||g,'Perf Event '||g,now()-make_interval(days=>g),'completed' FROM generate_series(1,$1) g`, [N.events]);
  await q(`WITH acc AS (SELECT id,row_number() OVER (ORDER BY id) n FROM uss.accounts), ev AS (SELECT id,row_number() OVER (ORDER BY id) n FROM uss.events)
    INSERT INTO uss.event_registrations(event_id,account_id,status,registered_at,cancelled_at)
    SELECT ev.id,acc.id,CASE WHEN (ev.n+k)%20=0 THEN 'cancelled' ELSE 'confirmed' END,now()-make_interval(mins=>(ev.n*1000+k)::int),
      CASE WHEN (ev.n+k)%20=0 THEN now()-make_interval(mins=>(ev.n*1000+k)::int)+interval '1 hour' END
    FROM ev CROSS JOIN generate_series(1,$1) k JOIN acc ON acc.n=((ev.n*$1+k)%$2)+1 ON CONFLICT DO NOTHING`, [N.registrationsPerEvent, N.accounts]);
  await q(`INSERT INTO uss.check_ins(registration_id,event_id,checked_in_at,checked_in_by)
    SELECT r.id,r.event_id,r.registered_at+interval '1 day',$1 FROM uss.event_registrations r WHERE r.status='confirmed' AND random()<$2`, [staff, N.checkInRatio]);
  await q(`INSERT INTO uss.notification_deliveries(notification_type,account_id,recipient,idempotency_key,status,queued_at,schema_version,template_key,template_version,payload)
    SELECT 'member_welcome',a.id,a.email::text,'perf/'||g,CASE WHEN g%10=0 THEN 'failed' ELSE 'sent' END,now()-make_interval(secs=>g*30),1,'member_welcome',2,'{}'::jsonb
    FROM generate_series(1,$1) g JOIN LATERAL (SELECT id,email FROM uss.accounts OFFSET (g % 1000) LIMIT 1) a ON true`, [N.notifications]);
  await q(`INSERT INTO uss.media_assets(storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose,status,visibility,created_at)
    SELECT 'neon-s3','uss-media/perf-'||g||'.webp','image/webp',1000,10,10,$1,'cms','active','public',now()-make_interval(mins=>g) FROM generate_series(1,$2) g`, [staff, N.media]);
  await q("INSERT INTO uss.story_content_types(code,name) VALUES('story','Story') ON CONFLICT DO NOTHING");
  await q(`INSERT INTO uss.stories(slug,content_type,title,body,status,published_at,created_at,author_account_id)
    SELECT 'perf-story-'||g,'story','Perf story '||g,'[]'::jsonb,
      CASE WHEN g%3=0 THEN 'published' ELSE 'draft' END,CASE WHEN g%3=0 THEN now()-make_interval(mins=>g) END,now()-make_interval(mins=>g),$1
    FROM generate_series(1,$2) g`, [staff, N.stories]);
  await q(`INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,created_at)
    SELECT $1,CASE WHEN g%4=0 THEN 'member.barcode.looked_up' ELSE 'event.updated' END,'event',gen_random_uuid(),now()-make_interval(secs=>g) FROM generate_series(1,$2) g`, [staff, N.audit]);
  await q("SET session_replication_role = origin");
  await q("ANALYZE");
  return staff;
}

function summarize(plan) {
  const nodes = [];
  const walk = (node, depth) => {
    const label = node["Node Type"] + (node["Index Name"] ? `(${node["Index Name"]})` : node["Relation Name"] ? `(${node["Relation Name"]})` : "");
    nodes.push({ depth, label, rows: node["Actual Rows"], loops: node["Actual Loops"] });
    for (const child of node.Plans ?? []) walk(child, depth + 1);
  };
  walk(plan.Plan, 0);
  return { ms: plan["Execution Time"], seqScans: nodes.filter(n => n.label.startsWith("Seq Scan")).map(n => n.label), sorts: nodes.filter(n => n.label.startsWith("Sort")).length, indexes: [...new Set(nodes.filter(n => n.label.includes("Index")).map(n => n.label))] };
}

async function measure(label, upTo) {
  const pg = new PGlite({ extensions: { citext, pgcrypto } });
  const all = await loadMigrations(new URL("../../database/migrations/", import.meta.url));
  const migrations = all.filter(m => m.version <= upTo);
  await migrate({ query: (t, p) => pg.query(t, p).then(r => r.rows), transaction: s => pg.transaction(async tx => { for (const x of s) await tx.query(x.text, x.params); }) }, migrations);
  const staff = await seed(pg);
  let capture = null;
  const query = async (text, params = []) => {
    if (capture && /^\s*(WITH|SELECT)/i.test(text)) {
      const [row] = (await pg.query("EXPLAIN (ANALYZE, FORMAT JSON) " + text, params)).rows;
      capture.push(summarize(row["QUERY PLAN"][0]));
    }
    return (await pg.query(text, params)).rows;
  };
  const account = { id: (await pg.query("SELECT a.id FROM uss.accounts a JOIN uss.check_ins c ON true JOIN uss.event_registrations r ON r.id=c.registration_id AND r.account_id=a.id LIMIT 1")).rows[0].id, status: "active" };
  const load = loaderFor(query, { "@/lib/auth/guards": { requireActiveAccount: async () => account } });
  const eventId = (await pg.query("SELECT id FROM uss.events ORDER BY starts_at DESC LIMIT 1")).rows[0].id;
  const users = load("lib/admin-users/user-repository.ts"), userValidation = load("lib/admin-users/user-validation.ts");
  const registrations = load("lib/registrations/registration-repository.ts"), registrationValidation = load("lib/registrations/registration-validation.ts");
  const notifications = load("lib/notifications/notification-repository.ts"), notificationValidation = load("lib/notifications/notification-validation.ts");
  const media = load("lib/media/media-repository.ts"), mediaValidation = load("lib/media/media-validation.ts");
  const stories = load("lib/stories/story-repository.ts"), storyValidation = load("lib/stories/story-validation.ts");
  const audit = load("lib/audit/audit-repository.ts"), auditValidation = load("lib/audit/audit-validation.ts");
  const attendance = load("lib/checkin/member-attendance.ts");
  const cases = {
    "members: admin directory first page": () => users.listUsers(staff, userValidation.userFilters({})),
    "members: display-name prefix search": () => users.listUsers(staff, userValidation.userFilters({ search: "Runner 19" })),
    "participants: event roster page": () => registrations.listRegistrations(staff, true, registrationValidation.filters({ eventId }, "managed", true)),
    "notifications: operations list page": () => notifications.listNotifications(staff, notificationValidation.filters({})),
    "notifications: failed filter": () => notifications.listNotifications(staff, notificationValidation.filters({ status: "failed" })),
    "media: library page": () => media.listAssets(staff, mediaValidation.filters({})),
    "stories: managed page": () => stories.listStories(storyValidation.filters({}, true), staff),
    "audit: last 30 days page": () => audit.readAudit(staff, true, auditValidation.validateAuditFilters({})),
    "attendance: own history page": () => attendance.readOwnAttendance(undefined),
    "lookup quota: original volatile-only predicate": () => query("SELECT count(*) FROM uss.audit_logs WHERE actor_account_id=$1 AND action IN ('member.barcode.looked_up','member.id.looked_up') AND created_at>clock_timestamp()-interval '1 minute'", [staff]),
    "lookup quota: D5.5 predicate (adds implied stable bound)": () => query("SELECT count(*) FROM uss.audit_logs WHERE actor_account_id=$1 AND action IN ('member.barcode.looked_up','member.id.looked_up') AND created_at>statement_timestamp()-interval '1 minute' AND created_at>clock_timestamp()-interval '1 minute'", [staff]),
  };
  const results = {};
  for (const [name, run] of Object.entries(cases)) {
    capture = [];
    try { await run(); } catch (error) { capture.push({ error: error?.code ?? error?.message ?? String(error) }); }
    results[name] = capture;
    capture = null;
  }
  await pg.close();
  return { label, results };
}

let before, after;
try {
  before = await measure("schema <= 028", "028");
  after = await measure("schema with 029", "999");
} catch (error) {
  console.error("Measurement failed:", error?.message ?? error, error?.detail ?? "");
  process.exit(1);
}
for (const name of Object.keys(before.results)) {
  console.log("\n## " + name);
  for (const run of [before, after]) for (const plan of run.results[name]) console.log(`  [${run.label}] ` + JSON.stringify(plan));
}
console.log("\nSynthetic volumes:", JSON.stringify(N));
