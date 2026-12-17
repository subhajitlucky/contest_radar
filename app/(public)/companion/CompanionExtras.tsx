import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  Blocks,
  CalendarDays,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

const EXTENSION_URL =
  "https://github.com/subhajitlucky/contest_radar/tree/main/extension";

interface ExtraLink {
  title: string;
  copy: string;
  href: string;
  icon: LucideIcon;
  external?: boolean;
}

const EXTRAS: ExtraLink[] = [
  {
    title: "Calendar Studio",
    copy: "Pick platforms, spot overlapping rounds, export .ics, or subscribe to a live feed.",
    href: "/calendar",
    icon: CalendarDays,
  },
  {
    title: "Alerts",
    copy: "Get email, Telegram, Discord, or web push reminders before the round starts.",
    href: "/alerts",
    icon: Bell,
  },
  {
    title: "Browser extension",
    copy: "See upcoming rounds while you browse. Open source on GitHub.",
    href: EXTENSION_URL,
    icon: Blocks,
    external: true,
  },
  {
    title: "Contest Copilot",
    copy: "Rating-aware round picks, a weekly prep plan, and a post-contest recap.",
    href: "/copilot",
    icon: Sparkles,
  },
];

export default function CompanionExtras() {
  return (
    <section
      aria-labelledby="companion-extras-heading"
      className="min-w-0 space-y-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="eyebrow">More from ContestRadar</p>
          <h2
            id="companion-extras-heading"
            className="display mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            Keep the signal after the round.
          </h2>
        </div>
        <span className="chip shrink-0">All free · No login required</span>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {EXTRAS.map((item) => {
          const Icon = item.icon;
          const body = (
            <>
              <span className="flex items-center justify-between gap-2">
                <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
                {item.title}
                <span className="mono text-[9px] font-medium uppercase tracking-[0.12em] text-muted">
                  Free
                </span>
              </span>
              <span className="mt-1.5 text-xs leading-relaxed text-muted">
                {item.copy}
              </span>
            </>
          );

          return (
            <li key={item.title} className="min-w-0">
              {item.external ? (
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="panel panel-hover group flex h-full min-w-0 flex-col p-4"
                >
                  {body}
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              ) : (
                <Link
                  href={item.href}
                  className="panel panel-hover group flex h-full min-w-0 flex-col p-4"
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
