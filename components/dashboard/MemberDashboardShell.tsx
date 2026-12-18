"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type PointerEvent, type ReactNode } from "react";
import type { MemberTheme } from "@/lib/member/appearance-policy";
import { AppearanceNotice } from "./AppearanceNotice";
import { HER_BURST_MEDIA } from "./useHerCursor";
import { MemberThemeProvider } from "./member-theme";
import { Button, Modal, ToastProvider } from "@/components/ui";
import { PermissionGate } from "@/features/permissions/Permissions";
import { CMS_ACCESS } from "@/features/permissions/model";
import MemberNavigationGuard, { useMemberLeave } from "./MemberNavigationGuard";
const navigation = [
  ["/dashboard", "Overview"],
  ["/dashboard/profile", "Profile"],
  ["/dashboard/member-card", "Member Card"],
  ["/dashboard/events", "Events"],
  ["/dashboard/settings", "Settings"],
];
function MemberSignOut({ action }: { action: () => Promise<void> }) {
  const leave = useMemberLeave();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const lock = useRef(false);
  return (
    <>
    <Button
      variant="text"
      loading={pending}
      loadingLabel="Signing out…"
      onClick={() =>
        leave(() =>
          startTransition(async () => {
            if (lock.current) return;
            lock.current = true; setError("");
            try { await action(); } catch { setError("We couldn't sign you out. Please try again."); }
            finally { lock.current = false; }
          }),
        )
      }
    >
      Sign out
    </Button>
    {error && <p role="alert">{error}</p>}
    </>
  );
}
export default function MemberDashboardShell({
  children,
  activePath,
  signOutAction,
  showRaces = false,
  theme = "classic",
  cursorEffects = false,
  showAppearanceNotice = false,
  staffAppearancePreview = false,
  herFontClassName,
}: {
  children: ReactNode;
  activePath?: string;
  signOutAction?: () => Promise<void>;
  /** My Races link: decided on the server (race_journey switch + session); the pages re-check on every request. */
  showRaces?: boolean;
  theme?: MemberTheme;
  cursorEffects?: boolean;
  showAppearanceNotice?: boolean;
  staffAppearancePreview?: boolean;
  /** next/font variable for the HER handwriting; applied only while the shell renders HER. */
  herFontClassName?: string;
}) {
  const pathname = usePathname(),
    currentPath = activePath ?? pathname,
    path = currentPath.startsWith("/dashboard/registrations/")
      ? "/dashboard/events"
      : currentPath.startsWith("/dashboard/races")
        ? "/dashboard/races"
        : currentPath;
  const isCheckIn = currentPath === "/dashboard/check-in" || currentPath.startsWith("/dashboard/check-in/");
  const memberTheme = isCheckIn ? "classic" : theme;
  // The cursor preference is rendered by the server (no hydration gap, same on every page); CSS alone decides whether the
  // device can show it (hover + fine pointer). Reduced motion keeps the cursor colours and only skips the click burst.
  const cursorOn = memberTheme === "her" && cursorEffects;
  const sparkle = useRef<HTMLSpanElement>(null);
  const sparkleTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(sparkleTimer.current), []);

  /** One reused, aria-hidden element; restarted per click, hidden again when its 400 ms animation ends (no idle loop). */
  function showClickSparkle(event: PointerEvent<HTMLDivElement>) {
    const node = sparkle.current;
    if (!node || event.pointerType !== "mouse" || event.button !== 0 || !(event.target instanceof Element)) return;
    if (!window.matchMedia(HER_BURST_MEDIA).matches) return;
    if (event.target.closest("input, select, textarea, [contenteditable], .uss-card-code-frame, :disabled, [aria-disabled=true]")) return;
    node.classList.remove("is-playing");
    node.style.left = `${event.clientX}px`;
    node.style.top = `${event.clientY}px`;
    void node.offsetWidth; // restart the CSS animation on the same element
    node.classList.add("is-playing");
    window.clearTimeout(sparkleTimer.current);
    sparkleTimer.current = window.setTimeout(() => node.classList.remove("is-playing"), 600);
  }

  const items = showRaces
    ? [...navigation.slice(0, 4), ["/dashboard/races", "My Races"], ...navigation.slice(4)]
    : navigation;
  const [open, setOpen] = useState(false);
  // Close the mobile menu on navigation by adjusting state during render
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setOpen(false);
  }
  const links = (mobile = false) => (
    <nav
      aria-label={mobile ? "Mobile member navigation" : "Member navigation"}
      className="uss-member-nav"
    >
      {items.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          onClick={(event) => {
            if (!event.defaultPrevented) setOpen(false);
          }}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
  return (
    <div className={memberTheme === "her" && herFontClassName ? `uss-member-shell ${herFontClassName}` : "uss-member-shell"} data-theme={memberTheme} data-cursor={cursorOn ? "on" : undefined}
      data-appearance-preview={staffAppearancePreview && !isCheckIn ? "" : undefined}
      onPointerDown={cursorOn ? showClickSparkle : undefined}>
      <ToastProvider inline>
        <MemberNavigationGuard>
          <a className="uss-member-skip" href="#member-content">
            Skip to content
          </a>
          <header className="uss-member-header">
            <Link href="/" aria-label="USS Running home">
              <img
                src="/uss-logo.png"
                alt="USS Running"
                width="120"
                height="42"
              />
              {/* "USS Her" lockup from the owner's HER V2 prototype (its markup and CSS values, not redrawn): script "Her"
                  in Lobster Two Bold Italic and the prototype's bloom symbol. HER only; the link keeps "USS Running home". */}
              {memberTheme === "her" && (
                <span className="uss-her-lockup" aria-hidden="true">
                  <span className="uss-her-lockup-word">Her</span>
                  <svg className="uss-her-lockup-flower" viewBox="0 0 100 100" focusable="false">
                    <g fill="currentColor">
                      <ellipse cx="50" cy="24" rx="17" ry="25" />
                      <ellipse cx="50" cy="24" rx="17" ry="25" transform="rotate(72 50 50)" />
                      <ellipse cx="50" cy="24" rx="17" ry="25" transform="rotate(144 50 50)" />
                      <ellipse cx="50" cy="24" rx="17" ry="25" transform="rotate(216 50 50)" />
                      <ellipse cx="50" cy="24" rx="17" ry="25" transform="rotate(288 50 50)" />
                    </g>
                    <circle cx="50" cy="50" r="10" fill="#070707" />
                  </svg>
                </span>
              )}
            </Link>
            <span className="uss-member-kicker">
              MY USS / COMMUNITY IN MOTION
            </span>
            <Button
              variant="secondary"
              className="uss-member-menu"
              aria-expanded={open}
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              Menu
            </Button>
          </header>
          <div className="uss-member-layout">
            <aside className="uss-member-sidebar">
              <p className="uss-member-kicker">YOUR USS</p>
              {links()}
              <Link className="uss-member-back" href="/">
                Back to USS Running
              </Link>
              <PermissionGate permission="events.checkin">
                <Link
                  className="uss-member-back uss-scanner-nav"
                  href="/admin?module=check-in"
                  aria-current={
                    currentPath.startsWith("/dashboard/check-in")
                      ? "page"
                      : undefined
                  }
                >
                  Event check-in
                </Link>
              </PermissionGate>
              <PermissionGate anyOf={CMS_ACCESS}>
                <Link className="uss-member-back" href="/admin">
                  USS CMS
                </Link>
              </PermissionGate>
              {signOutAction && <MemberSignOut action={signOutAction} />}
              {memberTheme === "her" && <p className="uss-her-motto" aria-hidden="true">Fast looks good<br />on you. ✿</p>}
            </aside>
            <main
              id="member-content"
              className={isCheckIn ? "uss-member-content" : "uss-member-content uss-her-page"}
              tabIndex={-1}
            >
              {!isCheckIn && staffAppearancePreview && <p className="uss-appearance-staff-preview">USS HER · Staff preview</p>}
              {!isCheckIn && showAppearanceNotice && <AppearanceNotice />}
              <MemberThemeProvider theme={memberTheme}>{children}</MemberThemeProvider>
            </main>
          </div>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="MY USS"
            description="Your profile, membership and activities."
          >
            {links(true)}
            <Link
              className="uss-member-back"
              href="/"
              onClick={(event) => {
                if (!event.defaultPrevented) setOpen(false);
              }}
            >
              Back to USS Running
            </Link>
            <PermissionGate permission="events.checkin">
              <Link
                className="uss-member-back uss-scanner-nav"
                href="/admin?module=check-in"
                aria-current={
                  currentPath.startsWith("/dashboard/check-in")
                    ? "page"
                    : undefined
                }
              >
                Event check-in
              </Link>
            </PermissionGate>
            <PermissionGate anyOf={CMS_ACCESS}>
              <Link className="uss-member-back" href="/admin">
                USS CMS
              </Link>
            </PermissionGate>
            {signOutAction && <MemberSignOut action={signOutAction} />}
          </Modal>
          {cursorOn && <span ref={sparkle} aria-hidden="true" className="uss-her-click-sparkle"
            onAnimationEnd={(event) => event.currentTarget.classList.remove("is-playing")} />}
        </MemberNavigationGuard>
      </ToastProvider>
    </div>
  );
}
