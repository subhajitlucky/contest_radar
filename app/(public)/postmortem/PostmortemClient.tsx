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
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
      className={`group min-w-0 rounded-xl border px-3.5 py-3 text-left transition-colors disabled:cursor-wait disabled:opacity-70 ${
        active
          ? "border-signal/60 bg-signal/[0.07]"
          : "border-line bg-panel hover:bg-panel-2"
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 break-words text-[13px] font-semibold leading-snug">
          {contest.contestName}
        </span>
        {pending ? (
          <LoaderCircle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-signal"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
        <span>{formatContestDate(contest.ratingUpdateTimeSeconds)}</span>
        <span aria-hidden="true">·</span>
        <span>Rank #{contest.rank}</span>
        <span aria-hidden="true">·</span>
        <span
          className={`font-semibold tabular-nums ${deltaTextClass(contest.delta)}`}
        >
          {formatRatingDelta(contest.delta)}
        </span>
      </span>
    </button>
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
    <div className="pm-root min-w-0 pb-16 sm:pb-20">
      <section className="pm-no-print border-b border-line">
        <div className="cr-container grid min-w-0 items-start gap-8 pb-10 pt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-end lg:gap-12 lg:pb-12 lg:pt-14">
          <div className="min-w-0 cr-rise">
            <p className="cr-kicker">Post-mortem coach · Codeforces</p>

            <h1 className="display mt-5 text-[clamp(2.7rem,5.6vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              Contest Post-Mortem
              <span className="mt-3 block text-[clamp(1.5rem,3vw,2.5rem)] leading-[1.02] tracking-[-0.045em] text-signal">
                Turn one contest into next month&apos;s rating.
              </span>
            </h1>

            <p className="cr-lede mt-5">
              One rated round, read honestly — every problem, leak, and next rep.
            </p>
          </div>

          <form
            onSubmit={onSubmit}
            noValidate
            className="cr-surface-glass relative min-w-0 p-5 cr-rise cr-rise-1 sm:p-6"
            aria-labelledby="postmortem-form-heading"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="eyebrow" id="postmortem-form-heading">
                Build your post-mortem
              </p>
              {signedIn && initialHandle ? (
                <span className="text-[11px] font-medium text-signal">
                  Linked @{initialHandle}
                </span>
              ) : (
                <span className="text-[11px] text-muted">Public data · no login</span>
              )}
            </div>

            <label
              htmlFor="postmortem-handle"
              className="mt-4 block text-sm font-medium"
            >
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
              <p className="mt-3 text-xs text-muted">
                Prefilled from your linked handle.{" "}
                <Link
                  href="/profile"
                  className="font-medium text-signal underline-offset-4 hover:underline"
                >
                  Profile
                </Link>
              </p>
            ) : signedIn ? (
              <p className="mt-3 text-xs text-muted">
                Link a handle on your{" "}
                <Link
                  href="/profile"
                  className="font-medium text-signal underline-offset-4 hover:underline"
                >
                  profile
                </Link>{" "}
                for one-click starts.
              </p>
            ) : null}

            <p
              id="postmortem-handle-hint"
              className="mt-2 text-[11px] leading-relaxed text-muted"
            >
              Letters, numbers, dots, dashes, or underscores, up to 32.
            </p>

            {error && !data && (
              <div className="mt-3 border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot">
                <p id="postmortem-handle-error" role="alert" className="break-words">
                  {error}
                </p>
                {retryable && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4 hover:text-foreground"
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
      </section>

      {loading && !data && (
        <section className="cr-container pt-8" aria-busy="true">
          <div className="panel flex items-center gap-3 px-5 py-4" role="status">
            <LoaderCircle
              className="h-5 w-5 shrink-0 animate-spin text-signal"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Building your post-mortem…</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Reading public Codeforces data.
              </p>
            </div>
          </div>
        </section>
      )}

      {data && data.contests.length > 0 && (
        <div
          className="cr-container space-y-8 py-8 sm:py-10"
          aria-busy={loading}
        >
          <section
            aria-labelledby="recent-contests-heading"
            className="pm-no-print min-w-0"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-muted">
                  Recent rated rounds ·{" "}
                  <span className="text-foreground">@{data.profile.handle}</span>
                </p>
                <h2
                  id="recent-contests-heading"
                  className="display mt-1.5 text-2xl font-bold tracking-[-0.04em] sm:text-3xl"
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
              className="mt-4 grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3"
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
              className="flex flex-wrap items-start justify-between gap-3 border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot"
            >
              <p className="min-w-0 break-words">{error}</p>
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
          className="cr-container py-10"
          aria-labelledby="postmortem-empty-heading"
        >
          <div className="panel flex flex-col items-start gap-3 p-6 sm:p-8">
            <History className="h-5 w-5 text-signal" aria-hidden="true" />
            <h2
              id="postmortem-empty-heading"
              className="display break-words text-2xl font-bold tracking-[-0.04em] sm:text-3xl"
            >
              No post-mortem to build for @{data.profile.handle} yet.
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted">
              Finish a rated Codeforces round first and it will show up here.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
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
          className="pm-no-print cr-container py-10 sm:py-12"
          aria-labelledby="postmortem-preview-heading"
        >
          <div className="max-w-2xl border-t border-line pt-8">
            <h2
              id="postmortem-preview-heading"
              className="display text-[clamp(2rem,3.4vw,2.9rem)] font-bold leading-[0.98] tracking-[-0.05em]"
            >
              One round, read honestly.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
              Solved, attempted, and missed — plus where time leaked and what to
              upsolve next.
            </p>
            <Link href="/copilot" className="btn btn-outline btn-sm mt-5">
              Also try Copilot
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <section
        className="cr-container pb-4"
        aria-label="About the post-mortem guidance"
      >
        <p className="flex items-start gap-2 border-t border-line pt-5 text-[11px] leading-relaxed text-muted">
          <ShieldCheck
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal"
            aria-hidden="true"
          />
          Attempt load is a heuristic, not an official Codeforces penalty. Upsolve
          progress and AI keys stay in this browser.
        </p>
      </section>
    </div>
  );
}
