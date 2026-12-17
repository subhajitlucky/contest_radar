"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  MAX_WATCH_ROOM_MEMBERS,
  WATCH_ROOM_TITLE_MAX_LENGTH,
  extractRoomCode,
  formatCountdown,
  getWatchRoomStatus,
  watchRoomInvitePath,
  type RoomStatus,
} from "@/lib/watchRooms";
import {
  RoomRoleChip,
  StatusBadge,
  copyToClipboard,
  formatWatchDate,
  useBrowserOrigin,
  type WatchRoomSummary,
} from "./shared";

interface RoomsPayload {
  ok?: boolean;
  error?: string;
  code?: string;
  cfHandle?: string | null;
  cfHandleLinked?: boolean;
  rooms?: WatchRoomSummary[];
}

interface ContestOption {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  status: RoomStatus;
}

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function buildContestOptions(raw: unknown, nowMs: number): ContestOption[] {
  if (!Array.isArray(raw)) return [];
  const options: ContestOption[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const contest = item as Record<string, unknown>;
    const platformKey =
      typeof contest.platformKey === "string"
        ? contest.platformKey.toLowerCase()
        : "";
    const platform =
      typeof contest.platform === "string" ? contest.platform.toLowerCase() : "";
    if (platformKey !== "codeforces" && platform !== "codeforces") continue;

    const rawId = contest.id;
    if (typeof rawId !== "string" && typeof rawId !== "number") continue;
    const id = String(rawId).trim();
    if (!/^[1-9]\d{0,9}$/.test(id)) continue;

    if (
      typeof contest.name !== "string" ||
      typeof contest.startTime !== "string" ||
      typeof contest.endTime !== "string"
    ) {
      continue;
    }
    const startMs = Date.parse(contest.startTime);
    const endMs = Date.parse(contest.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= nowMs) {
      continue;
    }
    const status = getWatchRoomStatus(contest.startTime, contest.endTime, nowMs);
    if (status === "ended") continue;
    if (status === "upcoming" && startMs - nowMs > FOURTEEN_DAYS_MS) continue;
    options.push({
      id,
      name: contest.name,
      startTime: contest.startTime,
      endTime: contest.endTime,
      status,
    });
  }

  options.sort((a, b) => {
    if (a.status !== b.status) return a.status === "live" ? -1 : 1;
    return Date.parse(a.startTime) - Date.parse(b.startTime);
  });
  return options;
}

export default function WatchHub({
  initialCfHandle,
  timeZone,
}: {
  initialCfHandle: string | null;
  timeZone: string;
}) {
  const router = useRouter();
  const origin = useBrowserOrigin();

  const [cfHandle, setCfHandle] = useState<string | null>(initialCfHandle);
  const [cfHandleLinked, setCfHandleLinked] = useState(Boolean(initialCfHandle));

  const [rooms, setRooms] = useState<WatchRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [contests, setContests] = useState<ContestOption[]>([]);
  const [contestsLoading, setContestsLoading] = useState(true);
  const [contestsError, setContestsError] = useState("");
  const [selectedContestId, setSelectedContestId] = useState("");
  const [roomTitle, setRoomTitle] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createHandleRequired, setCreateHandleRequired] = useState(false);

  const [joinCode, setJoinCode] = useState("");
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinHandleRequired, setJoinHandleRequired] = useState(false);

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copyErrorCode, setCopyErrorCode] = useState<string | null>(null);
  const [confirmCloseCode, setConfirmCloseCode] = useState<string | null>(null);
  const [closingCode, setClosingCode] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const loadRooms = useCallback(async () => {
    try {
      const response = await fetch("/api/watch-rooms", { cache: "no-store" });
      let payload: RoomsPayload = {};
      try {
        payload = (await response.json()) as RoomsPayload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        setLoadError(payload.error || "Could not load your watch rooms.");
        setLoading(false);
        return;
      }
      setRooms(Array.isArray(payload.rooms) ? payload.rooms : []);
      const linked =
        typeof payload.cfHandleLinked === "boolean"
          ? payload.cfHandleLinked
          : Boolean(payload.cfHandle);
      setCfHandleLinked(linked);
      setCfHandle(
        typeof payload.cfHandle === "string" && payload.cfHandle.length > 0
          ? payload.cfHandle
          : null,
      );
      setLoadError("");
      setLoading(false);
    } catch {
      setLoadError("Network error. Check your connection and try again.");
      setLoading(false);
    }
  }, []);

  const loadContests = useCallback(async () => {
    setContestsLoading(true);
    setContestsError("");
    try {
      const response = await fetch("/api/contests", { cache: "no-store" });
      let payload: { success?: boolean; data?: unknown } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.success) {
        setContestsError("Could not load the Codeforces contest schedule.");
        setContests([]);
        setContestsLoading(false);
        return;
      }
      const options = buildContestOptions(payload.data, Date.now());
      setContests(options);
      setSelectedContestId((previous) =>
        previous && options.some((option) => option.id === previous)
          ? previous
          : (options[0]?.id ?? ""),
      );
      setContestsLoading(false);
    } catch {
      setContestsError("Network error while loading contests. Try again.");
      setContests([]);
      setContestsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    void loadContests();
  }, [loadRooms, loadContests]);

  const selectedContest = useMemo(
    () => contests.find((contest) => contest.id === selectedContestId) ?? null,
    [contests, selectedContestId],
  );

  const retryLoadRooms = () => {
    setLoading(true);
    setLoadError("");
    void loadRooms();
  };

  const createRoom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError("");
    setCreateHandleRequired(false);

    if (!cfHandleLinked) {
      setCreateHandleRequired(true);
      setCreateError(
        "Link your Codeforces handle in Profile before creating a watch room.",
      );
      return;
    }
    if (!selectedContest) {
      setCreateError("Pick a live or upcoming Codeforces contest first.");
      return;
    }
    const trimmedTitle = roomTitle.trim();
    if (trimmedTitle.length > WATCH_ROOM_TITLE_MAX_LENGTH) {
      setCreateError(
        `Room title must be ${WATCH_ROOM_TITLE_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }

    setCreateBusy(true);
    try {
      const response = await fetch("/api/watch-rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contestId: Number(selectedContest.id),
          title: trimmedTitle || undefined,
        }),
      });
      let payload: {
        ok?: boolean;
        error?: string;
        code?: string;
        room?: { code?: string };
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok || !payload.room?.code) {
        if (payload.code === "cf_handle_required") {
          setCreateHandleRequired(true);
          setCfHandleLinked(false);
          setCfHandle(null);
        }
        setCreateError(payload.error || "Could not create watch room.");
        return;
      }
      setRoomTitle("");
      router.push(`/watch/${payload.room.code}`);
      router.refresh();
    } catch {
      setCreateError("Network error. Try again.");
    } finally {
      setCreateBusy(false);
    }
  };

  const joinRoom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setJoinError("");
    setJoinHandleRequired(false);

    if (!cfHandleLinked) {
      setJoinHandleRequired(true);
      setJoinError(
        "Link your Codeforces handle in Profile before joining a watch room.",
      );
      return;
    }
    const code = extractRoomCode(joinCode);
    if (!code) {
      setJoinError("Enter a valid watch room code or invite link.");
      return;
    }

    setJoinBusy(true);
    try {
      const response = await fetch("/api/watch-rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      let payload: {
        ok?: boolean;
        error?: string;
        code?: string;
        room?: { code?: string };
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        if (payload.code === "cf_handle_required") {
          setJoinHandleRequired(true);
          setCfHandleLinked(false);
          setCfHandle(null);
        }
        setJoinError(payload.error || "Could not join this watch room.");
        return;
      }
      const targetCode = payload.room?.code || code;
      router.push(`/watch/${targetCode}`);
      router.refresh();
    } catch {
      setJoinError("Network error. Try again.");
    } finally {
      setJoinBusy(false);
    }
  };

  const copyInvite = async (room: WatchRoomSummary) => {
    const path = watchRoomInvitePath(room.code);
    const absolute = origin ? `${origin}${path}` : path;
    try {
      await copyToClipboard(absolute);
      setCopiedCode(room.code);
      setCopyErrorCode(null);
    } catch {
      setCopiedCode(null);
      setCopyErrorCode(room.code);
    }
  };

  const closeRoom = async (room: WatchRoomSummary) => {
    setClosingCode(room.code);
    setActionError("");
    setActionMessage("");
    try {
      const response = await fetch(
        `/api/watch-rooms/${encodeURIComponent(room.code)}`,
        { method: "DELETE" },
      );
      let payload: { ok?: boolean; error?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        setActionError(payload.error || "Could not close watch room.");
        return;
      }
      setConfirmCloseCode(null);
      setRooms((previous) => previous.filter((item) => item.code !== room.code));
      setActionMessage(`Watch room "${room.title}" closed.`);
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setClosingCode(null);
    }
  };

  const nowMs = Date.now();
  const liveCount = rooms.filter(
    (room) =>
      (room.status ?? getWatchRoomStatus(room.contestStart, room.contestEnd, nowMs)) ===
      "live",
  ).length;

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      {!cfHandleLinked && (
        <section
          className="mb-6"
          aria-labelledby="watch-link-handle-heading"
        >
          <div className="panel border-signal/35 p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="eyebrow flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Codeforces handle needed
                </p>
                <h2
                  id="watch-link-handle-heading"
                  className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl"
                >
                  Link your Codeforces handle to host or join
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                  Watch rooms build live standings from public Codeforces data,
                  so every member needs a linked handle before creating or
                  joining a room. Emails are never shown inside a room.
                </p>
              </div>
              <Link
                href="/profile"
                className="btn btn-signal shrink-0 self-start sm:self-center"
              >
                Link Codeforces handle
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          className="panel min-w-0 p-5 sm:p-6"
          aria-labelledby="create-watch-room-heading"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2">
              <Plus className="h-4 w-4 text-signal" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="eyebrow">Host a room</p>
              <h2
                id="create-watch-room-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Create a watch room
              </h2>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Free for every signed-in account with a linked Codeforces handle.
            Pick a live or upcoming Codeforces round, share one invite link, and
            watch the standings move together.
          </p>
          {cfHandleLinked && cfHandle && (
            <p className="mt-2 text-[11px] text-muted">
              Hosting as{" "}
              <span className="mono text-ink">{cfHandle}</span>
            </p>
          )}

          <form
            onSubmit={createRoom}
            className="mt-4 space-y-3"
            aria-busy={createBusy}
          >
            {contestsLoading ? (
              <div
                className="rounded-lg border border-line bg-panel-2 px-3 py-3 text-xs text-muted"
                role="status"
              >
                Loading live and upcoming Codeforces contests…
              </div>
            ) : contestsError ? (
              <div
                role="alert"
                className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2.5 text-xs leading-relaxed text-ink"
              >
                <p>{contestsError}</p>
                <button
                  type="button"
                  onClick={() => void loadContests()}
                  className="btn btn-outline btn-sm mt-2"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry contests
                </button>
              </div>
            ) : contests.length === 0 ? (
              <div className="rounded-lg border border-line bg-panel-2 px-3 py-3 text-xs leading-relaxed text-muted">
                No live or upcoming Codeforces contests in the next 14 days
                right now.{" "}
                <Link href="/contests" className="text-signal underline-offset-2 hover:underline">
                  Browse the contest schedule
                </Link>{" "}
                and check back closer to the round.
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="watch-contest" className="eyebrow">
                    Codeforces contest
                  </label>
                  <select
                    id="watch-contest"
                    name="contestId"
                    value={selectedContestId}
                    onChange={(event) => setSelectedContestId(event.target.value)}
                    className="field mt-1.5 h-10"
                    disabled={createBusy || !cfHandleLinked}
                  >
                    {contests.map((contest) => (
                      <option key={contest.id} value={contest.id}>
                        {contest.status === "live" ? "[LIVE] " : ""}
                        {contest.name} — {formatWatchDate(contest.startTime, timeZone)}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedContest && (
                  <div className="rounded-lg border border-line bg-panel-2 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={selectedContest.status} />
                      <span className="mono text-[10px] uppercase tracking-wider text-muted">
                        Contest #{selectedContest.id}
                      </span>
                    </div>
                    <p className="mt-1.5 break-words text-xs font-medium text-ink">
                      {selectedContest.name}
                    </p>
                    <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                      <CalendarDays
                        className="mt-0.5 h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {formatWatchDate(selectedContest.startTime, timeZone)}
                        {selectedContest.status === "upcoming" && (
                          <>
                            {" · "}starts in{" "}
                            {formatCountdown(
                              Date.parse(selectedContest.startTime) - Date.now(),
                            )}
                          </>
                        )}
                      </span>
                    </p>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="watch-room-title" className="eyebrow">
                      Room title{" "}
                      <span className="normal-case tracking-normal">(optional)</span>
                    </label>
                    <span className="mono text-[10px] text-muted">
                      {roomTitle.length}/{WATCH_ROOM_TITLE_MAX_LENGTH}
                    </span>
                  </div>
                  <input
                    id="watch-room-title"
                    name="title"
                    value={roomTitle}
                    onChange={(event) => setRoomTitle(event.target.value)}
                    maxLength={WATCH_ROOM_TITLE_MAX_LENGTH}
                    placeholder={
                      selectedContest
                        ? selectedContest.name
                        : "e.g. Friday Div. 2 watch party"
                    }
                    className="field mt-1.5"
                    autoComplete="off"
                    disabled={createBusy || !cfHandleLinked}
                  />
                </div>
              </>
            )}

            {!cfHandleLinked && (
              <p className="text-[11px] leading-relaxed text-muted">
                Link a Codeforces handle first.{" "}
                <Link href="/profile" className="text-signal underline-offset-2 hover:underline">
                  Go to Profile
                </Link>
              </p>
            )}

            <button
              type="submit"
              disabled={createBusy || !cfHandleLinked || contests.length === 0}
              className="btn btn-signal w-full sm:w-auto"
            >
              {createBusy ? "Creating…" : "Create watch room"}
              {!createBusy && <Plus className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>

          {createError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {createError}
              {createHandleRequired && (
                <>
                  {" "}
                  <Link href="/profile" className="font-semibold text-signal underline-offset-2 hover:underline">
                    Link handle in Profile
                  </Link>
                </>
              )}
            </p>
          )}
        </section>

        <section
          className="panel min-w-0 p-5 sm:p-6"
          aria-labelledby="join-watch-room-heading"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2">
              <UserPlus className="h-4 w-4 text-signal" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="eyebrow">Have an invite?</p>
              <h2
                id="join-watch-room-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Join a watch room
              </h2>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Paste the room code or the full invite link a friend sent you.
            You&apos;ll land in the live standings right after joining.
          </p>

          <form
            onSubmit={joinRoom}
            className="mt-4 space-y-3"
            aria-busy={joinBusy}
          >
            <div>
              <label htmlFor="watch-join-code" className="eyebrow">
                Room code or invite link
              </label>
              <input
                id="watch-join-code"
                name="code"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                placeholder="e.g. ABCDEFGH2 or invite link"
                className="field mono mt-1.5 text-[12px]"
                autoComplete="off"
                spellCheck={false}
                disabled={joinBusy || !cfHandleLinked}
              />
            </div>
            {!cfHandleLinked && (
              <p className="text-[11px] leading-relaxed text-muted">
                Link a Codeforces handle first.{" "}
                <Link href="/profile" className="text-signal underline-offset-2 hover:underline">
                  Go to Profile
                </Link>
              </p>
            )}
            <button
              type="submit"
              disabled={joinBusy || !cfHandleLinked}
              className="btn btn-outline w-full sm:w-auto"
            >
              {joinBusy ? "Joining…" : "Join watch room"}
              {!joinBusy && <UserPlus className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>

          {joinError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {joinError}
              {joinHandleRequired && (
                <>
                  {" "}
                  <Link href="/profile" className="font-semibold text-signal underline-offset-2 hover:underline">
                    Link handle in Profile
                  </Link>
                </>
              )}
            </p>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">How watch rooms stay friendly</h3>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <span className="mono text-[10px] leading-5 text-signal">01</span>
                <span>
                  Opt-in by invite only. Rooms hold up to{" "}
                  {MAX_WATCH_ROOM_MEMBERS} linked Codeforces handles.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mono text-[10px] leading-5 text-signal">02</span>
                <span>
                  Standings come from public Codeforces data. Emails are never
                  shown to anyone in the room.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mono text-[10px] leading-5 text-signal">03</span>
                <span>
                  Rooms close automatically 24 hours after the contest ends, or
                  anytime from the owner&apos;s room card.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <section className="mt-8" aria-labelledby="your-watch-rooms-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="eyebrow">Your rooms</p>
            <h2
              id="your-watch-rooms-heading"
              className="display mt-2 text-2xl font-semibold tracking-tight"
            >
              Your watch rooms
            </h2>
          </div>
          {!loading && !loadError && (
            <span className="mono text-[11px] text-muted">
              {rooms.length} room{rooms.length === 1 ? "" : "s"}
              {liveCount > 0 ? ` · ${liveCount} live` : ""}
            </span>
          )}
        </div>

        {actionError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
          >
            {actionError}
          </p>
        )}
        {actionMessage && (
          <p
            role="status"
            className="mt-4 rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs leading-relaxed text-ink"
          >
            {actionMessage}
          </p>
        )}

        {loading ? (
          <div>
            <p className="sr-only" role="status" aria-live="polite">
              Loading your watch rooms…
            </p>
            <div
              className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
              aria-hidden="true"
            >
              {[0, 1, 2].map((item) => (
                <div key={item} className="panel space-y-3 p-5">
                  <div className="h-5 w-20 animate-pulse rounded bg-panel-2" />
                  <div className="h-6 w-2/3 animate-pulse rounded bg-panel-2" />
                  <div className="h-4 w-full animate-pulse rounded bg-panel-2" />
                  <div className="h-9 w-full animate-pulse rounded bg-panel-2" />
                  <div className="h-8 w-28 animate-pulse rounded bg-panel-2" />
                </div>
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="panel mt-4 flex flex-col items-start gap-3 p-6" role="alert">
            <span className="flex items-center gap-2 text-sm font-medium text-ink">
              <AlertCircle className="h-4 w-4 text-hot" aria-hidden="true" />
              Could not load your watch rooms
            </span>
            <p className="text-xs leading-relaxed text-muted">{loadError}</p>
            <button
              type="button"
              onClick={retryLoadRooms}
              className="btn btn-outline btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : rooms.length === 0 ? (
          <div className="panel mt-4 flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
              <Users className="h-5 w-5 text-muted" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium">No watch rooms yet.</p>
            <p className="max-w-md text-xs leading-relaxed text-muted">
              Create a room for an upcoming Codeforces round above, or paste an
              invite link from a friend to join theirs. Rooms are free and
              private to invited members.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rooms.map((room) => {
              const status =
                room.status ??
                getWatchRoomStatus(room.contestStart, room.contestEnd, nowMs);
              const path = watchRoomInvitePath(room.code);
              const inviteUrl = origin ? `${origin}${path}` : path;
              const copied = copiedCode === room.code;
              const copyFailed = copyErrorCode === room.code;
              const isOwner = room.role === "owner";
              const confirming = confirmCloseCode === room.code;
              const closing = closingCode === room.code;

              return (
                <article
                  key={room.id}
                  className="panel panel-hover flex min-w-0 flex-col p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status={status} />
                    <RoomRoleChip role={room.role} />
                  </div>

                  <h3 className="display mt-3 break-words text-xl font-semibold tracking-tight">
                    <Link
                      href={`/watch/${room.code}`}
                      className="transition-colors hover:text-signal"
                    >
                      {room.title}
                    </Link>
                  </h3>
                  <p className="mt-1.5 break-words text-xs font-medium text-ink">
                    {room.contestName}
                  </p>
                  <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                    <CalendarDays
                      className="mt-0.5 h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{formatWatchDate(room.contestStart, timeZone)}</span>
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="chip">
                      <Users className="h-3 w-3" aria-hidden="true" />
                      {room.memberCount}/{MAX_WATCH_ROOM_MEMBERS} members
                    </span>
                    <span className="chip mono">{room.code}</span>
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor={`watch-invite-link-${room.id}`}
                      className="eyebrow flex items-center gap-1.5"
                    >
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      Invite link
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id={`watch-invite-link-${room.id}`}
                        readOnly
                        value={inviteUrl}
                        onFocus={(event) => event.currentTarget.select()}
                        className="field mono h-9 min-w-0 flex-1 text-[10px]"
                        aria-label={`Invite link for ${room.title}`}
                      />
                      <button
                        type="button"
                        onClick={() => void copyInvite(room)}
                        className="btn btn-outline btn-sm h-9 shrink-0"
                        aria-label={
                          copied
                            ? `Invite link for ${room.title} copied`
                            : `Copy invite link for ${room.title}`
                        }
                      >
                        {copied ? (
                          <Check
                            className="h-3.5 w-3.5 text-signal"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{copied ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <p
                      role="status"
                      aria-live="polite"
                      className={`mt-1.5 min-h-[1rem] text-[10px] ${
                        copyFailed ? "text-hot" : "text-muted"
                      }`}
                    >
                      {copied
                        ? "Invite link copied to clipboard."
                        : copyFailed
                          ? "Could not copy automatically. Select the link and copy it manually."
                          : ""}
                    </p>
                  </div>

                  {confirming && (
                    <div
                      role="alertdialog"
                      aria-labelledby={`close-room-title-${room.id}`}
                      aria-describedby={`close-room-desc-${room.id}`}
                      className="mt-3 rounded-xl border border-hot/40 bg-hot/10 p-3.5"
                    >
                      <p
                        id={`close-room-title-${room.id}`}
                        className="text-sm font-semibold text-ink"
                      >
                        Close this watch room?
                      </p>
                      <p
                        id={`close-room-desc-${room.id}`}
                        className="mt-1 text-xs leading-relaxed text-muted"
                      >
                        The invite link stops working immediately and all
                        members lose access. This cannot be undone.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void closeRoom(room)}
                          disabled={closing}
                          className="btn btn-signal btn-sm"
                        >
                          {closing ? "Closing…" : "Close room"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCloseCode(null)}
                          disabled={closing}
                          className="btn btn-outline btn-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <Link
                      href={`/watch/${room.code}`}
                      className="btn btn-signal btn-sm"
                    >
                      Open room
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    {isOwner && !confirming && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError("");
                          setActionMessage("");
                          setConfirmCloseCode(room.code);
                        }}
                        className="btn btn-ghost btn-sm text-hot"
                        aria-label={`Close watch room ${room.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Close room
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
