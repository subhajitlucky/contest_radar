"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Link2, UserPlus, Users } from "lucide-react";

interface JoinPayload {
  ok?: boolean;
  error?: string;
  code?: string;
  room?: { code?: string };
}

export default function JoinWatchRoomPanel({
  code,
  roomTitle,
  handleLinked,
}: {
  code: string;
  roomTitle: string;
  handleLinked: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsHandle, setNeedsHandle] = useState(false);

  const requiresHandle = !handleLinked || needsHandle;

  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/watch-rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      let payload: JoinPayload = {};
      try {
        payload = (await response.json()) as JoinPayload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        if (payload.code === "cf_handle_required") setNeedsHandle(true);
        setError(payload.error || "Could not join this watch room. Try again.");
        return;
      }
      router.push(`/watch/${payload.room?.code || code}`);
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (requiresHandle) {
    return (
      <div>
        <p className="eyebrow flex items-center gap-2">
          <Link2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Codeforces handle needed
        </p>
        <h2 className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">
          Link your Codeforces handle to join {roomTitle}.
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Watch rooms build live standings from public Codeforces data using
          each member&apos;s linked handle. Add your handle in Profile, then
          come back to this invite page and press Join. Your email is never
          shown to members.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/profile" className="btn btn-signal">
            Link handle in Profile
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link href="/contests" className="btn btn-outline">
            Browse contests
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

  return (
    <div>
      <p className="eyebrow flex items-center gap-2">
        <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
        Signed in
      </p>
      <h2 className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">
        Ready to join {roomTitle}?
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Joining adds your linked Codeforces handle to this room&apos;s live
        standings. Teammates in the room see your handle, rank, solved problems,
        and points from public Codeforces standings — your email stays private.
        You can leave the room at any time.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void join()}
          disabled={busy}
          className="btn btn-signal"
          aria-busy={busy}
        >
          {busy ? "Joining…" : "Join watch room"}
          {!busy && <UserPlus className="h-4 w-4" aria-hidden="true" />}
        </button>
        <Link href="/watch" className="btn btn-outline">
          Your watch rooms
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
