"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BadgeCheck,
  Bell,
  BookOpen,
  Bot,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Code2,
  Command,
  Dumbbell,
  Flag,
  GraduationCap,
  Info,
  Sparkles,
  ShieldCheck,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  TimerReset,
  Trophy,
  Waypoints,
  Users,
  UserRound,
} from "lucide-react";
import { PLATFORM_META, type Contest, type PlatformKey } from "@/lib/contestService";
import Countdown from "./Countdown";
import ThemeToggle from "./ThemeToggle";
import TimezoneSelect from "./TimezoneSelect";

const NAV_GROUPS = [
  {
    label: "Radar",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/contests", label: "Schedule", icon: CalendarDays },
      { href: "/arena", label: "Arena", icon: Flag },
      { href: "/companion", label: "Companion", icon: Command },
      { href: "/alerts", label: "Alerts", icon: Bell },
      { href: "/calendar", label: "Calendar Studio", icon: CalendarDays },
      { href: "/timefold", label: "Timefold", icon: Waypoints },
      { href: "/community", label: "Community", icon: Users },
      { href: "/performance", label: "Performance", icon: Trophy },
    ],
  },
  {
    label: "Agent",
    items: [
      { href: "/agent", label: "Agent Core", icon: Bot },
      { href: "/agent-arena", label: "Agent Arena", icon: Trophy },
      { href: "/autopilot", label: "Autopilot", icon: CalendarClock },
      { href: "/curriculum", label: "Daily curriculum", icon: GraduationCap },
      { href: "/integrity", label: "Integrity Passport", icon: ShieldCheck },
      { href: "/registrations", label: "Registrations", icon: ClipboardCheck },
      { href: "/copilot", label: "Copilot", icon: Sparkles },
    ],
  },
  {
    label: "Prepare",
    items: [
      { href: "/practice", label: "Practice", icon: BookOpen },
      { href: "/gym", label: "Mastery Gym", icon: Dumbbell },
      { href: "/verify", label: "Skill Passport", icon: BadgeCheck },
      { href: "/upsolve", label: "Upsolve queue", icon: ListChecks },
      { href: "/virtual", label: "Virtual contest", icon: TimerReset },
      { href: "/postmortem", label: "Post-Mortem", icon: Command },
      { href: "/watch", label: "Watch Rooms", icon: TimerReset },
      { href: "/teams", label: "Teams", icon: Users },
      { href: "/profile", label: "Profile", icon: UserRound },
      { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
    ],
  },
];

const PROJECT = [
  { href: "/guide", label: "Guide", icon: BookOpen },
  { href: "/developers", label: "Developers", icon: Code2 },
  { href: "/about", label: "About", icon: Info },
  { href: "/support", label: "Support", icon: LifeBuoy },
];

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export default function Sidebar({
  nextContest,
  userEmail,
}: {
  nextContest: Contest | null;
  userEmail: string;
}) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside className="app-sidebar fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-line bg-[var(--bg)]/80 backdrop-blur-xl lg:flex">
      <div className="flex h-[72px] items-center px-5">
        <Link prefetch={false} href="/dashboard" className="flex items-center gap-3">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-ink/15 bg-panel">
            <span className="absolute inset-[6px] rounded-full border border-ink/20" />
            <span className="relative h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_12px_var(--signal)]" />
          </span>
          <span className="display text-[19px] font-bold leading-none tracking-[-0.05em]">
            ContestRadar
          </span>
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {NAV_GROUPS.map((group, groupIndex) => (
          <section key={group.label} className={groupIndex === 0 ? "" : "mt-5"}>
            <p className="eyebrow px-3">{group.label}</p>
            <nav className="mt-2 space-y-0.5" aria-label={group.label}>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    prefetch={false}
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors ${
                      active
                        ? "bg-panel-2 text-ink shadow-[inset_0_0_0_1px_var(--line)]"
                        : "text-muted hover:bg-panel-2/70 hover:text-ink"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </section>
        ))}

        <p className="eyebrow mt-5 px-3">Platforms</p>
        <nav className="mt-2 space-y-0.5" aria-label="Platforms">
          {PLATFORM_KEYS.map((key) => (
            <Link
              prefetch={false}
              key={key}
              href={`/contests?platform=${key}`}
              data-platform={key}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] text-muted transition-colors hover:bg-panel-2/70 hover:text-ink"
            >
              <span className="platform-dot" aria-hidden="true" />
              {PLATFORM_META[key].name}
            </Link>
          ))}
        </nav>

        <p className="eyebrow mt-5 px-3">Project</p>
        <nav className="mt-2 space-y-0.5" aria-label="Project">
          {PROJECT.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                prefetch={false}
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] text-muted transition-colors hover:bg-panel-2/70 hover:text-ink"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-line p-3">
        <div className="mb-3 rounded-2xl border border-line bg-panel/60 p-3.5">
          <p className="eyebrow">Signed in</p>
          <p className="mt-1 truncate text-xs text-muted" title={userEmail}>
            {userEmail}
          </p>
          <form action="/api/auth/logout" method="post" className="mt-2.5">
            <button type="submit" className="btn btn-outline btn-sm w-full">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>

        {nextContest && (
          <Link
            prefetch={false}
            href="/contests"
            data-platform={nextContest.platformKey}
            className="block rounded-2xl border border-line bg-panel/60 p-3.5 transition-colors hover:border-ink/25"
          >
            <span className="flex items-center gap-2">
              <span className="platform-dot" aria-hidden="true" />
              <span className="eyebrow">Next up</span>
            </span>
            <span className="mt-2 block truncate text-sm font-medium">{nextContest.name}</span>
            <Countdown
              startTime={nextContest.startTime}
              className="mono mt-1 block text-xs tabular-nums text-signal"
            />
          </Link>
        )}

        <div className="mt-3">
          <TimezoneSelect />
        </div>

        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("cr-command-open"))}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] text-muted hover:bg-panel-2 hover:text-ink"
            aria-label="⌘K: open command palette"
          >
            <Command className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="mono">⌘K</span>
          </button>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <a
              href="https://github.com/subhajitlucky/contest_radar"
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-panel-2 hover:text-ink"
              aria-label="GitHub repository"
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
