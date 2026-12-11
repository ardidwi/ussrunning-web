import 'server-only';
import { query } from '@/lib/db';
import { getAuthorization } from '@/lib/authz/guards';
import { hasPermission, rolesForPermission, type Permission, type SystemRole } from '@/lib/authz/permissions';
import { pendingAvatarSql } from './avatar-queue-repository';
import type { AccountStatus } from '@/lib/db/types';
import { logEvent } from '@/lib/observability/logger';

/** hidden: caller lacks the permission; unavailable: source missing (pending migration) or failing. */
export type OverviewMetric<T> = { state: 'ok'; value: T } | { state: 'unavailable' } | { state: 'hidden' };
export interface AdminOverview {
    membersByStatus: OverviewMetric<Record<AccountStatus, number>>;
    /** Active accounts whose member profile is complete (uss.member_profile_missing is empty). */
    activeProfileComplete?: OverviewMetric<number>;
    upcomingEvents: OverviewMetric<number>;
    avatarQueue: OverviewMetric<number>;
    failedNotifications: OverviewMetric<number>;
    /** Upcoming/ongoing live events with capacity, registration and attendance counts (bounded). */
    eventOperations: OverviewMetric<EventOperation[]>;
    /** Check-ins from uss.check_ins (attendance), never registrations. */
    attendance: OverviewMetric<{ last7Days: number; last30Days: number }>;
    /** Open data-rights deletion requests (pending + approved, not yet executed). */
    openDataRequests: OverviewMetric<number>;
}
export interface EventOperation {
    id: string; title: string; startsAt: string; timezone: string; status: string; capacity: number | null;
    confirmed: number; waitlisted: number; pending: number; cancelled: number; checkedIn: number;
}
export const EVENT_OPERATIONS_LIMIT = 5;
const STATUSES: readonly AccountStatus[] = ['pending_verification', 'active', 'suspended', 'deactivated'];
const authority = `SELECT a.id FROM uss.accounts a WHERE a.id=$1 AND a.status='active' AND a.email_verified_at IS NOT NULL AND EXISTS(SELECT 1 FROM uss.account_roles ar JOIN uss.roles r ON r.id=ar.role_id WHERE ar.account_id=a.id AND r.code=ANY($2::text[]))`;

async function metric<T>(roles: readonly SystemRole[], permission: Permission, read: () => Promise<T>): Promise<OverviewMetric<T>> {
    if (!hasPermission(roles, permission)) return { state: 'hidden' };
    try { return { state: 'ok', value: await read() }; }
    catch (error) {
        // Missing tables/columns (42P01/42703) after an unapplied migration degrade to the same safe state as an outage.
        logEvent('error', 'admin.metric_unavailable', { permission, cause: error });
        return { state: 'unavailable' };
    }
}
async function scalar(actor: string, permission: Permission, from: string): Promise<number> {
    const row = (await query<{ authorized: boolean; total: number }>(`WITH authority AS (${authority})
 SELECT EXISTS(SELECT 1 FROM authority) authorized, (SELECT count(*)::int ${from} AND EXISTS(SELECT 1 FROM authority)) total`, [actor, rolesForPermission(permission)]))[0];
    if (!row?.authorized) throw new Error('unauthorized');
    return row.total;
}

/** Bounded aggregate reads only; no PII. Each metric fails independently. */
export async function readAdminOverview(): Promise<AdminOverview> {
    const { account, roles } = await getAuthorization(), actor = account.id;
    const [membersByStatus, upcomingEvents, avatarQueue, failedNotifications, eventOperations, attendance, openDataRequests, activeProfileComplete] = await Promise.all([
        metric(roles, 'members.read', async () => {
            const rows = await query<{ authorized: boolean; status: AccountStatus | null; total: number }>(`WITH authority AS (${authority})
 SELECT EXISTS(SELECT 1 FROM authority) authorized, s.status, s.total FROM (SELECT 1) one
 LEFT JOIN (SELECT status, count(*)::int total FROM uss.accounts WHERE EXISTS(SELECT 1 FROM authority) GROUP BY status) s ON true`, [actor, rolesForPermission('members.read')]);
            if (!rows[0]?.authorized) throw new Error('unauthorized');
            const counts = Object.fromEntries(STATUSES.map(s => [s, 0])) as Record<AccountStatus, number>;
            for (const r of rows) if (r.status && STATUSES.includes(r.status)) counts[r.status] = r.total;
            return counts;
        }),
        metric(roles, 'events.manage', () => scalar(actor, 'events.manage',
            `FROM uss.events WHERE starts_at>=now() AND status IN ('published','registration_open','registration_closed')`)),
        // Same rule as the Photo review queue (one source, so the two counts cannot drift).
        metric(roles, 'members.photo.review', () => scalar(actor, 'members.photo.review', pendingAvatarSql)),
        metric(roles, 'events.manage', () => scalar(actor, 'events.manage',
            `FROM uss.notification_deliveries WHERE status IN ('failed','bounced') AND cancelled_at IS NULL`)),
        metric(roles, 'events.manage', async () => {
            const rows = await query<{ authorized: boolean; items: EventOperation[] | null }>(`WITH authority AS (${authority}),
 live AS (SELECT e.id,e.title,e.starts_at,e.timezone,e.status,e.capacity FROM uss.events e
   WHERE EXISTS(SELECT 1 FROM authority) AND e.status IN ('published','registration_open','registration_closed')
     AND COALESCE(e.ends_at, e.starts_at + interval '12 hours') >= now()
   ORDER BY e.starts_at, e.id LIMIT $3)
 SELECT EXISTS(SELECT 1 FROM authority) authorized, (SELECT jsonb_agg(jsonb_build_object(
   'id',l.id,'title',l.title,'startsAt',to_char(l.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'timezone',l.timezone,
   'status',l.status,'capacity',l.capacity,
   'confirmed',(SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=l.id AND r.status='confirmed'),
   'waitlisted',(SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=l.id AND r.status='waitlisted'),
   'pending',(SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=l.id AND r.status='pending'),
   'cancelled',(SELECT count(*) FROM uss.event_registrations r WHERE r.event_id=l.id AND r.status='cancelled'),
   'checkedIn',(SELECT count(*) FROM uss.check_ins c WHERE c.event_id=l.id AND c.voided_at IS NULL)) ORDER BY l.starts_at, l.id) FROM live l) items`,
                [actor, rolesForPermission('events.manage'), EVENT_OPERATIONS_LIMIT]);
            if (!rows[0]?.authorized) throw new Error('unauthorized');
            return rows[0].items ?? [];
        }),
        metric(roles, 'events.manage', async () => {
            const row = (await query<{ authorized: boolean; d7: number; d30: number }>(`WITH authority AS (${authority})
 SELECT EXISTS(SELECT 1 FROM authority) authorized,
   (SELECT count(*)::int FROM uss.check_ins WHERE voided_at IS NULL AND checked_in_at>=now()-interval '7 days' AND checked_in_at<=now() AND EXISTS(SELECT 1 FROM authority)) d7,
   (SELECT count(*)::int FROM uss.check_ins WHERE voided_at IS NULL AND checked_in_at>=now()-interval '30 days' AND checked_in_at<=now() AND EXISTS(SELECT 1 FROM authority)) d30`,
                [actor, rolesForPermission('events.manage')]))[0];
            if (!row?.authorized) throw new Error('unauthorized');
            return { last7Days: row.d7, last30Days: row.d30 };
        }),
        metric(roles, 'users.manage', () => scalar(actor, 'users.manage',
            `FROM uss.data_deletion_requests WHERE status IN ('pending','approved')`)),
        metric(roles, 'members.read', () => scalar(actor, 'members.read',
            `FROM uss.accounts a WHERE a.status='active' AND cardinality(uss.member_profile_missing(a.id))=0`)),
    ]);
    return { membersByStatus, upcomingEvents, avatarQueue, failedNotifications, eventOperations, attendance, openDataRequests, activeProfileComplete };
}
