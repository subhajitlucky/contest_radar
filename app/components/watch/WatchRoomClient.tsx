"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Link2,
  LogOut,
  Radio,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { timeZoneLabel } from "@/lib/timezone";
import {
  MAX_WATCH_ROOM_MEMBERS,
  formatPoints,
  formatProblemTime,
  getPollIntervalMs,
  getWatchRoomStatus,
  handlesMatch,
  roomCountdownLabel,
  watchRoomInvitePath,
  type RoomStatus,
  type WatchRoomRole,
} from "@/lib/watchRooms";
import {
  RankDeltaBadge,
  RoomRoleChip,
  StatusBadge,
  copyToClipboard,
  formatWatchDate,
  formatWatchTime,
  useBrowserOrigin,
  type WatchLiveStandings,
  type WatchRoomMember,
  type WatchStandings,
} from "./shared";

type ApiRoom = {
  id?: string;
  code: string;
  title: string;
  contestId?: number;
  contestName: string;
  contestStart: string | null;
  contestEnd: string | null;
  status?: RoomStatus;
  role?: WatchRoomRole;
  memberCount?: number;
  createdAt?: string;
  expiresAt?: string;
  members?: WatchRoomMember[];
};

type ViewerInfo = {
  role: WatchRoomRole;
  isOwner: boolean;
  canManage: boolean;
  canLeave: boolean;
};

type ReadyData = {
  joinRequired: boolean;
  room: ApiRoom;
  viewer: ViewerInfo | null;
  standings: WatchStandings | null;
  serverTime: string | null;
};

type RoomApiPayload = {
  ok?: boolean;
  error?: string;
  code?: string;
  joinRequired?: boolean;
  room?: ApiRoom;
  viewer?: Partial<ViewerInfo>;
  standings?: WatchStandings;
  serverTime?: string;
};

function isLiveStandings(
  standings: WatchStandings | null | undefined,
): standings is WatchLiveStandings {
  return Boolean(standings && standings.ok && standings.pending === false);
}

function isPendingStandings(
  standings: WatchStandings | null | undefined,
): boolean {
  return Boolean(standings && standings.ok && standings.pending === true);
}

export default function WatchRoomClient({
  code,
  timeZone,
}: {
  code: string;
  timeZone: string;
}) {
  const router = useRouter();
  const origin = useBrowserOrigin();

  const [phase, setPhase] = useState<
    "loading" | "ready" | "not-found" | "error"
  >("loading");
  const [data, setData] = useState<ReadyData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pollError, setPollError] = useState("");
  const [cachedStandings, setCachedStandings] =
    useState<WatchLiveStandings | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinHandleRequired, setJoinHandleRequired] = useState(false);
  const [actionBusy, setActionBusy] = useState<"leave" | "close" | null>(null);
  const [actionError, setActionError] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);

  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const fetchRoom = useCallback(
    async (mode: "initial" | "refresh") => {
      try {
        const response = await fetch(
          `/api/watch-rooms/${encodeURIComponent(code)}`,
          { cache: "no-store" },
        );
        let payload: RoomApiPayload = {};
        try {
          payload = (await response.json()) as RoomApiPayload;
        } catch {
          payload = {};
        }

        if (response.status === 404) {
          setPhase("not-found");
          setData(null);
          return;
        }

        if (!response.ok || !payload.ok || !payload.room) {
          const message =
            payload.error || "Could not load this watch room.";
          if (mode === "initial") {
            setLoadError(message);
            setPhase("error");
          } else {
            setPollError(message);
          }
          return;
        }

        const joinRequired = payload.joinRequired === true;
        const room = payload.room;
        const fallbackRole: WatchRoomRole = room.role ?? "member";
        const viewer: ViewerInfo | null = payload.viewer
          ? {
              role: payload.viewer.role ?? fallbackRole,
              isOwner: Boolean(payload.viewer.isOwner),
              canManage: Boolean(payload.viewer.canManage),
              canLeave: Boolean(payload.viewer.canLeave),
            }
          : joinRequired
            ? null
            : {
                role: fallbackRole,
                isOwner: fallbackRole === "owner",
                canManage: fallbackRole === "owner",
                canLeave: fallbackRole === "member",
              };

        setCachedStandings((previous) => {
          if (joinRequired || !payload.standings) return null;
          if (payload.standings.ok) {
            return payload.standings.pending ? null : payload.standings;
          }
          return previous;
        });

        setData({
          joinRequired,
          room: {
            ...room,
            members: Array.isArray(room.members) ? room.members : [],
          },
          viewer,
          standings: payload.standings ?? null,
          serverTime: payload.serverTime ?? null,
        });
        setLoadError("");
        setPollError("");
        setPhase("ready");
      } catch {
        const message = "Network error. Check your connection and try again.";
        if (mode === "initial") {
          setLoadError(message);
          setPhase("error");
        } else {
          setPollError(message);
        }
      }
    },
    [code],
  );

  useEffect(() => {
    setCachedStandings(null);
    void fetchRoom("initial");
  }, [fetchRoom]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pollJoinRequired = data ? data.joinRequired : true;
  const pollStatus: RoomStatus | null =
    data && !data.joinRequired
      ? (data.room.status ??
        getWatchRoomStatus(data.room.contestStart, data.room.contestEnd, nowMs))
      : null;

  useEffect(() => {
    if (phase !== "ready" || pollJoinRequired || pollStatus === null) return;
    const intervalMs = getPollIntervalMs(pollStatus);
    if (intervalMs === null) return;

    const tick = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void fetchRoom("refresh");
    };
    const timer = window.setInterval(tick, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchRoom("refresh");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [phase, pollJoinRequired, pollStatus, fetchRoom]);

  const refreshNow = async () => {
    setRefreshing(true);
    setActionError("");
    await fetchRoom("refresh");
    setRefreshing(false);
  };

  const retryInitial = () => {
    setPhase("loading");
    setLoadError("");
    void fetchRoom("initial");
  };

  const joinRoom = async () => {
    setJoining(true);
    setJoinError("");
    setJoinHandleRequired(false);
    try {
      const response = await fetch("/api/watch-rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      let payload: { ok?: boolean; error?: string; code?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        if (payload.code === "cf_handle_required") {
          setJoinHandleRequired(true);
        }
        setJoinError(payload.error || "Could not join this watch room.");
        return;
      }
      await fetchRoom("refresh");
    } catch {
      setJoinError("Network error. Try again.");
    } finally {
      setJoining(false);
    }
  };

  const leaveRoom = async () => {
    setActionBusy("leave");
    setActionError("");
    try {
      const response = await fetch(
        `/api/watch-rooms/${encodeURIComponent(code)}/leave`,
        { method: "POST" },
      );
      let payload: { ok?: boolean; error?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        setActionError(payload.error || "Could not leave this watch room.");
        return;
      }
      router.push("/watch");
      router.refresh();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setActionBusy(null);
    }
  };

  const closeRoom = async () => {
    setActionBusy("close");
    setActionError("");
    try {
      const response = await fetch(
        `/api/watch-rooms/${encodeURIComponent(code)}`,
        { method: "DELETE" },
      );
      let payload: { ok?: boolean; error?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        setActionError(payload.error || "Could not close this watch room.");
        return;
      }
      setConfirmClose(false);
      router.push("/watch");
      router.refresh();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setActionBusy(null);
    }
  };

  const room = data?.room ?? null;

  const inviteUrl = useMemo(() => {
    if (!room) return "";
    const path = watchRoomInvitePath(room.code);
    return origin ? `${origin}${path}` : path;
  }, [origin, room]);

  const copyInvite = async () => {
    if (!room) return;
    const path = watchRoomInvitePath(room.code);
    const absolute = origin ? `${origin}${path}` : path;
    try {
      await copyToClipboard(absolute);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  if (phase === "loading") {
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="panel p-8" role="status" aria-live="polite">
          <p className="eyebrow">Live watch room</p>
          <p className="mt-3 text-sm text-muted">Loading watch room…</p>
          <div className="mt-5 space-y-3" aria-hidden="true">
            <div className="h-9 w-2/3 max-w-sm animate-pulse rounded-md bg-panel-2" />
            <div className="h-4 w-1/2 max-w-md animate-pulse rounded-md bg-panel-2" />
            <div className="h-28 w-full animate-pulse rounded-xl bg-panel-2" />
          </div>
        </div>
      </div>
    );
  }

  if (phase === "not-found") {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="panel mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
            <Radio className="h-5 w-5 text-muted" aria-hidden="true" />
          </span>
          <h1 className="display text-2xl font-semibold tracking-tight">
            Watch room not found
          </h1>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            This watch room doesn&apos;t exist, has expired, or the invite link
            changed. Head back to the Watch hub to open one of your rooms or
            join with an invite.
          </p>
          <Link href="/watch" className="btn btn-signal btn-sm mt-2">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to watch rooms
          </Link>
        </div>
      </div>
    );
  }

  if (phase === "error" || !data || !room) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="panel mx-auto max-w-xl p-6 sm:p-8" role="alert">
          <p className="eyebrow flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 text-hot" aria-hidden="true" />
            Live watch room
          </p>
          <h1 className="display mt-3 text-2xl font-semibold tracking-tight">
            Could not load this watch room
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {loadError || "Something went wrong. Try again in a moment."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={retryInitial}
              className="btn btn-signal btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
            <Link href="/watch" className="btn btn-outline btn-sm">
              Back to watch rooms
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const contestStatus = getWatchRoomStatus(
    room.contestStart,
    room.contestEnd,
    nowMs,
  );
  const countdownText = roomCountdownLabel(
    contestStatus,
    room.contestStart,
    room.contestEnd,
    nowMs,
  );

  if (data.joinRequired) {
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <Link
            href="/watch"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Your watch rooms
          </Link>
          <div className="panel mt-4 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow flex items-center gap-2">
                <Radio className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Watch room invite
              </p>
              <StatusBadge status={contestStatus} />
            </div>
            <h1 className="display mt-3 break-words text-3xl font-semibold leading-[1.05] tracking-tight sm:text-4xl">
              {room.title}
            </h1>
            <p className="mt-2 break-words text-sm font-medium text-ink">
              {room.contestName}
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
              <CalendarDays
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{formatWatchDate(room.contestStart, timeZone)}</span>
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="chip">
                <Users className="h-3 w-3" aria-hidden="true" />
                {room.memberCount ?? 0}/{MAX_WATCH_ROOM_MEMBERS} members
              </span>
              <span className="chip mono">{room.code}</span>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-panel-2 p-4">
              <p className="text-sm font-semibold tracking-tight">
                {countdownText}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Join to see the private room and live Codeforces standings with
                everyone invited here. Times shown in {timeZoneLabel(timeZone)}.
              </p>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted">
              Joining adds your linked Codeforces handle to this room&apos;s
              standings. Your email is never shown to other members, and only
              public Codeforces contest data is used.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void joinRoom()}
                disabled={joining}
                className="btn btn-signal"
                aria-busy={joining}
              >
                {joining ? "Joining…" : "Join watch room"}
                {!joining && <UserPlus className="h-4 w-4" aria-hidden="true" />}
              </button>
              <Link href="/watch" className="btn btn-outline">
                Back to watch rooms
              </Link>
            </div>

            {joinError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
              >
                {joinError}
                {joinHandleRequired && (
                  <>
                    {" "}
                    <Link
                      href="/profile"
                      className="font-semibold text-signal underline-offset-2 hover:underline"
                    >
                      Link handle in Profile
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const viewerRole: WatchRoomRole =
    data.viewer?.role ?? room.role ?? "member";
  const isOwner = data.viewer ? data.viewer.isOwner : viewerRole === "owner";
  const members = room.members ?? [];
  const selfHandle = members.find((member) => member.isSelf)?.cfHandle ?? null;
  const standings = data.standings;
  const pending = isPendingStandings(standings);
  const liveStandings = isLiveStandings(standings)
    ? standings
    : cachedStandings;
  const standingsFailure =
    standings && !standings.ok
      ? standings.error || "Live standings are temporarily unavailable."
      : null;

  const rows = liveStandings?.rows ?? [];
  const problems = liveStandings?.problems ?? [];
  const missingMembers = liveStandings
    ? members
        .filter(
          (member) =>
            !rows.some((row) => handlesMatch(row.handle, member.cfHandle)),
        )
        .map((member) => member.cfHandle)
    : [];

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/watch"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All watch rooms
        </Link>
        <span className="mono text-[10px] uppercase tracking-wider text-muted">
          Room {room.code}
        </span>
      </div>

      <section className="panel mt-4 min-w-0 overflow-hidden">
        <div className="border-b border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <p className="eyebrow flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Live watch room
            </p>
            <StatusBadge status={contestStatus} />
          </div>

          <h1 className="display mt-3 break-words text-3xl font-semibold leading-[1.05] tracking-tight sm:text-4xl">
            {room.title}
          </h1>
          <p className="mt-2 break-words text-sm font-medium text-ink">
            {room.contestName}
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
            <CalendarDays
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{formatWatchDate(room.contestStart, timeZone)}</span>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="chip">
              <Users className="h-3 w-3" aria-hidden="true" />
              {room.memberCount ?? members.length}/{MAX_WATCH_ROOM_MEMBERS}{" "}
              members
            </span>
            <RoomRoleChip role={viewerRole} />
            <span className="chip mono">Code {room.code}</span>
          </div>

          <div className="mt-4 rounded-xl border border-line bg-panel-2 p-4">
            <p className="text-base font-semibold tracking-tight sm:text-lg">
              {countdownText}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Times shown in {timeZoneLabel(timeZone)}. Standings refresh every
              15 seconds while the contest is live and pause when this tab is
              hidden or the contest ends.
            </p>
          </div>

          <div className="mt-4">
            <label
              htmlFor="watch-room-invite-link"
              className="eyebrow flex items-center gap-1.5"
            >
              <Link2 className="h-3 w-3" aria-hidden="true" />
              Invite link
            </label>
            <input
              id="watch-room-invite-link"
              readOnly
              value={inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="field mono mt-1.5 h-9 w-full text-[11px]"
              aria-label={`Invite link for ${room.title}`}
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copyInvite()}
              className="btn btn-signal btn-sm"
              aria-label={
                copied
                  ? "Invite link copied"
                  : `Copy invite link for ${room.title}`
              }
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy invite"}
            </button>
            <button
              type="button"
              onClick={() => void refreshNow()}
              disabled={refreshing}
              className="btn btn-outline btn-sm"
              aria-busy={refreshing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {refreshing ? "Refreshing…" : "Refresh now"}
            </button>
            {isOwner ? (
              <button
                type="button"
                onClick={() => {
                  setActionError("");
                  setConfirmClose(true);
                }}
                disabled={actionBusy !== null}
                className="btn btn-outline btn-sm text-hot"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Close room
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void leaveRoom()}
                disabled={actionBusy !== null}
                className="btn btn-outline btn-sm"
                aria-busy={actionBusy === "leave"}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {actionBusy === "leave" ? "Leaving…" : "Leave room"}
              </button>
            )}
          </div>

          <p
            role="status"
            aria-live="polite"
            className={`mt-2 min-h-[1rem] text-[10px] ${
              copyError ? "text-hot" : "text-muted"
            }`}
          >
            {copied
              ? "Invite link copied to clipboard."
              : copyError
                ? "Could not copy automatically. Select the invite link above and copy it manually."
                : ""}
          </p>

          {actionError && (
            <p
              role="alert"
              className="mt-2 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {actionError}
            </p>
          )}
          {confirmClose && (
            <div
              role="alertdialog"
              aria-labelledby="close-watch-room-title"
              aria-describedby="close-watch-room-description"
              className="mt-3 rounded-xl border border-hot/40 bg-hot/10 p-4"
            >
              <p
                id="close-watch-room-title"
                className="text-sm font-semibold text-ink"
              >
                Close this watch room?
              </p>
              <p
                id="close-watch-room-description"
                className="mt-1 text-xs leading-relaxed text-muted"
              >
                The invite link stops working immediately and every member
                loses access. This cannot be undone.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void closeRoom()}
                  disabled={actionBusy === "close"}
                  className="btn btn-signal btn-sm"
                >
                  {actionBusy === "close" ? "Closing…" : "Close room"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClose(false)}
                  disabled={actionBusy === "close"}
                  className="btn btn-outline btn-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 p-5 sm:p-6">
          {pollError && (
            <p
              role="status"
              className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-hot" aria-hidden="true" />
              <span>
                Couldn&apos;t refresh just now. Showing the last updated
                standings.
              </span>
              <button
                type="button"
                onClick={() => void refreshNow()}
                disabled={refreshing}
                className="font-semibold text-signal underline-offset-2 hover:underline disabled:opacity-60"
              >
                Retry
              </button>
            </p>
          )}

          {pending ? (
            <div className="rounded-xl border border-line bg-panel-2 p-5 sm:p-6">
              <p className="eyebrow flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-cyan" aria-hidden="true" />
                Waiting for the contest to start
              </p>
              <h2 className="display mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                Standings go live when {room.contestName} starts.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {countdownText}. Everyone in the room is listed below. Ranks,
                solved counts, and per-problem timings will appear here
                automatically once the round begins.
              </p>
              <h3 className="eyebrow mt-5">
                In this room · {members.length}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {members.map((member) => (
                  <li
                    key={member.cfHandle}
                    className={`chip ${
                      member.isSelf ? "border-signal/40 bg-signal/10" : ""
                    }`}
                  >
                    <span className="mono">{member.cfHandle}</span>
                    {member.isSelf && (
                      <span className="text-signal">(you)</span>
                    )}
                    {member.role === "owner" && (
                      <span className="text-[9px] uppercase tracking-wider text-muted">
                        host
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line pb-3">
                <div>
                  <p className="eyebrow">Standings</p>
                  <h2 className="display mt-1.5 text-2xl font-semibold tracking-tight">
                    Room leaderboard
                  </h2>
                </div>
                <div className="text-right text-[11px] text-muted">
                  <p role="status" aria-live="polite">
                    {contestStatus === "ended"
                      ? "Final standings · polling paused"
                      : "Live · updates every 15s while visible"}
                  </p>
                  {liveStandings && (
                    <p className="mono mt-0.5">
                      Updated {formatWatchTime(liveStandings.fetchedAt, timeZone)}
                    </p>
                  )}
                </div>
              </div>

              {standingsFailure && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2.5 text-xs leading-relaxed text-ink"
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hot"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        {liveStandings
                          ? "Showing the last updated standings."
                          : "Live standings are temporarily unavailable."}
                      </p>
                      <p className="text-muted">{standingsFailure}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshNow()}
                    disabled={refreshing}
                    className="btn btn-outline btn-sm"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Retry
                  </button>
                </div>
              )}

              {!liveStandings ? (
                <div className="mt-4 rounded-xl border border-line bg-panel-2 p-5 sm:p-6">
                  <p className="text-sm font-medium text-ink">
                    {standingsFailure
                      ? "We couldn't load standings for this room right now."
                      : "Standings will appear here shortly."}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Your room and its {members.length} member
                    {members.length === 1 ? "" : "s"} are still here. Retry in
                    a moment — live data comes from public Codeforces
                    standings.
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshNow()}
                    disabled={refreshing}
                    className="btn btn-outline btn-sm mt-4"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    {refreshing ? "Refreshing…" : "Retry standings"}
                  </button>
                </div>
              ) : rows.length === 0 ? (
                <div className="mt-4 rounded-xl border border-line bg-panel-2 p-5 sm:p-6">
                  <p className="text-sm font-medium text-ink">
                    No room members appear in the official standings yet.
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Standings can take a few moments after submissions or if
                    members haven&apos;t registered for the round. This page
                    refreshes automatically while the contest is live.
                  </p>
                  {missingMembers.length > 0 && (
                    <p className="mt-3 text-[11px] leading-relaxed text-muted">
                      Not in the official standings yet:{" "}
                      <span className="mono">
                        {missingMembers.join(", ")}
                      </span>
                    </p>
                  )}
                </div>
              ) : (
                <div
                  role="region"
                  aria-label="Live Codeforces standings"
                  tabIndex={0}
                  className="mt-4 overflow-x-auto rounded-xl border border-line"
                >
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Live Codeforces standings for {room.title}
                    </caption>
                    <thead>
                      <tr className="border-b border-line bg-panel-2 text-[10px] uppercase tracking-wider text-muted">
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Rank
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Handle
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right font-semibold"
                        >
                          Solved
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right font-semibold"
                        >
                          Points
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right font-semibold"
                        >
                          Penalty
                        </th>
                        {problems.map((problem) => (
                          <th
                            key={problem.index}
                            scope="col"
                            className="px-3 py-2.5 text-center font-semibold"
                          >
                            <span className="mono text-ink">
                              {problem.index}
                            </span>
                            {problem.rating !== null && (
                              <span className="block text-[9px] font-normal tracking-normal text-muted">
                                {problem.rating}
                              </span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => {
                        const isSelf = handlesMatch(row.handle, selfHandle);
                        return (
                          <tr
                            key={row.handle}
                            data-self={isSelf ? "true" : undefined}
                            className={`border-b border-line last:border-b-0 ${
                              isSelf
                                ? "bg-signal/10"
                                : row.solvedCount > 0
                                  ? "bg-panel-2/50"
                                  : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-3 py-2.5 align-top">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold tabular-nums text-ink">
                                  {row.rank ?? "—"}
                                </span>
                                <RankDeltaBadge
                                  delta={row.rankDelta ?? null}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mono break-all font-medium text-ink">
                                  {row.handle}
                                </span>
                                {isSelf && (
                                  <span className="chip border-signal/40 bg-signal/10 px-1.5 py-0 text-[9px] text-signal">
                                    you
                                  </span>
                                )}
                              </div>
                              {typeof row.solvedDelta === "number" &&
                                row.solvedDelta > 0 && (
                                  <p className="mt-0.5 text-[10px] text-signal">
                                    +{row.solvedDelta} solved
                                  </p>
                                )}
                            </td>
                            <td className="px-3 py-2.5 text-right align-top tabular-nums">
                              <span className="font-semibold text-ink">
                                {row.solvedCount}
                              </span>
                              <span className="block text-[10px] text-muted">
                                /{problems.length}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right align-top tabular-nums text-ink">
                              {formatPoints(row.points)}
                            </td>
                            <td className="px-3 py-2.5 text-right align-top tabular-nums text-muted">
                              {row.penalty}
                            </td>
                            {problems.map((problem) => {
                              const cell = row.problemResults?.[problem.index];
                              const solved = cell?.solved === true;
                              const attempts = cell?.attempts ?? 0;
                              const points = cell?.points ?? 0;
                              const timeSeconds = cell?.timeSeconds ?? null;
                              let visual: ReactNode;
                              let srLabel: string;

                              if (solved) {
                                srLabel = `${row.handle} solved problem ${problem.index} for ${formatPoints(points)} points${
                                  timeSeconds !== null
                                    ? ` in ${formatProblemTime(timeSeconds)}`
                                    : ""
                                }${
                                  attempts > 0
                                    ? ` after ${attempts} rejected attempt${attempts === 1 ? "" : "s"}`
                                    : ""
                                }`;
                                visual = (
                                  <span
                                    className="block font-semibold text-emerald-600 dark:text-emerald-400"
                                    aria-hidden="true"
                                  >
                                    {formatPoints(points)}
                                    <span className="block text-[10px] font-normal text-muted">
                                      {timeSeconds !== null
                                        ? formatProblemTime(timeSeconds)
                                        : "solved"}
                                    </span>
                                  </span>
                                );
                              } else if (attempts > 0) {
                                srLabel = `${row.handle} has ${attempts} rejected attempt${
                                  attempts === 1 ? "" : "s"
                                } on problem ${problem.index}, not solved yet`;
                                visual = (
                                  <span
                                    className="block text-[11px] text-red-600 dark:text-red-400"
                                    aria-hidden="true"
                                  >
                                    −{attempts}
                                  </span>
                                );
                              } else {
                                srLabel = `${row.handle} has no submissions on problem ${problem.index}`;
                                visual = (
                                  <span
                                    className="block text-muted"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                );
                              }

                              return (
                                <td
                                  key={problem.index}
                                  className="px-3 py-2.5 text-center align-top tabular-nums"
                                >
                                  <span className="sr-only">{srLabel}</span>
                                  {visual}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {missingMembers.length > 0 && rows.length > 0 && (
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Not in the official standings yet:{" "}
                  <span className="mono">{missingMembers.join(", ")}</span>
                </p>
              )}

              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Data from public Codeforces standings. Solved cells show points
                and solve time; red numbers are rejected attempts.
              </p>
            </div>
          )}
        </div>
      </section>

      <p className="mt-4 flex flex-wrap items-center gap-2 text-[11px] leading-relaxed text-muted">
        <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        Watch rooms only show linked Codeforces handles and public contest
        standings. Emails are never shown.
        <Link
          href="/watch"
          className="inline-flex items-center gap-1 font-medium text-signal underline-offset-2 hover:underline"
        >
          Back to hub
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
