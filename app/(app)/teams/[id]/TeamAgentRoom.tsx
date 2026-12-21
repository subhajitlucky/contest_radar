"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  CalendarDays,
  LoaderCircle,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";

type RoomNote = {
  id: string;
  kind: string;
  content: string;
  authorUserId: string | null;
  authorName: string | null;
  createdAt: string;
};

type RoomMember = {
  userId: string;
  displayName: string;
  cfHandle: string | null;
  cfRating: number | null;
  role: string;
  contests: number;
  streak: number;
  platforms: string[];
  isSelf: boolean;
};

type RoomData = {
  viewerRole?: string;
  viewerUserId: string;
  summary: {
    rosterCount: number;
    platformsCovered: string[];
    platformsMissing: string[];
    suggestedRoles: Array<{ member: string; role: string; reason: string }>;
    scrimSuggestions: Array<{
      id: string;
      name: string;
      platform: string;
      startTime: string;
      url: string;
    }>;
    commonDates: string[];
    coachingNotes: string[];
  };
  members: RoomMember[];
  commonDates: string[];
  notes: RoomNote[];
};

const NOTE_KINDS = ["note", "goal", "role", "strategy"] as const;

export default function TeamAgentRoom({ teamId }: { teamId: string }) {
  const [room, setRoom] = useState<RoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<string>("strategy");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyNote, setBusyNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(teamId)}/agent`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
      } & Partial<RoomData>;
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load the agent room.");
      setRoom({
        viewerRole: payload.viewerRole,
        viewerUserId: payload.viewerUserId ?? "",
        summary: payload.summary ?? {
          rosterCount: 0,
          platformsCovered: [],
          platformsMissing: [],
          suggestedRoles: [],
          scrimSuggestions: [],
          commonDates: [],
          coachingNotes: [],
        },
        members: payload.members ?? [],
        commonDates: payload.commonDates ?? [],
        notes: payload.notes ?? [],
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load the agent room.");
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(teamId)}/agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, content }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not save the note.");
      setContent("");
      setMessage("Room note saved.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the note.");
    } finally {
      setSaving(false);
    }
  };

  const deleteNote = async (noteId: string) => {
    setError("");
    setBusyNote(noteId);
    try {
      const response = await fetch(
        `/api/teams/${encodeURIComponent(teamId)}/agent?noteId=${encodeURIComponent(noteId)}`,
        { method: "DELETE" }
      );
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not delete the note.");
      await load();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete the note.");
    } finally {
      setBusyNote(null);
    }
  };

  if (loading) {
    return (
      <section className="panel flex items-center gap-3 p-5 text-sm text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
        Loading team agent room…
      </section>
    );
  }

  if (!room) {
    return (
      <section className="panel p-5 text-xs text-muted">
        {error || "Team agent room is unavailable."}
      </section>
    );
  }

  const canManage = room.viewerRole === "owner" || room.viewerRole === "admin";

  return (
    <section className="panel overflow-hidden" aria-labelledby="team-agent-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <Bot className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Team &amp; coach agent room
          </p>
          <h2 id="team-agent-heading" className="mt-2 text-lg font-semibold tracking-tight">
            Shared strategy &amp; coach summary
          </h2>
        </div>
        <span className="chip">{room.summary.rosterCount} in room</span>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {error && (
          <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
            {message}
          </p>
        )}

        <div className="rounded-xl border border-line bg-panel-2 p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Coach summary
          </p>
          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
            {room.summary.coachingNotes.map((line) => (
              <li key={line}>· {line}</li>
            ))}
          </ul>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Suggested roles
            </p>
            {room.summary.suggestedRoles.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                Add linked handles or ratings to unlock role suggestions.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {room.summary.suggestedRoles.map((role) => (
                  <li key={`${role.member}-${role.role}`} className="rounded-xl border border-line p-3">
                    <p className="text-xs font-semibold">
                      {role.member} · <span className="text-signal">{role.role}</span>
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{role.reason}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Platform coverage: {room.summary.platformsCovered.join(", ") || "none yet"}
              {room.summary.platformsMissing.length > 0
                ? ` · gaps: ${room.summary.platformsMissing.join(", ")}`
                : ""}
            </p>
          </div>

          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Team-common scrim candidates
            </p>
            {room.commonDates.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                No common free days yet. Each member can mark availability above to unlock shared scrim slots.
              </p>
            ) : room.summary.scrimSuggestions.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Common free days: {room.commonDates.join(", ")}. No upcoming contest falls on those dates yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {room.summary.scrimSuggestions.map((scrim) => (
                  <li key={`${scrim.platform}-${scrim.id}`} className="rounded-xl border border-line p-3">
                    <a
                      href={scrim.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold hover:text-signal"
                    >
                      {scrim.name}
                    </a>
                    <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                      {scrim.platform} · {new Date(scrim.startTime).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {room.commonDates.length > 0 && (
              <p className="mt-3 text-[11px] text-muted">Common free days: {room.commonDates.join(", ")}</p>
            )}
          </div>
        </div>

        <div className="border-t border-line pt-5">
          <p className="eyebrow">Room notes, goals &amp; strategy</p>
          <form onSubmit={addNote} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="w-full sm:w-36">
              <span className="eyebrow">Kind</span>
              <select className="field mt-1.5" value={kind} onChange={(event) => setKind(event.target.value)}>
                {NOTE_KINDS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 flex-1">
              <span className="eyebrow">Note</span>
              <input
                className="field mt-1.5"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Practice graph shortest paths before Sunday's scrim; anchor leads problem B"
                maxLength={500}
                required
              />
            </label>
            <button type="submit" className="btn btn-signal btn-sm shrink-0" disabled={saving}>
              {saving ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Add note
            </button>
          </form>

          {room.notes.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              No room notes yet. Add a shared goal, role assignment, or strategy reminder for the team.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {room.notes.map((note) => {
                const canDelete = canManage || note.authorUserId === room.viewerUserId;
                return (
                  <li key={note.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="chip">{note.kind}</span>
                        <span className="mono text-[10px] text-muted">
                          {note.authorName ?? "Teammate"} · {new Date(note.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed">{note.content}</p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0 text-hot"
                        onClick={() => void deleteNote(note.id)}
                        disabled={busyNote === note.id}
                        aria-label="Delete room note"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
