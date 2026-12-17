# Race Hub admin SOP - community leads

Draft for owner review. 17 December 2026 WIB. Source baseline `28bd802588a2a20e5f11df23980ba91abe70cde3`: current Race Hub workspace/forms, catalog-import domain, race access policy, V2.0 decisions D01-D10 and R1-B/R1-C. Roles only; no member records. This SOP is for authorized operators after owner activation, not authorization to activate features or access production for testing. R1 remains deployed with flags OFF per owner until screenshot review and explicit activation. Flag-off staff preview is super-admin-only; Vercel previews have no database credentials.

## 1. Roles and boundaries

| Role | Responsibility |
| --- | --- |
| USS owner | Approve catalog/release policy, activation and exceptions. |
| Community leads | Three role-based leads coordinate weekly review; only assigned race permissions grant system access. One lead reviews evidence; another checks material changes where practical. |
| Authorized race reader | Race Hub monthly aggregate, permitted cohort and review queue (races.read). |
| Authorized catalog manager | CSV preview/import, publish/discard drafts, supported proposal review actions (races.catalog.manage plus required access). |
| Super admin | Flag-off staff preview and authorized escalation; no blanket access to unrelated private data. |
| Engineering lead | Functional defects, unavailable actions, data correction and audit investigation; no ad hoc database writes by community leads. |
| Legal reviewer | Privacy questions, data rights, disclosure and retention exceptions. |

A community lead title alone does not grant access. Never share credentials or ask another operator to use theirs. Do not expand permissions or change feature flags under this SOP.

## 2. Weekly routine (proposed operating cadence)

1. Open Control Room > Race Hub > Month using an authorized account after launch. Confirm month, local race-date basis and filters; default month is Asia/Jakarta. Do not treat a service failure as zero.
2. Review Race editions, Unique runners, Race entries and Registered entries. Keep distinct members separate from entries. Status is self-reported; interest is not partner consent. Check upcoming events and dates in the next 4-8 weeks.
3. Open Needs review > Catalog review. Work oldest pending proposals, draft editions and dates to confirm/postponed. An undated draft may appear in two categories; the queue total counts each edition once.
4. Recheck official sources for changed dates, location and categories. Log only race/edition, official source URL, check date, decision, role and outstanding action in approved internal catalog records; do not copy member details to a spreadsheet or chat.
5. Review pending import drafts and publish eligible editions only through approved UI actions. Refer unresolved dates, duplicates, publication conflicts and missing controls to the engineering lead. End with a short internal aggregate status: reviewed/published/withheld counts, outstanding issues and next responsible role. No member roster in the report.

Proposed timing: weekly on an agreed community-operations day; before near-term events or organizer announcements, review again. Owner may assign different cadence.

## 3. Review a member proposal (D02)

- Search current catalog by canonical race name, year/edition, location and category first. Shared Instagram accounts or series links may cover multiple editions; do not deduplicate by URL alone.
- Require at least one official organizer HTTPS website or official race Instagram profile/post (supported reel format where validated). Confirm source ownership, race identity, edition, local date, city and advertised distance. A registration aggregator, news article or copied calendar alone is insufficient. Supporting sources may help locate the official announcement, not replace it.
- Reject non-HTTPS URLs, credentials, tokens, private links, IP/internal hosts, misleading Instagram host/path or unrelated sources. Never enter Instagram credentials or use member Instagram as organizer evidence. Open public official links manually in a separate browser tab; no server fetching, scraping or downloading submitted links.
- If the date is unknown or sources conflict, leave pending or hold a draft; note the reason. Do not guess a date, distance or organizer link. Do not mark a link verified merely because its syntax is valid.
- Current Catalog review shows pending member proposals and a reason form for declining. It explicitly states acceptance with member-entry mapping is not available yet. Do not promise automatic acceptance or transfer. Where a legitimate new race needs adding, use the separate approved CSV draft/publish process, then refer proposal resolution/mapping to the engineering lead. Decline only when there is a defensible reason; use neutral wording such as "We could not verify an official source for this edition. Please submit an updated organizer link." The member can see the recorded reason; do not include private data or claim an email was sent.
- Never change a member's target, registration status or history on their behalf using catalog actions. Publishing is not organizer registration.

## 4. CSV import > preview > draft > publish

| Step | Operator action / pass condition |
| --- | --- |
| Prepare | Exact headers: Race,Start date,End date,City,Discipline,Distances,Status,Official link,Found in. Use YYYY-MM-DD race-local dates, road/trail, advertised distances, HTTPS official links, source provenance. Quote commas in values. Do not put member data in CSV. |
| Verify | Use only official organizer evidence for confirmed dates. Unknown or conflicting dates go to review notes, not the verified-date batch. Do not guess distances or force mixed terrain into an unsupported single discipline without owner clarification. |
| Upload | Race Hub > Import CSV. Select CSV or paste text. Current UI limits 512 KB and 500 rows; split approved batches if necessary. |
| Preview | Choose Preview import. Nothing saved yet. Inspect row numbers, race/year, dates, categories, official source, new race/new edition/already-in-catalog outcomes, rejected rows and warnings. Duplicate rows skipped; correct invalid rows in source and preview again. |
| Import | Choose Import as drafts only for reviewed valid rows. Server result is authoritative; if uncertain, inspect drafts before retrying. Imported official links are not yet reviewed. |
| Review | Catalog review > Draft editions. Check edition/date/categories/official link/provenance including sheet status. Date or category missing blocks publication. Missing link or unreviewed source is an operational hold until evidence is checked even if button permits. |
| Publish | Authorized catalog manager explicitly publishes one reviewed edition. Confirm saved/published state before reporting success. Publish makes it catalog-visible only when relevant feature is enabled. Do not publish as a substitute for owner activation. |
| Discard | Only discard an erroneous/unneeded draft after checking identity, status and audit needs. Never use discard to erase member entries or conceal a correction. Escalate wrong published editions. |

Owner reviews verified-2027-batch2.csv and its notes before import. No direct database load or automated publication.

## 5. Date changes, postponed and cancelled races

- Confirm the organizer's latest announcement; record local date (not device-shifted date), source and review date. Multi-day edition uses official start/end; race-pack-only dates are not race dates.
- If postponed without a new confirmed date, retain an explicit postponed/unknown-date review item; no fabricated replacement date. If cancelled, preserve history and refer authorized correction to engineering lead.
- Current UI shows Dates to confirm / postponed and draft publication/discard; do not assume an edit/postpone/merge action exists. Where correction is unavailable, file an internal issue with public race facts and official links only, and ask engineering lead to follow the authorized correction process. No direct SQL, role changes, or silent rewrite of member entries/targets.
- Refresh monthly totals after authorized correction and check expected published cohort. If a write outcome is uncertain, reconcile first; do not repeat blindly. Member updates require owner-approved communication.

## 6. What never to share

- No private roster, individual targets/history, Instagram handles, member identity/IDs, contact/emergency details, dates of birth, Member Card barcodes, personal screenshots, export files, tokens, private source URLs or credentials in public channels, partner reports, external tools or unapproved spreadsheets.
- No private training/wellness information, coach drafts, sponsor scores or inferred fitness. Race support interest is not sharing consent; no offer or partner data transfer under this SOP.
- Popular with USS runners is aggregate-only, eligible distinct active members >=5; never reveal subthreshold counts, identities or use screenshots to circumvent suppression. Internal Race Hub permissions do not authorize external sharing. Only approved non-identifying aggregates may be shared under owner/privacy policy.
- Refer access, correction, deletion and data-sharing requests to the authorized data-rights/legal process. Do not promise erasure or export details not verified by engineering and legal. Respect owner-approved retention and audit rules.

## 7. Stop and escalate

| Situation | Response |
| --- | --- |
| Permission denied or flags OFF | Stop; no workaround or credential sharing. Owner/engineering lead handles access. |
| DB-backed Preview error | Expected. Use authorized synthetic screenshots for review, not DB credentials. |
| Official sources disagree / no date | Hold in review; never guess. |
| Duplicate / conflicting version / unknown save | Reconcile current record, escalate if unclear; no blind retries. |
| Wrong counts or data unavailable | Report scope and non-sensitive evidence; no invented zero. |
| Suspected private data disclosure | Stop sharing, notify owner and authorized security/legal roles; do not circulate raw evidence. |

Owner approval of this SOP does not activate flags, authorize protected edits, or grant permissions. Engineering lead confirms actual UI after latest visual polish. No T0/Coach or R1 code overlap.
