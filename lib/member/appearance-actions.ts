"use server";

import { revalidatePath } from "next/cache";
import { isAppearancePreference } from "./appearance-policy";
import { dismissOwnAppearanceNotice, updateOwnAppearance } from "./appearance-service";

export async function saveAppearance(form: FormData): Promise<"saved" | "failed" | "uncertain"> {
  const [preference, ...extraPreferences] = form.getAll("appearanceTheme");
  const [cursor, ...extraCursorValues] = form.getAll("cursorEffects");
  if (!isAppearancePreference(preference) || extraPreferences.length ||
    extraCursorValues.length || (cursor !== undefined && cursor !== "on")) return "failed";

  try {
    if (!await updateOwnAppearance({ preference, cursorEffects: cursor === "on" })) return "failed";
    revalidatePath("/dashboard", "layout");
    return "saved";
  } catch {
    return "uncertain";
  }
}

export async function dismissAppearanceNotice(): Promise<boolean> {
  try {
    if (!await dismissOwnAppearanceNotice()) return false;
    revalidatePath("/dashboard", "layout");
    return true;
  } catch {
    return false;
  }
}
