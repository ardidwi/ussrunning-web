// R1-C "Popular with USS runners" (spec section 2 decision log, 2026-12-16). Aggregate counts only: no names, no
// account ids, no profiles leave this query. The eligibility predicate is the Race Hub one (039 race_hub_month):
// planning or registered entry, published edition, active category, active account. tests/race-popular-db.test.mjs
// proves the two agree on the section 11 fixture.
//
// Threshold: an edition is listed only when at least POPULAR_MIN_MEMBERS distinct members have an active entry.
// Editions below the threshold are left out entirely (not shown as "fewer than 5"), so neither a small count nor a
// rank position can reveal how many members chose a small race.
export const POPULAR_MIN_MEMBERS = 5;
export const POPULAR_MAX_ROWS = 20;

/** Same predicate as uss.race_hub_month's eligible CTE. Aliases: e entry, ed edition, c category, a account. */
export const ELIGIBLE_ENTRY_SQL = `e.state IN ('planning','registered') AND ed.status = 'published' AND c.state = 'active' AND a.status = 'active'`;

/**
 * $1 date: first local date to include (today in Asia/Jakarta, D07); $2 int: row limit (<= POPULAR_MAX_ROWS);
 * $3 text|null: filter editions by their active categories ('road'|'trail'). Counts remain edition-wide.
 * Ordered by members desc, then race date, then id (stable).
 */
export const POPULAR_EDITIONS_SQL = `
SELECT ed.id AS "editionId", s.canonical_name AS "raceName", ed.edition_label AS "editionLabel",
  to_char(ed.local_start_date, 'YYYY-MM-DD') AS "localStartDate", ed.city,
  count(DISTINCT e.account_id)::int AS members
FROM uss.race_entries e
JOIN uss.race_editions ed ON ed.id = e.edition_id
JOIN uss.race_series s ON s.id = ed.series_id
JOIN uss.race_categories c ON c.id = e.category_id AND c.edition_id = e.edition_id
JOIN uss.accounts a ON a.id = e.account_id
WHERE ${ELIGIBLE_ENTRY_SQL} AND s.archived_at IS NULL
  AND ed.local_start_date >= $1::date
  AND ($3::text IS NULL OR EXISTS (
    SELECT 1
    FROM uss.race_categories eligible_category
    WHERE eligible_category.edition_id = ed.id
      AND eligible_category.state = 'active'
      AND eligible_category.discipline = $3::text
  ))
GROUP BY ed.id, s.canonical_name, ed.edition_label, ed.local_start_date, ed.city
HAVING count(DISTINCT e.account_id) >= ${POPULAR_MIN_MEMBERS}
ORDER BY members DESC, ed.local_start_date, ed.id
LIMIT LEAST(GREATEST($2::int, 1), ${POPULAR_MAX_ROWS})`;

export interface PopularEdition {
  editionId: string;
  raceName: string;
  editionLabel: string;
  localStartDate: string;
  city: string | null;
  members: number;
}
