"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";

type BriefContest = {
  id: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  durationMinutes: number;
  url: string;
  why: string;
};

type WeeklyBrief = {
  generatedAt: string;
  weekStart: string;
  linkedHandles: number;
  verifiedHandles: number;
  rating: number | null;
  upsolveTodo: number;
  focusTag: string | null;
  recommendedContests: BriefContest[];
  clashCount: number;
  clashFree: BriefContest[];
  advice: string;
};

function formatStart(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date) + " IST";
}

export default function WeeklyBriefCard() {
  const [brief, setBrief] = useState<WeeklyBrief | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/agent/brief", { cache: "no-store" });
        const payload = (await response.json()) as { ok?: boolean; brief?: WeeklyBrief };
        if (!response.ok || !payload.ok || !payload.brief) throw new Error("brief unavailable");
        if (!cancelled) setBrief(payload.brief);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) return null;
  if (!brief) {
    return (
      <section className="mt-10 panel p-5" aria-label="Weekly agent brief" aria-busy="true">
        <p className="eyebrow">Weekly agent brief</p>
        <p className="mt-2 text-xs text-muted">Building your brief…</p>
      </section>
    );
  }

  return (
    <section className="mt-10 panel overflow-hidden" aria-labelledby="weekly-brief-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Weekly agent brief
          </p>
          <h2 id="weekly-brief-heading" className="display mt-2 text-2xl font-semibold tracking-tight">
            Your week, planned.
          </h2>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">{brief.advice}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/upsolve" className="btn btn-outline btn-sm">
            Upsolve queue ({brief.upsolveTodo})
          </Link>
          <Link href="/profile" className="btn btn-ghost btn-sm">
            Profile
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid gap-0 divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="p-5">
          <p className="eyebrow">Recommended rounds</p>
          {brief.recommendedContests.length === 0 ? (
            <p className="mt-3 text-xs text-muted">No upcoming rounds match your schedule window.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {brief.recommendedContests.map((contest) => (
                <li key={`${contest.platformKey}:${contest.id}`} className="flex items-start gap-2.5">
                  <span className="platform-dot mt-1.5" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <a
                      href={`/contests/${contest.platformKey}/${encodeURIComponent(contest.id)}`}
                      className="block truncate text-[13px] font-medium hover:text-signal"
                    >
                      {contest.name}
                    </a>
                    <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                      {contest.platform} · {formatStart(contest.startTime)} · {contest.why}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Clash radar</p>
            <span className="chip px-2 py-0.5 text-[10px]">
              {brief.clashCount} clash{brief.clashCount === 1 ? "" : "es"}
            </span>
          </div>
          {brief.clashFree.length === 0 ? (
            <p className="mt-3 text-xs text-muted">No clash-free rounds found in the next seven days.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {brief.clashFree.slice(0, 3).map((contest) => (
                <li key={`free:${contest.platformKey}:${contest.id}`} className="flex items-start gap-2.5">
                  <span className="platform-dot mt-1.5" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <a
                      href={`/contests/${contest.platformKey}/${encodeURIComponent(contest.id)}`}
                      className="block truncate text-[13px] font-medium hover:text-signal"
                    >
                      {contest.name}
                    </a>
                    <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                      {formatStart(contest.startTime)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-line pt-2.5 text-[10px] leading-relaxed text-muted">
            {brief.linkedHandles} linked handle{brief.linkedHandles === 1 ? "" : "s"} ·{" "}
            {brief.verifiedHandles} verified
            {brief.focusTag ? ` · upsolve focus: ${brief.focusTag}` : ""}
          </p>
        </div>
      </div>
    </section>
  );
}
