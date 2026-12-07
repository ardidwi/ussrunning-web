"use client";

import { useId, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { CMS_MODULES, cmsModuleHref, type CmsModule } from "./navigation";
import type { AttentionBadges, AttentionModule } from "./overview-model";
import { usePermissions } from "@/features/permissions/Permissions";
import MemberNavigationGuard from "@/components/dashboard/MemberNavigationGuard";

const NAV_GROUPS = [
  ["start", "Overview"],
  ["content", "Content"],
  ["events", "Events"],
  ["people", "Members"],
  ["system", "System"],
] as const;
type NavGroup = (typeof NAV_GROUPS)[number][0];
type OpenGroups = Partial<Record<NavGroup, boolean>>;
const NAV_STORAGE_KEY = "uss-control-room-nav";
const NAV_CHANGE = "uss-control-room-nav-change";
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

const readDesktop = () => window.matchMedia(DESKTOP_QUERY).matches;
let sessionGroups = "";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(NAV_CHANGE, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(NAV_CHANGE, callback);
  };
}

function readGroups() {
  try { return window.localStorage.getItem(NAV_STORAGE_KEY) ?? sessionGroups; }
  catch { return sessionGroups; }
}

function parseGroups(value: string): OpenGroups {
  if (!value) return {};
  try {
    const stored = JSON.parse(value);
    if (!stored || typeof stored !== "object") return {};
    return Object.fromEntries(NAV_GROUPS.filter(([group]) => typeof stored[group] === "boolean")
      .map(([group]) => [group, stored[group]]));
  } catch { return {}; }
}

function saveGroups(groups: OpenGroups) {
  sessionGroups = JSON.stringify(groups);
  try { window.localStorage.setItem(NAV_STORAGE_KEY, sessionGroups); } catch { /* Retain preferences during this visit. */ }
  window.dispatchEvent(new Event(NAV_CHANGE));
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="uss-control-room-badge">
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="uss-sr-only">{count} need attention</span>
    </span>
  );
}

export function CmsShell({
  module, children, displayName, attentionBadges = {},
}: {
  module: CmsModule;
  children: ReactNode;
  displayName: string;
  attentionBadges?: AttentionBadges;
}) {
  const access = usePermissions();
  const groups = parseGroups(useSyncExternalStore(subscribe, readGroups, () => ""));
  const desktop = useSyncExternalStore(subscribeDesktop, readDesktop, () => false);
  const navId = useId();
  const subject = module === "partners" ? "partner" : module === "events" ? "Event" : module === "gallery" ? "Gallery" : module === "stories" ? "Story" : "workspace";
  return (
    <MemberNavigationGuard subject={subject}>
      <div className="uss-member-shell uss-control-room uss-cms-foundation">
        <a className="uss-member-skip" href="#cms-content">Skip to content</a>
        <div className="uss-control-room-layout">
          <aside className="uss-control-room-sidebar">
            <header className="uss-control-room-masthead">
              <Link href="/" aria-label="USS Running home">
                <img src="/uss-logo.png" alt="USS Running" width="54" height="24" />
              </Link>
              <span className="uss-control-room-overline">Control Room</span>
            </header>
            <nav aria-label="CMS navigation" className="uss-control-room-nav">
              {NAV_GROUPS.map(([group, label]) => {
                // Revisions keep their own protected route and are reached from their source workspace.
                const items = CMS_MODULES.filter(item => item.group === group && item.id !== "revisions" && access.canAny(item.permissions));
                if (!items.length) return null;
                const active = items.some(item => item.id === module);
                const links = items.map(item => (
                  <li key={item.id}>
                    <Link href={cmsModuleHref(item.id)} aria-current={module === item.id ? "page" : undefined}>
                      <span>{item.label}</span>
                      <Badge count={attentionBadges[item.id as AttentionModule] ?? 0} />
                    </Link>
                  </li>
                ));
                if (group === "start") return <ul key={group} className="uss-control-room-nav-list">{links}</ul>;
                const expanded = groups[group] ?? (active || desktop);
                const panelId = `${navId}-${group}`;
                const total = items.reduce((sum, item) => sum + (attentionBadges[item.id as AttentionModule] ?? 0), 0);
                return (
                  <div className="uss-control-room-nav-group" key={group}>
                    <button type="button" aria-expanded={expanded} aria-controls={panelId}
                      onClick={() => saveGroups({ ...groups, [group]: !expanded })}>
                      <span>{label}</span>
                      {!expanded && <Badge count={total} />}
                      <span className="uss-control-room-disclosure" aria-hidden="true">{expanded ? "−" : "+"}</span>
                    </button>
                    <ul className="uss-control-room-nav-list" hidden={!expanded} id={panelId}>{links}</ul>
                  </div>
                );
              })}
            </nav>
            <Link className="uss-control-room-back" href="/dashboard">Back to MY USS →</Link>
          </aside>
          <main id="cms-content" className="uss-control-room-content" tabIndex={-1}>
            {module !== "overview" && <p className="uss-control-room-overline">{displayName}</p>}
            {children}
          </main>
        </div>
      </div>
    </MemberNavigationGuard>
  );
}
