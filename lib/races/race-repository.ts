import "server-only";
import { query } from "@/lib/db";
import { rolesForPermission } from "@/lib/authz/permissions";
import { POPULAR_EDITIONS_SQL, ELIGIBLE_ENTRY_SQL, type PopularEdition } from "./popular-sql";
import type { CatalogEdition, CatalogFilters, StaffCatalogEdition, DraftEdition, EntryView, HubEdition, HubMonth, ImportRowInput, OwnProposal, PendingProposal, CohortView } from "./race-types";

// SQL is developer-owned; every external value is a parameter. The actor's state and roles are re-read from the
// database in the same statement as the read or write (spec section 9), never taken from the request.
const TODAY = `(now() AT TIME ZONE 'Asia/Jakarta')::date`;
const member = `SELECT a.id FROM uss.accounts a WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL`;
const staff = `SELECT a.id FROM uss.accounts a WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL
  AND EXISTS(SELECT 1 FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id WHERE ar.account_id=a.id AND r.code=ANY($2::text[]))`;
const readRoles = () => rolesForPermission("races.read");
const manageRoles = () => rolesForPermission("races.catalog.manage");
const ymd = (c: string) => `to_char(${c},'YYYY-MM-DD')`;
const sources = (where: string, all = false) => `COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',rs.kind,'url',rs.normalized_url,'reviewState',rs.review_state) ORDER BY rs.kind,rs.created_at,rs.id)
  FROM uss.race_sources rs WHERE ${where}${all ? "" : " AND rs.review_state IN ('unreviewed','verified')"}),'[]'::jsonb)`;
const entryProjection = `jsonb_build_object('id',e.id,'state',e.state,'targetKind',e.target_kind,'targetSeconds',e.target_seconds,
  'supportInterest',e.support_interest,'version',e.version,'editionId',ed.id,'raceName',s.canonical_name,'editionLabel',ed.edition_label,
  'startDate',${ymd("ed.local_start_date")},'endDate',${ymd("ed.local_end_date")},'city',ed.city,'editionStatus',ed.status,'timezone',ed.timezone,
  'categoryId',c.id,'categoryLabel',c.category_label,'discipline',c.discipline,'distanceM',c.distance_m::text,
  'sources',${sources("rs.edition_id=ed.id")})`;
const entryJoins = `JOIN uss.race_editions ed ON ed.id=e.edition_id JOIN uss.race_series s ON s.id=ed.series_id
  JOIN uss.race_categories c ON c.id=e.category_id AND c.edition_id=e.edition_id`;

export function isUniqueViolation(e: unknown): boolean {
  return Boolean(e && typeof e === "object" && "code" in e && (e as { code: unknown }).code === "23505");
}

// ---------- Member reads ----------
export async function readToday(): Promise<string> {
  return (await query<{ d: string }>(`SELECT ${ymd(TODAY)} d`))[0].d;
}

export async function readOwnRaces(actor: string): Promise<{ authorized: boolean; today: string; entries: EntryView[]; proposals: OwnProposal[]; instagram: { handle: string | null; noAccount: boolean } }> {
  return (await query<{ authorized: boolean; today: string; entries: EntryView[]; proposals: OwnProposal[]; instagram: { handle: string | null; noAccount: boolean } }>(
    `WITH me AS (${member}) SELECT EXISTS(SELECT 1 FROM me) authorized, ${ymd(TODAY)} today,
      COALESCE((SELECT jsonb_agg(${entryProjection} ORDER BY ed.local_start_date NULLS LAST, ed.id) FROM uss.race_entries e ${entryJoins}
        WHERE e.account_id=(SELECT id FROM me)),'[]'::jsonb) entries,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'raceName',p.race_name,'startDate',${ymd("p.local_start_date")},'city',p.city,
          'categoryLabel',p.category_label,'state',p.state,'reviewReason',p.review_reason,'createdAt',${ymd("p.created_at")}) ORDER BY p.created_at DESC, p.id)
        FROM uss.race_proposals p WHERE p.submitted_by=(SELECT id FROM me) AND p.state IN ('pending','rejected')),'[]'::jsonb) proposals,
      jsonb_build_object('handle',(SELECT NULLIF(btrim(mp.instagram_handle),'') FROM uss.member_profiles mp WHERE mp.account_id=(SELECT id FROM me)),
        'noAccount',EXISTS(SELECT 1 FROM uss.member_race_preferences pr WHERE pr.account_id=(SELECT id FROM me) AND pr.instagram_state='no_account')) instagram`,
    [actor],
  ))[0];
}

export async function readOwnEntry(actor: string, entryId: string): Promise<{ authorized: boolean; today: string; entry: EntryView | null }> {
  return (await query<{ authorized: boolean; today: string; entry: EntryView | null }>(
    `WITH me AS (${member}) SELECT EXISTS(SELECT 1 FROM me) authorized, ${ymd(TODAY)} today,
      (SELECT ${entryProjection} FROM uss.race_entries e ${entryJoins} WHERE e.id=$2::uuid AND e.account_id=(SELECT id FROM me)) entry`,
    [actor, entryId],
  ))[0];
}

const catalogProjection = `jsonb_build_object('editionId',ed.id,'raceName',s.canonical_name,'editionLabel',ed.edition_label,
  'startDate',${ymd("ed.local_start_date")},'endDate',${ymd("ed.local_end_date")},'city',ed.city,'timezone',ed.timezone,
  'sources',${sources("rs.edition_id=ed.id")},
  'categories',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'label',c.category_label,'discipline',c.discipline,'distanceM',c.distance_m::text)
    ORDER BY c.distance_m, c.category_label, c.id) FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active'),'[]'::jsonb))`;
const catalogVisible = `ed.status='published' AND s.archived_at IS NULL AND (ed.local_start_date IS NULL OR ed.local_start_date >= ${TODAY})
  AND EXISTS(SELECT 1 FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active')`;

/** Published upcoming editions only (searchRaceCatalog). q is matched as plain text, never as a pattern. */
export async function searchCatalog(actor: string, q: string, discipline: string | null, limit: number): Promise<{ authorized: boolean; items: CatalogEdition[] }> {
  return (await query<{ authorized: boolean; items: CatalogEdition[] }>(
    `WITH me AS (${member}), page AS (SELECT ${catalogProjection} data, ed.local_start_date, ed.id FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
      WHERE EXISTS(SELECT 1 FROM me) AND ${catalogVisible}
        AND ($2::text = '' OR strpos(lower(s.canonical_name || ' ' || coalesce(ed.city,'') || ' ' || ed.edition_label), lower($2::text)) > 0)
        AND ($3::text IS NULL OR EXISTS(SELECT 1 FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active' AND c.discipline=$3::text))
      ORDER BY ed.local_start_date NULLS LAST, ed.id LIMIT $4)
     SELECT EXISTS(SELECT 1 FROM me) authorized, COALESCE((SELECT jsonb_agg(data ORDER BY local_start_date NULLS LAST, id) FROM page),'[]'::jsonb) items`,
    [actor, q, discipline, limit],
  ))[0];
}

export async function readCatalogEdition(actor: string, editionId: string): Promise<{ authorized: boolean; edition: CatalogEdition | null }> {
  return (await query<{ authorized: boolean; edition: CatalogEdition | null }>(
    `WITH me AS (${member}) SELECT EXISTS(SELECT 1 FROM me) authorized,
      (SELECT ${catalogProjection} FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE ed.id=$2::uuid AND ${catalogVisible}) edition`,
    [actor, editionId],
  ))[0];
}

/** R1-C: aggregate counts only, threshold applied in SQL (popular-sql.ts). */
export async function readPopular(limit: number, discipline: string | null = null): Promise<PopularEdition[]> {
  return query<PopularEdition>(POPULAR_EDITIONS_SQL, [await readToday(), limit, discipline]);
}

// ---------- Member writes ----------
export async function insertOwnEntry(actor: string, v: { categoryId: string; state: string; targetKind: string; targetSeconds: number | null; supportInterest: boolean }) {
  return (await query<{ authorized: boolean; found: boolean; id: string | null }>(
    `WITH me AS (${member}),
      cat AS (SELECT c.id, c.edition_id FROM uss.race_categories c JOIN uss.race_editions ed ON ed.id=c.edition_id JOIN uss.race_series s ON s.id=ed.series_id
        WHERE c.id=$2::uuid AND c.state='active' AND ${catalogVisible}),
      up AS (INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,target_seconds,support_interest)
        SELECT me.id, cat.edition_id, cat.id, $3::text, $4::text, $5::int, $6::boolean FROM me, cat
        ON CONFLICT (account_id, category_id) DO UPDATE SET state=EXCLUDED.state, target_kind=EXCLUDED.target_kind, target_seconds=EXCLUDED.target_seconds,
          support_interest=EXCLUDED.support_interest, withdrawn_at=NULL, updated_at=now(), version=uss.race_entries.version+1
        WHERE uss.race_entries.state='withdrawn'
        RETURNING id),
      rev AS (INSERT INTO uss.race_target_revisions(entry_id,target_kind,target_seconds,actor_account_id) SELECT up.id, $4::text, $5::int, $1 FROM up)
     SELECT EXISTS(SELECT 1 FROM me) authorized, EXISTS(SELECT 1 FROM cat) found, (SELECT id FROM up) id`,
    [actor, v.categoryId, v.state, v.targetKind, v.targetSeconds, v.supportInterest],
  ))[0];
}

export async function updateOwnEntry(actor: string, v: { id: string; version: number; state: string; targetKind: string; targetSeconds: number | null; supportInterest: boolean }) {
  return (await query<{ found: boolean; withdrawn: boolean; version: number | null }>(
    `WITH me AS (${member}),
      old AS (SELECT e.id, e.state, e.target_kind, e.target_seconds FROM uss.race_entries e, me WHERE e.id=$2::uuid AND e.account_id=me.id),
      up AS (UPDATE uss.race_entries e SET state=$4::text, target_kind=$5::text, target_seconds=$6::int, support_interest=$7::boolean, updated_at=now(), version=e.version+1
        FROM old WHERE e.id=old.id AND e.version=$3::int AND e.state<>'withdrawn' RETURNING e.id, e.version),
      rev AS (INSERT INTO uss.race_target_revisions(entry_id,target_kind,target_seconds,actor_account_id)
        SELECT up.id, $5::text, $6::int, $1 FROM up, old WHERE old.target_kind IS DISTINCT FROM $5::text OR old.target_seconds IS DISTINCT FROM $6::int)
     SELECT EXISTS(SELECT 1 FROM old) found, COALESCE((SELECT state='withdrawn' FROM old),false) withdrawn, (SELECT version FROM up) version`,
    [actor, v.id, v.version, v.state, v.targetKind, v.targetSeconds, v.supportInterest],
  ))[0];
}

export async function withdrawOwnEntry(actor: string, id: string, version: number) {
  return (await query<{ found: boolean; version: number | null }>(
    `WITH me AS (${member}), old AS (SELECT e.id FROM uss.race_entries e, me WHERE e.id=$2::uuid AND e.account_id=me.id),
      up AS (UPDATE uss.race_entries e SET state='withdrawn', withdrawn_at=now(), updated_at=now(), version=e.version+1
        FROM old WHERE e.id=old.id AND e.version=$3::int AND e.state<>'withdrawn' RETURNING e.version)
     SELECT EXISTS(SELECT 1 FROM old) found, (SELECT version FROM up) version`,
    [actor, id, version],
  ))[0];
}

export const MAX_PENDING_PROPOSALS = 5;
export async function insertProposal(actor: string, v: { raceName: string; startDate: string | null; city: string | null; categoryLabel: string; discipline: string; distanceM: string; entryState: string; targetKind: string; targetSeconds: number | null; supportInterest: boolean; sources: { kind: string; original: string; normalized: string }[] }) {
  return (await query<{ authorized: boolean; limited: boolean; id: string | null }>(
    `WITH me AS (${member}), pending AS (SELECT count(*) n FROM uss.race_proposals p WHERE p.submitted_by=$1 AND p.state='pending'),
      p AS (INSERT INTO uss.race_proposals(submitted_by,race_name,normalized_name,local_start_date,city,category_label,discipline,distance_m,entry_state,target_kind,target_seconds,support_interest)
        SELECT me.id, btrim($2::text), lower(btrim($2::text)), $3::date, $4::text, $5::text, $6::text, $7::numeric, $8::text, $9::text, $10::int, $11::boolean
        FROM me, pending WHERE pending.n < ${MAX_PENDING_PROPOSALS} RETURNING id),
      src AS (INSERT INTO uss.race_sources(proposal_id,kind,original_url,normalized_url,submitted_by)
        SELECT p.id, x.kind, x.original, x.normalized, $1 FROM p, jsonb_to_recordset($12::jsonb) AS x(kind text, original text, normalized text))
     SELECT EXISTS(SELECT 1 FROM me) authorized, (SELECT n >= ${MAX_PENDING_PROPOSALS} FROM pending) limited, (SELECT id FROM p) id`,
    [actor, v.raceName, v.startDate, v.city, v.categoryLabel, v.discipline, v.distanceM, v.entryState, v.targetKind, v.targetSeconds, v.supportInterest, JSON.stringify(v.sources)],
  ))[0];
}

export async function insertNoInstagram(actor: string) {
  return (await query<{ authorized: boolean }>(
    `WITH me AS (${member}), ins AS (INSERT INTO uss.member_race_preferences(account_id,instagram_state) SELECT id,'no_account' FROM me ON CONFLICT (account_id) DO NOTHING)
     SELECT EXISTS(SELECT 1 FROM me) authorized`,
    [actor],
  ))[0];
}

// ---------- Staff reads (races.read) ----------
export async function readHubMonth(actor: string, month: string, discipline: string | null, state: string | null): Promise<HubMonth> {
  return (await query<{ r: HubMonth }>("SELECT uss.race_hub_month($1,$2::date,$3,$4) AS r", [actor, month, discipline, state]))[0].r;
}

/** Edition cards for one month with the race_hub_month predicate, so card counts and headline counts agree. */
export async function readHubEditions(actor: string, month: string, discipline: string | null, state: string | null, requestedPage: number, pageSize: number): Promise<{ authorized: boolean; page: number; pages: number; items: HubEdition[] }> {
  return (await query<{ authorized: boolean; page: number; pages: number; items: HubEdition[] }>(
    `WITH auth AS (${staff}),
      eligible AS (SELECT e.id, e.account_id, e.edition_id, e.category_id, e.state, e.support_interest
        FROM uss.race_entries e JOIN uss.race_editions ed ON ed.id=e.edition_id
        JOIN uss.race_categories c ON c.id=e.category_id AND c.edition_id=e.edition_id JOIN uss.accounts a ON a.id=e.account_id
        WHERE EXISTS(SELECT 1 FROM auth) AND ${ELIGIBLE_ENTRY_SQL}
          AND ed.local_start_date >= $3::date AND ed.local_start_date < ($3::date + interval '1 month')::date
          AND ($4::text IS NULL OR c.discipline=$4::text) AND ($5::text IS NULL OR e.state=$5::text)),
      grouped AS (SELECT ed.id, ed.local_start_date, count(DISTINCT x.account_id) runners, count(*) entries,
          count(*) FILTER (WHERE x.state='registered') registered, count(*) FILTER (WHERE x.state='planning') planning,
          count(DISTINCT x.account_id) FILTER (WHERE x.support_interest) support
        FROM eligible x JOIN uss.race_editions ed ON ed.id=x.edition_id GROUP BY ed.id),
      totals AS (SELECT greatest(1,ceil(count(*)::numeric/$7::int)::int) pages FROM grouped),
      selected AS (SELECT least(pages,$6::int) page,pages FROM totals),
      page_rows AS (SELECT * FROM grouped ORDER BY local_start_date,id
        LIMIT $7 OFFSET (SELECT (page-1)*$7::int FROM selected)),
      cards AS (SELECT ed.id, ed.local_start_date, jsonb_build_object('editionId',ed.id,'raceName',s.canonical_name,'editionLabel',ed.edition_label,
          'startDate',${ymd("ed.local_start_date")},'endDate',${ymd("ed.local_end_date")},'city',ed.city,
          'runners',p.runners,'entries',p.entries,'registered',p.registered,'planning',p.planning,'supportRunners',p.support,
          'categories',(SELECT jsonb_agg(jsonb_build_object('label',c.category_label,'discipline',c.discipline,'entries',(SELECT count(*) FROM eligible y WHERE y.category_id=c.id))
             ORDER BY c.distance_m, c.category_label) FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active'),
          'sources',${sources("rs.edition_id=ed.id")}) data
        FROM page_rows p JOIN uss.race_editions ed ON ed.id=p.id JOIN uss.race_series s ON s.id=ed.series_id)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, selected.*,
       COALESCE((SELECT jsonb_agg(data ORDER BY local_start_date, id) FROM cards),'[]'::jsonb) items FROM selected`,
    [actor, readRoles(), month, discipline, state, requestedPage, pageSize],
  ))[0];
}

// The new staff catalog uses the same tables and current-role grant checks as the existing Race Hub reads.
// Staff with races.read already see per-race counts in Member activity, so the catalog shows the actual count too
// (owner decision 2026-12-17). The min-5 rule stays on the member-facing "Popular with USS runners" list only.
const staffCatalogProjection = `(${catalogProjection}) || jsonb_build_object('status',ed.status,'activeMembers',
  (SELECT count(DISTINCT e.account_id)::int
   FROM uss.race_entries e JOIN uss.race_categories c ON c.id=e.category_id AND c.edition_id=e.edition_id
   JOIN uss.accounts a ON a.id=e.account_id WHERE e.edition_id=ed.id AND ${ELIGIBLE_ENTRY_SQL}))`;

export async function readStaffCatalog(actor: string, filters: CatalogFilters, requestedPage: number, pageSize: number) {
  return (await query<{ authorized: boolean; total: number; page: number; pages: number; items: StaffCatalogEdition[] }>(
    `WITH auth AS (${staff}),
      matched AS (
        SELECT ed.id, ed.local_start_date FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
        WHERE EXISTS(SELECT 1 FROM auth) AND ($3::text='all' OR ed.status=$3::text)
          AND ($4::text='' OR strpos(lower(s.canonical_name || ' ' || coalesce(ed.city,'')),lower($4::text))>0)
          AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM uss.race_categories c
            WHERE c.edition_id=ed.id AND c.state='active' AND c.discipline=$5::text))
          AND ($6::date IS NULL OR ed.local_start_date >= $6::date)
          AND ($7::date IS NULL OR ed.local_start_date <= $7::date)
      ),
      totals AS (SELECT count(*)::int total, greatest(1,ceil(count(*)::numeric/$9::int)::int) pages FROM matched),
      selected AS (SELECT total,pages,least(pages,$10::int) page FROM totals),
      page_rows AS (
        SELECT m.id,row_number() OVER (ORDER BY
          CASE WHEN $8::text='date-desc' THEN m.local_start_date END DESC NULLS LAST,
          CASE WHEN $8::text='date-asc' THEN m.local_start_date END ASC NULLS LAST,m.id) position
        FROM matched m ORDER BY position
        LIMIT $9 OFFSET (SELECT (page-1)*$9::int FROM selected)
      )
      SELECT EXISTS(SELECT 1 FROM auth) authorized, selected.*,
        coalesce((SELECT jsonb_agg(${staffCatalogProjection} ORDER BY p.position)
          FROM page_rows p JOIN uss.race_editions ed ON ed.id=p.id JOIN uss.race_series s ON s.id=ed.series_id),'[]'::jsonb) items
      FROM selected`,
    [actor, readRoles(), filters.status, filters.q, filters.discipline, filters.from, filters.to, filters.sort, pageSize, requestedPage],
  ))[0];
}

export async function readStaffCatalogEdition(actor: string, editionId: string) {
  return (await query<{ authorized: boolean; edition: StaffCatalogEdition | null }>(
    `WITH auth AS (${staff})
      SELECT EXISTS(SELECT 1 FROM auth) authorized,
        (SELECT ${staffCatalogProjection} FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
          WHERE ed.id=$3::uuid AND EXISTS(SELECT 1 FROM auth)) edition`,
    [actor, readRoles(), editionId],
  ))[0];
}

export async function readReviewQueue(actor: string): Promise<{ authorized: boolean; proposals: PendingProposal[]; drafts: DraftEdition[]; datesToReview: DraftEdition[] }> {
  const draftProjection = `jsonb_build_object('editionId',ed.id,'version',ed.version,'status',ed.status,'raceName',s.canonical_name,'editionLabel',ed.edition_label,
    'startDate',${ymd("ed.local_start_date")},'endDate',${ymd("ed.local_end_date")},'city',ed.city,
    'categories',COALESCE((SELECT jsonb_agg(jsonb_build_object('label',c.category_label,'discipline',c.discipline,'distanceM',c.distance_m::text) ORDER BY c.distance_m,c.category_label)
      FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active'),'[]'::jsonb),
    'sources',${sources("rs.edition_id=ed.id")},
    'imported',(SELECT jsonb_build_object('foundIn',al.change_summary->>'foundIn','sheetStatus',al.change_summary->>'sheetStatus','line',al.change_summary->'line')
      FROM uss.audit_logs al WHERE al.entity_type='race_edition' AND al.entity_id=ed.id AND al.action='race.catalog_imported' ORDER BY al.created_at DESC LIMIT 1),
    'createdAt',${ymd("ed.created_at")})`;
  return (await query<{ authorized: boolean; proposals: PendingProposal[]; drafts: DraftEdition[]; datesToReview: DraftEdition[] }>(
    `WITH auth AS (${staff}) SELECT EXISTS(SELECT 1 FROM auth) authorized,
      COALESCE((SELECT jsonb_agg(x ORDER BY (x->>'createdAt'), (x->>'id')) FROM (SELECT jsonb_build_object('id',p.id,'version',p.version,'raceName',p.race_name,
          'startDate',${ymd("p.local_start_date")},'city',p.city,'categoryLabel',p.category_label,'discipline',p.discipline,'distanceM',p.distance_m::text,
          'sources',${sources("rs.proposal_id=p.id", true)},'createdAt',${ymd("p.created_at")}) x
        FROM uss.race_proposals p WHERE EXISTS(SELECT 1 FROM auth) AND p.state='pending' ORDER BY p.created_at, p.id LIMIT 50) q),'[]'::jsonb) proposals,
      COALESCE((SELECT jsonb_agg(d ORDER BY o, i) FROM (SELECT ${draftProjection} d, ed.local_start_date o, ed.id i FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
        WHERE EXISTS(SELECT 1 FROM auth) AND ed.status='draft' ORDER BY ed.local_start_date NULLS LAST, ed.id LIMIT 200) q),'[]'::jsonb) drafts,
      COALESCE((SELECT jsonb_agg(d ORDER BY i) FROM (SELECT ${draftProjection} d, ed.id i FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id
        WHERE EXISTS(SELECT 1 FROM auth) AND (ed.status='postponed' OR (ed.local_start_date IS NULL AND ed.status IN ('draft','published'))) LIMIT 50) q),'[]'::jsonb) "datesToReview"`,
    [actor, readRoles()],
  ))[0];
}

/** Purpose-limited cohort (D03): name, USS Member ID, member Instagram, category, self-reported status, target, interest. */
export async function readCohort(actor: string, editionId: string): Promise<CohortView> {
  return (await query<CohortView>(
    `WITH auth AS (${staff}),
      ed AS (SELECT ed.*, s.canonical_name FROM uss.race_editions ed JOIN uss.race_series s ON s.id=ed.series_id WHERE ed.id=$3::uuid AND EXISTS(SELECT 1 FROM auth)),
      eligible AS (SELECT e.*, c.category_label, c.discipline, c.distance_m FROM uss.race_entries e JOIN ed ON ed.id=e.edition_id
        JOIN uss.race_categories c ON c.id=e.category_id AND c.edition_id=e.edition_id JOIN uss.accounts a ON a.id=e.account_id
        WHERE ${ELIGIBLE_ENTRY_SQL})
     SELECT EXISTS(SELECT 1 FROM auth) authorized,
      (SELECT jsonb_build_object('editionId',ed.id,'raceName',ed.canonical_name,'editionLabel',ed.edition_label,'status',ed.status,
        'startDate',${ymd("ed.local_start_date")},'endDate',${ymd("ed.local_end_date")},'city',ed.city,'sources',${sources("rs.edition_id=ed.id")}) FROM ed) edition,
      jsonb_build_object('entries',(SELECT count(*) FROM eligible),'runners',(SELECT count(DISTINCT account_id) FROM eligible),
        'registered',(SELECT count(*) FROM eligible WHERE state='registered'),'planning',(SELECT count(*) FROM eligible WHERE state='planning'),
        'supportRunners',(SELECT count(DISTINCT account_id) FROM eligible WHERE support_interest)) totals,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('label',c.category_label,'discipline',c.discipline,'distanceM',c.distance_m::text,
          'entries',(SELECT count(*) FROM eligible y WHERE y.category_id=c.id)) ORDER BY c.distance_m, c.category_label)
        FROM uss.race_categories c WHERE c.edition_id=(SELECT id FROM ed) AND c.state='active'),'[]'::jsonb) categories,
      COALESCE((SELECT jsonb_agg(r ORDER BY (r->>'categoryLabel'), (r->>'name'), (r->>'entryId')) FROM (SELECT jsonb_build_object('entryId',x.id,
          'name',COALESCE(NULLIF(btrim(p.full_name),''),a.display_name),'memberId',uss.format_member_number(a.member_number),
          'instagram',NULLIF(btrim(p.instagram_handle),''),'categoryLabel',x.category_label,'state',x.state,'targetKind',x.target_kind,
          'targetSeconds',x.target_seconds,'distanceM',x.distance_m::text,'supportInterest',x.support_interest) r
        FROM eligible x JOIN uss.accounts a ON a.id=x.account_id LEFT JOIN uss.member_profiles p ON p.account_id=a.id LIMIT 200) q),'[]'::jsonb) runners`,
    [actor, readRoles(), editionId],
  ))[0];
}

/** Which (normalized race name, edition label) pairs already exist, for the import preview. */
export async function readExistingEditions(actor: string, keys: { name: string; label: string }[]): Promise<{ authorized: boolean; existing: { name: string; label: string; status: string }[]; series: string[] }> {
  return (await query<{ authorized: boolean; existing: { name: string; label: string; status: string }[]; series: string[] }>(
    `WITH auth AS (${staff}), k AS (SELECT * FROM jsonb_to_recordset($3::jsonb) AS k(name text, label text))
     SELECT EXISTS(SELECT 1 FROM auth) authorized,
      COALESCE((SELECT jsonb_agg(DISTINCT jsonb_build_object('name',s.normalized_name,'label',lower(btrim(ed.edition_label)),'status',ed.status))
        FROM k JOIN uss.race_series s ON s.normalized_name=k.name JOIN uss.race_editions ed ON ed.series_id=s.id AND lower(btrim(ed.edition_label))=k.label
        WHERE EXISTS(SELECT 1 FROM auth)),'[]'::jsonb) existing,
      COALESCE((SELECT jsonb_agg(DISTINCT s.normalized_name) FROM k JOIN uss.race_series s ON s.normalized_name=k.name AND s.archived_at IS NULL
        WHERE EXISTS(SELECT 1 FROM auth)),'[]'::jsonb) series`,
    [actor, manageRoles(), JSON.stringify(keys)],
  ))[0];
}

// ---------- Staff writes (races.catalog.manage) ----------
/**
 * R1-B import: every row becomes a DRAFT edition with its categories and an unreviewed official source; "found in"
 * and the sheet's status go to the import audit record. An existing series with the same normalized name is reused
 * (shown in the preview); an existing series + edition label is skipped, never overwritten. One statement, so the
 * import is all-or-nothing.
 */
export async function insertCatalogImport(actor: string, rows: ImportRowInput[]) {
  return (await query<{ authorized: boolean; editions: number; categories: number; sources: number; skipped: number }>(
    `WITH auth AS (${staff}),
      r AS (SELECT x.* FROM jsonb_to_recordset($3::jsonb) AS x(line int, race text, name text, label text, start_date date, end_date date, city text,
              categories jsonb, source_kind text, source_original text, source_normalized text, found_in text, sheet_status text)
            WHERE EXISTS(SELECT 1 FROM auth)),
      existing_series AS (SELECT DISTINCT ON (s.normalized_name) s.id, s.normalized_name FROM uss.race_series s
            WHERE s.archived_at IS NULL AND s.normalized_name IN (SELECT name FROM r) ORDER BY s.normalized_name, s.created_at, s.id),
      new_series AS (INSERT INTO uss.race_series(canonical_name,normalized_name,created_by)
            SELECT DISTINCT ON (r.name) btrim(r.race), r.name, $1 FROM r WHERE r.name NOT IN (SELECT normalized_name FROM existing_series)
            ORDER BY r.name, r.line RETURNING id, normalized_name),
      series AS (SELECT id, normalized_name FROM existing_series UNION ALL SELECT id, normalized_name FROM new_series),
      ins AS (INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,local_end_date,city,status,created_by)
            SELECT s.id, r.label, r.start_date, r.end_date, r.city, 'draft', $1 FROM r JOIN series s ON s.normalized_name=r.name
            WHERE NOT EXISTS(SELECT 1 FROM uss.race_editions e WHERE e.series_id=s.id AND lower(btrim(e.edition_label))=lower(btrim(r.label)))
            ON CONFLICT (series_id, edition_label) DO NOTHING
            RETURNING id, series_id, edition_label),
      eds AS (SELECT ins.id, r.* FROM ins JOIN series s ON s.id=ins.series_id JOIN r ON r.name=s.normalized_name AND r.label=ins.edition_label),
      cats AS (INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m)
            SELECT eds.id, c.label, c.discipline, c.distance_m FROM eds, jsonb_to_recordset(eds.categories) AS c(label text, discipline text, distance_m numeric)
            RETURNING id),
      srcs AS (INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url,submitted_by)
            SELECT eds.id, eds.source_kind, eds.source_original, eds.source_normalized, $1 FROM eds WHERE eds.source_normalized IS NOT NULL
            RETURNING id),
      aud AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
            SELECT $1, 'race.catalog_imported', 'race_edition', eds.id,
              jsonb_strip_nulls(jsonb_build_object('line',eds.line,'foundIn',eds.found_in,'sheetStatus',eds.sheet_status,'status','draft')) FROM eds)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, (SELECT count(*)::int FROM eds) editions, (SELECT count(*)::int FROM cats) categories,
       (SELECT count(*)::int FROM srcs) sources, (SELECT count(*)::int FROM r) - (SELECT count(*)::int FROM eds) skipped`,
    [actor, manageRoles(), JSON.stringify(rows)],
  ))[0];
}

/** A usable official source (D02): website or race Instagram that has not been rejected or marked stale. */
const usableSource = (where: string) => `EXISTS(SELECT 1 FROM uss.race_sources rs WHERE ${where} AND rs.review_state IN ('unreviewed','verified'))`;

/** Explicit admin publish (draft -> published). Needs a local start date, an active category and an official source (D02). */
export async function publishDraftEdition(actor: string, editionId: string, version: number) {
  return (await query<{ authorized: boolean; found: boolean; hasDate: boolean; hasCategory: boolean; hasSource: boolean; version: number | null }>(
    `WITH auth AS (${staff}),
      chk AS (SELECT ed.id, ed.status, ed.version, ed.local_start_date IS NOT NULL has_date,
          EXISTS(SELECT 1 FROM uss.race_categories c WHERE c.edition_id=ed.id AND c.state='active') has_category,
          ${usableSource("rs.edition_id=ed.id")} has_source
        FROM uss.race_editions ed WHERE ed.id=$3::uuid AND EXISTS(SELECT 1 FROM auth)),
      cur AS (SELECT chk.*, has_date AND has_category AND has_source ready FROM chk),
      up AS (UPDATE uss.race_editions ed SET status='published', version=ed.version+1, updated_at=now() FROM cur
        WHERE ed.id=cur.id AND cur.ready AND ed.status='draft' AND ed.version=$4::int RETURNING ed.id, ed.version),
      aud AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,'race.edition_published','race_edition',up.id,jsonb_build_object('from','draft','to','published','version',up.version) FROM up)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, EXISTS(SELECT 1 FROM cur WHERE status='draft') found,
       COALESCE((SELECT has_date FROM cur),false) "hasDate", COALESCE((SELECT has_category FROM cur),false) "hasCategory",
       COALESCE((SELECT has_source FROM cur),false) "hasSource", (SELECT version FROM up) version`,
    [actor, manageRoles(), editionId, version],
  ))[0];
}

/** Discard an unwanted draft (archived, never deleted). */
export async function archiveDraftEdition(actor: string, editionId: string, version: number) {
  return (await query<{ authorized: boolean; found: boolean; version: number | null }>(
    `WITH auth AS (${staff}),
      cur AS (SELECT ed.id FROM uss.race_editions ed WHERE ed.id=$3::uuid AND ed.status='draft' AND EXISTS(SELECT 1 FROM auth)),
      up AS (UPDATE uss.race_editions ed SET status='archived', version=ed.version+1, updated_at=now() FROM cur WHERE ed.id=cur.id AND ed.version=$4::int RETURNING ed.id, ed.version),
      aud AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,'race.edition_archived','race_edition',up.id,jsonb_build_object('from','draft','to','archived','version',up.version) FROM up)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, EXISTS(SELECT 1 FROM cur) found, (SELECT version FROM up) version`,
    [actor, manageRoles(), editionId, version],
  ))[0];
}

export async function rejectPendingProposal(actor: string, proposalId: string, version: number, reason: string) {
  return (await query<{ authorized: boolean; found: boolean; version: number | null }>(
    `WITH auth AS (${staff}),
      cur AS (SELECT p.id FROM uss.race_proposals p WHERE p.id=$3::uuid AND p.state='pending' AND EXISTS(SELECT 1 FROM auth)),
      up AS (UPDATE uss.race_proposals p SET state='rejected', reviewed_by=$1, reviewed_at=now(), review_reason=$5::text, updated_at=now(), version=p.version+1
        FROM cur WHERE p.id=cur.id AND p.version=$4::int RETURNING p.id, p.version),
      aud AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,'race.proposal_rejected','race_proposal',up.id,jsonb_build_object('version',up.version) FROM up)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, EXISTS(SELECT 1 FROM cur) found, (SELECT version FROM up) version`,
    [actor, manageRoles(), proposalId, version, reason],
  ))[0];
}

export type AcceptOutcome = {
  authorized: boolean; found: boolean; hasSource: boolean; blocked: string | null; version: number | null;
  editionId: string | null; categoryId: string | null; createdEdition: boolean; createdCategory: boolean; entryId: string | null;
};
/**
 * Accept a pending member proposal into the catalog in one statement (spec R1B): reuse the series by name, reuse or create
 * the edition (new editions are drafts; publishing stays a separate admin action), reuse or create the category, copy the
 * proposal's usable links to the edition as unreviewed sources, create the proposer's entry from the proposal (skipped if
 * they already have an active entry for that edition or are no longer active), mark the proposal accepted and audit it.
 * D02: refused unless the resulting edition has an official source. Version-checked; nothing is written when blocked.
 */
export async function acceptPendingProposal(actor: string, proposalId: string, version: number, editionLabel: string): Promise<AcceptOutcome> {
  return (await query<AcceptOutcome>(
    `WITH auth AS (${staff}),
      cur AS (SELECT p.* FROM uss.race_proposals p WHERE p.id=$3::uuid AND p.state='pending' AND EXISTS(SELECT 1 FROM auth) FOR UPDATE),
      ex_series AS (SELECT s.id FROM uss.race_series s, cur WHERE s.normalized_name=cur.normalized_name AND s.archived_at IS NULL ORDER BY s.created_at, s.id LIMIT 1),
      ex_ed AS (SELECT ed.id, ed.status FROM uss.race_editions ed JOIN ex_series s ON s.id=ed.series_id WHERE lower(btrim(ed.edition_label))=lower(btrim($5::text))),
      ex_cat AS (SELECT c.id, c.edition_id, c.state FROM uss.race_categories c, ex_ed, cur
        WHERE c.edition_id=ex_ed.id AND lower(btrim(c.category_label))=lower(btrim(cur.category_label))),
      chk AS (SELECT cur.id,
          ${usableSource("rs.proposal_id=cur.id")} OR EXISTS(SELECT 1 FROM ex_ed WHERE ${usableSource("rs.edition_id=ex_ed.id")}) has_source,
          CASE WHEN EXISTS(SELECT 1 FROM ex_ed WHERE status IN ('cancelled','archived')) THEN 'edition_closed'
               WHEN EXISTS(SELECT 1 FROM ex_cat WHERE state<>'active') THEN 'category_archived' END blocked
        FROM cur),
      go AS (SELECT chk.id FROM chk WHERE chk.has_source AND chk.blocked IS NULL AND EXISTS(SELECT 1 FROM cur WHERE cur.version=$4::int)),
      new_series AS (INSERT INTO uss.race_series(canonical_name,normalized_name,created_by)
        SELECT btrim(cur.race_name), cur.normalized_name, $1 FROM cur, go WHERE NOT EXISTS(SELECT 1 FROM ex_series) RETURNING id),
      series AS (SELECT id FROM ex_series UNION ALL SELECT id FROM new_series),
      new_ed AS (INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,city,country_code,status,created_by)
        SELECT series.id, btrim($5::text), cur.local_start_date, cur.city, cur.country_code, 'draft', $1 FROM series, cur, go
        WHERE NOT EXISTS(SELECT 1 FROM ex_ed) RETURNING id),
      ed AS (SELECT ex_ed.id, false created FROM ex_ed, go UNION ALL SELECT id, true FROM new_ed),
      new_cat AS (INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m)
        SELECT ed.id, btrim(cur.category_label), cur.discipline, cur.distance_m FROM ed, cur WHERE NOT EXISTS(SELECT 1 FROM ex_cat) RETURNING id, edition_id),
      cat AS (SELECT ex_cat.id, ex_cat.edition_id, false created FROM ex_cat, go UNION ALL SELECT id, edition_id, true FROM new_cat),
      src AS (INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url,submitted_by)
        SELECT ed.id, rs.kind, rs.original_url, rs.normalized_url, rs.submitted_by FROM ed, cur, uss.race_sources rs
        WHERE rs.proposal_id=cur.id AND rs.review_state IN ('unreviewed','verified') ON CONFLICT DO NOTHING RETURNING id),
      entry AS (INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,target_seconds,support_interest,proposal_id)
        SELECT cur.submitted_by, cat.edition_id, cat.id, cur.entry_state, cur.target_kind, cur.target_seconds, cur.support_interest, cur.id
        FROM cur, cat, uss.accounts a WHERE a.id=cur.submitted_by AND a.status='active'
        ON CONFLICT DO NOTHING RETURNING id),
      rev AS (INSERT INTO uss.race_target_revisions(entry_id,target_kind,target_seconds,actor_account_id)
        SELECT entry.id, cur.target_kind, cur.target_seconds, cur.submitted_by FROM entry, cur),
      up AS (UPDATE uss.race_proposals p SET state='accepted', mapped_category_id=cat.id, reviewed_by=$1, reviewed_at=now(), review_reason=NULL,
          updated_at=now(), version=p.version+1
        FROM cat, go WHERE p.id=go.id RETURNING p.id, p.version),
      aud AS (INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
        SELECT $1,'race.proposal_accepted','race_proposal',up.id,jsonb_build_object('version',up.version,'editionId',(SELECT id FROM ed),
          'categoryId',(SELECT id FROM cat),'createdEdition',(SELECT created FROM ed),'createdCategory',(SELECT created FROM cat),
          'entryCreated',EXISTS(SELECT 1 FROM entry),'sourcesCopied',(SELECT count(*) FROM src)) FROM up)
     SELECT EXISTS(SELECT 1 FROM auth) authorized, EXISTS(SELECT 1 FROM cur) found, COALESCE((SELECT has_source FROM chk),false) "hasSource",
       (SELECT blocked FROM chk) blocked, (SELECT version FROM up) version, (SELECT id FROM ed) "editionId", (SELECT id FROM cat) "categoryId",
       COALESCE((SELECT created FROM ed),false) "createdEdition", COALESCE((SELECT created FROM cat),false) "createdCategory", (SELECT id FROM entry) "entryId"`,
    [actor, manageRoles(), proposalId, version, editionLabel],
  ))[0];
}
