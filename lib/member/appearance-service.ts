import "server-only";

import { cache } from "react";
import { unstable_rethrow } from "next/navigation";
import { requirePermission } from "@/lib/authz/guards";
import { query } from "@/lib/db";
import type { AppearanceSettings, MemberTheme } from "./appearance-policy";

type MemberAppearance = {
  theme: MemberTheme;
  cursorEffects: boolean;
  showNotice: boolean;
  staffPreview: boolean;
  settings: AppearanceSettings | null;
};

const CLASSIC: MemberAppearance = {
  theme: "classic",
  cursorEffects: false,
  showNotice: false,
  staffPreview: false,
  settings: null,
};

const HER_RELEASE_ON = "uss.appearance_feature_state()->'uss_her'->>'enabled' = 'true'";
const ACTIVE_ACCOUNT = "a.status = 'active' AND a.email_verified_at IS NOT NULL";

/** The database projects the theme. The appearance path never reads a raw gender value. */
export const loadMemberAppearance = cache(async (): Promise<MemberAppearance> => {
  try {
    const { account, roles } = await requirePermission("profile.read.self");
    const [row] = await query<{
      enabled: boolean;
      theme: MemberTheme;
      preference: AppearanceSettings["preference"];
      cursor_effects: boolean;
      show_notice: boolean;
    }>(`
      WITH release AS (SELECT COALESCE(${HER_RELEASE_ON}, false) AS enabled)
      SELECT release.enabled,
        CASE
          WHEN NOT release.enabled THEN 'classic'
          WHEN p.appearance_theme IN ('classic', 'her') THEN p.appearance_theme
          WHEN p.gender = 'female' THEN 'her'
          ELSE 'classic'
        END AS theme,
        p.appearance_theme AS preference, p.cursor_effects,
        release.enabled AND p.appearance_notice_seen_at IS NULL AS show_notice
      FROM uss.member_profiles p
      JOIN uss.accounts a ON a.id = p.account_id
      CROSS JOIN release
      WHERE p.account_id = $1 AND ${ACTIVE_ACCOUNT}
    `, [account.id]);
    if (!row) return CLASSIC;

    if (!row.enabled) {
      // Like Race Journey, staff can see a labelled preview before release. Writes remain disabled.
      if (roles.includes("super_admin")) return { ...CLASSIC, theme: "her", staffPreview: true };
      return CLASSIC;
    }
    return {
      theme: row.theme,
      cursorEffects: row.cursor_effects,
      showNotice: row.show_notice,
      staffPreview: false,
      settings: { preference: row.preference, cursorEffects: row.cursor_effects },
    };
  } catch (error) {
    // Session redirects and not-found must still propagate; only data failures fall back to Classic.
    unstable_rethrow(error);
    // Until 041 and its grants exist, keep the member shell and existing settings available.
    return CLASSIC;
  }
});

export async function updateOwnAppearance(settings: AppearanceSettings): Promise<boolean> {
  const { account } = await requirePermission("profile.update.self");
  const rows = await query(`
    UPDATE uss.member_profiles p
    SET appearance_theme = $2, cursor_effects = $3
    FROM uss.accounts a
    WHERE a.id = p.account_id AND p.account_id = $1 AND ${ACTIVE_ACCOUNT}
      AND ${HER_RELEASE_ON}
    RETURNING p.account_id
  `, [account.id, settings.preference, settings.cursorEffects]);
  return rows.length === 1;
}

export async function dismissOwnAppearanceNotice(): Promise<boolean> {
  const { account } = await requirePermission("profile.update.self");
  const [row] = await query<{ seen: boolean }>(`
    WITH eligible AS MATERIALIZED (
      SELECT p.account_id, p.appearance_notice_seen_at
      FROM uss.member_profiles p
      JOIN uss.accounts a ON a.id = p.account_id
      WHERE p.account_id = $1 AND ${ACTIVE_ACCOUNT} AND ${HER_RELEASE_ON}
      FOR UPDATE OF p
    ), marked AS (
      UPDATE uss.member_profiles p
      SET appearance_notice_seen_at = clock_timestamp()
      FROM eligible e
      WHERE p.account_id = e.account_id AND e.appearance_notice_seen_at IS NULL
      RETURNING p.account_id
    )
    SELECT EXISTS (SELECT 1 FROM marked)
      OR EXISTS (SELECT 1 FROM eligible WHERE appearance_notice_seen_at IS NOT NULL) AS seen
  `, [account.id]);
  return row?.seen === true;
}
