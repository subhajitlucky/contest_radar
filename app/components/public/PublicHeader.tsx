"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import ThemeToggle from "../ThemeToggle";
import TimezoneSelect from "../TimezoneSelect";

const LINKS = [
  { href: "/contests", label: "Contests" },
  { href: "/companion", label: "Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/postmortem", label: "Post-Mortem" },
  { href: "/calendar", label: "Calendar" },
  { href: "/performance", label: "Performance" },
  { href: "/community", label: "Community" },
  { href: "/watch", label: "Watch Rooms" },
  { href: "/practice", label: "Practice" },
  { href: "/teams", label: "Teams" },
  { href: "/alerts", label: "Alerts" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/about", label: "About" },
  { href: "/developers", label: "Developers" },
];

const DESKTOP_LINKS = [
  { href: "/contests", label: "Contests" },
  { href: "/companion", label: "Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/calendar", label: "Calendar" },
  { href: "/community", label: "Community" },
];

const MORE_LINKS = [
  { href: "/postmortem", label: "Post-Mortem Coach" },
  { href: "/performance", label: "Performance Tracker" },
  { href: "/watch", label: "Watch Rooms" },
  { href: "/practice", label: "Practice" },
  { href: "/teams", label: "Teams" },
  { href: "/alerts", label: "Alerts" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/about", label: "About" },
  { href: "/developers", label: "Developers" },
];

function MenuToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-panel-2 hover:text-ink"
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
}: {
  signedIn: boolean;
  authEnabled?: boolean;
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

  const toggleMenu = () => setOpen((value) => !value);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-background/90 backdrop-blur">
      <div className="shell flex h-16 items-center justify-between gap-2 sm:gap-4">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-ink">
            <span className="h-1.5 w-1.5 bg-signal" />
          </span>
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold leading-none tracking-tight">
              ContestRadar
            </span>
            <span className="mono mt-1 block text-[10px] uppercase tracking-[0.16em] text-muted">
              contest intelligence
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-5 lg:flex xl:gap-6" aria-label="Public">
          {DESKTOP_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMoreOpen(false)}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={`text-sm transition-colors ${
                isActive(link.href) ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {link.label}
            </Link>
          ))}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((value) => !value)}
              aria-expanded={moreOpen}
              aria-controls="public-more-links"
              className={`inline-flex items-center gap-1 text-sm transition-colors ${
                moreOpen ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              More
              <svg
                className={`h-3.5 w-3.5 transition-transform ${moreOpen ? "rotate-180" : ""}`}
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
                className="absolute right-0 top-full z-50 mt-3 w-60 rounded-xl border border-line bg-background p-2 shadow-xl"
              >
                {MORE_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isActive(link.href) ? "page" : undefined}
                    className={`block rounded-lg px-3 py-2 text-sm transition-colors ${
                      isActive(link.href)
                        ? "bg-panel-2 text-ink"
                        : "text-muted hover:bg-panel-2 hover:text-ink"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <div className="hidden xl:block">
            <TimezoneSelect />
          </div>
          <div className="lg:block xl:hidden">
            <TimezoneSelect compact />
          </div>
          <ThemeToggle />
          <Link
            href={cta.href}
            className="btn btn-signal h-10 px-3 text-xs xl:px-4 xl:text-[0.79rem]"
          >
            {cta.label}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex items-center gap-1.5 sm:hidden">
          <ThemeToggle />
          <MenuToggle open={open} onToggle={toggleMenu} />
        </div>

        <div className="hidden items-center gap-2 sm:flex lg:hidden">
          <TimezoneSelect compact />
          <ThemeToggle />
          <Link href={cta.href} className="btn btn-signal h-10 px-3 text-xs">
            {cta.label}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <MenuToggle open={open} onToggle={toggleMenu} />
        </div>
      </div>

      <div className="shell flex items-center justify-between gap-3 border-t border-line py-1.5 sm:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="eyebrow shrink-0">Time zone</span>
          <TimezoneSelect compact />
        </div>
        <Link href={cta.href} className="btn btn-signal h-10 shrink-0 px-3 text-xs">
          {cta.label}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {open && (
        <div
          id="public-mobile-menu"
          className="max-h-[calc(100dvh-8rem)] overflow-y-auto border-t border-line bg-background lg:hidden"
        >
          <nav className="shell grid gap-1 py-3" aria-label="Public mobile">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={`rounded-md px-3 py-2.5 text-sm ${
                  isActive(link.href)
                    ? "bg-panel-2 text-ink"
                    : "text-muted hover:bg-panel-2 hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            ))}
            <div className="px-3 py-2">
              <p className="eyebrow mb-1.5">Time zone</p>
              <TimezoneSelect />
            </div>
            <Link
              href={cta.href}
              onClick={() => setOpen(false)}
              className="btn btn-signal mt-2 h-10"
            >
              {cta.label}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
