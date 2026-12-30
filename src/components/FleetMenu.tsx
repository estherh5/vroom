"use client";

// Copied byte-identical across the fleet (Next and Vite React apps alike); each
// app styles it through the --fleet-* tokens in its globals.
// Spec: ~/Developer/DESIGN.md "Fleet menu + footer".
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { FleetEntry } from "../lib/fleet";
import "./fleet.css";

type Props = {
  apps: FleetEntry[];
  user: { email: string } | null;
  settingsHref: string | null;
  // The Settings row's text, for an app whose only setting is one page (menagerie: "People & invites")
  settingsLabel?: string;
  statsHref: string | null;
  signInHref: string | null;
  signOutAction: (() => void | Promise<void>) | null;
  // True while the action is asking the person something first (passage's unsent-work
  // dialog): nothing is signing out yet, so the row doesn't say so
  signOutWaiting?: boolean;
  placement: "down-end" | "up-start";
  // The app's own icon-button class, so the trigger presses, borders and hovers like its
  // neighbors; the kit's .fleet-trigger look is a zero-specificity fallback beneath it
  triggerClassName?: string;
};

const FOCUSABLE = "a[href],button:not([disabled])";

// Read by a screen reader, seen by nobody
const UNSEEN: CSSProperties = {
  position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap",
};

// Next rejects the promise of an action that ends in redirect(), before it draws the new
// page. Read by its digest, as the kit imports nothing from Next
function isRedirect(err: unknown) {
  return String((err as { digest?: unknown } | null)?.digest).startsWith("NEXT_REDIRECT;");
}

export function FleetMenu({ apps, user, settingsHref, settingsLabel = "Settings", statsHref, signInHref, signOutAction, signOutWaiting = false, placement, triggerClassName }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  // Read by the document listeners, which are bound once per open
  const signingOutRef = useRef(false);
  // Signed out by an action that redirected, the new page not drawn yet; holds who it was
  const [leaving, setLeaving] = useState<{ email: string | null } | null>(null);
  // A header that stays mounted across the redirect has no new page to take its menu away:
  // it goes once the header is drawn for somebody else, or nobody
  const [sweeps, setSweeps] = useState(0);
  if (leaving && leaving.email !== (user?.email ?? null)) {
    setLeaving(null);
    setOpen(false);
    if (open) setSweeps(sweeps + 1);
  }
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function toggle() {
    if (signingOutRef.current) return;
    const r = triggerRef.current?.getBoundingClientRect();
    if (r && !open) {
      // clientWidth/Height, not innerWidth/Height: a fixed panel's offsets are
      // measured from the viewport inside a classic scrollbar (0 where there is no layout)
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      setPos(placement === "up-start"
        ? { bottom: vh - r.top + 8, left: Math.max(16, r.left), maxBlockSize: Math.max(160, Math.min(640, r.top - 24)) }
        : { top: r.bottom + 8, right: Math.max(16, vw - r.right), maxBlockSize: Math.max(160, Math.min(640, vh - r.bottom - 24)) });
    }
    if (!open) {
      setSignOutFailed(false);
      setLeaving(null);
    }
    setOpen((o) => !o);
  }

  // The row stays mounted and reads "Signing out…" until the action lands; a resolve closes
  // the menu, a rejection keeps it open with an alert. Nothing else closes it meanwhile, or
  // that alert would have nowhere to show. A redirect arrives as a rejection too: it worked,
  // so the row goes on reading "Signing out…" until the new page, and the menu may be closed
  async function signOut() {
    if (!signOutAction || signingOutRef.current || leaving) return;
    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      await signOutAction();
      close();
    } catch (err) {
      if (isRedirect(err)) setLeaving({ email: user?.email ?? null });
      else setSignOutFailed(true);
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }

  // The menu went with the focus in it; a new page that took the focus itself keeps it
  useEffect(() => {
    if (sweeps && document.activeElement === document.body) triggerRef.current?.focus();
  }, [sweeps]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    // A scroll closes the menu only after a wheel, a finger or a key: a reload puts the old
    // position back when its late content arrives, which can be after the menu was opened.
    // (A drag of the page's scrollbar is a press outside, which closes it already)
    let byHand = false;
    function onHand() { byHand = true; }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (!signingOutRef.current) close();
        return;
      }
      if (e.key !== "Tab") return onHand();
      if (!panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
    function onDown(e: PointerEvent) {
      if (signingOutRef.current) return;
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      close();
    }
    function onResize() { if (!signingOutRef.current) setOpen(false); }
    function onScroll() { if (byHand) onResize(); }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("wheel", onHand, { passive: true });
    window.addEventListener("touchmove", onHand, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("wheel", onHand);
      window.removeEventListener("touchmove", onHand);
      window.removeEventListener("scroll", onScroll);
    };
  }, [open]);

  const who = user?.email.trim() || null;
  const busy = signingOut || leaving !== null;
  const saysSigningOut = busy && !signOutWaiting;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName ? `fleet-trigger ${triggerClassName}` : "fleet-trigger"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={who ? `Apps and account, ${who}` : user ? "Apps and account" : "Apps and sign in"}
        onClick={toggle}
      >
        <PrismGlyph />
      </button>
      {open && createPortal(
        <>
          <div className="fleet-scrim" aria-hidden="true" />
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-modal="true"
            aria-label="Crystal Prism apps and account"
            className="fleet-panel"
            style={pos}
          >
            {(user || statsHref || signInHref) && (
              <div className="fleet-account">
                {who && <p className="fleet-email">{who}</p>}
                {user && settingsHref && <a href={settingsHref} className="fleet-row">{settingsLabel}</a>}
                {statsHref && <a href={statsHref} className="fleet-row">Stats</a>}
                {user && signOutAction && (
                  <button type="button" className="fleet-row" aria-disabled={busy || undefined} onClick={() => void signOut()}>
                    {saysSigningOut ? <><span className="fleet-spinner" aria-hidden="true" />Signing out…</> : "Sign out"}
                  </button>
                )}
                {signOutFailed && <p role="alert" className="fleet-alert">Couldn’t sign out. Check your connection and try again.</p>}
                {!user && signInHref && <a href={signInHref} className="fleet-row">Sign in</a>}
              </div>
            )}
            <ul className="fleet-apps">
              {apps.map((app) => (
                <li key={app.key}>
                  <a href={app.url} className="fleet-app" aria-current={app.current ? "page" : undefined}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- remote fleet icon, 40px */}
                    <img src={app.icon} alt="" width={40} height={40} loading="eager" decoding="async" />
                    <span>{app.name}</span>
                  </a>
                </li>
              ))}
            </ul>
            {/* Mounted before it has anything to say: a live region added with its text is often not read */}
            <p role="status" style={UNSEEN}>{saysSigningOut ? "Signing out…" : ""}</p>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

// The Crystal Prism gem (crystalprism.io/favicon.svg): a table, three crown facets, three
// pavilion facets. Stroked in currentColor so it takes the host button's ink.
function PrismGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round">
      <path d="M7 3.5h10l5 5.5-10 12L2 9z" />
      <path d="M2 9h20M9.5 3.5 7.5 9 12 21l4.5-12-2-5.5" />
    </svg>
  );
}
