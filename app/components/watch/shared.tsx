"use client";

import { useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Crown,
  Minus,
  Radio,
  Users,
} from "lucide-react";
import { timeZoneLabel } from "@/lib/timezone";
import {
  roomStatusLabel,
  type RoomStatus,
  type WatchRoomRole,
} from "@/lib/watchRooms";

const subscribeNoop = () => () => {};

/** Returns the browser origin on the client, or an empty string during SSR. */
export function useBrowserOrigin(): string {
  return useSyncExternalStore(
    subscribeNoop,
    () => window.location.origin,
    () => "",
  );
}

export async function copyToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
  if (!copied) throw new Error("Copy failed");
}

export function formatWatchDate(
  value: string | null | undefined,
  timeZone: string,
): string {
  if (!value) return "Time to be announced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time to be announced";
  const formatted = date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  });
  return `${formatted} ${timeZoneLabel(timeZone)}`;
}

export function formatWatchTime(
  value: string | null | undefined,
  timeZone: string,
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const formatted = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone,
  });
  return `${formatted} ${timeZoneLabel(timeZone)}`;
}

export function StatusBadge({
  status,
  className = "",
}: {
  status: RoomStatus;
  className?: string;
}) {
  const tone =
    status === "live"
      ? "border-signal/40 bg-signal/10 text-signal"
      : status === "upcoming"
        ? "border-cyan/40 bg-cyan/10 text-cyan"
        : "border-line bg-panel-2 text-muted";
  const Icon =
    status === "upcoming" ? Clock : status === "ended" ? CheckCircle2 : Radio;

  return (
    <span className={`chip ${tone} ${className}`.trim()} data-status={status}>
      {status === "live" ? (
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-signal opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-signal" />
        </span>
      ) : (
        <Icon className="h-3 w-3" aria-hidden="true" />
      )}
      {roomStatusLabel(status)}
    </span>
  );
}

export function RoomRoleChip({ role }: { role: WatchRoomRole }) {
  const Icon = role === "owner" ? Crown : Users;
  return (
    <span className="chip">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {role === "owner" ? "Owner" : "Member"}
    </span>
  );
}

export function RankDeltaBadge({
  delta,
}: {
  delta: number | null | undefined;
}) {
  if (delta === null || delta === undefined || delta === 0) {
    return (
      <span
        role="img"
        aria-label="No rank change"
        className="inline-flex items-center text-muted"
      >
        <Minus className="h-3 w-3" aria-hidden="true" />
      </span>
    );
  }

  const up = delta > 0;
  const amount = Math.abs(delta);
  const label = up
    ? `Moved up ${amount} place${amount === 1 ? "" : "s"}`
    : `Moved down ${amount} place${amount === 1 ? "" : "s"}`;

  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
        up
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-red-600 dark:text-red-400"
      }`}
    >
      {up ? (
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
      )}
      <span aria-hidden="true">{amount}</span>
    </span>
  );
}

// Shared API response shapes for watch room client components.

export type WatchRoomSummary = {
  id: string;
  code: string;
  title: string;
  contestId: number;
  contestName: string;
  contestStart: string | null;
  contestEnd: string | null;
  status?: RoomStatus;
  role: WatchRoomRole;
  memberCount: number;
  createdAt: string;
  expiresAt: string;
};

export type WatchRoomMember = {
  cfHandle: string;
  role: WatchRoomRole;
  joinedAt: string | null;
  isSelf: boolean;
};

export type WatchProblem = {
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
};

export type WatchProblemCell = {
  points: number;
  attempts: number;
  solved: boolean;
  timeSeconds: number | null;
};

export type WatchStandingsRow = {
  handle: string;
  rank: number | null;
  points: number;
  penalty: number;
  solvedCount: number;
  problemResults: Record<string, WatchProblemCell>;
  rankDelta?: number | null;
  solvedDelta?: number;
};

export type WatchPendingStandings = {
  ok: true;
  pending: true;
  rows: WatchStandingsRow[];
  problems: WatchProblem[];
  fetchedAt: string;
};

export type WatchLiveStandings = {
  ok: true;
  pending: false;
  rows: WatchStandingsRow[];
  problems: WatchProblem[];
  contest?: {
    id: number;
    name: string;
    startTimeSeconds: number | null;
    durationSeconds: number | null;
  } | null;
  fetchedAt: string;
};

export type WatchFailedStandings = {
  ok: false;
  code?: string;
  error: string;
};

export type WatchStandings =
  | WatchPendingStandings
  | WatchLiveStandings
  | WatchFailedStandings;
