import type { Contest } from "./contestTypes";

export const TEAM_NOTE_KINDS = ["note", "goal", "role", "strategy"] as const;
export type TeamNoteKind = (typeof TEAM_NOTE_KINDS)[number];

export function isTeamNoteKind(value: unknown): value is TeamNoteKind {
  return typeof value === "string" && (TEAM_NOTE_KINDS as readonly string[]).includes(value);
}

export function validateTeamNoteInput(input: unknown): {
  ok: true;
  value: { kind: TeamNoteKind; content: string };
} | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a note object." };
  }
  const raw = input as Record<string, unknown>;
  const kind = raw.kind === undefined ? "note" : raw.kind;
  if (!isTeamNoteKind(kind)) {
    return { ok: false, error: `kind must be one of: ${TEAM_NOTE_KINDS.join(", ")}.` };
  }
  const content = typeof raw.content === "string" ? raw.content.trim().slice(0, 500) : "";
  if (content.length < 2) return { ok: false, error: "Note content must be 2–500 characters." };
  return { ok: true, value: { kind, content } };
}

export interface TeamAgentMemberInput {
  userId: string;
  displayName: string;
  cfHandle: string | null;
  cfRating: number | null;
  role: string;
  contests: number;
  streak: number;
  platforms: string[];
}

export interface TeamAgentSummary {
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
}

const ALL_PLATFORMS = ["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"];

export function buildTeamAgentSummary(input: {
  members: readonly TeamAgentMemberInput[];
  commonDates: readonly string[];
  contests: readonly Contest[];
}): TeamAgentSummary {
  const members = [...input.members];
  const platformSet = new Set<string>();
  for (const member of members) {
    for (const platform of member.platforms) {
      if (ALL_PLATFORMS.includes(platform)) platformSet.add(platform);
    }
    if (member.cfHandle) platformSet.add("codeforces");
  }
  const platformsCovered = ALL_PLATFORMS.filter((platform) => platformSet.has(platform));
  const platformsMissing = ALL_PLATFORMS.filter((platform) => !platformSet.has(platform));

  const rated = members
    .filter((member) => member.cfRating !== null && Number.isFinite(member.cfRating))
    .sort((a, b) => (b.cfRating ?? 0) - (a.cfRating ?? 0));
  const veteran = [...members].sort((a, b) => b.contests - a.contests || b.streak - a.streak);
  const suggestedRoles: TeamAgentSummary["suggestedRoles"] = [];
  if (rated[0]) {
    suggestedRoles.push({
      member: rated[0].displayName,
      role: "Contest anchor",
      reason: `Highest linked Codeforces rating (${rated[0].cfRating ?? "unrated"}) — start with the hardest opening problem and lead debugging.`,
    });
  }
  if (veteran[0]) {
    suggestedRoles.push({
      member: veteran[0].displayName,
      role: "Strategy & pacing lead",
      reason: `Most stored rated contests (${veteran[0].contests}) — tracks the clock and calls problem rotations.`,
    });
  }
  const mentor = veteran.find((member) => member.streak > 0);
  if (mentor) {
    suggestedRoles.push({
      member: mentor.displayName,
      role: "Upsolve coach",
      reason: `Current weekly streak is ${mentor.streak}w — schedule the team's post-round upsolve review.`,
    });
  }

  const allowedDates = new Set(input.commonDates);
  const scrimSuggestions =
    allowedDates.size > 0
      ? input.contests
          .filter((contest) => allowedDates.has(contest.startTime.slice(0, 10)))
          .slice(0, 5)
          .map((contest) => ({
            id: String(contest.id),
            name: contest.name,
            platform: contest.platform,
            startTime: contest.startTime,
            url: contest.url,
          }))
      : [];

  const coachingNotes: string[] = [];
  if (members.length === 0) {
    coachingNotes.push("Invite teammates to unlock roster role suggestions and shared scrim planning.");
  } else {
    coachingNotes.push(
      `${members.length} member${members.length === 1 ? "" : "s"} in the room across ${platformsCovered.length} of ${ALL_PLATFORMS.length} tracked platforms.`
    );
    if (platformsMissing.length > 0) {
      coachingNotes.push(`Coverage gaps to practice together: ${platformsMissing.slice(0, 3).join(", ")}.`);
    } else {
      coachingNotes.push("Every tracked platform has at least one linked handle in the roster.");
    }
    const unratedCount = members.filter((member) => member.cfRating === null).length;
    if (unratedCount > 0) {
      coachingNotes.push(`${unratedCount} member${unratedCount === 1 ? " has" : "s have"} no linked Codeforces rating yet — pair them with the anchor for the next virtual round.`);
    }
    if (allowedDates.size === 0) {
      coachingNotes.push("No shared free days yet — each member can mark free days in Availability.");
    } else if (scrimSuggestions.length === 0) {
      coachingNotes.push("Common free days are marked, but no upcoming contest falls on them yet; check the schedule again after the next refresh.");
    } else {
      coachingNotes.push(`${scrimSuggestions.length} scrim candidate${scrimSuggestions.length === 1 ? "" : "s"} fall on team-common days.`);
    }
  }

  return {
    rosterCount: members.length,
    platformsCovered,
    platformsMissing,
    suggestedRoles,
    scrimSuggestions,
    commonDates: Array.from(allowedDates).sort(),
    coachingNotes,
  };
}
