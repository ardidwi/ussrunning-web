// Synthetic, clearly fictional seed data for the signed-in harness. No real people, emails or secrets.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { seedRaces } from "./race-seed.mjs";

export const PERSONAS = Object.freeze({
  member: { providerId: "e2e-provider-member", email: "member@e2e.example.test", name: "Rani Lari", status: "active", role: "member", complete: true },
  incomplete: { providerId: "e2e-provider-incomplete", email: "incomplete@e2e.example.test", name: "Budi Baru", status: "active", role: "member", complete: false },
  suspended: { providerId: "e2e-provider-suspended", email: "suspended@e2e.example.test", name: "Sari Suspended", status: "suspended", role: "member", complete: true },
  deactivated: { providerId: "e2e-provider-deactivated", email: "deactivated@e2e.example.test", name: "Dewi Closed", status: "deactivated", role: "member", complete: false },
  unverified: { providerId: "e2e-provider-unverified", email: "unverified@e2e.example.test", name: "Uji Pending", status: "pending_verification", role: "member", complete: false },
  admin: { providerId: "e2e-provider-admin", email: "admin@e2e.example.test", name: "Adi Admin", status: "active", role: "admin", complete: true },
  super_admin: { providerId: "e2e-provider-super", email: "root@e2e.example.test", name: "Sasa Super", status: "active", role: "super_admin", complete: true },
  // Lifecycle spec (AUDIT-01): every completion field except the privacy acknowledgment, i.e. an account that
  // signed up outside /join. And a second complete runner who lands on the waitlist.
  consent: { providerId: "e2e-provider-consent", email: "consent@e2e.example.test", name: "Citra Consent", status: "active", role: "member", complete: true, privacy: false },
  waitlister: { providerId: "e2e-provider-waitlister", email: "waitlister@e2e.example.test", name: "Wawan Waitlist", status: "active", role: "member", complete: true },
  // P0b journey: its own complete member, so its registration does not reshape the seeded member's activity.
  journey: { providerId: "e2e-provider-journey", email: "journey@e2e.example.test", name: "Raka Rute", status: "active", role: "member", complete: true },
  // P0b journey: just signed up from a run page (pending, profile filled in), privacy still to acknowledge.
  joiner: { providerId: "e2e-provider-joiner", email: "joiner@e2e.example.test", name: "Joko Join", status: "pending_verification", role: "member", complete: true, privacy: false },
});

async function complete(query, accountId, name) {
  await query(`INSERT INTO uss.member_profiles(account_id,full_name,phone,emergency_contact_name,emergency_contact_phone)
    VALUES($1,$2,'+12025550100','Synthetic Contact','+12025550101')
    ON CONFLICT(account_id) DO UPDATE SET full_name=excluded.full_name,phone=excluded.phone,
      emergency_contact_name=excluded.emergency_contact_name,emergency_contact_phone=excluded.emergency_contact_phone`, [accountId, name]);
  const id = randomUUID();
  await query(`INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose)
    VALUES($1,'memory-test',$2,'image/webp',100,512,512,$3,'member_avatar')`, [id, `member-avatars/${id}.webp`, accountId]);
  await query("UPDATE uss.member_profiles SET avatar_status='approved',avatar_media_id=$2 WHERE account_id=$1", [accountId, id]);
  await query("UPDATE uss.member_profiles SET privacy_consent_at=now() WHERE account_id=$1", [accountId]).catch(() => null);
}

export async function seed(query) {
  const ids = {};
  for (const [key, p] of Object.entries(PERSONAS)) {
    const [row] = await query(`INSERT INTO uss.accounts(auth_provider_user_id,email,display_name,status,email_verified_at)
      VALUES($1,$2,$3,$4,CASE WHEN $4='pending_verification' THEN NULL ELSE now() END) RETURNING id`, [p.providerId, p.email, p.name, p.status]);
    ids[key] = row.id;
    await query("SELECT uss.ensure_member_role($1)", [row.id]).catch(() => null);
    if (p.role !== "member") await query("INSERT INTO uss.account_roles(account_id,role_id) SELECT $1,id FROM uss.roles WHERE code=$2 ON CONFLICT DO NOTHING", [row.id, p.role]);
    if (p.complete) await complete(query, row.id, p.name);
    if (p.privacy === false) await query("UPDATE uss.member_profiles SET privacy_consent_at=NULL WHERE account_id=$1", [row.id]);
    else await query("INSERT INTO uss.member_profiles(account_id,full_name) VALUES($1,$2) ON CONFLICT DO NOTHING", [row.id, p.name]);
  }
  const event = async (title, startsIn, extra = {}) => (await query(
    `INSERT INTO uss.events(slug,title,starts_at,ends_at,status,capacity,venue_name,timezone,checkin_enabled,checkin_opens_at,checkin_closes_at)
     VALUES($1,$2,now()+$3::interval,now()+$3::interval+interval '3 hours',$4,$5,$6,'Asia/Jakarta',$7,now()-interval '1 day',now()+interval '30 days') RETURNING id`,
    [randomUUID(), title, startsIn, extra.status ?? "registration_open", extra.capacity ?? null, extra.venue ?? "GBK Senayan, Gate 5", extra.checkin ?? false]))[0].id;
  const register = async (eventId, accountId, status = "confirmed") => (await query(
    "INSERT INTO uss.event_registrations(event_id,account_id,status,cancelled_at) VALUES($1,$2,$3,CASE WHEN $3='cancelled' THEN now() END) RETURNING id", [eventId, accountId, status]))[0].id;

  // Upcoming operations: capacity, waitlist and a ready Event Pass for the member persona.
  const saturday = await event("Saturday Long Run: Senayan Loop", "3 days", { capacity: 40, checkin: true });
  const midweek = await event("Midweek Tempo Session", "6 days", { status: "published", venue: "Taman Menteng" });
  const regSaturday = await register(saturday, ids.member);
  await query("INSERT INTO uss.event_passes(registration_id,event_id,token_hash,format_version,token_key_id) VALUES($1,$2,$3,1,'e2e')",
    [regSaturday, saturday, createHash("sha256").update(randomBytes(32)).digest("hex")]).catch(() =>
    query("INSERT INTO uss.event_passes(registration_id,token_hash) VALUES($1,$2)", [regSaturday, createHash("sha256").update(randomBytes(32)).digest("hex")]));
  await register(midweek, ids.member, "waitlisted");
  for (let i = 0; i < 12; i++) {
    const [extra] = await query("INSERT INTO uss.accounts(auth_provider_user_id,email,status,email_verified_at) VALUES($1,$2,'active',now()) RETURNING id", [`e2e-crowd-${i}`, `crowd-${i}@e2e.example.test`]);
    await register(saturday, extra.id, i < 9 ? "confirmed" : i < 11 ? "waitlisted" : "cancelled");
  }
  // Attendance history: three consecutive weeks of check-ins for the member persona.
  for (const [title, weeksAgo] of [["Sunday Social Run", 0], ["Kota Tua Heritage Run", 1], ["Car Free Day 10K", 2]]) {
    const past = await event(title, `-${weeksAgo * 7 + 1} days`, { status: "registration_closed" });
    const reg = await register(past, ids.member);
    await query("INSERT INTO uss.check_ins(registration_id,event_id,checked_in_at,checked_in_by) VALUES($1,$2,now()-make_interval(days=>$3::int),$4)", [reg, past, weeksAgo * 7 + 1, ids.admin]);
  }
  // Operations signals: one failed email and one photo waiting for review.
  await query(`UPDATE uss.notification_deliveries SET status='failed',failed_at=now(),attempt_count=3,retryable=false,
     last_error_code='EMAIL_DELIVERY_FAILED',provider='resend'
     WHERE id=(SELECT id FROM uss.notification_deliveries WHERE schema_version=1 AND cancelled_at IS NULL ORDER BY queued_at LIMIT 1)`).catch(() => null);
  const reviewId = randomUUID();
  await query(`INSERT INTO uss.media_assets(id,storage_provider,storage_key,mime_type,byte_size,width,height,uploaded_by,purpose)
    VALUES($1,'memory-test',$2,'image/webp',100,512,512,$3,'member_avatar')`, [reviewId, `member-avatars/${reviewId}.webp`, ids.incomplete]);
  await query("UPDATE uss.member_profiles SET avatar_status='pending_review',avatar_media_id=$2 WHERE account_id=$1", [ids.incomplete, reviewId]).catch(() => null);
  // 039 race screens: opt-in only, so the default suites keep the production default (both switches OFF).
  if (process.env.USS_E2E_RACES === "1") await seedRaces(query, ids);
  return ids;
}
