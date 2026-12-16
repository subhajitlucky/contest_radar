import Link from "next/link";
import {
  ArrowUpRight,
  CircleDollarSign,
  Code2,
  Layers,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

const GITHUB_URL = "https://github.com/subhajitlucky/contest_radar";

const FACTS: Array<{
  icon: LucideIcon;
  label: string;
  detail: string;
}> = [
  {
    icon: Layers,
    label: "5 platforms covered",
    detail: "Codeforces, LeetCode, CodeChef, AtCoder, HackerRank",
  },
  {
    icon: CircleDollarSign,
    label: "Free forever · no paywalls",
    detail: "Discovery, alerts, and calendar feeds stay free",
  },
  {
    icon: Code2,
    label: "Open source",
    detail: "Public code, API docs, and browser extension",
  },
  {
    icon: Smartphone,
    label: "PWA + calendar + alerts",
    detail: "Install as an app, subscribe to .ics, get reminded early",
  },
];

export default function TrustBand() {
  return (
    <section
      aria-labelledby="trust-band-heading"
      className="border-b border-line bg-panel/40 px-5 py-7 sm:px-8"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Trust &amp; transparency
          </p>
          <h2
            id="trust-band-heading"
            className="mt-2 text-base font-semibold tracking-tight sm:text-lg"
          >
            Free, open, and easy to verify.
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/status"
            className="chip gap-1.5 transition-colors hover:border-ink/30 hover:text-ink"
            aria-label="View live system status"
          >
            <span className="status-live">Live status</span>
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="chip gap-1.5 transition-colors hover:border-ink/30 hover:text-ink"
            aria-label="ContestRadar on GitHub (opens in new tab)"
          >
            <Code2 className="h-3 w-3" aria-hidden="true" />
            GitHub
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      <ul className="mt-6 grid min-w-0 gap-x-6 gap-y-5 border-t border-line pt-6 sm:grid-cols-2 xl:grid-cols-4">
        {FACTS.map((fact) => {
          const Icon = fact.icon;
          return (
            <li key={fact.label} className="flex min-w-0 items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-background text-signal">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold leading-snug tracking-tight">
                  {fact.label}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{fact.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
