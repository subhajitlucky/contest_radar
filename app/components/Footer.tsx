import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import TimezoneSelect from "./TimezoneSelect";

const GITHUB_URL = "https://github.com/subhajitlucky/contest_radar";
const EXTENSION_URL =
  "https://github.com/subhajitlucky/contest_radar/tree/main/extension";

type FooterLink = {
  href: string;
  label: string;
  external?: boolean;
};

const EXPLORE: FooterLink[] = [
  { href: "/contests", label: "Contests" },
  { href: "/arena", label: "Radar Arena" },
  { href: "/agent-arena", label: "Agent Arena" },
  { href: "/companion", label: "Contest Day Companion" },
  { href: "/copilot", label: "Copilot" },
  { href: "/postmortem", label: "Post-Mortem Coach" },
  { href: "/calendar", label: "Calendar Studio" },
  { href: "/timefold", label: "Timefold Planner" },
  { href: "/performance", label: "Performance Tracker" },
  { href: "/community", label: "Community Contests" },
  { href: "/watch", label: "Watch Rooms" },
];

const COMPETE: FooterLink[] = [
  { href: "/practice", label: "Practice" },
  { href: "/gym", label: "Mastery Gym" },
  { href: "/virtual", label: "Virtual" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/teams", label: "Teams" },
  { href: "/alerts", label: "Alerts" },
];

const PROJECT: FooterLink[] = [
  { href: "/guide", label: "Guide" },
  { href: "/developers", label: "Developers" },
  { href: "/verify", label: "Skill Passport Network" },
  { href: "/credentials", label: "Verify credential" },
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
    <footer className="app-footer mt-20 border-t border-line">
      <div className={`cr-container py-12 ${mobileNav ? "pb-28 lg:pb-12" : ""}`}>
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
          <div className="max-w-xs">
            <Link
              prefetch={false}
              href="/"
              className="inline-flex items-center gap-2.5 rounded-full focus-ring"
              aria-label="ContestRadar home"
            >
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-ink/15 bg-panel">
                <span className="absolute inset-[6px] rounded-full border border-ink/20" />
                <span className="relative h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_12px_var(--signal)]" />
              </span>
              <span className="display text-[19px] font-bold leading-none tracking-[-0.05em]">
                ContestRadar
              </span>
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Five platforms. One live schedule. Free forever — no paywalls, no
              sponsored rankings, no noise.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
              Free forever · {year}
            </p>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-x-8 gap-y-9 sm:grid-cols-3 lg:max-w-3xl">
            <FooterColumn title="Explore" links={EXPLORE} />
            <FooterColumn title="Compete" links={COMPETE} />
            <FooterColumn title="Project" links={PROJECT} />
          </div>
        </div>

        <div className="mt-11 flex flex-col gap-4 border-t border-line pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>Data normalized from official platform APIs.</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-medium">Time zone</span>
            <TimezoneSelect />
            <span className="hidden text-[11px] font-medium sm:inline">Signal over noise</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <nav aria-label={title} className="min-w-0">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
        {title}
      </h2>
      <ul className="mt-3.5 space-y-0.5">
        {links.map((link) => (
          <li key={link.href}>
            {link.external ? (
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[30px] items-center gap-1 text-sm text-muted transition-colors hover:text-ink focus-ring"
              >
                {link.label}
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            ) : (
              <Link
                prefetch={false}
                href={link.href}
                className="inline-flex min-h-[30px] items-center text-sm text-muted transition-colors hover:text-ink focus-ring"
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
