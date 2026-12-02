export function readRoleAuthority(
  read: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>,
): Promise<{ provisioning: boolean; directMutationBlocked: boolean; problems: string[] }>;
