import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowUpRight, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import { readSourceHealth, type SourceHealth } from "@/lib/contestStore";
import { readRecentContestChanges, type ClassifiedContestChange } from "@/lib/contestChangeAlerts";
import { readAlertsCronHealth } from "@/lib/cronHealth";
import { formatIST } from "@/lib/alerts";
import { isDatabaseConfigured } from "@/lib/db";
import { SOURCE_STALE_AFTER_MS } from "@/lib/schedulerMode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Status - ContestRadar",
  description:
    "Live health for every ContestRadar source: last success, latency, failures, and the last persisted schedule refresh.",
};

type SourceState = "operational" | "degraded" | "down" | "waiting";

const STATE_LABEL: Record<SourceState, string> = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
  waiting: "Waiting",
};

const ALERTS_CRON_LABEL: Record<SourceState, string> = {
  operational: "Running",
  degraded: "Delayed",
  down: "Failing",
  waiting: "Not recorded",
};

const STATE_CLASS: Record<SourceState, string> = {
  operational: "text-emerald-400",
  degraded: "text-amber-400",
  down: "text-red-400",
  waiting: "text-muted",
};

const DOT_CLASS: Record<SourceState, string> = {
  operational: "bg-emerald-400",
  degraded: "bg-amber-400",
  down: "bg-red-400",
  waiting: "bg-muted",
};

function sourceState(source: SourceHealth): SourceState {
  if (!source.lastAttemptAt) return "waiting";
  if (!source.lastSuccessAt) return "down";

  const age = Date.now() - new Date(source.lastSuccessAt).getTime();
  if (source.consecutiveFailures >= 3 || age > 3 * 60 * 60 * 1000) return "down";
  if (source.consecutiveFailures > 0 || age > SOURCE_STALE_AFTER_MS) return "degraded";
  return "operational";
}

function relative(iso: string | null): string {
  if (!iso) return "never";

  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function changeLabel(change: ClassifiedContestChange): string {
  if (change.kind === "cancelled") return "Removed from schedule";
  if (change.kind === "moved") {
    if (change.previousStart && change.nextStart) {
      return `Moved from ${formatIST(change.previousStart)} to ${formatIST(change.nextStart)}`;
    }
    return "Start time changed";
  }
  return "Details updated";
}

export default async function StatusPage() {
  const [sources, recentChanges, alertsCron] = await Promise.all([
    isDatabaseConfigured() ? readSourceHealth() : Promise.resolve([]),
    isDatabaseConfigured() ? readRecentContestChanges(8) : Promise.resolve([]),
    readAlertsCronHealth(),
  ]);
  const states = sources.map(sourceState);
  const alertsCronState: SourceState = alertsCron.paused ? "waiting" : alertsCron.lastError
    ? "down"
    : alertsCron.stale
      ? "degraded"
      : alertsCron.lastSuccessAt
        ? "operational"
        : "waiting";
  const down = states.filter((state) => state === "down").length;
  const degraded = states.filter((state) => state === "degraded").length;
  const waiting = states.filter((state) => state === "waiting").length;
  const overall: SourceState =
    sources.length === 0 || waiting === sources.length
      ? "waiting"
      : down > 0
        ? "down"
        : degraded > 0 || waiting > 0
          ? "degraded"
          : "operational";

  const lastRefresh = sources
    .map((source) => source.lastSuccessAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null;

  return (
    <div>
      <section className="border-b border-line">
        <div className="px-5 py-10 sm:px-8 sm:py-14">
          <p className="eyebrow flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            System status
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Five sources. <span className="serif-accent">One honest status.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Every source is checked independently. A source can fail without taking the
            schedule down; the last known schedule stays available.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <span className={`inline-flex items-center gap-2 text-sm font-semibold ${STATE_CLASS[overall]}`}>
              <span className={`h-2 w-2 rounded-full ${DOT_CLASS[overall]}`} aria-hidden="true" />
              {overall === "operational"
                ? "All sources operational"
                : overall === "down"
                  ? "Some sources need attention"
                  : overall === "degraded"
                    ? "Some sources are degraded"
                    : "Waiting for the first refresh"}
            </span>
            <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
              Last refresh {relative(lastRefresh)}
            </span>
            {alertsCronState !== "operational" && alertsCronState !== "waiting" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Clock3 className="h-3 w-3" aria-hidden="true" />
                Alert sender {alertsCronState === "down" ? "failing" : "delayed"}
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="px-5 py-8 sm:px-8">
        {sources.length === 0 ? (
          <div className="panel flex flex-col items-center gap-3 px-6 py-16 text-center">
            <Clock3 className="h-6 w-6 text-muted" aria-hidden="true" />
            <p className="text-sm font-medium">No source checks recorded yet.</p>
            <p className="max-w-md text-xs text-muted">
              The status API is available, but the schedule database is not configured or
              the refresh cron has not run yet.
            </p>
            <Link href="/developers" className="btn btn-outline btn-sm">
              API documentation
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sources.map((source) => {
              const state = sourceState(source);
              const name = Object.hasOwn(PLATFORM_META, source.sourceKey)
                ? PLATFORM_META[source.sourceKey as PlatformKey].name
                : source.sourceKey;

              return (
                <article key={source.sourceKey} className="panel min-w-0 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${DOT_CLASS[state]}`} aria-hidden="true" />
                      <h2 className="text-sm font-semibold">{name}</h2>
                    </div>
                    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${STATE_CLASS[state]}`}>
                      {state === "operational" ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : state === "down" ? (
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Clock3 className="h-3 w-3" aria-hidden="true" />
                      )}
                      {STATE_LABEL[state]}
                    </span>
                  </div>

                  <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
                    <Fact label="Last success" value={relative(source.lastSuccessAt)} />
                    <Fact label="Latency" value={source.latencyMs === null ? "—" : `${source.latencyMs}ms`} />
                    <Fact label="Contests" value={source.lastContestCount === null ? "—" : String(source.lastContestCount)} />
                    <Fact label="Failures" value={String(source.consecutiveFailures)} />
                  </dl>

                  {source.lastError && (
                    <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-red-400">
                      {source.lastError}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        className="border-t border-line px-5 py-8 sm:px-8"
        aria-labelledby="alert-sender-heading"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Delivery pipeline</p>
            <h2
              id="alert-sender-heading"
              className="display mt-2 text-2xl font-semibold tracking-tight"
            >
              Alert sender heartbeat
            </h2>
            <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted">
              {alertsCron.paused
                ? "Automatic reminders and schedule-change notices are temporarily paused to conserve database compute. Manual runs remain available."
                : "Contest reminders and schedule-change notices should run every five minutes. We flag the sender as delayed after 30 minutes without a successful run."}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${STATE_CLASS[alertsCronState]}`}
          >
            {alertsCronState === "operational" ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : alertsCronState === "down" ? (
              <XCircle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Clock3 className="h-3 w-3" aria-hidden="true" />
            )}
            {alertsCron.paused ? "Paused" : ALERTS_CRON_LABEL[alertsCronState]}
          </span>
        </div>

        {!alertsCron.paused && alertsCron.lastError ? (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
          >
            Latest alert run failed: {alertsCron.lastError}
          </p>
        ) : alertsCron.stale ? (
          <p
            role="status"
            className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300"
          >
            The alert sender has not succeeded for over 30 minutes. Reminders may be
            delayed until the scheduler runs again.
          </p>
        ) : null}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="panel p-5">
            <dt className="eyebrow">Last attempt</dt>
            <dd className="mt-1.5 text-lg font-semibold">
              {alertsCron.lastRunAt ? relative(alertsCron.lastRunAt) : "Never"}
            </dd>
            <dd className="mono mt-1 text-[10px] text-muted">
              {alertsCron.lastRunAt ? formatIST(alertsCron.lastRunAt) : "No run recorded"}
            </dd>
          </div>
          <div className="panel p-5">
            <dt className="eyebrow">Last success</dt>
            <dd className="mt-1.5 text-lg font-semibold">
              {alertsCron.lastSuccessAt ? relative(alertsCron.lastSuccessAt) : "Never"}
            </dd>
            <dd className="mono mt-1 text-[10px] text-muted">
              {alertsCron.lastSuccessAt
                ? formatIST(alertsCron.lastSuccessAt)
                : "No successful run recorded"}
            </dd>
          </div>
          <div className="panel p-5">
            <dt className="eyebrow">Last error</dt>
            <dd className="mt-1.5 break-words text-xs leading-relaxed text-muted">
              {alertsCron.lastError ?? "None"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="border-t border-line px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Change radar</p>
            <h2 className="display mt-2 text-2xl font-semibold tracking-tight">
              Recent schedule changes
            </h2>
            <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted">
              Time shifts and removed rounds from the last 14 days.{" "}
              {alertsCron.paused
                ? "Automatic change notifications are temporarily paused."
                : "Active alerts receive these updates automatically."}
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- raw JSON download, not a page navigation */}
          <a href="/api/contests/changes" className="btn btn-ghost btn-sm">
            JSON
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        {recentChanges.length === 0 ? (
          <p className="mt-5 border-t border-line pt-4 text-xs text-muted">
            No schedule changes recorded in the last 14 days.
          </p>
        ) : (
          <ul className="mt-5 divide-y divide-line border-t border-line">
            {recentChanges.map((change) => (
              <li key={change.snapshotId} className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] ${
                        change.kind === "cancelled"
                          ? "bg-red-500/15 text-red-700 dark:text-red-300"
                          : change.kind === "moved"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-signal/15 text-signal"
                      }`}
                    >
                      {change.kind === "cancelled" ? "Removed" : change.kind === "moved" ? "Moved" : "Updated"}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{change.title}</span>
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">
                      {change.platformName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{changeLabel(change)}</p>
                </div>
                <span className="mono shrink-0 text-[10px] uppercase tracking-wider text-muted">
                  {change.snapshotAt ? relative(change.snapshotAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-line px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted">
            Data comes from the last persisted refresh. A source failure never removes the
            last known schedule.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/contests" className="btn btn-outline btn-sm">
              Browse the schedule
            </Link>
            <a href="/api/source-health" className="btn btn-ghost btn-sm">
              JSON
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1 text-[13px] font-medium">{value}</dd>
    </div>
  );
}
