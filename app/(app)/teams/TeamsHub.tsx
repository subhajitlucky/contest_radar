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
  ArrowUpRight,
  Check,
  Copy,
  Link2,
  Plus,
  RefreshCw,
  UserPlus,
  Users,
} from "lucide-react";
import {
  TEAM_DESCRIPTION_MAX_LENGTH,
  TEAM_NAME_MAX_LENGTH,
  teamJoinPath,
  type TeamRole,
} from "@/lib/teams";
import {
  RoleChip,
  copyToClipboard,
  formatTeamDate,
  useBrowserOrigin,
} from "./shared";

interface TeamSummary {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
  role: TeamRole;
  memberCount: number;
  createdAt: string;
}

interface TeamsPayload {
  ok?: boolean;
  error?: string;
  teams?: TeamSummary[];
}

function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const match = /\/teams\/join\/([A-Za-z0-9_-]{8,32})\/?$/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export default function TeamsHub() {
  const router = useRouter();
  const origin = useBrowserOrigin();

  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createMessage, setCreateMessage] = useState("");

  const [joinCode, setJoinCode] = useState("");
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState("");

  const [copiedTeamId, setCopiedTeamId] = useState<string | null>(null);
  const [copyErrorTeamId, setCopyErrorTeamId] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
    try {
      const response = await fetch("/api/teams", { cache: "no-store" });
      let payload: TeamsPayload = {};
      try {
        payload = (await response.json()) as TeamsPayload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok) {
        setLoadError(payload.error || "Could not load your teams.");
        setLoading(false);
        return;
      }
      setTeams(Array.isArray(payload.teams) ? payload.teams : []);
      setLoadError("");
      setLoading(false);
    } catch {
      setLoadError("Network error. Check your connection and try again.");
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  const retryLoad = () => {
    setLoading(true);
    setLoadError("");
    void loadTeams();
  };

  const createTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError("");
    setCreateMessage("");

    const trimmedName = createName.trim();
    const trimmedDescription = createDescription.trim();
    if (!trimmedName) {
      setCreateError("Team name is required.");
      return;
    }
    if (trimmedName.length > TEAM_NAME_MAX_LENGTH) {
      setCreateError(
        `Team name must be ${TEAM_NAME_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }
    if (trimmedDescription.length > TEAM_DESCRIPTION_MAX_LENGTH) {
      setCreateError(
        `Description must be ${TEAM_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }

    setCreateBusy(true);
    try {
      const response = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          description: trimmedDescription,
        }),
      });
      let payload: { ok?: boolean; error?: string; team?: TeamSummary } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok || !payload.team) {
        setCreateError(payload.error || "Could not create team.");
        return;
      }

      const created = payload.team;
      setTeams((previous) => [
        created,
        ...previous.filter((team) => team.id !== created.id),
      ]);
      setCreateName("");
      setCreateDescription("");
      setCreateMessage(
        `Team "${created.name}" created. Share the invite link below to bring teammates in.`,
      );
    } catch {
      setCreateError("Network error. Try again.");
    } finally {
      setCreateBusy(false);
    }
  };

  const joinTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setJoinError("");

    const code = extractInviteCode(joinCode);
    if (!code) {
      setJoinError("Enter an invite code or invite link.");
      return;
    }

    setJoinBusy(true);
    try {
      const response = await fetch("/api/teams/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: code }),
      });
      let payload: {
        ok?: boolean;
        error?: string;
        team?: { id?: string };
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok || !payload.team?.id) {
        setJoinError(payload.error || "Invalid invite code.");
        return;
      }
      router.push(`/teams/${payload.team.id}`);
      router.refresh();
    } catch {
      setJoinError("Network error. Try again.");
    } finally {
      setJoinBusy(false);
    }
  };

  const copyInvite = async (team: TeamSummary) => {
    const path = teamJoinPath(team.inviteCode);
    const absolute = `${window.location.origin}${path}`;
    try {
      await copyToClipboard(absolute);
      setCopiedTeamId(team.id);
      setCopyErrorTeamId(null);
    } catch {
      setCopiedTeamId(null);
      setCopyErrorTeamId(team.id);
    }
  };

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5 sm:p-6" aria-labelledby="create-team-heading">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2">
              <Plus className="h-4 w-4 text-signal" aria-hidden="true" />
            </span>
            <div>
              <p className="eyebrow">New space</p>
              <h2
                id="create-team-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Create a team
              </h2>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Free for every signed-in account. You&apos;ll be the owner and can
            bring teammates in with one invite link.
          </p>

          <form
            onSubmit={createTeam}
            className="mt-4 space-y-3"
            aria-busy={createBusy}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="team-name" className="eyebrow">
                  Team name
                </label>
                <span className="mono text-[10px] text-muted">
                  {createName.trim().length}/{TEAM_NAME_MAX_LENGTH}
                </span>
              </div>
              <input
                id="team-name"
                name="name"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                maxLength={TEAM_NAME_MAX_LENGTH}
                required
                placeholder="e.g. CSE Batch of 2027"
                className="field mt-1.5"
                autoComplete="organization"
                disabled={createBusy}
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="team-description" className="eyebrow">
                  Description{" "}
                  <span className="normal-case tracking-normal">
                    (optional)
                  </span>
                </label>
                <span className="mono text-[10px] text-muted">
                  {createDescription.length}/{TEAM_DESCRIPTION_MAX_LENGTH}
                </span>
              </div>
              <textarea
                id="team-description"
                name="description"
                value={createDescription}
                onChange={(event) => setCreateDescription(event.target.value)}
                maxLength={TEAM_DESCRIPTION_MAX_LENGTH}
                rows={3}
                placeholder="What is this team working toward?"
                className="field mt-1.5 resize-y"
                disabled={createBusy}
              />
            </div>
            <button
              type="submit"
              disabled={createBusy}
              className="btn btn-signal w-full sm:w-auto"
            >
              {createBusy ? "Creating…" : "Create team"}
              {!createBusy && (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>

          {createError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {createError}
            </p>
          )}
          {createMessage && (
            <p
              role="status"
              className="mt-3 rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {createMessage}
            </p>
          )}
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="join-team-heading">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2">
              <UserPlus className="h-4 w-4 text-signal" aria-hidden="true" />
            </span>
            <div>
              <p className="eyebrow">Have an invite?</p>
              <h2
                id="join-team-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Join a team
              </h2>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Already invited? Paste the code from your invite link, or the whole
            link. You&apos;ll land in the team dashboard right after joining.
          </p>

          <form
            onSubmit={joinTeam}
            className="mt-4 space-y-3"
            aria-busy={joinBusy}
          >
            <div>
              <label htmlFor="join-invite-code" className="eyebrow">
                Invite code or link
              </label>
              <input
                id="join-invite-code"
                name="inviteCode"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                placeholder="Paste invite code or link"
                className="field mono mt-1.5 text-[12px]"
                autoComplete="off"
                spellCheck={false}
                disabled={joinBusy}
              />
            </div>
            <button
              type="submit"
              disabled={joinBusy}
              className="btn btn-outline w-full sm:w-auto"
            >
              {joinBusy ? "Joining…" : "Join team"}
              {!joinBusy && (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>

          {joinError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-ink"
            >
              {joinError}
            </p>
          )}

          <p className="mt-4 border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
            Teammates can see linked Codeforces handles, ratings, contest
            counts, and streaks. Emails are never shown to other members.
          </p>
        </section>
      </div>

      <section className="mt-8" aria-labelledby="your-teams-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="eyebrow">Your spaces</p>
            <h2
              id="your-teams-heading"
              className="display mt-2 text-2xl font-semibold tracking-tight"
            >
              Your teams
            </h2>
          </div>
          {!loading && !loadError && (
            <span className="mono text-[11px] text-muted">
              {teams.length} team{teams.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {loading ? (
          <div>
            <p className="sr-only" role="status" aria-live="polite">
              Loading your teams…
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
              Could not load your teams
            </span>
            <p className="text-xs leading-relaxed text-muted">{loadError}</p>
            <button
              type="button"
              onClick={retryLoad}
              className="btn btn-outline btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : teams.length === 0 ? (
          <div className="panel mt-4 flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
              <Users className="h-5 w-5 text-muted" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium">No teams yet.</p>
            <p className="max-w-md text-xs leading-relaxed text-muted">
              Create a team for your club or batch above, or paste an invite
              link from a teammate to join theirs. Teams are free for every
              signed-in account.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teams.map((team) => {
              const path = teamJoinPath(team.inviteCode);
              const inviteUrl = origin ? `${origin}${path}` : path;
              const copied = copiedTeamId === team.id;
              const copyFailed = copyErrorTeamId === team.id;

              return (
                <article
                  key={team.id}
                  className="panel panel-hover flex min-w-0 flex-col p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <RoleChip role={team.role} />
                    <span className="chip">
                      <Users className="h-3 w-3" aria-hidden="true" />
                      {team.memberCount} member
                      {team.memberCount === 1 ? "" : "s"}
                    </span>
                  </div>

                  <h3 className="display mt-3 break-words text-xl font-semibold tracking-tight">
                    <Link
                      href={`/teams/${team.id}`}
                      className="transition-colors hover:text-signal"
                    >
                      {team.name}
                    </Link>
                  </h3>
                  <p className="mt-2 line-clamp-2 min-h-[2.5rem] break-words text-xs leading-relaxed text-muted">
                    {team.description || "No description yet."}
                  </p>

                  <div className="mt-4">
                    <label
                      htmlFor={`invite-link-${team.id}`}
                      className="eyebrow flex items-center gap-1.5"
                    >
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      Invite link
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id={`invite-link-${team.id}`}
                        readOnly
                        value={inviteUrl}
                        onFocus={(event) => event.currentTarget.select()}
                        className="field mono h-9 min-w-0 flex-1 text-[10px]"
                        aria-label={`Invite link for ${team.name}`}
                      />
                      <button
                        type="button"
                        onClick={() => void copyInvite(team)}
                        className="btn btn-outline btn-sm h-9 shrink-0"
                        aria-label={
                          copied
                            ? `Invite link for ${team.name} copied`
                            : `Copy invite link for ${team.name}`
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

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">
                      Since {formatTeamDate(team.createdAt)}
                    </span>
                    <Link
                      href={`/teams/${team.id}`}
                      className="btn btn-signal btn-sm"
                    >
                      Open dashboard
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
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
