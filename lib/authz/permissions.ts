/** Security-owned policy, not editable/client-provided claims.
 * members.read (K-03): restricted read-only member directory; full email and account actions stay behind users.manage.
 * races.read / races.catalog.manage (039, D03): Race Hub for admin and super admin only; never Event Crew. */
export const PERMISSIONS = ["profile.read.self", "profile.update.self", "member_card.read.self", "media.upload.self", "members.read", "members.lookup", "members.photo.review", "cms.content.manage", "stories.manage", "partners.manage", "events.manage", "events.checkin", "audit.read", "audit.read.all", "users.manage", "roles.manage", "settings.manage", "races.read", "races.catalog.manage"] as const;
export type Permission = typeof PERMISSIONS[number];
export const SYSTEM_ROLES = ["member", "admin", "super_admin", "event_crew"] as const;
export type SystemRole = typeof SYSTEM_ROLES[number];
const self: readonly Permission[] = ["profile.read.self", "profile.update.self", "member_card.read.self", "media.upload.self"];
const operational: readonly Permission[] = ["cms.content.manage", "stories.manage", "partners.manage", "events.manage", "events.checkin", "audit.read", "members.read", "members.lookup", "members.photo.review", "races.read", "races.catalog.manage"];
export const ROLE_PERMISSIONS: Readonly<Record<SystemRole, readonly Permission[]>> = {
    member: self, admin: [...self, ...operational], super_admin: [...PERMISSIONS], event_crew: ["events.checkin"],
};
export function isPermission(value: unknown): value is Permission { return typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value); }
export function isSystemRole(value: unknown): value is SystemRole { return typeof value === "string" && (SYSTEM_ROLES as readonly string[]).includes(value); }
export function hasPermission(roles: readonly SystemRole[], permission: Permission): boolean {
    return isPermission(permission) && roles.some(role => isSystemRole(role) && ROLE_PERMISSIONS[role].includes(permission));
}
export function rolesForPermission(permission: Permission): SystemRole[] { return SYSTEM_ROLES.filter(role => hasPermission([role], permission)); }
