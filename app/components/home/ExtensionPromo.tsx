import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Blocks,
  Globe,
  Mail,
  MessageSquare,
  Send,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import {
  PLATFORM_META,
  formatDuration,
  formatTime,
  type Contest,
  type PlatformKey,
} from "@/lib/contestService";
import { timeZoneLabel } from "@/lib/timezone";

const EXTENSION_URL =
  "https://github.com/subhajitlucky/contest_radar/tree/main/extension";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

const CHANNELS: Array<{
  icon: LucideIcon;
  label: string;
  detail: string;
}> = [
  { icon: Send, label: "Telegram", detail: "Commands & reminders" },
  { icon: MessageSquare, label: "Discord", detail: "Server webhook" },
  { icon: Mail, label: "Email", detail: "Double opt-in" },
  { icon: BellRing, label: "Web push", detail: "Browser notification" },
];

export default function ExtensionPromo({
  previewContests,
  timeZone,
}: {
  previewContests: Contest[];
  timeZone: string;
}) {
  const preview = previewContests.slice(0, 5);
  const zone = timeZoneLabel(timeZone);

  return (
    <section
      aria-labelledby="extension-promo-heading"
      className="border-b border-line px-5 py-14 sm:px-8"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow">Stay in the loop</p>
          <h2
            id="extension-promo-heading"
            className="display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Stay ahead of the next round.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
            Set a reminder once, or keep upcoming contests one click away in your browser.
            Both are free and stay out of the way.
          </p>
        </div>
        <span className="chip self-start sm:self-auto">
          <Smartphone className="h-3 w-3 text-signal" aria-hidden="true" />
          Installable PWA
        </span>
      </div>

      <div className="mt-8 grid min-w-0 gap-3 lg:grid-cols-2">
        <article className="panel flex min-w-0 flex-col p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow flex items-center gap-2">
              <BellRing className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Free alerts
            </p>
            <span className="chip">No paywall</span>
          </div>

          <h3 className="display mt-3 text-2xl font-semibold leading-tight tracking-tight">
            Never miss a round
          </h3>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
            Choose your channels and lead time once. ContestRadar sends a reminder before the
            round starts, so you can close the tabs and still arrive on time.
          </p>

          <ul
            className="mb-6 mt-5 grid grid-cols-2 gap-2"
            aria-label="Available alert channels"
          >
            {CHANNELS.map((channel) => {
              const Icon = channel.icon;
              return (
                <li
                  key={channel.label}
                  className="flex min-w-0 items-start gap-2.5 rounded-lg border border-line bg-background px-2.5 py-2.5 sm:px-3"
                >
                  <Icon
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{channel.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      {channel.detail}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <Link href="/alerts" className="btn btn-signal btn-sm">
              Set up free alerts
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
              Free forever
            </span>
          </div>
        </article>

        <article className="panel flex min-w-0 flex-col p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow flex items-center gap-2">
              <Blocks className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Browser extension
            </p>
            <span className="chip">Source available</span>
          </div>

          <h3 className="display mt-3 text-2xl font-semibold leading-tight tracking-tight">
            ContestRadar in your browser
          </h3>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
            A minimal Manifest V3 popup that shows the next contests from the same normalized
            schedule. Not in a browser store yet — load it unpacked from the source on GitHub.
          </p>

          <div
            className="mt-5 overflow-hidden rounded-xl border border-line bg-background"
            aria-hidden="true"
          >
            <div className="flex items-center gap-2 border-b border-line bg-panel-2/60 px-3 py-2.5">
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border border-line bg-panel" />
                <span className="h-2 w-2 rounded-full border border-line bg-panel" />
                <span className="h-2 w-2 rounded-full border border-line bg-panel" />
              </span>
              <span className="ml-1 min-w-0 flex-1 truncate rounded-md border border-line bg-panel px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted">
                contestradar
              </span>
              <span className="mono shrink-0 text-[9px] uppercase tracking-[0.12em] text-muted">
                Popup
              </span>
            </div>

            <div className="flex justify-center bg-panel-2/30 px-3 py-4 sm:justify-end sm:px-5">
              <div className="w-full max-w-[20rem] min-w-0 overflow-hidden rounded-lg border border-line bg-panel shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center border border-ink">
                      <span className="h-1 w-1 bg-signal" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-semibold leading-none tracking-tight">
                        ContestRadar
                      </span>
                      <span className="mono mt-1 block text-[8px] uppercase tracking-[0.14em] text-muted">
                        Next up
                      </span>
                    </span>
                  </span>
                  <span className="mono inline-flex shrink-0 items-center gap-1 rounded border border-line bg-background px-1.5 py-0.5 text-[8px] uppercase tracking-[0.08em] text-muted">
                    <Globe className="h-2.5 w-2.5" />
                    {zone}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                  <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.08em] text-background">
                    All
                  </span>
                  <span className="flex items-center gap-2">
                    {PLATFORM_KEYS.map((key) => (
                      <span
                        key={key}
                        className="platform-dot shrink-0"
                        data-platform={key}
                      />
                    ))}
                  </span>
                </div>

                {preview.length > 0 ? (
                  <ul className="divide-y divide-line">
                    {preview.map((contest) => (
                      <li
                        key={`${contest.platformKey}-${contest.id}`}
                        className="min-w-0 px-3 py-2.5"
                        data-platform={contest.platformKey}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <span className="platform-dot shrink-0" />
                            <span className="truncate font-mono text-[8px] uppercase tracking-[0.12em] text-muted">
                              {PLATFORM_META[contest.platformKey]?.name ?? contest.platform}
                            </span>
                          </span>
                          <span className="mono shrink-0 text-[8px] uppercase tracking-[0.08em] text-signal">
                            {formatDuration(contest.duration)}
                          </span>
                        </span>
                        <span className="mt-1 block truncate text-[11px] font-medium leading-tight">
                          {contest.name}
                        </span>
                        <span className="mono mt-1 block truncate text-[9px] text-muted">
                          {formatTime(contest.startTime, timeZone)} {zone}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="px-3 py-6 text-center">
                    <p className="text-[11px] font-medium">Quiet window.</p>
                    <p className="mt-1 text-[10px] text-muted">
                      No upcoming contests found right now.
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
                  <span className="mono text-[8px] uppercase tracking-[0.12em] text-muted">
                    5 platforms
                  </span>
                  <span className="text-[9px] font-semibold text-signal">
                    Full schedule →
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <a
              href={EXTENSION_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline btn-sm"
            >
              View extension source
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
              PWA ready · no store needed
            </span>
          </div>
        </article>
      </div>
    </section>
  );
}
