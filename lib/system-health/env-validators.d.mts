export type ConfigGroup = "database" | "auth" | "bootstrap" | "email" | "passes" | "storage" | "scheduler";
export type Env = Readonly<Record<string, string | undefined>>;
export declare const CONFIG_GROUPS: Readonly<Record<ConfigGroup, readonly string[]>>;
export declare const REQUIRED: readonly string[];
export declare function validUrl(value: string, protocols: string[], options?: { allowCredentials?: boolean }): boolean;
export declare function validEmail(value: string): boolean;
export declare function validBucket(value: string): boolean;
export declare function missingVariables(env: Env, names?: readonly string[]): string[];
export declare function validateGroup(group: ConfigGroup, env: Env): string[];
export declare function configurationStatus(group: ConfigGroup, env: Env): { state: "ok" | "not_configured" | "failing"; missing: string[]; errors: string[] };
export declare function validateProductionEnv(env?: Env): string[];

export function runtimeDatabaseUrl(env: Record<string, string | undefined> | undefined): string;
