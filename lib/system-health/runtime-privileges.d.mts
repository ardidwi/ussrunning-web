export function readRuntimePrivileges(
  read: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>,
): Promise<{ missing: number; denied: number; broadWrites: boolean }>;
