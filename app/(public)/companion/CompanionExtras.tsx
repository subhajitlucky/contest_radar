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
    copy: "Pick platforms, catch overlaps, export a clean .ics.",
    href: "/calendar",
    icon: CalendarDays,
  },
  {
    title: "Alerts",
    copy: "Email, Telegram, Discord, or push before the round.",
    href: "/alerts",
    icon: Bell,
  },
  {
    title: "Browser extension",
    copy: "See upcoming rounds while you browse.",
    href: EXTENSION_URL,
    icon: Blocks,
    external: true,
  },
  {
    title: "Contest Copilot",
    copy: "Rating-aware picks, a weekly plan, and a recap.",
    href: "/copilot",
    icon: Sparkles,
  },
];

export default function CompanionExtras() {
  return (
    <section aria-labelledby="companion-extras-heading" className="min-w-0">
      <div className="min-w-0">
        <p className="cr-kicker">More from ContestRadar</p>
        <h2
          id="companion-extras-heading"
          className="display mt-2 text-[clamp(1.7rem,3vw,2.25rem)] font-bold leading-[0.97] tracking-[-0.05em]"
        >
          Keep the signal after the round.
        </h2>
      </div>

      <ul className="mt-5 grid gap-x-8 gap-y-5 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-4">
        {EXTRAS.map((item) => {
          const Icon = item.icon;
          const body = (
            <>
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-ink transition-colors group-hover:text-signal">
                  <Icon
                    className="h-3.5 w-3.5 shrink-0 text-signal"
                    aria-hidden="true"
                  />
                  {item.title}
                </span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 shrink-0 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1.5 block text-xs leading-relaxed text-muted">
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
                  className="group flex min-w-0 flex-col rounded-lg"
                >
                  {body}
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              ) : (
                <Link
                  href={item.href}
                  className="group flex min-w-0 flex-col rounded-lg"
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
