"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  Link2,
  LogOut,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { formatDate, formatTime } from "@/lib/contestService";
import {
  TEAM_DESCRIPTION_MAX_LENGTH,
  TEAM_NAME_MAX_LENGTH,
  teamJoinPath,
  type TeamRole,
} from "@/lib/teams";
import { timeZoneLabel } from "@/lib/timezone";
import {
  RoleChip,
  copyToClipboard,
  formatTeamDate,
  useBrowserOrigin,
} from "../shared";
import TeamAvailability from "./TeamAvailability";
import TeamAgentRoom from "./TeamAgentRoom";

interface TeamInfo {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
  role: TeamRole;
  memberCount: number;
  createdAt: string;
  joinedAt: string;
}

interface ViewerInfo {
  role: TeamRole;
  canManage: boolean;
  isOwner: boolean;
}

interface MemberRow {
  rank: number;
  displayName: string;
  cfHandle: string | null;
  cfRating: number | null;
  contests: number;
  streak: number;
  role: TeamRole;
  joinedAt: string;
  isSelf: boolean;
}

interface LeaderboardRow {
  rank: number;
  displayName: string;
  cfHandle: string | null;
  cfRating: number | null;
  contests: number;
  streak: number;
}

interface UpcomingContest {
  id: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  url: string;
}

interface TeamData {
  team: TeamInfo;
  viewer: ViewerInfo;
  members: MemberRow[];
  leaderboard: LeaderboardRow[];
  upcomingContestCount: number;
  upcomingContests: UpcomingContest[];
}

interface TeamFetchPayload {
  ok?: boolean;
  error?: string;
  team?: TeamInfo;
  viewer?: ViewerInfo;
  members?: MemberRow[];
  leaderboard?: LeaderboardRow[];
  upcomingContestCount?: number;
  upcomingContests?: UpcomingContest[];
}

type ConfirmAction = "regenerate" | "leave" | "delete";
type BusyAction = "save" | "regenerate" | "leave" | "delete";

function ConfirmPanel({
  title,
  description,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-labelledby="team-confirm-title"
      aria-describedby="team-confirm-description"
      className="mt-4 rounded-xl border border-hot/40 bg-hot/10 p-4"
    >
      <p id="team-confirm-title" className="text-sm font-semibold text-ink">
        {title}
      </p>
      <p
        id="team-confirm-description"
        className="mt-1 text-xs leading-relaxed text-muted"
      >
        {description}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="btn btn-signal btn-sm"
        >
          {busy ? busyLabel : confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="btn btn-outline btn-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function StatItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="px-5 py-4">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
        {value}
      </dd>
    </div>
  );
}

export default function TeamDashboard({
  teamId,
  timeZone,
}: {
  teamId: string;
  timeZone: string;
}) {
  const router = useRouter();
  const origin = useBrowserOrigin();

  const [phase, setPhase] = useState<
    "loading" | "ready" | "not-found" | "error"
  >("loading");
  const [data, setData] = useState<TeamData | null>(null);
  const [loadError, setLoadError] = useState("");

  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/teams/${encodeURIComponent(teamId)}`,
        { cache: "no-store" },
      );
      let payload: TeamFetchPayload = {};
      try {
        payload = (await response.json()) as TeamFetchPayload;
      } catch {
        payload = {};
      }

      if (response.status === 404) {
        setPhase("not-found");
        return;
      }
      if (
        !response.ok ||
        !payload.ok ||
        !payload.team ||
        !payload.viewer ||
        !Array.isArray(payload.members)
      ) {
        setLoadError(payload.error || "Could not load this team.");
        setPhase("error");
        return;
      }

      setData({
        team: payload.team,
        viewer: payload.viewer,
        members: payload.members,
        leaderboard: Array.isArray(payload.leaderboard)
          ? payload.leaderboard
          : [],
        upcomingContestCount:
          typeof payload.upcomingContestCount === "number"
            ? payload.upcomingContestCount
            : 0,
        upcomingContests: Array.isArray(payload.upcomingContests)
          ? payload.upcomingContests
          : [],
      });
      setPhase("ready");
    } catch {
      setLoadError("Network error. Check your connection and try again.");
      setPhase("error");
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const retryLoad = () => {
    setPhase("loading");
    setLoadError("");
    void load();
  };

  const resetFeedback = () => {
    setActionError("");
    setActionMessage("");
    setCopied(false);
    setCopyError(false);
  };

  const openConfirm = (action: ConfirmAction) => {
    resetFeedback();
    setConfirmAction(action);
    if (action !== "regenerate") setEditing(false);
  };

  const startEditing = () => {
    if (!data) return;
    resetFeedback();
    setConfirmAction(null);
    setEditName(data.team.name);
    setEditDescription(data.team.description ?? "");
    setEditing(true);
  };

  const copyInvite = async () => {
    if (!data) return;
    const absolute = `${window.location.origin}${teamJoinPath(data.team.inviteCode)}`;
    try {
      await copyToClipboard(absolute);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  const regenerateInvite = async () => {
    setBusy("regenerate");
    setActionError("");
    setActionMessage("");
    setConfirmAction(null);
    try {
      const response = await fetch(
        `/api/teams/${encodeURIComponent(teamId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "regenerate" }),
        },
      );
      let payload: { ok?: boolean; error?: string; inviteCode?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (
        !response.ok ||
        !payload.ok ||
        typeof payload.inviteCode !== "string"
      ) {
        throw new Error(
          payload.error || "Could not regenerate the invite link.",
        );
      }
      const nextCode = payload.inviteCode;
      setData((previous) =>
        previous
          ? {
              ...previous,
              team: { ...previous.team, inviteCode: nextCode },
            }
          : previous,
      );
      setCopied(false);
      setCopyError(false);
      setActionMessage(
        "Invite link regenerated. The previous link no longer works.",
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not regenerate the invite link.",
      );
    } finally {
      setBusy(null);
    }
  };

  const saveEdits = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = editName.trim();
    const trimmedDescription = editDescription.trim();

    setActionError("");
    setActionMessage("");
    if (!trimmedName) {
      setActionError("Team name is required.");
      return;
    }
    if (trimmedName.length > TEAM_NAME_MAX_LENGTH) {
      setActionError(
        `Team name must be ${TEAM_NAME_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }
    if (trimmedDescription.length > TEAM_DESCRIPTION_MAX_LENGTH) {
      setActionError(
        `Description must be ${TEAM_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }

    setBusy("save");
    try {
      const response = await fetch(
        `/api/teams/${encodeURIComponent(teamId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            description: trimmedDescription,
          }),
        },
      );
      let payload: {
        ok?: boolean;
        error?: string;
        team?: { name?: string; description?: string | null };
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (
        !response.ok ||
        !payload.ok ||
        !payload.team ||
        typeof payload.team.name !== "string"
      ) {
        throw new Error(payload.error || "Could not update team details.");
      }
      const nextName = payload.team.name;
      const nextDescription = payload.team.description ?? null;
      setData((previous) =>
        previous
          ? {
              ...previous,
              team: {
                ...previous.team,
                name: nextName,
                description: nextDescription,
              },
            }
          : previous,
      );
      setEditing(false);
      setActionMessage("Team details updated.");
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not update team details.",
      );
    } finally {
      setBusy(null);
    }
  };

  const removeFromTeam = async (action: "leave" | "delete") => {
    setBusy(action);
    setActionError("");
    setActionMessage("");
    setConfirmAction(null);
    try {
      const endpoint =
        action === "leave"
          ? `/api/teams/${encodeURIComponent(teamId)}?action=leave`
          : `/api/teams/${encodeURIComponent(teamId)}`;
      const response = await fetch(endpoint, { method: "DELETE" });
      let payload: { ok?: boolean; error?: string } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        throw new Error(
          payload.error ||
            (action === "leave"
              ? "Could not leave the team."
              : "Could not delete the team."),
        );
      }
      router.push("/teams");
      router.refresh();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : action === "leave"
            ? "Could not leave the team."
            : "Could not delete the team.",
      );
    } finally {
      setBusy(null);
    }
  };

  const handleConfirm = () => {
    if (confirmAction === "regenerate") void regenerateInvite();
    else if (confirmAction === "leave") void removeFromTeam("leave");
    else if (confirmAction === "delete") void removeFromTeam("delete");
  };

  if (phase === "loading") {
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="panel p-8" role="status" aria-live="polite">
          <p className="eyebrow">Team dashboard</p>
          <p className="mt-3 text-sm text-muted">Loading team…</p>
          <div className="mt-5 space-y-3" aria-hidden="true">
            <div className="h-9 w-2/3 max-w-sm animate-pulse rounded-md bg-panel-2" />
            <div className="h-4 w-1/2 max-w-md animate-pulse rounded-md bg-panel-2" />
            <div className="h-24 w-full animate-pulse rounded-xl bg-panel-2" />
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
            <Users className="h-5 w-5 text-muted" aria-hidden="true" />
          </span>
          <h1 className="display text-2xl font-semibold tracking-tight">
            Team not found
          </h1>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            This team doesn&apos;t exist, or your account isn&apos;t a member
            yet. Ask for an invite link, or create your own team from the Teams
            hub.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Link href="/teams" className="btn btn-signal btn-sm">
              Back to teams
            </Link>
            <Link href="/contests" className="btn btn-outline btn-sm">
              Browse contests
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "error" || !data) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="panel mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
            <AlertCircle className="h-5 w-5 text-hot" aria-hidden="true" />
          </span>
          <h1 className="display text-2xl font-semibold tracking-tight">
            Could not load team
          </h1>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            {loadError || "Something went wrong while loading this team."}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={retryLoad}
              className="btn btn-signal btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
            <Link href="/teams" className="btn btn-outline btn-sm">
              Back to teams
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { team, viewer, members, upcomingContestCount, upcomingContests } =
    data;
  const invitePath = teamJoinPath(team.inviteCode);
  const inviteUrl = origin ? `${origin}${invitePath}` : invitePath;
  const calendarPath = `/api/teams/${encodeURIComponent(team.id)}/calendar.ics?code=${encodeURIComponent(team.inviteCode)}`;
  const ratedCount = members.filter(
    (member) => member.cfHandle !== null && member.cfRating !== null,
  ).length;
  const anyBusy = busy !== null;

  return (
    <div className="space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/teams"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All teams
        </Link>
        <Link
          href="/contests"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-ink"
        >
          Browse schedule
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
        >
          {actionError}
        </p>
      )}
      {actionMessage && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs leading-relaxed text-ink"
        >
          {actionMessage}
        </p>
      )}

      <section className="panel overflow-hidden" aria-labelledby="team-heading">
        <div className="border-b border-line px-5 py-6 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="eyebrow">Team dashboard</p>
                <RoleChip role={team.role} />
              </div>
              <h1
                id="team-heading"
                className="display mt-3 break-words text-3xl font-semibold tracking-tight sm:text-4xl"
              >
                {team.name}
              </h1>
              <p className="mt-3 max-w-2xl whitespace-pre-line break-words text-sm leading-relaxed text-muted">
                {team.description || "No description yet."}
              </p>
              <p className="mono mt-3 text-[10px] uppercase tracking-wider text-muted">
                Created {formatTeamDate(team.createdAt)} · {team.memberCount}{" "}
                member{team.memberCount === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {viewer.canManage && !editing && (
                <button
                  type="button"
                  onClick={startEditing}
                  disabled={anyBusy}
                  className="btn btn-outline btn-sm"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit details
                </button>
              )}
              {!viewer.isOwner && (
                <button
                  type="button"
                  onClick={() => openConfirm("leave")}
                  disabled={anyBusy}
                  className="btn btn-outline btn-sm"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Leave team
                </button>
              )}
              {viewer.isOwner && (
                <button
                  type="button"
                  onClick={() => openConfirm("delete")}
                  disabled={anyBusy}
                  className="btn btn-outline btn-sm text-hot transition-colors hover:border-hot/50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete team
                </button>
              )}
            </div>
          </div>

          {editing && (
            <form
              onSubmit={saveEdits}
              className="mt-5 rounded-xl border border-line bg-panel-2 p-4"
              aria-busy={busy === "save"}
              aria-labelledby="edit-team-heading"
            >
              <p id="edit-team-heading" className="eyebrow">
                Edit team details
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="edit-team-name" className="eyebrow">
                      Team name
                    </label>
                    <span className="mono text-[10px] text-muted">
                      {editName.trim().length}/{TEAM_NAME_MAX_LENGTH}
                    </span>
                  </div>
                  <input
                    id="edit-team-name"
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    maxLength={TEAM_NAME_MAX_LENGTH}
                    required
                    className="field mt-1.5"
                    disabled={busy === "save"}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="edit-team-description" className="eyebrow">
                      Description
                    </label>
                    <span className="mono text-[10px] text-muted">
                      {editDescription.length}/
                      {TEAM_DESCRIPTION_MAX_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="edit-team-description"
                    value={editDescription}
                    onChange={(event) =>
                      setEditDescription(event.target.value)
                    }
                    maxLength={TEAM_DESCRIPTION_MAX_LENGTH}
                    rows={2}
                    className="field mt-1.5 resize-y"
                    placeholder="Optional description"
                    disabled={busy === "save"}
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy === "save"}
                  className="btn btn-signal btn-sm"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {busy === "save" ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setActionError("");
                  }}
                  disabled={busy === "save"}
                  className="btn btn-outline btn-sm"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </form>
          )}

          {(confirmAction === "leave" || confirmAction === "delete") && (
            <ConfirmPanel
              title={
                confirmAction === "delete"
                  ? "Delete this team?"
                  : "Leave this team?"
              }
              description={
                confirmAction === "delete"
                  ? "This permanently deletes the team, its invite link, and its member list. Members lose access immediately. This cannot be undone."
                  : "You'll be removed from the team leaderboard. You'll need a current invite link to rejoin."
              }
              confirmLabel={
                confirmAction === "delete" ? "Delete team" : "Leave team"
              }
              busyLabel={
                confirmAction === "delete" ? "Deleting…" : "Leaving…"
              }
              busy={anyBusy}
              onConfirm={handleConfirm}
              onCancel={() => setConfirmAction(null)}
            />
          )}
        </div>

        <dl className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <StatItem label="Members" value={team.memberCount} />
          <StatItem label="Rated members" value={ratedCount} />
          <StatItem label="Upcoming contests" value={upcomingContestCount} />
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section
          className="panel min-w-0 p-5 sm:p-6"
          aria-labelledby="team-invite-heading"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <Link2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Invite
              </p>
              <h2
                id="team-invite-heading"
                className="mt-2 text-lg font-semibold tracking-tight"
              >
                Bring your teammates in
              </h2>
            </div>
            {viewer.canManage && (
              <button
                type="button"
                onClick={() => openConfirm("regenerate")}
                disabled={anyBusy}
                className="btn btn-outline btn-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Regenerate link
              </button>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Share this invite link. Teammates sign in with a magic link, then
            land straight in this team. Anyone with the link can join, so only
            share it with people you trust.
          </p>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="team-invite-url" className="sr-only">
              Invite link
            </label>
            <input
              id="team-invite-url"
              readOnly
              value={inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="field mono h-10 min-w-0 flex-1 text-[11px]"
            />
            <button
              type="button"
              onClick={() => void copyInvite()}
              className="btn btn-signal h-10 shrink-0"
              aria-label={copied ? "Invite link copied" : "Copy invite link"}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span className="eyebrow">Invite code</span>
            <code className="mono rounded-md border border-line bg-panel-2 px-2 py-1 text-[11px] text-ink">
              {team.inviteCode}
            </code>
          </div>

          <p
            role="status"
            aria-live="polite"
            className={`mt-2 min-h-[1rem] text-xs ${
              copyError ? "text-hot" : "text-signal"
            }`}
          >
            {copied
              ? "Invite link copied to clipboard."
              : copyError
                ? "Could not copy automatically. Select the link and copy it manually."
                : ""}
          </p>

          {confirmAction === "regenerate" && (
            <ConfirmPanel
              title="Regenerate invite link?"
              description="The current invite link and calendar feed URL stop working immediately. Share the new link with teammates."
              confirmLabel="Regenerate link"
              busyLabel="Regenerating…"
              busy={anyBusy}
              onConfirm={handleConfirm}
              onCancel={() => setConfirmAction(null)}
            />
          )}
        </section>

        <section
          className="panel min-w-0 p-5 sm:p-6"
          aria-labelledby="team-upcoming-heading"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <CalendarDays
                  className="h-3.5 w-3.5 text-signal"
                  aria-hidden="true"
                />
                Upcoming
              </p>
              <h2
                id="team-upcoming-heading"
                className="mt-2 text-lg font-semibold tracking-tight"
              >
                Next rounds
              </h2>
            </div>
            <Link href="/contests" className="btn btn-ghost btn-sm">
              All contests
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {upcomingContestCount} upcoming contest
            {upcomingContestCount === 1 ? "" : "s"} across all platforms.
          </p>

          {upcomingContests.length > 0 ? (
            <ul className="mt-3 divide-y divide-line">
              {upcomingContests.map((contest) => (
                <li key={`${contest.platformKey}:${contest.id}`}>
                  <Link
                    href={`/contests?highlight=${contest.platformKey}:${encodeURIComponent(contest.id)}`}
                    data-platform={contest.platformKey}
                    className="group flex items-center gap-3 py-3"
                  >
                    <span className="platform-dot" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium transition-colors group-hover:text-signal">
                        {contest.name}
                      </span>
                      <span className="mono mt-0.5 block text-[10px] uppercase tracking-wider text-muted">
                        {contest.platform} ·{" "}
                        {formatDate(contest.startTime, timeZone)} ·{" "}
                        {formatTime(contest.startTime, timeZone)}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-lg border border-line bg-panel-2 px-3 py-3 text-xs text-muted">
              No contests scheduled right now. Check the full schedule for
              updates.
            </p>
          )}

          <div className="mt-4 border-t border-line pt-4">
            <a href={calendarPath} className="btn btn-outline btn-sm">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Team .ics feed
            </a>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              Subscribe from Google Calendar, Outlook, or Apple Calendar. Times
              shown in {timeZoneLabel(timeZone)}. The feed URL uses the current
              invite code.
            </p>
          </div>
        </section>
      </div>

      <TeamAvailability teamId={team.id} timeZone={timeZone} />

      <TeamAgentRoom teamId={team.id} />

      <section
        className="panel overflow-hidden"
        aria-labelledby="team-leaderboard-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Team leaderboard
            </p>
            <h2
              id="team-leaderboard-heading"
              className="mt-2 text-lg font-semibold tracking-tight"
            >
              Members
            </h2>
          </div>
          <span className="chip">
            <Users className="h-3 w-3" aria-hidden="true" />
            {team.memberCount} member{team.memberCount === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
            <caption className="sr-only">
              Team members ranked by Codeforces rating. Unrated members appear
              last.
            </caption>
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-[0.14em] text-muted">
                <th
                  scope="col"
                  className="w-14 px-4 py-3 font-medium sm:px-6"
                >
                  #
                </th>
                <th scope="col" className="px-3 py-3 font-medium">
                  Member
                </th>
                <th scope="col" className="px-3 py-3 font-medium">
                  Role
                </th>
                <th scope="col" className="px-3 py-3 text-right font-medium">
                  Rating
                </th>
                <th scope="col" className="px-3 py-3 text-right font-medium">
                  Contests
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 pr-4 text-right font-medium sm:pr-6"
                >
                  Streak
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.map((member) => (
                <tr
                  key={`${member.rank}-${member.displayName}-${member.joinedAt}`}
                  className={member.isSelf ? "bg-panel-2/60" : undefined}
                >
                  <td className="mono px-4 py-3.5 text-[11px] text-muted sm:px-6">
                    {member.rank}
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {member.cfHandle ? (
                        <a
                          href={`https://codeforces.com/profile/${encodeURIComponent(member.cfHandle)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium transition-colors hover:text-signal"
                        >
                          {member.cfHandle}
                          <ArrowUpRight
                            className="h-3 w-3 opacity-60"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <span className="font-medium">
                          {member.displayName}
                        </span>
                      )}
                      {member.isSelf && (
                        <span className="chip px-1.5 py-0.5 text-[9px]">
                          You
                        </span>
                      )}
                    </div>
                    <p className="mono mt-1 text-[10px] text-muted">
                      Joined {formatTeamDate(member.joinedAt)}
                    </p>
                  </td>
                  <td className="px-3 py-3.5">
                    <RoleChip role={member.role} />
                  </td>
                  <td className="mono px-3 py-3.5 text-right text-[11px] tabular-nums">
                    {member.cfRating !== null ? (
                      member.cfRating
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="mono px-3 py-3.5 text-right text-[11px] tabular-nums text-muted">
                    {member.contests}
                  </td>
                  <td className="mono px-3 py-3.5 pr-4 text-right text-[11px] tabular-nums text-signal sm:pr-6">
                    {member.streak}w
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="border-t border-line px-5 py-3 text-[10px] leading-relaxed text-muted sm:px-6">
          Ranked by Codeforces rating; unrated members appear last. Emails are
          never shown to teammates, and members without a linked handle use a
          private alias. Contest counts and weekly streaks come from stored
          Codeforces history.
        </p>
      </section>
    </div>
  );
}
