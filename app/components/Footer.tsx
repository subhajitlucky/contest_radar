import Link from "next/link";
import { ArrowUpRight, Bell } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import TimezoneSelect from "./TimezoneSelect";

const GITHUB_URL = "https://github.com/subhajitlucky/contest_radar";
const EXTENSION_URL =
  "https://github.com/subhajitlucky/contest_radar/tree/main/extension";

type FooterLink = {
  href: string;
  label: string;
  external?: boolean;
};

const PRODUCT: FooterLink[] = [
  { href: "/contests", label: "Contests" },
  { href: "/companion", label: "Contest Day Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/postmortem", label: "Post-Mortem Coach" },
  { href: "/calendar", label: "Calendar Studio" },
  { href: "/performance", label: "Performance Tracker" },
  { href: "/community", label: "Community Contests" },
  { href: "/watch", label: "Watch Rooms" },
  { href: "/practice", label: "Practice" },
  { href: "/alerts", label: "Alerts" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/virtual", label: "Virtual" },
  { href: "/teams", label: "Teams" },
];

const PROJECT: FooterLink[] = [
  { href: "/developers", label: "Developers" },
  { href: "/about", label: "About" },
  { href: "/status", label: "Status" },
  { href: "/support", label: "Support" },
  { href: "/privacy", label: "Privacy" },
  { href: EXTENSION_URL, label: "Browser extension", external: true },
  { href: GITHUB_URL, label: "GitHub", external: true },
];

export default function Footer({ mobileNav = true }: { mobileNav?: boolean }) {
  const year = new Date().getFullYear();

  return (
    <footer className="app-footer mt-12 border-t border-line">
      <div className={`shell py-12 ${mobileNav ? "pb-24 lg:pb-12" : "pb-12"}`}>
        <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_0.8fr_0.95fr_0.9fr] lg:gap-x-10">
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5"
              aria-label="ContestRadar home"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center border border-ink"
                aria-hidden="true"
              >
                <span className="h-1.5 w-1.5 bg-signal" />
              </span>
              <span className="text-base font-semibold tracking-tight">
                ContestRadar
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
              A free, multi-platform contest schedule for competitive programmers. No
              paywalls, no sponsored rankings, no noise.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/status"
                className="chip gap-1.5 transition-colors hover:border-ink/30 hover:text-ink"
                aria-label="View live system status"
              >
                <span className="status-live">Live status</span>
              </Link>
              <Link
                href="/alerts"
                className="chip gap-1.5 transition-colors hover:border-ink/30 hover:text-ink"
              >
                <Bell className="h-3 w-3 text-signal" aria-hidden="true" />
                Free alerts
              </Link>
            </div>

            <p className="mono mt-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
              Free forever · {year}
            </p>
          </div>

          <FooterColumn title="Product" links={PRODUCT} />
          <FooterColumn title="Project" links={PROJECT} />

          <nav aria-labelledby="footer-platforms" className="min-w-0">
            <h2
              id="footer-platforms"
              className="mono text-[11px] uppercase tracking-[0.14em] text-muted"
            >
              Platforms
            </h2>
            <ul className="mt-3 space-y-2.5">
              {(Object.keys(PLATFORM_META) as PlatformKey[]).map((key) => (
                <li key={key}>
                  <Link
                    href={`/contests?platform=${key}`}
                    className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink"
                  >
                    <span
                      className="platform-dot shrink-0"
                      data-platform={key}
                      aria-hidden="true"
                    />
                    {PLATFORM_META[key].name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-line pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>Data from official and normalized platform APIs.</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="mono text-[10px] uppercase tracking-[0.14em]">Time zone</span>
            <TimezoneSelect />
            <span className="mono text-[10px] uppercase tracking-[0.14em]">
              Signal over noise
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: FooterLink[] }) {
  const headingId = `footer-${title.toLowerCase()}`;

  return (
    <nav aria-labelledby={headingId} className="min-w-0">
      <h2
        id={headingId}
        className="mono text-[11px] uppercase tracking-[0.14em] text-muted"
      >
        {title}
      </h2>
      <ul className="mt-3 space-y-2.5">
        {links.map((link) => (
          <li key={link.href}>
            {link.external ? (
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-ink"
              >
                {link.label}
                <ArrowUpRight
                  className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                  aria-hidden="true"
                />
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            ) : (
              <Link
                href={link.href}
                className="text-sm text-muted transition-colors hover:text-ink"
              >
                {link.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
