import type { GymDifficulty, GymExercise, GymKind } from "./gym";

export const ARENA_POLICIES = ["human-only", "ai-assisted", "agent-allowed"] as const;
export type ArenaPolicy = (typeof ARENA_POLICIES)[number];

export const ARENA_POLICY_META: Record<ArenaPolicy, { label: string; description: string }> = {
  "human-only": {
    label: "Human-only",
    description: "Solve on your own without AI assistance.",
  },
  "ai-assisted": {
    label: "AI-assisted",
    description: "AI tools are allowed for help; disclose assistance in your integrity passport.",
  },
  "agent-allowed": {
    label: "Agent-allowed",
    description: "Autonomous agents may participate alongside human competitors.",
  },
};

export const ARENA_MIXES = ["balanced", "beginner", "advanced"] as const;
export type ArenaMix = (typeof ARENA_MIXES)[number];

export const ARENA_MIX_LABELS: Record<ArenaMix, string> = {
  balanced: "Balanced · warm-up to stretch",
  beginner: "Beginner friendly · fundamentals first",
  advanced: "Advanced · medium to elite",
};

export type ArenaKind = "daily" | "club";

export const ARENA_TRACKS = ["exercises", "code"] as const;
export type ArenaTrack = (typeof ARENA_TRACKS)[number];

export const ARENA_TRACK_LABELS: Record<ArenaTrack, string> = {
  exercises: "Interactive exercises",
  code: "Code problems (Docker judge)",
};
export type ArenaStatus = "upcoming" | "live" | "ended" | "cancelled";

export const ARENA_POINTS_BY_DIFFICULTY: Record<GymDifficulty, number> = {
  beginner: 100,
  easy: 200,
  medium: 350,
  hard: 500,
  elite: 700,
};

export const ARENA_MIN_EXERCISES = 3;
export const ARENA_MAX_EXERCISES = 6;
export const ARENA_MIN_DURATION_MS = 5 * 60 * 1000;
export const ARENA_MAX_DURATION_MS = 14 * 24 * 60 * 60 * 1000;
export const ARENA_START_PAST_GRACE_MS = 30 * 60 * 1000;
export const ARENA_MAX_START_FUTURE_MS = 365 * 24 * 60 * 60 * 1000;
export const ARENA_WRONG_ANSWER_PENALTY_SECONDS = 60;
export const ARENA_MAX_TITLE_LENGTH = 80;
export const ARENA_MAX_DESCRIPTION_LENGTH = 500;

export interface ArenaContest {
  id: string;
  slug: string;
  title: string;
  description: string;
  kind: ArenaKind;
  track: ArenaTrack;
  hostUserId: string | null;
  policy: ArenaPolicy;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  createdAt: string;
}

export interface ArenaContestSummary extends ArenaContest {
  status: ArenaStatus;
  exerciseCount: number;
  participantCount: number;
  hostName: string | null;
}

export interface ArenaContestExercise {
  contestId: string;
  exerciseId: string;
  position: number;
  points: number;
}

export interface ArenaExerciseView {
  id: string;
  title: string;
  kind: GymKind;
  difficulty: GymDifficulty;
  topic: string;
  prompt: string;
  code: string | null;
  language: GymExercise["language"];
  responseMode: GymExercise["responseMode"];
  options: string[];
  estimatedSeconds: number;
  points: number;
  position: number;
}

export interface ArenaParticipantInput {
  userId: string;
  displayName: string;
  joinedAt: string;
  startedAt: string;
}

export interface ArenaSubmissionInput {
  userId: string;
  exerciseId: string;
  correct: boolean;
  submittedAt: string;
}

export interface ArenaLeaderboardRow {
  rank: number;
  displayName: string;
  solvedCount: number;
  score: number;
  penaltySeconds: number;
  isViewer: boolean;
}

export interface ArenaLeaderboardResult {
  rows: ArenaLeaderboardRow[];
  viewer: ArenaLeaderboardRow | null;
  participantCount: number;
}

export interface ArenaContestInputValue {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  policy: ArenaPolicy;
  track: ArenaTrack;
  exerciseIds: string[] | null;
  problemIds: string[] | null;
  mix: ArenaMix;
  count: number;
}

export function isArenaPolicy(value: unknown): value is ArenaPolicy {
  return typeof value === "string" && (ARENA_POLICIES as readonly string[]).includes(value);
}

export function isArenaMix(value: unknown): value is ArenaMix {
  return typeof value === "string" && (ARENA_MIXES as readonly string[]).includes(value);
}

export function isArenaTrack(value: unknown): value is ArenaTrack {
  return typeof value === "string" && (ARENA_TRACKS as readonly string[]).includes(value);
}

export function arenaPointsForDifficulty(difficulty: GymDifficulty): number {
  return ARENA_POINTS_BY_DIFFICULTY[difficulty];
}

export function slugifyArenaTitle(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (slug.length < 2) return "arena-contest";
  return slug;
}

export function arenaStatusFor(
  contest: Pick<ArenaContest, "startsAt" | "endsAt" | "cancelledAt">,
  now: number = Date.now()
): ArenaStatus {
  if (contest.cancelledAt) return "cancelled";
  const starts = Date.parse(contest.startsAt);
  const ends = Date.parse(contest.endsAt);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) return "ended";
  if (now < starts) return "upcoming";
  if (now <= ends) return "live";
  return "ended";
}

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function validateArenaContestInput(
  input: unknown,
  now: number = Date.now()
): { ok: true; value: ArenaContestInputValue } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a contest object." };
  }
  const raw = input as Record<string, unknown>;

  const title = trimmedText(raw.title);
  if (title.length < 4 || title.length > ARENA_MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Title must be between 4 and ${ARENA_MAX_TITLE_LENGTH} characters.`,
    };
  }

  let description = "";
  if (raw.description !== undefined && raw.description !== null) {
    if (typeof raw.description !== "string") {
      return { ok: false, error: "Description must be text." };
    }
    description = raw.description.trim();
    if (description.length > ARENA_MAX_DESCRIPTION_LENGTH) {
      return {
        ok: false,
        error: `Description must be ${ARENA_MAX_DESCRIPTION_LENGTH} characters or fewer.`,
      };
    }
  }

  const startsRaw = typeof raw.startsAt === "string" ? raw.startsAt.trim() : "";
  const endsRaw = typeof raw.endsAt === "string" ? raw.endsAt.trim() : "";
  const startsMs = Date.parse(startsRaw);
  const endsMs = Date.parse(endsRaw);
  if (!startsRaw || !Number.isFinite(startsMs)) {
    return { ok: false, error: "startsAt must be a valid ISO date/time." };
  }
  if (!endsRaw || !Number.isFinite(endsMs)) {
    return { ok: false, error: "endsAt must be a valid ISO date/time." };
  }
  if (startsMs < now - ARENA_START_PAST_GRACE_MS) {
    return { ok: false, error: "Start time cannot be more than 30 minutes in the past." };
  }
  if (startsMs > now + ARENA_MAX_START_FUTURE_MS) {
    return { ok: false, error: "Start time must be within the next year." };
  }
  if (endsMs <= startsMs) {
    return { ok: false, error: "End time must be after the start time." };
  }
  const duration = endsMs - startsMs;
  if (duration < ARENA_MIN_DURATION_MS) {
    return { ok: false, error: "Contests must run for at least 5 minutes." };
  }
  if (duration > ARENA_MAX_DURATION_MS) {
    return { ok: false, error: "Contests can run for at most 14 days." };
  }

  const policyRaw = raw.policy === undefined ? "human-only" : raw.policy;
  if (!isArenaPolicy(policyRaw)) {
    return { ok: false, error: "policy must be human-only, ai-assisted, or agent-allowed." };
  }

  const trackRaw = raw.track === undefined ? "exercises" : raw.track;
  if (!isArenaTrack(trackRaw)) {
    return { ok: false, error: "track must be exercises or code." };
  }
  const track: ArenaTrack = trackRaw;
  const idsField = track === "code" ? "problemIds" : "exerciseIds";
  const otherField = track === "code" ? "exerciseIds" : "problemIds";
  const label = track === "code" ? "problem" : "exercise";
  if (raw[otherField] !== undefined && raw[otherField] !== null) {
    return {
      ok: false,
      error: `${otherField} cannot be used with track "${track}".`,
    };
  }

  let exerciseIds: string[] | null = null;
  let problemIds: string[] | null = null;
  let mix: ArenaMix = "balanced";
  let count = 3;
  const rawIds = raw[idsField];

  if (rawIds !== undefined && rawIds !== null) {
    if (!Array.isArray(rawIds)) {
      return { ok: false, error: `${idsField} must be an array of ${label} slugs.` };
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const item of rawIds) {
      if (typeof item !== "string") {
        return { ok: false, error: `${idsField} must contain strings.` };
      }
      const id = item.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80) {
        return { ok: false, error: `Invalid ${label} id: ${id.slice(0, 40)}` };
      }
      if (seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    if (ids.length < ARENA_MIN_EXERCISES || ids.length > ARENA_MAX_EXERCISES) {
      return {
        ok: false,
        error: `Choose between ${ARENA_MIN_EXERCISES} and ${ARENA_MAX_EXERCISES} ${label}s.`,
      };
    }
    if (track === "code") problemIds = ids;
    else exerciseIds = ids;
    count = ids.length;
    if (raw.mix !== undefined) {
      if (!isArenaMix(raw.mix)) return { ok: false, error: "Invalid mix preset." };
      mix = raw.mix;
    }
  } else {
    if (raw.mix !== undefined && !isArenaMix(raw.mix)) {
      return { ok: false, error: "mix must be balanced, beginner, or advanced." };
    }
    if (raw.mix !== undefined) mix = raw.mix as ArenaMix;
    if (raw.count !== undefined) {
      if (
        typeof raw.count !== "number" ||
        !Number.isInteger(raw.count) ||
        raw.count < ARENA_MIN_EXERCISES ||
        raw.count > ARENA_MAX_EXERCISES
      ) {
        return {
          ok: false,
          error: `count must be an integer between ${ARENA_MIN_EXERCISES} and ${ARENA_MAX_EXERCISES}.`,
        };
      }
      count = raw.count;
    }
  }

  return {
    ok: true,
    value: {
      title,
      description,
      startsAt: new Date(startsMs).toISOString(),
      endsAt: new Date(endsMs).toISOString(),
      policy: policyRaw,
      track,
      exerciseIds,
      problemIds,
      mix,
      count,
    },
  };
}

const MIX_SLOTS: Record<ArenaMix, GymDifficulty[][]> = {
  balanced: [
    ["beginner", "easy"],
    ["easy", "medium"],
    ["hard", "elite"],
    ["beginner", "easy"],
    ["medium"],
    ["hard", "elite"],
  ],
  beginner: [
    ["beginner"],
    ["easy"],
    ["beginner", "easy"],
    ["easy"],
    ["beginner"],
    ["easy", "medium"],
  ],
  advanced: [
    ["medium"],
    ["hard"],
    ["medium", "hard"],
    ["hard"],
    ["elite"],
    ["medium", "hard", "elite"],
  ],
};

function arenaHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function selectArenaExercises(
  exercises: readonly GymExercise[],
  input: { mix: ArenaMix; count: number; seed: string }
): GymExercise[] {
  const active = exercises.filter((exercise) => exercise.active);
  const count = Math.max(
    ARENA_MIN_EXERCISES,
    Math.min(ARENA_MAX_EXERCISES, Math.trunc(input.count))
  );
  const chosen: GymExercise[] = [];
  const chosenIds = new Set<string>();
  const chosenTopics = new Set<string>();
  const chosenKinds = new Set<GymKind>();
  const slots = MIX_SLOTS[input.mix] ?? MIX_SLOTS.balanced;
  const score = (exercise: GymExercise, slot: number) =>
    arenaHash(`${input.seed}:${slot}:${exercise.id}`);

  for (let slot = 0; slot < count; slot += 1) {
    const bands = slots[slot % slots.length];
    let pool = active.filter(
      (exercise) => !chosenIds.has(exercise.id) && bands.includes(exercise.difficulty)
    );
    if (pool.length === 0) {
      pool = active.filter((exercise) => !chosenIds.has(exercise.id));
    }
    if (pool.length === 0) break;
    const sorted = [...pool].sort(
      (a, b) => score(a, slot) - score(b, slot) || a.id.localeCompare(b.id)
    );
    const pick =
      sorted.find(
        (exercise) => !chosenTopics.has(exercise.topic) && !chosenKinds.has(exercise.kind)
      ) ??
      sorted.find((exercise) => !chosenTopics.has(exercise.topic)) ??
      sorted.find((exercise) => !chosenKinds.has(exercise.kind)) ??
      sorted[0];
    chosen.push(pick);
    chosenIds.add(pick.id);
    chosenTopics.add(pick.topic);
    chosenKinds.add(pick.kind);
  }
  return chosen;
}

export function computeArenaLeaderboard(input: {
  exercises: readonly Pick<ArenaContestExercise, "exerciseId" | "points">[];
  participants: readonly ArenaParticipantInput[];
  submissions: readonly ArenaSubmissionInput[];
  viewerUserId?: string | null;
}): ArenaLeaderboardResult {
  const pointsByExercise = new Map(
    input.exercises.map((exercise) => [exercise.exerciseId, exercise.points])
  );
  const submissionsByUser = new Map<string, ArenaSubmissionInput[]>();
  for (const submission of input.submissions) {
    const list = submissionsByUser.get(submission.userId) ?? [];
    list.push(submission);
    submissionsByUser.set(submission.userId, list);
  }

  const internal = input.participants.map((participant) => {
    const submissions = submissionsByUser.get(participant.userId) ?? [];
    const startedMs = Date.parse(participant.startedAt);
    const joinedMs = Date.parse(participant.joinedAt);
    const baseMs = Number.isFinite(startedMs)
      ? startedMs
      : Number.isFinite(joinedMs)
        ? joinedMs
        : 0;

    const firstCorrectByExercise = new Map<string, number>();
    let wrongCount = 0;
    for (const submission of submissions) {
      if (!pointsByExercise.has(submission.exerciseId)) continue;
      if (!submission.correct) {
        wrongCount += 1;
        continue;
      }
      const submittedMs = Date.parse(submission.submittedAt);
      if (!Number.isFinite(submittedMs)) continue;
      const previous = firstCorrectByExercise.get(submission.exerciseId);
      if (previous === undefined || submittedMs < previous) {
        firstCorrectByExercise.set(submission.exerciseId, submittedMs);
      }
    }

    let score = 0;
    let penaltySeconds = 0;
    for (const [exerciseId, firstMs] of firstCorrectByExercise) {
      score += pointsByExercise.get(exerciseId) ?? 0;
      penaltySeconds += Math.max(0, Math.floor((firstMs - baseMs) / 1000));
    }
    penaltySeconds += wrongCount * ARENA_WRONG_ANSWER_PENALTY_SECONDS;

    return {
      userId: participant.userId,
      displayName: participant.displayName.trim() || "Competitor",
      joinedMs: Number.isFinite(joinedMs) ? joinedMs : Number.MAX_SAFE_INTEGER,
      solvedCount: firstCorrectByExercise.size,
      score,
      penaltySeconds,
    };
  });

  internal.sort(
    (a, b) =>
      b.score - a.score ||
      b.solvedCount - a.solvedCount ||
      a.penaltySeconds - b.penaltySeconds ||
      a.joinedMs - b.joinedMs ||
      a.displayName.localeCompare(b.displayName)
  );

  const rows: ArenaLeaderboardRow[] = internal.map((row, index) => ({
    rank: index + 1,
    displayName: row.displayName,
    solvedCount: row.solvedCount,
    score: row.score,
    penaltySeconds: row.penaltySeconds,
    isViewer: Boolean(input.viewerUserId && row.userId === input.viewerUserId),
  }));
  return {
    rows,
    viewer: rows.find((row) => row.isViewer) ?? null,
    participantCount: rows.length,
  };
}

export function arenaExerciseView(
  exercise: GymExercise,
  meta: { points: number; position: number }
): ArenaExerciseView {
  return {
    id: exercise.id,
    title: exercise.title,
    kind: exercise.kind,
    difficulty: exercise.difficulty,
    topic: exercise.topic,
    prompt: exercise.prompt,
    code: exercise.code,
    language: exercise.language,
    responseMode: exercise.responseMode,
    options: [...exercise.options],
    estimatedSeconds: exercise.estimatedSeconds,
    points: meta.points,
    position: meta.position,
  };
}
