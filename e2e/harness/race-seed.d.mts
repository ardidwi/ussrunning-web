export function seedRaces(
  query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
  ids: { super_admin: string; member: string },
): Promise<{ city: string; trail: string; night: string; past: string; draft: string; proposal: string }>;
