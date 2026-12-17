import "server-only";
import { cache } from "react";
import { query } from "@/lib/db";
import { getAuthorization, type AuthorizedAccount } from "@/lib/authz/guards";
import { hasPermission } from "@/lib/authz/permissions";
import { RaceError } from "./race-errors";

export type RaceFeature = "race_journey" | "race_hub";
export interface RaceSwitches {
  race_journey: boolean;
  race_hub: boolean;
}
export interface RaceAccess {
  auth: AuthorizedAccount;
  /** The switch is OFF and this super admin sees the screen as a staff preview; members never do. */
  preview: boolean;
  canManageCatalog: boolean;
}

/** Server-side switch read (039 race_feature_state). Fails closed: any error means OFF. */
export const readRaceSwitches = cache(async (): Promise<RaceSwitches> => {
  try {
    const rows = await query<{ s: Record<string, { enabled?: boolean }> | null }>("SELECT uss.race_feature_state() AS s");
    const s = rows[0]?.s ?? {};
    return { race_journey: s.race_journey?.enabled === true, race_hub: s.race_hub?.enabled === true };
  } catch {
    return { race_journey: false, race_hub: false };
  }
});

const isSuperAdmin = (auth: AuthorizedAccount) => auth.roles.includes("super_admin");

/**
 * Feature gate + current session + permission, evaluated on the server for every read and write.
 * OFF: only a super admin may open the screens (labelled as a staff preview). ON: race_journey is open to every
 * active verified member; race_hub needs races.read. A hidden screen answers NOT_FOUND-like RACE_OFF, never a hint.
 */
export async function requireRaceAccess(feature: RaceFeature): Promise<RaceAccess> {
  const [auth, switches] = await Promise.all([getAuthorization(), readRaceSwitches()]);
  const on = switches[feature];
  const staff = hasPermission(auth.roles, "races.read");
  if (!on && !isSuperAdmin(auth)) throw new RaceError("RACE_OFF");
  if (feature === "race_hub" && !staff) throw new RaceError("RACE_OFF");
  return { auth, preview: !on, canManageCatalog: hasPermission(auth.roles, "races.catalog.manage") };
}

/** Navigation only (UX). Every page and action still calls requireRaceAccess. */
export async function raceNavigationVisible(feature: RaceFeature): Promise<boolean> {
  try {
    await requireRaceAccess(feature);
    return true;
  } catch {
    return false;
  }
}
