"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import AccountMenu from "../AccountMenu";
import ThemeToggle from "../ThemeToggle";
import TimezoneSelect from "../TimezoneSelect";

const LINKS = [
  { href: "/contests", label: "Contests" },
  { href: "/companion", label: "Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/postmortem", label: "Post-Mortem" },
  { href: "/calendar", label: "Calendar" },
  { href: "/timefold", label: "Timefold" },
  { href: "/arena", label: "Arena" },
  { href: "/agent-arena", label: "Agent Arena" },
  { href: "/performance", label: "Performance" },
  { href: "/community", label: "Community" },
  { href: "/watch", label: "Watch Rooms" },
  { href: "/practice", label: "Practice" },
  { href: "/gym", label: "Mastery Gym" },
  { href: "/verify", label: "Skill Passport" },
  { href: "/teams", label: "Teams" },
  { href: "/alerts", label: "Alerts" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/guide", label: "Guide" },
  { href: "/about", label: "About" },
  { href: "/developers", label: "Developers" },
];

const DESKTOP_LINKS = [
  { href: "/contests", label: "Contests" },
  { href: "/companion", label: "Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/calendar", label: "Calendar" },
  { href: "/arena", label: "Arena" },
  { href: "/community", label: "Community" },
];

const MORE_LINKS = [
  { href: "/timefold", label: "Timefold Planner" },
  { href: "/arena", label: "Radar Arena" },
  { href: "/postmortem", label: "Post-Mortem Coach" },
  { href: "/performance", label: "Performance Tracker" },
  { href: "/watch", label: "Watch Rooms" },
  { href: "/practice", label: "Practice" },
  { href: "/gym", label: "Mastery Gym" },
  { href: "/agent-arena", label: "Agent Arena" },
  { href: "/verify", label: "Skill Passport Network" },
  { href: "/teams", label: "Teams" },
  { href: "/alerts", label: "Alerts" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/guide", label: "Guide" },
  { href: "/about", label: "About" },
  { href: "/developers", label: "Developers" },
];

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-ink/15 bg-panel"
    >
      <span className="absolute inset-[6px] rounded-full border border-ink/20" />
      <span className="absolute inset-[11px] rounded-full border border-ink/15" />
      <span className="relative h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_12px_var(--signal)]" />
    </span>
  );
}

function MenuToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-ink/30 hover:text-ink"
      aria-expanded={open}
      aria-controls="public-mobile-menu"
      aria-label={open ? "Close menu" : "Open menu"}
    >
      {open ? (
        <X className="h-5 w-5" aria-hidden="true" />
      ) : (
        <Menu className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );
}

export default function PublicHeader({
  signedIn,
  authEnabled = true,
  userEmail = null,
}: {
  signedIn: boolean;
  authEnabled?: boolean;
  userEmail?: string | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [moreOpen]);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const cta = signedIn
    ? { href: "/dashboard", label: "Dashboard" }
    : authEnabled
      ? { href: "/login", label: "Sign in" }
      : { href: "/alerts", label: "Get alerts" };

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-[var(--cr-header)] backdrop-blur-xl">
      <div className="cr-container flex h-16 items-center justify-between gap-3">
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-full focus-ring"
          aria-label="ContestRadar home"
        >
          <BrandMark />
          <span className="display text-[19px] font-bold leading-none tracking-[-0.05em] text-ink">
            ContestRadar
          </span>
        </Link>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Public">
          {DESKTOP_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMoreOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-panel-2 text-ink"
                    : "text-muted hover:bg-panel-2/60 hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((value) => !value)}
              aria-expanded={moreOpen}
              aria-controls="public-more-links"
              className={`inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                moreOpen ? "bg-panel-2 text-ink" : "text-muted hover:bg-panel-2/60 hover:text-ink"
              }`}
            >
              More
              <svg
                className={`h-3.5 w-3.5 transition-transform duration-200 ${moreOpen ? "rotate-180" : ""}`}
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
            {moreOpen && (
              <div
                id="public-more-links"
                className="absolute right-0 top-full z-50 mt-3 w-64 rounded-2xl border border-line bg-[var(--bg)] p-2 shadow-2xl motion-safe:animate-[cr-rise_180ms_cubic-bezier(0.16,1,0.3,1)]"
              >
                {MORE_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isActive(link.href) ? "page" : undefined}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
                      isActive(link.href)
                        ? "bg-panel-2 text-ink"
                        : "text-muted hover:bg-panel-2 hover:text-ink"
                    }`}
                  >
                    {link.label}
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="hidden items-center gap-2 sm:flex">
          <div className="hidden sm:block">
            <TimezoneSelect compact />
          </div>
          <ThemeToggle />
          {signedIn && <AccountMenu email={userEmail} />}
          <Link href={cta.href} className="btn btn-signal h-10 px-4 text-xs">
            {cta.label}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <div className="lg:hidden">
            <MenuToggle open={open} onToggle={() => setOpen((value) => !value)} />
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:hidden">
          <ThemeToggle />
          {signedIn && <AccountMenu email={userEmail} />}
          <MenuToggle open={open} onToggle={() => setOpen((value) => !value)} />
        </div>
      </div>

      {/* Mobile utility strip: always keeps timezone + primary CTA visible */}
      <div className="cr-container flex items-center justify-between gap-3 border-t border-line/70 py-2 sm:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-medium text-muted">Time zone</span>
          <TimezoneSelect compact />
        </div>
        <Link href={cta.href} className="btn btn-signal h-10 shrink-0 px-4 text-xs">
          {cta.label}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {open && (
        <div
          id="public-mobile-menu"
          className="max-h-[calc(100dvh-8.5rem)] overflow-y-auto border-t border-line bg-[var(--bg)] lg:hidden"
        >
          <nav className="cr-container grid gap-0.5 py-4" aria-label="Public mobile">
            {LINKS.map((link, index) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition-colors ${
                    active
                      ? "bg-panel-2 text-ink"
                      : "text-muted hover:bg-panel-2 hover:text-ink"
                  }`}
                >
                  <span className="flex items-baseline gap-3">
                    <span className="font-mono text-[10px] text-muted/70">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {link.label}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-40" aria-hidden="true" />
                </Link>
              );
            })}
            <div className="mt-3 border-t border-line px-3.5 pb-1 pt-4">
              <p className="eyebrow mb-2">Time zone</p>
              <TimezoneSelect />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
