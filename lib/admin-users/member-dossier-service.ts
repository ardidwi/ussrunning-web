import 'server-only';
import { photoVerification, type PhotoVerification } from "@/lib/member/photo-verification";
import { requirePermission } from '@/lib/authz/guards';
import { signedAvatar } from '@/lib/member/avatar-storage';
import { currentRequestContext } from '@/lib/observability/request-context';
import { UserError, userOperation } from './user-errors';
import { userRef } from './user-validation';
import * as repo from './member-dossier-repository';
import type { AvatarDTO } from '@/lib/member/profile-types';
import type { AccountStatus } from '@/lib/db/types';

/** Super admin (users.manage) member dossier. Restricted admins (members.read only) never reach these reads. */
export interface MemberDossierDTO {
    id: string;
    memberId: string;
    status: AccountStatus;
    displayName: string | null;
    createdAt: string;
    fullName: string | null;
    city: string | null;
    jerseySize: string | null;
    instagram: string | null;
    /** Presence only: the values need an audited reveal. */
    contact: { hasPhone: boolean; hasEmergencyContact: boolean };
    /** Approved photo only, as a short-lived (at most 5 minutes) signed URL; null when none or storage is unavailable. */
    photo: AvatarDTO | null;
    /** Moderation status of the current photo (existing columns only). */
    photoVerification: PhotoVerification;
    events: { eventTitle: string; eventSlug: string; startsAt: string; status: string; registeredAt: string; checkedInAt: string | null }[];
}
export interface MemberContactDTO { phone: string | null; emergencyContactName: string | null; emergencyContactPhone: string | null }

const iso = (v: string | null) => v ? new Date(v).toISOString() : null;
const INSTAGRAM = /^@?[A-Za-z0-9._]{1,30}$/;

function check(code: string) {
    if (code === 'OK') return;
    if (code === 'USER_NOT_FOUND') throw new UserError('USER_NOT_FOUND');
    if (code === 'CONTACT_REVEAL_RATE_LIMITED') throw new UserError('USER_RATE_LIMITED');
    if (code === 'INSUFFICIENT_PERMISSION') throw new UserError('USER_FORBIDDEN');
    throw new UserError('USER_UNAVAILABLE');
}

export async function getMemberDossier(input: unknown): Promise<MemberDossierDTO> {
    return userOperation(async () => {
        const { account } = await requirePermission('users.manage'), { id } = userRef(input);
        const row = await repo.readMemberDossier(account.id, id);
        if (!row) throw new UserError('USER_UNAVAILABLE');
        check(row.code);
        const d = row.data!;
        const handle = d.instagram?.trim() ?? '';
        return {
            id: d.id, memberId: d.memberId, status: d.status, displayName: d.displayName, createdAt: iso(d.createdAt)!,
            fullName: d.fullName, city: d.city, jerseySize: d.jerseySize,
            // Shown as text only (never a link built from member input unless it is a plain handle).
            instagram: handle && INSTAGRAM.test(handle) ? '@' + handle.replace(/^@/, '') : (handle || null),
            contact: { hasPhone: d.hasPhone, hasEmergencyContact: d.hasEmergencyContact },
            photo: await signedAvatar(d.photo),
            photoVerification: photoVerification(d.avatarStatus, d.avatarReviewedAt, d.avatarRejectionReason),
            events: d.events.map(e => ({ ...e, startsAt: iso(e.startsAt)!, registeredAt: iso(e.registeredAt)!, checkedInAt: iso(e.checkedInAt) })),
        };
    });
}

/** Every successful call writes one audit row (who, which member, when, which fields); values are never logged. */
export async function revealMemberContact(input: unknown): Promise<MemberContactDTO> {
    return userOperation(async () => {
        const { account } = await requirePermission('users.manage'), { id } = userRef(input);
        const context = await currentRequestContext();
        const row = await repo.revealMemberContact(account.id, id, context.requestId, context.networkDigest);
        if (!row) throw new UserError('USER_UNAVAILABLE');
        check(row.code);
        if (!row.data) throw new UserError('USER_UNAVAILABLE');
        return row.data;
    });
}
