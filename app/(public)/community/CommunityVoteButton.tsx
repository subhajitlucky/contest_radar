"use client";

import { useEffect, useState } from "react";
import { ArrowUp, Loader2 } from "lucide-react";

type VotePayload = {
  ok?: boolean;
  voted?: boolean;
  upvoteCount?: number;
  error?: string;
};

export default function CommunityVoteButton({
  contestId,
  contestTitle,
  initialCount,
  initialVoted,
  size = "card",
  onAnnounce,
}: {
  contestId: string;
  contestTitle: string;
  initialCount: number;
  initialVoted: boolean;
  size?: "card" | "detail";
  onAnnounce?: (message: string) => void;
}) {
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(Math.max(0, initialCount));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setVoted(initialVoted);
    setCount(Math.max(0, initialCount));
  }, [contestId, initialCount, initialVoted]);

  async function toggleVote() {
    if (pending) return;

    const previousVoted = voted;
    const previousCount = count;
    const nextVoted = !previousVoted;
    const previousSafeCount = Math.max(0, previousCount);

    setVoted(nextVoted);
    setCount(Math.max(0, previousSafeCount + (nextVoted ? 1 : -1)));
    setPending(true);
    setError("");

    try {
      const response = await fetch(
        `/api/community/contests/${encodeURIComponent(contestId)}/vote`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        },
      );

      let payload: VotePayload = {};
      try {
        payload = (await response.json()) as VotePayload;
      } catch {
        payload = {};
      }

      if (
        !response.ok ||
        !payload.ok ||
        typeof payload.voted !== "boolean" ||
        typeof payload.upvoteCount !== "number"
      ) {
        throw new Error(payload.error || "Could not update your vote. Try again.");
      }

      setVoted(payload.voted);
      setCount(Math.max(0, payload.upvoteCount));
      onAnnounce?.(
        `${payload.voted ? "Upvoted" : "Vote removed"}: ${payload.upvoteCount} ${
          payload.upvoteCount === 1 ? "vote" : "votes"
        }.`,
      );
    } catch (caught) {
      setVoted(previousVoted);
      setCount(previousSafeCount);
      const message =
        caught instanceof Error
          ? caught.message
          : "Could not update your vote. Try again.";
      setError(message);
      onAnnounce?.(message);
    } finally {
      setPending(false);
    }
  }

  if (size === "detail") {
    return (
      <div className="flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={() => void toggleVote()}
          disabled={pending}
          aria-pressed={voted}
          aria-busy={pending}
          aria-label={`${voted ? "Remove upvote from" : "Upvote"} ${contestTitle}`}
          className={`btn ${voted ? "btn-signal" : "btn-outline"}`}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          )}
          {voted ? "Upvoted" : "Upvote"}
          <span className="mono text-xs font-semibold opacity-80">{count}</span>
        </button>
        {error && (
          <p role="alert" className="text-xs leading-relaxed text-hot">
            {error}
          </p>
        )}
      </div>
    );
  }

  const buttonTone = voted
    ? "border-signal/60 bg-signal/15 text-signal shadow-[0_0_28px_-12px_var(--signal)]"
    : "border-line bg-panel/70 text-muted hover:border-[color-mix(in_srgb,var(--ink)_24%,var(--line))] hover:bg-panel-2 hover:text-[var(--ink)]";

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => void toggleVote()}
        disabled={pending}
        aria-pressed={voted}
        aria-busy={pending}
        aria-label={`${voted ? "Remove upvote from" : "Upvote"} ${contestTitle}`}
        title={voted ? "Remove your upvote" : "Upvote this contest"}
        className={`flex h-14 w-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-2xl border backdrop-blur transition-colors disabled:cursor-wait disabled:opacity-70 sm:w-14 ${buttonTone}`}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        )}
        <span className="mono text-xs font-semibold leading-none">{count}</span>
      </button>
      <span className="text-[10px] font-medium text-muted">Votes</span>
      {error && (
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
    </div>
  );
}
