"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  AtSign,
  History,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";
import {
  buildPostmortemQuery,
  formatContestDate,
  formatRatingDelta,
  isValidPostmortemHandle,
  type PostmortemContestSummary,
  type PostmortemResponseData,
} from "@/lib/postmortem";
import PostmortemReport from "./PostmortemReport";

interface ApiErrorResponse {
  ok?: false;
  error?: string;
}

type PostmortemApiResponse = PostmortemResponseData | ApiErrorResponse;

function isPostmortemResponse(
  payload: PostmortemApiResponse | null,
): payload is PostmortemResponseData {
  if (!payload || payload.ok !== true) return false;
  const candidate = payload as Partial<PostmortemResponseData>;
  return (
    typeof candidate.profile?.handle === "string" && Array.isArray(candidate.contests)
  );
}

function apiErrorMessage(status: number, serverError?: string): string {
  if (status === 400) return serverError || "Enter a valid Codeforces handle.";
  if (status === 404) {
    return (
      serverError ||
      "We couldn't find that Codeforces handle. Check the spelling and try again."
    );
  }
  if (status === 429) {
    return "Too many lookups right now. Wait a minute, then try again.";
  }
  if (status >= 500) {
    return serverError || "Codeforces didn't respond in time. Try again in a moment.";
  }
  return serverError || "Could not build the post-mortem right now. Try again.";
}

function syncPostmortemUrl(query: string): void {
  try {
    window.history.replaceState(null, "", query ? `/postmortem?${query}` : "/postmortem");
  } catch {
    // URL syncing is best-effort (e.g. sandboxed frames).
  }
}

function deltaTextClass(delta: number): string {
  if (delta > 0) return "text-emerald-700 dark:text-emerald-400";
  if (delta < 0) return "text-rose-700 dark:text-rose-400";
  return "text-muted";
}

function ContestChip({
  contest,
  active,
  loading,
  pending,
  onSelect,
}: {
  contest: PostmortemContestSummary;
  active: boolean;
  loading: boolean;
  pending: boolean;
  onSelect: (contestId: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(contest.contestId)}
      disabled={loading}
      aria-pressed={active}
      aria-label={`Review ${contest.contestName} — ${formatContestDate(
        contest.ratingUpdateTimeSeconds,
      )}, rank ${contest.rank}, rating ${formatRatingDelta(contest.delta)}`}
      className={`min-w-0 rounded-xl border p-3 text-left transition-colors disabled:cursor-wait disabled:opacity-70 ${
        active
          ? "border-signal bg-signal/10"
          : "border-line bg-panel hover:bg-panel-2"
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 break-words text-xs font-semibold leading-snug">
          {contest.contestName}
        </span>
        {pending ? (
          <LoaderCircle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-signal"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] uppercase tracking-wider text-muted">
        <span>{formatContestDate(contest.ratingUpdateTimeSeconds)}</span>
        <span aria-hidden="true">·</span>
        <span>Rank #{contest.rank}</span>
        <span aria-hidden="true">·</span>
        <span
          className={`font-semibold normal-case tracking-normal ${deltaTextClass(
            contest.delta,
          )}`}
        >
          {formatRatingDelta(contest.delta)}
        </span>
      </span>
    </button>
  );
}

function PreviewCard({
  number,
  icon: Icon,
  title,
  body,
}: {
  number: string;
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <article className="panel min-w-0 p-5">
      <div className="flex items-center justify-between gap-2">
        <Icon className="h-5 w-5 text-signal" aria-hidden="true" />
        <span className="mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
          {number}
        </span>
      </div>
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
    </article>
  );
}

export default function PostmortemClient({
  initialHandle,
  signedIn,
  initialQueryHandle,
  initialContestId,
}: {
  initialHandle: string | null;
  signedIn: boolean;
  initialQueryHandle: string | null;
  initialContestId: number | null;
}) {
  const [handleInput, setHandleInput] = useState(
    initialQueryHandle || initialHandle || "",
  );
  const [data, setData] = useState<PostmortemResponseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingContestId, setPendingContestId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  const requestRef = useRef(0);
  const lastRequestRef = useRef<{ handle: string; contestId: number | null } | null>(
    null,
  );
  const handleInputRef = useRef<HTMLInputElement | null>(null);
  const autoLoadedRef = useRef(false);

  const load = useCallback(
    async (
      rawHandle: string,
      contestId: number | null,
      options: { keepExisting?: boolean } = {},
    ) => {
      const handle = rawHandle.trim();

      if (!handle || !isValidPostmortemHandle(handle)) {
        requestRef.current += 1;
        lastRequestRef.current = null;
        setLoading(false);
        setPendingContestId(null);
        setData(null);
        setRetryable(false);
        setError(
          handle
            ? "Enter a valid Codeforces handle: letters, numbers, dots, dashes, or underscores, up to 32 characters."
            : "Enter your Codeforces handle to build a post-mortem.",
        );
        return;
      }

      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      lastRequestRef.current = { handle, contestId };
      if (!options.keepExisting) setData(null);
      setLoading(true);
      setPendingContestId(contestId);
      setError(null);
      setRetryable(false);

      try {
        const query = buildPostmortemQuery({ handle, contestId });
        const response = await fetch(
          `/api/postmortem${query ? `?${query}` : ""}`,
          {
            headers: { Accept: "application/json" },
            cache: "no-store",
          },
        );
        let payload: PostmortemApiResponse | null = null;
        try {
          payload = (await response.json()) as PostmortemApiResponse;
        } catch {
          payload = null;
        }
        if (requestId !== requestRef.current) return;

        if (!response.ok || !isPostmortemResponse(payload)) {
          const serverError =
            payload && typeof (payload as ApiErrorResponse).error === "string"
              ? (payload as ApiErrorResponse).error
              : undefined;
          setError(apiErrorMessage(response.status, serverError));
          setRetryable(true);
          return;
        }

        setData(payload);
        setHandleInput(payload.profile.handle);
        syncPostmortemUrl(
          buildPostmortemQuery({
            handle: payload.profile.handle,
            contestId: payload.selected?.contest.contestId ?? null,
          }),
        );
      } catch {
        if (requestId !== requestRef.current) return;
        setError("Network error — check your connection and try again.");
        setRetryable(true);
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setPendingContestId(null);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (autoLoadedRef.current) return;
    if (initialQueryHandle && isValidPostmortemHandle(initialQueryHandle)) {
      autoLoadedRef.current = true;
      void load(initialQueryHandle, initialContestId, { keepExisting: false });
    }
  }, [initialQueryHandle, initialContestId, load]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void load(handleInput, null, { keepExisting: false });
  };

  const onRetry = () => {
    const last = lastRequestRef.current;
    if (!last) return;
    void load(last.handle, last.contestId, { keepExisting: Boolean(data) });
  };

  const onSelectContest = (contestId: number) => {
    if (!data || loading) return;
    void load(data.profile.handle, contestId, { keepExisting: true });
  };

  const onTryAnother = () => {
    requestRef.current += 1;
    lastRequestRef.current = null;
    setData(null);
    setError(null);
    setRetryable(false);
    setLoading(false);
    setPendingContestId(null);
    setHandleInput("");
    syncPostmortemUrl("");
    handleInputRef.current?.focus();
  };

  return (
    <div className="pm-root min-w-0">
      <section className="pm-no-print relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-70"
          aria-hidden="true"
        />
        <div className="relative px-5 pb-12 pt-12 sm:px-8 sm:pb-16 sm:pt-16">
          <div className="grid min-w-0 items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            <div className="min-w-0">
              <p className="eyebrow flex flex-wrap items-center gap-3">
                <span className="status-live">Free</span>
                <span>No login required</span>
                <span aria-hidden="true">·</span>
                <span>Codeforces-powered</span>
              </p>

              <h1 className="display mt-6 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
                Contest Post-Mortem
                <span className="serif-accent mt-2 block text-3xl leading-[1.02] sm:text-5xl">
                  Turn one contest into next month&apos;s rating.
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Enter any Codeforces handle and turn one rated contest into an honest,
                deterministic post-mortem: solved vs. attempted problems, where time leaked,
                tag-level strengths and focus areas, a bounded upsolve queue, and spaced
                review scheduling. Local analysis always works free — bring your own AI key
                only if you want an extra coaching pass.
              </p>

              <ul
                className="mt-6 flex flex-wrap gap-2"
                aria-label="What the post-mortem includes"
              >
                <li className="chip">Deterministic local report</li>
                <li className="chip">Upsolve queue + spaced review</li>
                <li className="chip">Optional BYO-key AI coach</li>
              </ul>

              <dl className="mt-8 grid max-w-md grid-cols-3 gap-3 border-t border-line pt-5 sm:gap-4">
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Cost
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    Free
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Login
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    Optional
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Paywalls
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    0
                  </dd>
                </div>
              </dl>
            </div>

            <form
              onSubmit={onSubmit}
              noValidate
              className="panel relative min-w-0 p-5 sm:p-6"
              aria-labelledby="postmortem-form-heading"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow" id="postmortem-form-heading">
                  Build your post-mortem
                </p>
                {signedIn && initialHandle ? (
                  <span className="chip border-signal/40 text-signal">Linked handle</span>
                ) : (
                  <span className="chip">Public data only</span>
                )}
              </div>

              <label htmlFor="postmortem-handle" className="mt-4 block text-sm font-medium">
                Codeforces handle
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <AtSign
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    ref={handleInputRef}
                    id="postmortem-handle"
                    name="handle"
                    value={handleInput}
                    onChange={(event) => {
                      setHandleInput(event.target.value);
                      if (error) {
                        setError(null);
                        setRetryable(false);
                      }
                    }}
                    placeholder="tourist"
                    className="field h-11 pl-9"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={32}
                    aria-invalid={error && !data ? true : undefined}
                    aria-describedby={
                      error && !data
                        ? "postmortem-handle-hint postmortem-handle-error"
                        : "postmortem-handle-hint"
                    }
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-signal h-11 shrink-0 px-5 disabled:cursor-not-allowed disabled:opacity-70"
                  aria-busy={loading}
                >
                  {loading ? (
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  {loading ? "Building post-mortem…" : "Build post-mortem"}
                </button>
              </div>

              {signedIn && initialHandle ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Signed in — we prefilled your linked handle{" "}
                  <span className="font-semibold text-foreground">@{initialHandle}</span>. Edit
                  it to review another handle, or manage it in your{" "}
                  <Link
                    href="/profile"
                    className="font-semibold text-signal underline-offset-4 hover:underline"
                  >
                    profile
                  </Link>
                  .
                </p>
              ) : signedIn ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Signed in. Type a handle below, or link one on your{" "}
                  <Link
                    href="/profile"
                    className="font-semibold text-signal underline-offset-4 hover:underline"
                  >
                    profile
                  </Link>{" "}
                  for a one-click start next time.
                </p>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Works without an account — sign in only if you want your Codeforces handle
                  prefilled next time.
                </p>
              )}

              <p
                id="postmortem-handle-hint"
                className="mt-2 text-[11px] leading-relaxed text-muted"
              >
                Letters, numbers, dots, dashes, or underscores (up to 32). Reads public
                Codeforces rating history, submissions, and contest standings through
                ContestRadar&apos;s API; analysis runs deterministically from that data.
              </p>

              {error && !data && (
                <div className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-hot">
                  <p id="postmortem-handle-error" role="alert">
                    {error}
                  </p>
                  {retryable && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4 hover:text-ink"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              <p className="sr-only" role="status" aria-live="polite">
                {loading
                  ? data
                    ? "Loading the selected contest."
                    : "Building your post-mortem from public Codeforces data."
                  : data
                    ? "Your post-mortem is ready."
                    : ""}
              </p>
            </form>
          </div>
        </div>
      </section>

      {loading && !data && (
        <section className="px-5 pt-8 sm:px-8" aria-busy="true">
          <div className="panel flex items-center gap-3 p-6" role="status">
            <LoaderCircle
              className="h-5 w-5 shrink-0 animate-spin text-signal"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Building your post-mortem…</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Reading public Codeforces rating history, contest submissions, and standings,
                then running the deterministic analysis.
              </p>
            </div>
          </div>
        </section>
      )}

      {data && data.contests.length > 0 && (
        <div
          className="space-y-8 px-5 py-8 sm:px-8 sm:py-10"
          aria-busy={loading}
        >
          <section
            aria-labelledby="recent-contests-heading"
            className="pm-no-print min-w-0"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Recent rated contests · @{data.profile.handle}</p>
                <h2
                  id="recent-contests-heading"
                  className="mt-1 text-lg font-semibold tracking-tight"
                >
                  Pick a round to review
                </h2>
              </div>
              {loading && (
                <p
                  className="inline-flex items-center gap-1.5 text-xs text-muted"
                  role="status"
                >
                  <LoaderCircle
                    className="h-3.5 w-3.5 animate-spin text-signal"
                    aria-hidden="true"
                  />
                  Loading contest…
                </p>
              )}
            </div>
            <div
              className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
              role="group"
              aria-label="Recent rated contests"
            >
              {data.contests.map((contest) => (
                <ContestChip
                  key={contest.contestId}
                  contest={contest}
                  active={data.selected?.contest.contestId === contest.contestId}
                  loading={loading}
                  pending={pendingContestId === contest.contestId}
                  onSelect={onSelectContest}
                />
              ))}
            </div>
          </section>

          {error && (
            <div
              id="postmortem-results-error"
              role="alert"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-hot/40 bg-hot/10 px-4 py-3 text-xs leading-relaxed text-hot"
            >
              <p className="min-w-0">{error}</p>
              {retryable && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="btn btn-outline btn-sm shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              )}
            </div>
          )}

          {data.selected && (
            <PostmortemReport
              handle={data.profile.handle}
              selected={data.selected}
              onTryAnother={onTryAnother}
            />
          )}
        </div>
      )}

      {data && data.contests.length === 0 && (
        <section
          className="px-5 py-10 sm:px-8"
          aria-labelledby="postmortem-empty-heading"
        >
          <div className="panel flex flex-col items-start gap-3 p-5 sm:p-6">
            <History className="h-5 w-5 text-signal" aria-hidden="true" />
            <p className="eyebrow">No rated contests yet</p>
            <h2
              id="postmortem-empty-heading"
              className="break-words text-xl font-semibold tracking-tight"
            >
              No post-mortem to build for @{data.profile.handle} yet.
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              Codeforces has no rated contest history for this handle yet. Once you finish
              your first rated round, this page will turn its submissions into a full
              post-mortem and upsolve queue.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href="/contests" className="btn btn-signal btn-sm">
                Find a round
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={onTryAnother}
                className="btn btn-outline btn-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Try another handle
              </button>
            </div>
          </div>
        </section>
      )}

      {!data && !loading && (
        <section
          className="pm-no-print px-5 py-12 sm:px-8"
          aria-labelledby="postmortem-preview-heading"
        >
          <div className="max-w-2xl">
            <p className="eyebrow">What you get</p>
            <h2
              id="postmortem-preview-heading"
              className="display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              One round, read honestly.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              No sign-up, no paywall. Enter any public Codeforces handle and get a
              deterministic post-mortem before you decide whether you want AI feedback on
              top.
            </p>
          </div>

          <div className="mt-8 grid gap-3 md:grid-cols-3">
            <PreviewCard
              number="01"
              icon={ListChecks}
              title="Solved, attempted, missed"
              body="Every problem from the contest is classified — solved, attempted but unsolved, or unattempted — with attempts, wrong submissions, tags, ratings, and solve times when standings timing is available."
            />
            <PreviewCard
              number="02"
              icon={Target}
              title="Rule-based coaching narrative"
              body="Deterministic thresholds surface what went well, where time leaked, recurring patterns to fix, and concrete next steps — never invented facts or editorials."
            />
            <PreviewCard
              number="03"
              icon={Sparkles}
              title="Upsolve queue + optional AI"
              body="A bounded upsolve queue ordered by rating proximity, spaced review scheduling in this browser, CSCosmos practice links, and an optional bring-your-own-key AI pass."
            />
          </div>

          <div className="panel mt-3 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted">
              <span className="font-semibold text-foreground">How it works:</span> enter a
              handle → we read its public Codeforces rating history, recent submissions, and
              contest standings → deterministic analytics, narrative, upsolve queue, and an
              optional AI coaching card appear.
            </p>
            <Link href="/copilot" className="btn btn-outline btn-sm shrink-0">
              Also try Copilot
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <section
        className="px-5 pb-14 pt-2 sm:px-8"
        aria-label="About the post-mortem guidance"
      >
        <div className="panel flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-3xl text-xs leading-relaxed text-muted">
            <span className="font-semibold text-foreground">Guidance, not official.</span>{" "}
            Post-mortems are computed deterministically from public Codeforces data; practice
            attempt load is a heuristic, not an official Codeforces penalty. Upsolve progress
            and BYO AI settings stay in this browser. Free forever — no paywall, no sponsored
            picks.
          </p>
          <p className="mono inline-flex shrink-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Free · Public data
          </p>
        </div>
      </section>
    </div>
  );
}
