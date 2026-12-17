"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";

interface JoinPayload {
  ok?: boolean;
  error?: string;
  alreadyMember?: boolean;
  team?: { id?: string };
}

export default function JoinTeamPanel({
  inviteCode,
  teamName,
}: {
  inviteCode: string;
  teamName: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/teams/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      let payload: JoinPayload = {};
      try {
        payload = (await response.json()) as JoinPayload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok || !payload.team?.id) {
        setError(payload.error || "Could not join this team. Try again.");
        return;
      }
      router.push(`/teams/${payload.team.id}`);
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="eyebrow flex items-center gap-2">
        <UserPlus className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
        Signed in
      </p>
      <h2 className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">
        Ready to join {teamName}?
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Joining adds you to the team leaderboard. Your linked Codeforces handle,
        rating, contest count, and weekly streak are visible to teammates; your
        email stays private. You can link a handle from your profile anytime.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void join()}
          disabled={busy}
          className="btn btn-signal"
          aria-busy={busy}
        >
          {busy ? "Joining…" : "Join team"}
          {!busy && <UserPlus className="h-4 w-4" aria-hidden="true" />}
        </button>
        <Link href="/teams" className="btn btn-outline">
          Your teams
        </Link>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
        >
          {error}
        </p>
      )}
    </div>
  );
}
