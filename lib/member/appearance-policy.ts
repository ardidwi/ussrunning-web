export const APPEARANCE_OPTIONS = ["automatic", "classic", "her"] as const;
export type AppearancePreference = (typeof APPEARANCE_OPTIONS)[number];
export type MemberTheme = Exclude<AppearancePreference, "automatic">;

export type AppearanceSettings = {
  preference: AppearancePreference;
  cursorEffects: boolean;
};

export function isAppearancePreference(value: unknown): value is AppearancePreference {
  return APPEARANCE_OPTIONS.some((option) => option === value);
}
