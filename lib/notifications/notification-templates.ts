import 'server-only';
import type { EmailContent } from '@/lib/email/types';
import { brandedEventEmail, photoRejectedEmail, splitPresentation, welcomeEmail } from './notification-branded';
import { NotificationError } from './notification-errors';
import { uuid, validatePayload, validateType } from './notification-validation';
const PASS_LINE = 'Show your USS Member Card at check-in.';
export const TEMPLATE_VERSION = 1;
const copy = { registration_confirmed: { subject: 'Your USS Running registration is confirmed', message: 'Your registration is confirmed.' }, registration_waitlisted: { subject: 'You are on the USS Running waitlist', message: 'Your registration is waitlisted. This is not a confirmed place.' }, registration_cancelled: { subject: 'Your USS Running registration was cancelled', message: 'Your registration has been cancelled.' }, event_pass_available: { subject: 'You are set for USS Running check-in', message: 'Your registration is confirmed. Show your USS Member Card at check-in.' } } as const;
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export interface RenderOptions {
    /** Registration's event id, taken from the trusted delivery row; the pass page needs it to resolve the registration. */
    eventId?: string;
    /** Confirmed email points the member to their USS Member Card for check-in. Never contains a pass token. */
    passReady?: boolean;
}
export function appOrigin(baseUrl: string) { let base: URL; try {
    base = new URL(baseUrl);
}
catch {
    throw new NotificationError('NOTIFICATION_INVALID_TEMPLATE');
} const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname); if (base.username || base.password || base.pathname !== '/' || base.hash || base.search || (base.protocol !== 'https:' && !(base.protocol === 'http:' && local && process.env.NODE_ENV !== 'production')))
    throw new NotificationError('NOTIFICATION_INVALID_TEMPLATE'); return base.origin; }
export function dashboardLink(baseUrl: string, registrationId: string, eventId?: string) { const link = new URL('/dashboard/registrations/' + registrationId, appOrigin(baseUrl)); if (eventId)
    link.searchParams.set('eventId', uuid(eventId)); return link.href; }
export function renderNotification(type: unknown, payload: unknown, baseUrl: string, version = 1, options: RenderOptions = {}): EmailContent { const key = validateType(type);
    if (version === 2) {
        const snapshot = splitPresentation(key === 'event_pass_available' || key === 'member_photo_rejected' ? null : key, payload);
        if (key === 'member_welcome') return welcomeEmail(snapshot.payload, appOrigin(baseUrl), snapshot.copy, snapshot.footer);
        if (key === 'member_photo_rejected') return photoRejectedEmail(snapshot.payload, appOrigin(baseUrl), snapshot.footer);
        const p = validatePayload(snapshot.payload);
        if (key === 'event_pass_available' ? p.registrationStatus !== 'confirmed' : key !== 'registration_' + p.registrationStatus)
            throw new NotificationError('NOTIFICATION_INVALID_TEMPLATE');
        return brandedEventEmail(key, p, dashboardLink(baseUrl, p.registrationId, options.eventId),
            options.passReady === true && key === 'registration_confirmed', snapshot.copy, snapshot.footer);
    }
    if (key === 'member_welcome' || key === 'member_photo_rejected') throw new NotificationError('NOTIFICATION_INVALID_TEMPLATE');
    const p = validatePayload(payload); if (version !== TEMPLATE_VERSION || (key === 'event_pass_available' ? p.registrationStatus !== 'confirmed' : key !== 'registration_' + p.registrationStatus))
    throw new NotificationError('NOTIFICATION_INVALID_TEMPLATE'); const spec = copy[key], url = dashboardLink(baseUrl, p.registrationId, options.eventId), pass = options.passReady === true && key === 'registration_confirmed', card = new URL('/dashboard/member-card', appOrigin(baseUrl)).href, eventUrl = p.eventSlug ? new URL('/runs/' + encodeURIComponent(p.eventSlug), baseUrl).href : url; const details = [p.displayName ? 'For ' + p.displayName : null, p.venue, p.instructions].filter((v): v is string => Boolean(v)); const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: p.timezone }).format(new Date(p.startsAt)) + ' (' + p.timezone + ')'; return { subject: spec.subject, text: `USS Running\n\n${spec.message}\n${p.eventName}\n${date}\n${details.join('\n')}\nStatus: ${p.registrationStatus}\nEvent details: ${eventUrl}\n\n${pass ? `${PASS_LINE}\nOpen Member Card: ${card}\nView registration: ${url}` : `View registration: ${url}`}\n\nThis operational message is not an authentication credential.`, html: `<!doctype html><html lang="en"><body><h1>USS Running</h1><p>${escape(spec.message)}</p><h2>${escape(p.eventName)}</h2><p>${escape(date)}</p>${details.map(v => '<p>' + escape(v) + '</p>').join('')}<p>Status: ${escape(p.registrationStatus)}</p><p><a href="${escape(eventUrl)}">Event details</a></p>${pass ? `<p>${escape(PASS_LINE)}</p><p><a href="${escape(card)}">Open Member Card</a></p><p><a href="${escape(url)}">View registration</a></p>` : `<p><a href="${escape(url)}">View registration</a></p>`}<p>This operational message is not an authentication credential.</p></body></html>` }; }
