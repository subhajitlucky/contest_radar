import { randomBytes, randomUUID } from "node:crypto";
import {
  ARENA_POINTS_BY_DIFFICULTY,
  arenaExerciseView,
  arenaStatusFor,
  computeArenaLeaderboard,
  selectArenaExercises,
  slugifyArenaTitle,
  type ArenaContest,
  type ArenaContestExercise,
  type ArenaContestInputValue,
  type ArenaContestSummary,
  type ArenaTrack,
  type ArenaExerciseView,
  type ArenaKind,
  type ArenaLeaderboardRow,
  type ArenaPolicy,
  type ArenaStatus,
  type ArenaSubmissionInput,
} from "./arena";
import {
  arenaCodePointsForDifficulty,
  arenaProblemPublicView,
  selectArenaCodeProblems,
  type ArenaCodeProblem,
  type ArenaProblemPublicView,
} from "./arenaCode";
import {
  ensureArenaCodeSeeded,
  loadArenaCodeProblemByIds,
  loadArenaProblemSamples,
  loadArenaCodeProblems,
  loadArenaContestCodeSubmissions,
  loadArenaContestProblemMeta,
} from "./arenaCodeStore";
import { getPool } from "./db";
import {
  addDaysToDayKey,
  dayKeyForTimeZone,
  evaluateGymExercise,
  type GymExercise,
} from "./gym";
import {
  ensureGymSeeded,
  getFrozenDailySet,
  isMissingRelationError,
  loadGymExerciseById,
  loadGymExercises,
  loadGymExercisesByIds,
} from "./gymStore";
import { memberDisplayName } from "./teams";

export const ARENA_STORAGE_NOT_READY_ERROR =
  "Arena storage is not ready. Run database migrations.";
export const ARENA_MAX_HOSTED_CONTESTS = 20;

interface ArenaContestRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  kind: string;
  track: string | null;
  host_user_id: string | null;
  policy: string;
  starts_at: Date | string;
  ends_at: Date | string;
  cancelled_at: Date | string | null;
  created_at: Date | string;
}

interface ArenaContestListRow extends ArenaContestRow {
  exercise_count: number | string;
  problem_count: number | string;
  participant_count: number | string;
  host_handle: string | null;
}

interface ArenaParticipantRow {
  user_id: string;
  joined_at: Date | string;
  started_at: Date | string;
  cf_handle: string | null;
}

interface ArenaSubmissionRow {
  user_id: string;
  exercise_id: string;
  correct: boolean;
  submitted_at: Date | string;
}

interface ArenaLeaderboardInternalParticipant {
  userId: string;
  displayName: string;
  joinedAt: string;
  startedAt: string;
}

export interface ArenaViewerState {
  joined: boolean;
  startedAt: string | null;
  isHost: boolean;
  solvedExerciseIds: string[];
  attemptedExerciseIds: string[];
  solvedProblemIds: string[];
  attemptedProblemIds: string[];
  score: number;
  penaltySeconds: number;
  rank: number | null;
}

export interface ArenaContestDetail {
  contest: ArenaContest;
  status: ArenaStatus;
  hostName: string | null;
  exercises: ArenaExerciseView[];
  problems: ArenaProblemPublicView[];
  leaderboard: ArenaLeaderboardRow[];
  participantCount: number;
  viewer: ArenaViewerState | null;
}

function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function mapContestRow(row: ArenaContestRow): ArenaContest {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description ?? ""),
    kind: row.kind === "daily" ? "daily" : "club",
    track: (row.track === "code" ? "code" : "exercises") as ArenaTrack,
    hostUserId: row.host_user_id ? String(row.host_user_id) : null,
    policy: (row.policy === "ai-assisted" || row.policy === "agent-allowed"
      ? row.policy
      : "human-only") as ArenaPolicy,
    startsAt: iso(row.starts_at) ?? new Date(0).toISOString(),
    endsAt: iso(row.ends_at) ?? new Date(0).toISOString(),
    cancelledAt: iso(row.cancelled_at),
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
  };
}

function hostDisplayName(hostUserId: string | null, cfHandle: string | null | undefined): string | null {
  if (!hostUserId) return null;
  const handle = typeof cfHandle === "string" ? cfHandle.trim() : "";
  return handle || memberDisplayName({ userId: hostUserId, cfHandle: null });
}

async function loadContestRowBySlug(slug: string): Promise<ArenaContestRow | null> {
  const result = await getPool().query<ArenaContestRow>(
    `SELECT id::text, slug, title, description, kind, track, host_user_id::text, policy,
            starts_at, ends_at, cancelled_at, created_at
       FROM arena_contests
      WHERE slug = $1
      LIMIT 1`,
    [slug]
  );
  return result.rows[0] ?? null;
}

export async function loadArenaDailySlug(now: number = Date.now()): Promise<string> {
  await ensureGymSeeded();
  return `daily-${dayKeyForTimeZone("UTC", now)}`;
}

export async function ensureDailyArenaContest(now: number = Date.now()): Promise<ArenaContest> {
  await ensureGymSeeded();
  const dayKey = dayKeyForTimeZone("UTC", now);
  const slug = `daily-${dayKey}`;
  const existing = await loadContestRowBySlug(slug);
  if (existing) return mapContestRow(existing);

  const daily = await getFrozenDailySet(dayKey);
  let exerciseList = daily.exercises;
  if (exerciseList.length === 0) {
    exerciseList = await loadGymExercisesByIds(daily.ids);
  }
  const startsAt = `${dayKey}T00:00:00.000Z`;
  const endsAt = `${addDaysToDayKey(dayKey, 1)}T00:00:00.000Z`;
  const id = randomUUID();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query<ArenaContestRow>(
      `INSERT INTO arena_contests
         (id, slug, title, description, kind, host_user_id, policy, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, 'daily', NULL, 'human-only', $5, $6)
       ON CONFLICT (slug) DO NOTHING
       RETURNING id::text, slug, title, description, kind, track, host_user_id::text, policy,
                 starts_at, ends_at, cancelled_at, created_at`,
      [
        id,
        slug,
        `Daily Arena Sprint · ${dayKey}`,
        "Today's frozen Daily Radar trio: one warm-up, one core question, one stretch. Join anytime today (UTC) and climb the leaderboard.",
        startsAt,
        endsAt,
      ]
    );
    if (inserted.rows[0]) {
      for (const [position, exercise] of exerciseList.entries()) {
        await client.query(
          `INSERT INTO arena_contest_exercises (contest_id, exercise_id, position, points)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (contest_id, exercise_id) DO NOTHING`,
          [id, exercise.id, position, ARENA_POINTS_BY_DIFFICULTY[exercise.difficulty]]
        );
      }
    }
    await client.query("COMMIT");
    if (inserted.rows[0]) return mapContestRow(inserted.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const raced = await loadContestRowBySlug(slug);
  if (!raced) throw new Error("Could not create the Daily Arena contest.");
  return mapContestRow(raced);
}

function statusPriority(status: ArenaStatus): number {
  switch (status) {
    case "live":
      return 0;
    case "upcoming":
      return 1;
    case "ended":
      return 2;
    default:
      return 3;
  }
}

export async function loadArenaContests(
  now: number = Date.now()
): Promise<ArenaContestSummary[]> {
  await ensureDailyArenaContest(now);
  const result = await getPool().query<ArenaContestListRow>(
    `SELECT c.id::text, c.slug, c.title, c.description, c.kind, c.track, c.host_user_id::text,
            c.policy, c.starts_at, c.ends_at, c.cancelled_at, c.created_at,
            (SELECT COUNT(*)::int FROM arena_contest_exercises ce WHERE ce.contest_id = c.id) AS exercise_count,
            (SELECT COUNT(*)::int FROM arena_contest_problems cp WHERE cp.contest_id = c.id) AS problem_count,
            (SELECT COUNT(*)::int FROM arena_participants p WHERE p.contest_id = c.id) AS participant_count,
            u.cf_handle AS host_handle
       FROM arena_contests c
       LEFT JOIN users u ON u.id = c.host_user_id
      ORDER BY c.created_at DESC
      LIMIT 100`
  );
  const summaries = result.rows.map((row) => {
    const contest = mapContestRow(row);
    return {
      ...contest,
      status: arenaStatusFor(contest, now),
      exerciseCount: (Number(row.exercise_count) || 0) + (Number(row.problem_count) || 0),
      participantCount: Number(row.participant_count) || 0,
      hostName: hostDisplayName(contest.hostUserId, row.host_handle),
    };
  });
  summaries.sort((a, b) => {
    const byStatus = statusPriority(a.status) - statusPriority(b.status);
    if (byStatus !== 0) return byStatus;
    if (a.status === "live") return Date.parse(a.endsAt) - Date.parse(b.endsAt);
    if (a.status === "upcoming") return Date.parse(a.startsAt) - Date.parse(b.startsAt);
    if (a.status === "ended") return Date.parse(b.endsAt) - Date.parse(a.endsAt);
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
  return summaries;
}

export async function loadArenaContestBySlug(slug: string): Promise<ArenaContest | null> {
  const row = await loadContestRowBySlug(slug);
  return row ? mapContestRow(row) : null;
}

export async function loadArenaContestDetail(
  slug: string,
  viewerUserId?: string | null,
  now: number = Date.now()
): Promise<ArenaContestDetail | null> {
  await Promise.all([ensureGymSeeded(), ensureArenaCodeSeeded()]);
  const contestRow = await getPool().query<ArenaContestRow & { host_handle: string | null }>(
    `SELECT c.id::text, c.slug, c.title, c.description, c.kind, c.track, c.host_user_id::text,
            c.policy, c.starts_at, c.ends_at, c.cancelled_at, c.created_at,
            u.cf_handle AS host_handle
       FROM arena_contests c
       LEFT JOIN users u ON u.id = c.host_user_id
      WHERE c.slug = $1
      LIMIT 1`,
    [slug]
  );
  const row = contestRow.rows[0];
  if (!row) return null;
  const contest = mapContestRow(row);

  const [metaResult, problemMeta, participantsResult, submissionsResult, codeSubmissions] =
    await Promise.all([
      getPool().query<{ exercise_id: string; position: number | string; points: number | string }>(
        `SELECT exercise_id, position, points
           FROM arena_contest_exercises
          WHERE contest_id = $1
          ORDER BY position ASC, exercise_id ASC`,
        [contest.id]
      ),
      loadArenaContestProblemMeta(contest.id),
      getPool().query<ArenaParticipantRow>(
        `SELECT p.user_id::text, p.joined_at, p.started_at, u.cf_handle
           FROM arena_participants p
           JOIN users u ON u.id = p.user_id
          WHERE p.contest_id = $1
          ORDER BY p.joined_at ASC`,
        [contest.id]
      ),
      getPool().query<ArenaSubmissionRow>(
        `SELECT user_id::text, exercise_id, correct, submitted_at
           FROM arena_submissions
          WHERE contest_id = $1
          ORDER BY submitted_at ASC, id ASC`,
        [contest.id]
      ),
      loadArenaContestCodeSubmissions(contest.id),
    ]);

  const exerciseMeta: ArenaContestExercise[] = metaResult.rows.map((item, index) => ({
    contestId: contest.id,
    exerciseId: String(item.exercise_id),
    position: Number.isFinite(Number(item.position)) ? Number(item.position) : index,
    points: Number(item.points) || 0,
  }));
  const exercises = await loadGymExercisesByIds(exerciseMeta.map((item) => item.exerciseId));
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const exerciseViews: ArenaExerciseView[] = exerciseMeta.flatMap((meta) => {
    const exercise = exerciseById.get(meta.exerciseId);
    return exercise
      ? [
          arenaExerciseView(exercise, {
            points: meta.points,
            position: meta.position,
          }),
        ]
      : [];
  });
  const problemIds = problemMeta.map((meta) => meta.problemId);
  const [codeProblems, samplesByProblem] = await Promise.all([
    loadArenaCodeProblemByIds(problemIds),
    loadArenaProblemSamples(problemIds),
  ]);
  const problemById = new Map(codeProblems.map((problem) => [problem.id, problem]));
  const problemViews: ArenaProblemPublicView[] = problemMeta.flatMap((meta) => {
    const problem = problemById.get(meta.problemId);
    return problem
      ? [
          arenaProblemPublicView(problem, {
            points: meta.points,
            position: meta.position,
            samples: samplesByProblem.get(problem.id) ?? [],
          }),
        ]
      : [];
  });

  const participants: ArenaLeaderboardInternalParticipant[] = participantsResult.rows.map((item) => ({
    userId: String(item.user_id),
    displayName: hostDisplayName(String(item.user_id), item.cf_handle) ?? memberDisplayName({ userId: String(item.user_id), cfHandle: null }),
    joinedAt: iso(item.joined_at) ?? new Date(0).toISOString(),
    startedAt: iso(item.started_at) ?? new Date(0).toISOString(),
  }));
  const submissions: ArenaSubmissionInput[] = submissionsResult.rows.map((item) => ({
    userId: String(item.user_id),
    exerciseId: String(item.exercise_id),
    correct: Boolean(item.correct),
    submittedAt: iso(item.submitted_at) ?? new Date(0).toISOString(),
  }));
  const codeLeaderboardSubmissions: ArenaSubmissionInput[] = [];
  for (const submission of codeSubmissions) {
    if (submission.status !== "completed" || !submission.verdict) continue;
    if (submission.verdict === "internal_error") continue;
    codeLeaderboardSubmissions.push({
      userId: submission.userId,
      exerciseId: `problem:${submission.problemId}`,
      correct: submission.verdict === "accepted",
      submittedAt: submission.createdAt,
    });
  }
  const mergedExercises = [
    ...exerciseMeta,
    ...problemMeta.map((meta) => ({
      contestId: contest.id,
      exerciseId: `problem:${meta.problemId}`,
      position: meta.position,
      points: meta.points,
    })),
  ];
  const leaderboard = computeArenaLeaderboard({
    exercises: mergedExercises,
    participants,
    submissions: [...submissions, ...codeLeaderboardSubmissions],
    viewerUserId: viewerUserId ?? null,
  });

  let viewer: ArenaViewerState | null = null;
  if (viewerUserId) {
    const participant = participants.find((item) => item.userId === viewerUserId) ?? null;
    const viewerSubmissions = submissions.filter((item) => item.userId === viewerUserId);
    const viewerCode = codeSubmissions.filter((item) => item.userId === viewerUserId);
    viewer = {
      joined: Boolean(participant),
      startedAt: participant?.startedAt ?? null,
      isHost: Boolean(contest.hostUserId && contest.hostUserId === viewerUserId),
      solvedExerciseIds: Array.from(
        new Set(viewerSubmissions.filter((item) => item.correct).map((item) => item.exerciseId))
      ),
      attemptedExerciseIds: Array.from(new Set(viewerSubmissions.map((item) => item.exerciseId))),
      solvedProblemIds: Array.from(
        new Set(
          viewerCode
            .filter((item) => item.status === "completed" && item.verdict === "accepted")
            .map((item) => item.problemId)
        )
      ),
      attemptedProblemIds: Array.from(new Set(viewerCode.map((item) => item.problemId))),
      score: leaderboard.viewer?.score ?? 0,
      penaltySeconds: leaderboard.viewer?.penaltySeconds ?? 0,
      rank: leaderboard.viewer?.rank ?? null,
    };
  }

  return {
    contest,
    status: arenaStatusFor(contest, now),
    hostName: hostDisplayName(contest.hostUserId, row.host_handle),
    exercises: exerciseViews,
    problems: problemViews,
    leaderboard: leaderboard.rows,
    participantCount: leaderboard.participantCount,
    viewer,
  };
}

export type CreateArenaContestResult =
  | { ok: true; contest: ArenaContest }
  | { ok: false; code: "invalid_exercises" | "quota" | "slug"; error: string };

export async function createArenaContest(
  input: ArenaContestInputValue,
  hostUserId: string,
  now: number = Date.now()
): Promise<CreateArenaContestResult> {
  let chosenExercises: GymExercise[] = [];
  let chosenProblems: ArenaCodeProblem[] = [];
  if (input.track === "code") {
    await ensureArenaCodeSeeded();
    const activeProblems = await loadArenaCodeProblems();
    if (input.problemIds) {
      const byId = new Map(activeProblems.map((problem) => [problem.id, problem]));
      const missing: string[] = [];
      chosenProblems = input.problemIds.flatMap((id) => {
        const problem = byId.get(id);
        if (!problem) {
          missing.push(id);
          return [];
        }
        return [problem];
      });
      if (missing.length > 0 || chosenProblems.length < 3) {
        return {
          ok: false,
          code: "invalid_exercises",
          error: "One or more selected code problems are unavailable.",
        };
      }
    } else {
      const seed = `${hostUserId}:${input.title}:${now}:${randomBytes(6).toString("hex")}`;
      chosenProblems = selectArenaCodeProblems(activeProblems, {
        mix: input.mix,
        count: input.count,
        seed,
      });
      if (chosenProblems.length < 3) {
        return {
          ok: false,
          code: "invalid_exercises",
          error: "Not enough active code problems are available right now.",
        };
      }
    }
  } else {
    await ensureGymSeeded();
    const activeExercises = await loadGymExercises();
    if (input.exerciseIds) {
      const byId = new Map(activeExercises.map((exercise) => [exercise.id, exercise]));
      const missing: string[] = [];
      chosenExercises = input.exerciseIds.flatMap((id) => {
        const exercise = byId.get(id);
        if (!exercise) {
          missing.push(id);
          return [];
        }
        return [exercise];
      });
      if (missing.length > 0 || chosenExercises.length < 3) {
        return {
          ok: false,
          code: "invalid_exercises",
          error: "One or more selected exercises are unavailable.",
        };
      }
    } else {
      const seed = `${hostUserId}:${input.title}:${now}:${randomBytes(6).toString("hex")}`;
      chosenExercises = selectArenaExercises(activeExercises, {
        mix: input.mix,
        count: input.count,
        seed,
      });
      if (chosenExercises.length < 3) {
        return {
          ok: false,
          code: "invalid_exercises",
          error: "Not enough active exercises are available right now.",
        };
      }
    }
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const hosted = await client.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM arena_contests WHERE host_user_id = $1 AND kind = 'club'",
      [hostUserId]
    );
    if ((hosted.rows[0]?.count ?? 0) >= ARENA_MAX_HOSTED_CONTESTS) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "quota",
        error: `You can host at most ${ARENA_MAX_HOSTED_CONTESTS} club contests.`,
      };
    }

    const baseSlug = slugifyArenaTitle(input.title).slice(0, 64);
    let insertedRow: ArenaContestRow | null = null;
    let createdId: string | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const id = randomUUID();
      const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;
      const inserted = await client.query<ArenaContestRow>(
        `INSERT INTO arena_contests
           (id, slug, title, description, kind, host_user_id, policy, starts_at, ends_at, track)
         VALUES ($1, $2, $3, $4, 'club', $5, $6, $7, $8, $9)
         ON CONFLICT (slug) DO NOTHING
         RETURNING id::text, slug, title, description, kind, track, host_user_id::text, policy,
                   starts_at, ends_at, cancelled_at, created_at`,
        [
          id,
          slug,
          input.title,
          input.description,
          hostUserId,
          input.policy,
          input.startsAt,
          input.endsAt,
          input.track,
        ]
      );
      if (inserted.rows[0]) {
        insertedRow = inserted.rows[0];
        createdId = id;
        break;
      }
    }
    if (!insertedRow || !createdId) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "slug",
        error: "Could not allocate a unique contest link. Try a different title.",
      };
    }

    if (input.track === "code") {
      for (const [position, problem] of chosenProblems.entries()) {
        await client.query(
          `INSERT INTO arena_contest_problems (contest_id, problem_id, position, points)
           VALUES ($1, $2, $3, $4)`,
          [createdId, problem.id, position, arenaCodePointsForDifficulty(problem.difficulty)]
        );
      }
    } else {
      for (const [position, exercise] of chosenExercises.entries()) {
        await client.query(
          `INSERT INTO arena_contest_exercises (contest_id, exercise_id, position, points)
           VALUES ($1, $2, $3, $4)`,
          [createdId, exercise.id, position, ARENA_POINTS_BY_DIFFICULTY[exercise.difficulty]]
        );
      }
    }
    const joinedAt = new Date(now).toISOString();
    const startedAt = new Date(Math.max(Date.parse(input.startsAt), now)).toISOString();
    await client.query(
      `INSERT INTO arena_participants (contest_id, user_id, joined_at, started_at)
       VALUES ($1, $2, $3, $4)`,
      [createdId, hostUserId, joinedAt, startedAt]
    );
    await client.query("COMMIT");
    return { ok: true, contest: mapContestRow(insertedRow) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export type JoinArenaResult =
  | { ok: true; participant: { joinedAt: string; startedAt: string } }
  | {
      ok: false;
      code: "not_found" | "ended" | "cancelled";
      error: string;
    };

export async function joinArenaContest(
  slug: string,
  userId: string,
  now: number = Date.now()
): Promise<JoinArenaResult> {
  const row = await loadContestRowBySlug(slug);
  if (!row) return { ok: false, code: "not_found", error: "Contest not found." };
  const contest = mapContestRow(row);
  const status = arenaStatusFor(contest, now);
  if (status === "cancelled") {
    return { ok: false, code: "cancelled", error: "This contest was cancelled." };
  }
  if (status === "ended") {
    return { ok: false, code: "ended", error: "This contest has ended." };
  }

  const joinedAt = new Date(now).toISOString();
  const startedAt = new Date(Math.max(Date.parse(contest.startsAt), now)).toISOString();
  await getPool().query(
    `INSERT INTO arena_participants (contest_id, user_id, joined_at, started_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (contest_id, user_id) DO NOTHING`,
    [contest.id, userId, joinedAt, startedAt]
  );
  const existing = await getPool().query<{ joined_at: Date | string; started_at: Date | string }>(
    "SELECT joined_at, started_at FROM arena_participants WHERE contest_id = $1 AND user_id = $2",
    [contest.id, userId]
  );
  const saved = existing.rows[0];
  return {
    ok: true,
    participant: {
      joinedAt: iso(saved?.joined_at) ?? joinedAt,
      startedAt: iso(saved?.started_at) ?? startedAt,
    },
  };
}

export type SubmitArenaResult =
  | { ok: true; correct: boolean; verdict: "accepted" | "wrong_answer"; submittedAt: string }
  | {
      ok: false;
      code: "not_found" | "not_live" | "not_joined" | "invalid_exercise";
      error: string;
    };

export async function submitArenaAnswer(
  slug: string,
  userId: string,
  exerciseId: string,
  response: string,
  now: number = Date.now()
): Promise<SubmitArenaResult> {
  const row = await loadContestRowBySlug(slug);
  if (!row) return { ok: false, code: "not_found", error: "Contest not found." };
  const contest = mapContestRow(row);
  const status = arenaStatusFor(contest, now);
  if (status === "upcoming") {
    return { ok: false, code: "not_live", error: "Contest has not started yet." };
  }
  if (status === "cancelled") {
    return { ok: false, code: "not_live", error: "Contest was cancelled." };
  }
  if (status !== "live") {
    return { ok: false, code: "not_live", error: "Contest has ended." };
  }

  const participant = await getPool().query(
    "SELECT 1 FROM arena_participants WHERE contest_id = $1 AND user_id = $2",
    [contest.id, userId]
  );
  if ((participant.rowCount ?? 0) === 0) {
    return { ok: false, code: "not_joined", error: "Join the contest first." };
  }
  const membership = await getPool().query(
    "SELECT 1 FROM arena_contest_exercises WHERE contest_id = $1 AND exercise_id = $2",
    [contest.id, exerciseId]
  );
  if ((membership.rowCount ?? 0) === 0) {
    return { ok: false, code: "invalid_exercise", error: "Exercise is not part of this contest." };
  }
  const exercise = await loadGymExerciseById(exerciseId);
  if (!exercise) {
    return { ok: false, code: "invalid_exercise", error: "Exercise is not available." };
  }

  const evaluation = evaluateGymExercise(exercise, response);
  const submittedAt = new Date(now).toISOString();
  await getPool().query(
    `INSERT INTO arena_submissions
       (contest_id, user_id, exercise_id, response, correct, submitted_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [contest.id, userId, exerciseId, response.slice(0, 2000), evaluation.correct, submittedAt]
  );
  return {
    ok: true,
    correct: evaluation.correct,
    verdict: evaluation.correct ? "accepted" : "wrong_answer",
    submittedAt,
  };
}

export type CancelArenaResult =
  | { ok: true }
  | { ok: false; code: "not_found" | "forbidden" | "ended"; error: string };

export async function cancelArenaContest(
  slug: string,
  userId: string,
  now: number = Date.now()
): Promise<CancelArenaResult> {
  const row = await loadContestRowBySlug(slug);
  if (!row) return { ok: false, code: "not_found", error: "Contest not found." };
  const contest = mapContestRow(row);
  if (contest.kind !== "club" || contest.hostUserId !== userId) {
    return { ok: false, code: "forbidden", error: "Only the contest host can cancel this contest." };
  }
  const status = arenaStatusFor(contest, now);
  if (status === "ended") {
    return { ok: false, code: "ended", error: "Contest has already ended." };
  }
  if (!contest.cancelledAt) {
    await getPool().query(
      "UPDATE arena_contests SET cancelled_at = NOW(), updated_at = NOW() WHERE id = $1",
      [contest.id]
    );
  }
  return { ok: true };
}

export type ArenaReceiptDataResult =
  | { ok: true; detail: ArenaContestDetail }
  | {
      ok: false;
      code: "not_found" | "not_ended" | "cancelled" | "not_joined";
      error: string;
    };

export async function loadArenaReceiptData(
  slug: string,
  userId: string,
  now: number = Date.now()
): Promise<ArenaReceiptDataResult> {
  const detail = await loadArenaContestDetail(slug, userId, now);
  if (!detail) return { ok: false, code: "not_found", error: "Contest not found." };
  if (detail.contest.cancelledAt) {
    return { ok: false, code: "cancelled", error: "Cancelled contests do not issue receipts." };
  }
  if (detail.status !== "ended") {
    return { ok: false, code: "not_ended", error: "Contest has not ended yet." };
  }
  if (!detail.viewer?.joined) {
    return { ok: false, code: "not_joined", error: "Join the contest to earn a result receipt." };
  }
  return { ok: true, detail };
}

export { isMissingRelationError };
export type { ArenaKind, ArenaPolicy, ArenaStatus };
