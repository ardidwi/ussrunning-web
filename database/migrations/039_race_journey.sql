-- 039: Race Journey (R1A) and Race Intelligence (R1B). docs/design/USS-RACE-TRAINING-MASTER-SPEC.md sections 2-4, 8;
-- owner decisions D01-D10 (2026-12-16). Additive only: no existing table or row changes. External races never touch
-- uss.events, event_registrations, event_passes, check_ins or the offline queue (D05). Both feature switches start OFF.
-- Results/verification (R2) and brand support (S1) are later migrations.

-- 1. Feature switches: one row per feature, off by default; changed only through uss.set_race_feature (super admin).
CREATE TABLE uss.race_feature_switches (
  feature text PRIMARY KEY CHECK (feature IN ('race_journey','race_hub')),
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  changed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  changed_at timestamptz
);
INSERT INTO uss.race_feature_switches(feature) VALUES ('race_journey'), ('race_hub');
CREATE TRIGGER race_feature_switches_no_delete BEFORE DELETE ON uss.race_feature_switches
  FOR EACH ROW EXECUTE FUNCTION uss.reject_history_mutation();
CREATE TRIGGER race_feature_switches_no_truncate BEFORE TRUNCATE ON uss.race_feature_switches
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();
REVOKE ALL ON uss.race_feature_switches FROM PUBLIC;

-- 2. Catalog: series -> edition -> category. Staff-owned identity; no blind dedupe on name or URL (spec 3).
CREATE TABLE uss.race_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_name text NOT NULL CHECK (length(btrim(canonical_name)) BETWEEN 2 AND 160 AND canonical_name !~ '[[:cntrl:]<>]'),
  normalized_name text NOT NULL CHECK (normalized_name = lower(btrim(normalized_name)) AND length(normalized_name) BETWEEN 2 AND 160),
  organizer_name text CHECK (organizer_name IS NULL OR (length(btrim(organizer_name)) BETWEEN 1 AND 160 AND organizer_name !~ '[[:cntrl:]<>]')),
  archived_at timestamptz,
  created_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);
CREATE INDEX race_series_name_idx ON uss.race_series(normalized_name, id);

CREATE TABLE uss.race_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id uuid NOT NULL REFERENCES uss.race_series(id) ON DELETE RESTRICT,
  edition_label text NOT NULL CHECK (length(btrim(edition_label)) BETWEEN 1 AND 80 AND edition_label !~ '[[:cntrl:]<>]'),
  -- D07: the month bucket is this local calendar date. NULL only while the date is unknown or postponed (review queue).
  local_start_date date,
  local_end_date date,
  timezone text NOT NULL DEFAULT 'Asia/Jakarta' CHECK (timezone ~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+){0,2}$' AND length(timezone) <= 64),
  country_code text CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  city text CHECK (city IS NULL OR (length(btrim(city)) BETWEEN 1 AND 120 AND city !~ '[[:cntrl:]<>]')),
  venue text CHECK (venue IS NULL OR (length(btrim(venue)) BETWEEN 1 AND 160 AND venue !~ '[[:cntrl:]<>]')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','postponed','cancelled','archived')),
  created_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (local_end_date IS NULL OR (local_start_date IS NOT NULL AND local_end_date >= local_start_date)),
  CHECK (local_start_date IS NOT NULL OR status IN ('draft','postponed','cancelled','archived')),
  UNIQUE (series_id, edition_label)
);
CREATE INDEX race_editions_month_idx ON uss.race_editions(local_start_date, id) WHERE status = 'published';
CREATE INDEX race_editions_review_idx ON uss.race_editions(status, id) WHERE local_start_date IS NULL OR status = 'postponed';

CREATE TABLE uss.race_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES uss.race_editions(id) ON DELETE RESTRICT,
  category_label text NOT NULL CHECK (length(btrim(category_label)) BETWEEN 1 AND 80 AND category_label !~ '[[:cntrl:]<>]'),
  discipline text NOT NULL CHECK (discipline IN ('road','trail')),
  -- Exact metres: 21097.50 and 42195 fit; numeric, never float equality.
  distance_m numeric(12,2) NOT NULL CHECK (distance_m > 0 AND distance_m <= 1000000),
  elevation_gain_m integer CHECK (elevation_gain_m IS NULL OR elevation_gain_m BETWEEN 0 AND 100000),
  category_start_date date,
  cutoff_seconds integer CHECK (cutoff_seconds IS NULL OR cutoff_seconds BETWEEN 1 AND 2592000),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  UNIQUE (id, edition_id)
);
CREATE UNIQUE INDEX race_categories_label_key ON uss.race_categories(edition_id, lower(btrim(category_label)));
CREATE INDEX race_categories_edition_idx ON uss.race_categories(edition_id, discipline, distance_m, id);

-- 3. Member proposals for a race not in the catalog. Private to the proposer and race staff. The desired entry is
--    kept on the proposal so an accepted proposal can create the proposer's entry in the same transaction.
CREATE TABLE uss.race_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  race_name text NOT NULL CHECK (length(btrim(race_name)) BETWEEN 2 AND 160 AND race_name !~ '[[:cntrl:]<>]'),
  normalized_name text NOT NULL CHECK (normalized_name = lower(btrim(normalized_name))),
  local_start_date date,
  city text CHECK (city IS NULL OR (length(btrim(city)) BETWEEN 1 AND 120 AND city !~ '[[:cntrl:]<>]')),
  country_code text CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  category_label text NOT NULL CHECK (length(btrim(category_label)) BETWEEN 1 AND 80 AND category_label !~ '[[:cntrl:]<>]'),
  discipline text NOT NULL CHECK (discipline IN ('road','trail')),
  distance_m numeric(12,2) NOT NULL CHECK (distance_m > 0 AND distance_m <= 1000000),
  entry_state text NOT NULL DEFAULT 'planning' CHECK (entry_state IN ('planning','registered')),
  target_kind text NOT NULL CHECK (target_kind IN ('duration','finish_only')),
  target_seconds integer CHECK (target_seconds IS NULL OR target_seconds BETWEEN 1 AND 2592000),
  support_interest boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected','withdrawn')),
  mapped_category_id uuid REFERENCES uss.race_categories(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_reason text CHECK (review_reason IS NULL OR (length(btrim(review_reason)) BETWEEN 3 AND 500 AND review_reason !~ '[<>]')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK ((target_kind = 'duration') = (target_seconds IS NOT NULL)),
  CHECK ((state = 'accepted') = (mapped_category_id IS NOT NULL)),
  CHECK ((state IN ('accepted','rejected')) = (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL))
);
CREATE INDEX race_proposals_queue_idx ON uss.race_proposals(state, created_at, id);
CREATE INDEX race_proposals_owner_idx ON uss.race_proposals(submitted_by, created_at DESC, id);

-- 4. Official sources (D02): website or race Instagram, attached to exactly one edition or one proposal. The
--    canonical link set; verification means provenance was reviewed, never proof of a member's entry.
CREATE TABLE uss.race_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid REFERENCES uss.race_editions(id) ON DELETE RESTRICT,
  proposal_id uuid REFERENCES uss.race_proposals(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('website','instagram')),
  original_url text NOT NULL CHECK (length(original_url) BETWEEN 9 AND 2048 AND original_url !~ '[[:space:][:cntrl:]<>"]'),
  normalized_url text NOT NULL CHECK (normalized_url ~ '^https://[^/@:?#]+(/[^[:space:][:cntrl:]<>"]*)?$' AND length(normalized_url) <= 2048),
  review_state text NOT NULL DEFAULT 'unreviewed' CHECK (review_state IN ('unreviewed','verified','rejected','stale')),
  submitted_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (num_nonnulls(edition_id, proposal_id) = 1),
  -- Instagram: exact host, a profile or a post/reel path only (app normalizes before insert).
  CHECK (kind <> 'instagram' OR normalized_url ~ '^https://www\.instagram\.com/([A-Za-z0-9_.]{1,30}|(p|reel)/[A-Za-z0-9_-]{5,40})/$'),
  CHECK ((review_state = 'unreviewed') = (reviewed_at IS NULL))
);
CREATE UNIQUE INDEX race_sources_edition_key ON uss.race_sources(edition_id, kind, normalized_url) WHERE edition_id IS NOT NULL;
CREATE UNIQUE INDEX race_sources_proposal_key ON uss.race_sources(proposal_id, kind, normalized_url) WHERE proposal_id IS NOT NULL;
CREATE INDEX race_sources_review_idx ON uss.race_sources(edition_id, review_state);

-- 5. Member entries. Self-reported (D05). One durable row per account and category; one active entry per edition (D04).
CREATE TABLE uss.race_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  edition_id uuid NOT NULL,
  category_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'planning' CHECK (state IN ('planning','registered','withdrawn')),
  target_kind text NOT NULL CHECK (target_kind IN ('duration','finish_only')),
  target_seconds integer CHECK (target_seconds IS NULL OR target_seconds BETWEEN 1 AND 2592000),
  support_interest boolean NOT NULL DEFAULT false,
  proposal_id uuid REFERENCES uss.race_proposals(id) ON DELETE RESTRICT,
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  FOREIGN KEY (category_id, edition_id) REFERENCES uss.race_categories(id, edition_id) ON DELETE RESTRICT,
  CHECK ((target_kind = 'duration') = (target_seconds IS NOT NULL)),
  CHECK ((state = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  UNIQUE (account_id, category_id)
);
CREATE UNIQUE INDEX race_entries_one_active_per_edition ON uss.race_entries(account_id, edition_id) WHERE state <> 'withdrawn';
CREATE INDEX race_entries_owner_idx ON uss.race_entries(account_id, updated_at DESC, id);
CREATE INDEX race_entries_cohort_idx ON uss.race_entries(edition_id, state, category_id, id);

-- 6. Target history: append-only. The benchmark is the latest revision before the race (R2 reads it).
CREATE TABLE uss.race_target_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES uss.race_entries(id) ON DELETE RESTRICT,
  target_kind text NOT NULL CHECK (target_kind IN ('duration','finish_only')),
  target_seconds integer CHECK (target_seconds IS NULL OR target_seconds BETWEEN 1 AND 2592000),
  actor_account_id uuid NOT NULL REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((target_kind = 'duration') = (target_seconds IS NOT NULL))
);
CREATE INDEX race_target_revisions_entry_idx ON uss.race_target_revisions(entry_id, changed_at, id);
CREATE TRIGGER race_target_revisions_append_only BEFORE UPDATE OR DELETE ON uss.race_target_revisions
  FOR EACH ROW EXECUTE FUNCTION uss.reject_history_mutation();
CREATE TRIGGER race_target_revisions_no_truncate BEFORE TRUNCATE ON uss.race_target_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION uss.reject_history_mutation();

-- 7. D01: the handle stays in member_profiles.instagram_handle; this records only an explicit "no Instagram account"
--    choice (never a fake handle). No effect on login, RSVP, Member Card or profile completion.
CREATE TABLE uss.member_race_preferences (
  account_id uuid PRIMARY KEY REFERENCES uss.accounts(id) ON DELETE RESTRICT,
  instagram_state text NOT NULL CHECK (instagram_state IN ('no_account')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);

REVOKE ALL ON uss.race_series, uss.race_editions, uss.race_categories, uss.race_proposals, uss.race_sources,
  uss.race_entries, uss.race_target_revisions, uss.member_race_preferences FROM PUBLIC;

-- 8. Switch read and change (super admin, reasoned, audited, optimistic version).
CREATE FUNCTION uss.race_feature_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
  SELECT jsonb_object_agg(s.feature, jsonb_build_object('enabled', s.enabled, 'version', s.version, 'changedAt', s.changed_at))
  FROM uss.race_feature_switches s
$$;
REVOKE ALL ON FUNCTION uss.race_feature_state() FROM PUBLIC;

CREATE FUNCTION uss.set_race_feature(actor uuid, feature_key text, enable boolean, expected_version integer, reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE sw uss.race_feature_switches; at timestamptz := clock_timestamp();
BEGIN
  IF actor IS NULL OR feature_key IS NULL OR enable IS NULL OR expected_version IS NULL OR reason IS NULL
    OR length(btrim(reason)) < 5 OR length(reason) > 500 OR reason ~ '[<>[:cntrl:]]' THEN
    RETURN jsonb_build_object('code', 'RACE_SWITCH_INVALID');
  END IF;
  PERFORM a.id FROM uss.accounts a WHERE a.id = actor FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id = a.id JOIN uss.roles r ON r.id = ar.role_id
      WHERE a.id = actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code = 'super_admin') THEN
    RETURN jsonb_build_object('code', 'RACE_SWITCH_FORBIDDEN');
  END IF;
  SELECT * INTO sw FROM uss.race_feature_switches s WHERE s.feature = feature_key FOR UPDATE;
  IF sw.feature IS NULL THEN RETURN jsonb_build_object('code', 'RACE_SWITCH_INVALID'); END IF;
  IF sw.version <> expected_version THEN RETURN jsonb_build_object('code', 'RACE_SWITCH_CONFLICT', 'version', sw.version); END IF;
  UPDATE uss.race_feature_switches s SET enabled = enable, version = s.version + 1, changed_by = actor, changed_at = at
    WHERE s.feature = feature_key RETURNING * INTO sw;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'race.feature_changed', 'setting', NULL,
      jsonb_build_object('feature', sw.feature, 'enabled', sw.enabled, 'version', sw.version, 'reason', btrim(reason)));
  RETURN jsonb_build_object('code', 'OK', 'feature', sw.feature, 'enabled', sw.enabled, 'version', sw.version, 'changedAt', sw.changed_at);
END $$;
REVOKE ALL ON FUNCTION uss.set_race_feature(uuid,text,boolean,integer,text) FROM PUBLIC;

-- 9. Race Hub month aggregate (spec 4 and 11). Admin or super admin only (D03). One set-based pass over the whole filtered
--    month, so headline counts never depend on page size. Month = edition local start date (D07). Planning/Registered
--    are member-reported (D05); support interest is not sharing consent (D06). The review queue is separate from the cohort.
CREATE FUNCTION uss.race_staff_authorized(actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,uss AS $$
  SELECT EXISTS (SELECT 1 FROM uss.accounts a JOIN uss.account_roles ar ON ar.account_id = a.id JOIN uss.roles r ON r.id = ar.role_id
    WHERE a.id = actor AND a.status = 'active' AND a.email_verified_at IS NOT NULL AND r.code IN ('admin','super_admin'))
$$;
REVOKE ALL ON FUNCTION uss.race_staff_authorized(uuid) FROM PUBLIC;

CREATE FUNCTION uss.race_hub_month(actor uuid, month_start date, discipline_filter text, state_filter text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,uss AS $$
DECLARE result jsonb;
BEGIN
  IF actor IS NULL OR month_start IS NULL OR month_start <> date_trunc('month', month_start)::date
    OR (discipline_filter IS NOT NULL AND discipline_filter NOT IN ('road','trail'))
    OR (state_filter IS NOT NULL AND state_filter NOT IN ('planning','registered')) THEN
    RETURN jsonb_build_object('code', 'RACE_HUB_INVALID');
  END IF;
  IF NOT uss.race_staff_authorized(actor) THEN RETURN jsonb_build_object('code', 'RACE_HUB_FORBIDDEN'); END IF;
  WITH eligible AS (
    SELECT e.id, e.account_id, e.edition_id, e.state, e.support_interest
    FROM uss.race_entries e
    JOIN uss.race_editions ed ON ed.id = e.edition_id
    JOIN uss.race_categories c ON c.id = e.category_id AND c.edition_id = e.edition_id
    JOIN uss.accounts a ON a.id = e.account_id
    WHERE e.state IN ('planning','registered') AND ed.status = 'published' AND c.state = 'active' AND a.status = 'active'
      AND ed.local_start_date >= month_start AND ed.local_start_date < (month_start + interval '1 month')::date
      AND (discipline_filter IS NULL OR c.discipline = discipline_filter)
      AND (state_filter IS NULL OR e.state = state_filter)
  )
  SELECT jsonb_build_object('code', 'OK', 'monthStart', month_start, 'asOf', clock_timestamp(),
    'editions', count(DISTINCT edition_id), 'uniqueRunners', count(DISTINCT account_id), 'entries', count(*),
    'registered', count(*) FILTER (WHERE state = 'registered'),
    'uniqueRegistered', count(DISTINCT account_id) FILTER (WHERE state = 'registered'),
    'planning', count(*) FILTER (WHERE state = 'planning'),
    'supportEntries', count(*) FILTER (WHERE support_interest),
    'uniqueSupport', count(DISTINCT account_id) FILTER (WHERE support_interest),
    'pendingProposals', (SELECT count(*) FROM uss.race_proposals p WHERE p.state = 'pending'),
    'datesToReview', (SELECT count(*) FROM uss.race_editions d WHERE d.status = 'postponed' OR (d.local_start_date IS NULL AND d.status IN ('draft','published'))))
  INTO result FROM eligible;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION uss.race_hub_month(uuid,date,text,text) FROM PUBLIC;
