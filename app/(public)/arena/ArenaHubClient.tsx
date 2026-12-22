"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Flag,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import {
  ARENA_MIXES,
  ARENA_MIX_LABELS,
  ARENA_POLICIES,
  ARENA_POLICY_META,
  ARENA_TRACKS,
  ARENA_TRACK_LABELS,
  type ArenaKind,
  type ArenaMix,
  type ArenaPolicy,
  type ArenaStatus,
  type ArenaTrack,
} from "@/lib/arena";

interface ArenaContestSummary {
  slug: string;
  title: string;
  description: string;
  kind: ArenaKind;
  track: ArenaTrack;
  policy: ArenaPolicy;
  status: ArenaStatus;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  createdAt: string;
  exerciseCount: number;
  participantCount: number;
  hostName: string | null;
}

interface ContestsResponse {
  ok?: boolean;
  error?: string;
  now?: string;
  contests?: ArenaContestSummary[];
}

const STATUS_FILTERS: Array<{ id: "all" | "live" | "upcoming" | "ended"; label: string }> = [
  { id: "all", label: "All" },
  { id: "live", label: "Live now" },
  { id: "upcoming", label: "Upcoming" },
  { id: "ended", label: "Ended" },
];

const STATUS_STYLES: Record<ArenaStatus, string> = {
  live: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  upcoming: "border-signal/40 bg-signal/10 text-signal",
  ended: "opacity-70",
  cancelled: "border-hot/40 bg-hot/10 text-hot",
};

const STATUS_LABELS: Record<ArenaStatus, string> = {
  live: "Live",
  upcoming: "Upcoming",
  ended: "Ended",
  cancelled: "Cancelled",
};

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatWhen(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ArenaHubClient({
  signedIn,
  timeZone,
}: {
  signedIn: boolean;
  timeZone: string;
}) {
  const router = useRouter();
  const [contests, setContests] = useState<ArenaContestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "live" | "upcoming" | "ended">("all");
  const [refreshing, setRefreshing] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date(Date.now() + 5 * 60_000)));
  const [endsAt, setEndsAt] = useState(() => toLocalInput(new Date(Date.now() + 65 * 60_000)));
  const [policy, setPolicy] = useState<ArenaPolicy>("human-only");
  const [track, setTrack] = useState<ArenaTrack>("exercises");
  const [mix, setMix] = useState<ArenaMix>("balanced");
  const [count, setCount] = useState("3");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const load = useCallback(async (spinner = false) => {
    if (spinner) setRefreshing(true);
    setError("");
    try {
      const response = await fetch("/api/arena/contests", { cache: "no-store" });
      const payload = (await response.json()) as ContestsResponse;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load Arena contests.");
      }
      setContests(payload.contests ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load Arena contests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return contests;
    return contests.filter((contest) => contest.status === statusFilter);
  }, [contests, statusFilter]);

  const createContest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError("");
    const startsMs = Date.parse(startsAt);
    const endsMs = Date.parse(endsAt);
    if (!Number.isFinite(startsMs) || !Number.isFinite(endsMs)) {
      setCreateError("Choose valid start and end times.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/arena/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          startsAt: new Date(startsMs).toISOString(),
          endsAt: new Date(endsMs).toISOString(),
          policy,
          track,
          mix,
          count: Number(count),
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        contest?: { slug: string };
      };
      if (!response.ok || !payload.ok || !payload.contest?.slug) {
        throw new Error(payload.error || "Could not create the contest.");
      }
      router.push(`/arena/${payload.contest.slug}`);
    } catch (submitError) {
      setCreateError(submitError instanceof Error ? submitError.message : "Could not create the contest.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel overflow-hidden" aria-labelledby="arena-list-heading">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Arena contests
              </p>
              <h2 id="arena-list-heading" className="mt-1.5 text-xl font-semibold tracking-tight">
                Compete on ContestRadar&apos;s own exercises.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Daily UTC sprints are automatic. Anyone signed in can also host a club round for
                friends, a class, or a college club.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm shrink-0"
              onClick={() => void load(true)}
              disabled={refreshing}
            >
              {refreshing ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 border-b border-line px-5 py-3">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(filter.id)}
                  className={`chip ${active ? "chip-active" : ""}`}
                >
                  {filter.label}
                </button>
              );
            })}
            <span className="mono ml-auto self-center text-[10px] text-muted">
              {filtered.length} contest{filtered.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="p-5">
            {error && (
              <div
                role="alert"
                className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink"
              >
                <span>{error}</span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>
                  Retry
                </button>
              </div>
            )}
            {loading ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
                Loading Arena contests…
              </p>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-line bg-panel-2 p-5 text-xs leading-relaxed text-muted">
                No contests match this filter yet. The Daily Arena Sprint opens automatically every
                UTC day — check the All tab.
              </div>
            ) : (
              <ul className="space-y-3">
                {filtered.map((contest) => (
                  <li key={contest.slug} className="rounded-xl border border-line bg-panel-2 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`chip ${STATUS_STYLES[contest.status]}`}>
                            {STATUS_LABELS[contest.status]}
                          </span>
                          <span className="chip">
                            {contest.kind === "daily" ? "Daily Arena" : "Club hosted"}
                          </span>
                          <span className="chip">
                            {contest.track === "code" ? "Code problems" : "Interactive exercises"}
                          </span>
                          <span className="chip">{ARENA_POLICY_META[contest.policy].label}</span>
                        </div>
                        <h3 className="mt-2.5 text-base font-semibold leading-snug tracking-tight">
                          <Link href={`/arena/${contest.slug}`} className="hover:text-signal">
                            {contest.title}
                          </Link>
                        </h3>
                        {contest.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                            {contest.description}
                          </p>
                        )}
                        <div className="mono mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] uppercase tracking-wider text-muted">
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3 w-3" aria-hidden="true" />
                            {formatWhen(contest.startsAt, timeZone)} → {formatWhen(contest.endsAt, timeZone)}
                          </span>
                          <span>
                            {contest.exerciseCount} {contest.track === "code" ? "problems" : "exercises"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {contest.participantCount} joined
                          </span>
                          {contest.hostName && <span>host: {contest.hostName}</span>}
                        </div>
                      </div>
                      <Link
                        href={`/arena/${contest.slug}`}
                        className="btn btn-signal btn-sm shrink-0"
                      >
                        Open contest
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside className="space-y-5">
          {signedIn ? (
            <section id="host-contest" className="panel scroll-mt-24 overflow-hidden" aria-labelledby="host-contest-heading">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <Plus className="h-4 w-4 text-signal" aria-hidden="true" />
                <h2 id="host-contest-heading" className="text-sm font-semibold">
                  Host a club contest
                </h2>
              </div>
              <form onSubmit={createContest} className="space-y-3 p-4">
                <label className="block">
                  <span className="eyebrow">Contest title</span>
                  <input
                    className="field mt-1.5"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Friday Club Sprint"
                    required
                    minLength={4}
                    maxLength={80}
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Description (optional)</span>
                  <input
                    className="field mt-1.5"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Practice round for our college club"
                    maxLength={500}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="eyebrow">Starts</span>
                    <input
                      type="datetime-local"
                      className="field mt-1.5"
                      value={startsAt}
                      onChange={(event) => setStartsAt(event.target.value)}
                      required
                    />
                  </label>
                  <label className="block">
                    <span className="eyebrow">Ends</span>
                    <input
                      type="datetime-local"
                      className="field mt-1.5"
                      value={endsAt}
                      onChange={(event) => setEndsAt(event.target.value)}
                      required
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="eyebrow">Policy</span>
                    <select
                      className="field mt-1.5"
                      value={policy}
                      onChange={(event) => setPolicy(event.target.value as ArenaPolicy)}
                    >
                      {ARENA_POLICIES.map((value) => (
                        <option key={value} value={value}>
                          {ARENA_POLICY_META[value].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="eyebrow">
                      {track === "code" ? "Problems" : "Exercises"}
                    </span>
                    <select
                      className="field mt-1.5"
                      value={count}
                      onChange={(event) => setCount(event.target.value)}
                    >
                      {[3, 4, 5, 6].map((value) => (
                        <option key={value} value={String(value)}>
                          {value} {track === "code" ? "problems" : "exercises"}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="eyebrow">Contest track</span>
                  <select
                    className="field mt-1.5"
                    value={track}
                    onChange={(event) => setTrack(event.target.value as ArenaTrack)}
                  >
                    {ARENA_TRACKS.map((value) => (
                      <option key={value} value={value}>
                        {ARENA_TRACK_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="eyebrow">Difficulty mix</span>
                  <select
                    className="field mt-1.5"
                    value={mix}
                    onChange={(event) => setMix(event.target.value as ArenaMix)}
                  >
                    {ARENA_MIXES.map((value) => (
                      <option key={value} value={value}>
                        {ARENA_MIX_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                {createError && (
                  <p role="alert" className="border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot">
                    {createError}
                  </p>
                )}
                <button type="submit" className="btn btn-signal btn-sm w-full" disabled={creating}>
                  {creating ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Create contest &amp; open it
                </button>
                <p className="text-[10px] leading-relaxed text-muted">
                  You are auto-joined as host. Content is assigned from ContestRadar&apos;s owned
                  library and freezes when the contest is created.
                  {track === "code"
                    ? " Code submissions are sent to an isolated Docker judge worker; verdicts may queue briefly if a worker is offline."
                    : ""}
                </p>
              </form>
            </section>
          ) : (
            <section className="panel p-5">
              <p className="eyebrow flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Join or host
              </p>
              <h2 className="mt-2 text-base font-semibold tracking-tight">
                Sign in to compete and host rounds.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Anyone can browse Arena contests. Sign in to join the Daily Arena Sprint, submit
                answers, appear on leaderboards, collect signed result receipts, or host a club
                contest for your friends or college club.
              </p>
              <Link href="/login" className="btn btn-signal btn-sm mt-4">
                Sign in to compete
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                New to ContestRadar? Read the{" "}
                <Link href="/guide" className="font-semibold text-signal underline-offset-4 hover:underline">
                  Guide
                </Link>
                .
              </p>
            </section>
          )}

          <section className="panel p-4">
            <p className="eyebrow">How Arena works</p>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
              <li>· Score points by difficulty: 100 / 200 / 350 / 500 / 700.</li>
              <li>· Only your first correct submission per exercise counts.</li>
              <li>· Each wrong answer adds a 60-second tie-break penalty.</li>
              <li>· Hints, answer keys, and explanations stay hidden — before and after the round.</li>
              <li>· Ended contests issue signed result receipts to joined participants.</li>
              <li>· Code contests run submissions in a network-isolated Docker sandbox with hidden tests.</li>
            </ul>
          </section>
        </aside>
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-signal" aria-hidden="true" />
        Fair-play note: Arena contests are not yet connected to your Integrity Passport, and
        organizers should set their own rules for outside AI tools. Choose a policy label on each
        hosted contest.
      </p>
    </div>
  );
}
