import "server-only";

import type { ReactNode } from "react";
import type { Query } from "@/features/history/query";
import type { AdminSlotId } from "./admin-slot-metadata";
import { MediaLibraryWorkspace } from "@/features/media/MediaLibraryWorkspace";
import { ParticipantsWorkspace } from "@/features/events-cms/ParticipantsWorkspace";
import { NotificationsWorkspace } from "@/features/notifications-cms/NotificationsWorkspace";
import { DataRightsWorkspace } from "@/features/data-rights-cms/DataRightsWorkspace";
import { SettingsWorkspace } from "@/features/settings-cms/SettingsWorkspace";
import { RaceHubWorkspace } from "@/features/race-hub/RaceHubWorkspace";

/**
 * Admin workspace slots for modules owned by other lanes.
 *
 * Contract (keep stable; the orchestrator wires a lane with ONE import + ONE registry line):
 *   - A slot component receives `{ query }`: the raw `/admin` search params (strings only).
 *     It must validate every value itself and use `/admin?module=<slot id>` for its own links.
 *   - It may be an async server component or a client component.
 *   - `/admin` renders it only after the navigation permission check for that module
 *     (see CMS_MODULES in ./navigation.ts). The workspace's server services MUST still
 *     enforce their own permission; navigation gating is UX only.
 *   - Every required slot must be wired. New modules remain outside this registry until implemented.
 */
export type AdminSlotProps = { query: Query };
export type AdminSlotComponent = (props: AdminSlotProps) => ReactNode | Promise<ReactNode>;
export type AdminSlotRegistry = Record<AdminSlotId, AdminSlotComponent>;

export const ADMIN_SLOTS: AdminSlotRegistry = {
  media: MediaLibraryWorkspace,
  participants: ParticipantsWorkspace,
  notifications: NotificationsWorkspace,
  "data-rights": DataRightsWorkspace,
  settings: SettingsWorkspace,
  races: RaceHubWorkspace,
};
