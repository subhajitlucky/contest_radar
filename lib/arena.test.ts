import { describe, expect, it } from "vitest";
import {
  ARENA_POINTS_BY_DIFFICULTY,
  arenaExerciseView,
  arenaPointsForDifficulty,
  arenaStatusFor,
  computeArenaLeaderboard,
  selectArenaExercises,
  slugifyArenaTitle,
  validateArenaContestInput,
  type ArenaContestInputValue,
} from "./arena";
import type { GymExercise } from "./gym";

const NOW = Date.parse("2026-12-21T12:00:00.000Z");
const FUTURE_START = "2026-12-21T12:10:00.000Z";
const FUTURE_END = "2026-12-21T12:40:00.000Z";

function baseInput(overrides: Partial<ArenaContestInputValue> = {}) {
  return {
    title: "Friday Club Sprint",
    description: "A quick club round",
    startsAt: FUTURE_START,
    endsAt: FUTURE_END,
    policy: "human-only",
    exerciseIds: null,
    mix: "balanced",
    count: 3,
    ...overrides,
  };
}

function exercise(id: string, difficulty: GymExercise["difficulty"], topic: string, kind: GymExercise["kind"]): GymExercise {
  return {
    id,
    title: id,
    version: 1,
    kind,
    difficulty,
    topic,
    prompt: "Prompt",
    code: null,
    language: null,
    responseMode: "choice",
    options: ["a", "b"],
    correctOption: 0,
    acceptedAnswers: [],
    hints: ["h1", "h2"],
    explanation: "explanation",
    estimatedSeconds: 60,
    active: true,
  };
}

const LIBRARY: GymExercise[] = [
  exercise("b1", "beginner", "math", "predict"),
  exercise("b2", "beginner", "arrays", "debug"),
  exercise("e1", "easy", "strings", "edge"),
  exercise("e2", "easy", "sorting", "complexity"),
  exercise("e3", "easy", "math", "fix"),
  exercise("m1", "medium", "dp", "fix"),
  exercise("m2", "medium", "graphs", "debug"),
  exercise("m3", "medium", "trees", "predict"),
  exercise("h1", "hard", "math", "edge"),
  exercise("h2", "hard", "dp", "predict"),
  exercise("el1", "elite", "graphs", "complexity"),
  exercise("el2", "elite", "math", "fix"),
  exercise("inactive", "beginner", "math", "predict"),
].map((item) => (item.id === "inactive" ? { ...item, active: false } : item));

describe("arena contest validation", () => {
  it("accepts a valid auto-mix contest and normalizes fields", () => {
    const result = validateArenaContestInput(
      {
        ...baseInput(),
        title: "  Friday   Club Sprint  ",
        description: "  A quick club round  ",
        count: 4,
      },
      NOW
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.title).toBe("Friday Club Sprint");
    expect(result.value.description).toBe("A quick club round");
    expect(result.value.startsAt).toBe(FUTURE_START);
    expect(result.value.endsAt).toBe(FUTURE_END);
    expect(result.value.policy).toBe("human-only");
    expect(result.value.exerciseIds).toBeNull();
    expect(result.value.mix).toBe("balanced");
    expect(result.value.count).toBe(4);
  });

  it("accepts manual exercise ids and deduplicates them", () => {
    const result = validateArenaContestInput(
      {
        ...baseInput(),
        exerciseIds: ["b1", "m1", "h1", "b1"],
        policy: "ai-assisted",
      },
      NOW
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.exerciseIds).toEqual(["b1", "m1", "h1"]);
    expect(result.value.count).toBe(3);
    expect(result.value.policy).toBe("ai-assisted");
  });

  it("rejects invalid titles, descriptions, policies, and times", () => {
    expect(validateArenaContestInput({ ...baseInput(), title: "abc" }, NOW).ok).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), title: "x".repeat(81) }, NOW).ok).toBe(false);
    expect(
      validateArenaContestInput({ ...baseInput(), description: "d".repeat(501) }, NOW).ok
    ).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), policy: "bogus" }, NOW).ok).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), startsAt: "bad" }, NOW).ok).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), startsAt: "2026-12-21T11:00:00.000Z", endsAt: "2026-12-21T12:00:00.000Z" },
        NOW
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), startsAt: FUTURE_START, endsAt: FUTURE_START },
        NOW
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), startsAt: FUTURE_START, endsAt: "2026-12-21T12:14:59.000Z" },
        NOW
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), startsAt: FUTURE_START, endsAt: "2027-01-05T13:00:00.000Z" },
        NOW
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), startsAt: "2028-01-01T00:00:00.000Z", endsAt: "2028-01-01T01:00:00.000Z" },
        NOW
      ).ok
    ).toBe(false);
  });

  it("rejects invalid exercise selections", () => {
    expect(validateArenaContestInput({ ...baseInput(), exerciseIds: ["a", "b"] }, NOW).ok).toBe(false);
    expect(
      validateArenaContestInput(
        { ...baseInput(), exerciseIds: ["a", "b", "c", "d", "e", "f", "g"] },
        NOW
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput({ ...baseInput(), exerciseIds: ["ok", "Bad ID", "third-one"] }, NOW).ok
    ).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), mix: "chaos" }, NOW).ok).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), count: 2 }, NOW).ok).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), count: 7 }, NOW).ok).toBe(false);
    expect(validateArenaContestInput({ ...baseInput(), count: 3.5 }, NOW).ok).toBe(false);
  });
});

describe("arena status and slugs", () => {
  it("derives upcoming, live, ended, and cancelled statuses at boundaries", () => {
    const contest = {
      startsAt: "2026-12-21T12:00:00.000Z",
      endsAt: "2026-12-21T12:30:00.000Z",
      cancelledAt: null as string | null,
    };
    const start = Date.parse(contest.startsAt);
    const end = Date.parse(contest.endsAt);
    expect(arenaStatusFor(contest, start - 1)).toBe("upcoming");
    expect(arenaStatusFor(contest, start)).toBe("live");
    expect(arenaStatusFor(contest, end)).toBe("live");
    expect(arenaStatusFor(contest, end + 1)).toBe("ended");
    expect(arenaStatusFor({ ...contest, cancelledAt: "2026-12-21T11:00:00.000Z" }, start)).toBe(
      "cancelled"
    );
  });

  it("slugifies titles safely", () => {
    expect(slugifyArenaTitle("  Friday Club Sprint!!  ")).toBe("friday-club-sprint");
    expect(slugifyArenaTitle("Café & Code — Round #2")).toBe("cafe-code-round-2");
    expect(slugifyArenaTitle("!!!")).toBe("arena-contest");
    expect(slugifyArenaTitle("a".repeat(100))).toHaveLength(60);
  });
});

describe("arena exercise selection and points", () => {
  it("maps difficulty to base points and strips hints/answers in exercise views", () => {
    expect(ARENA_POINTS_BY_DIFFICULTY).toEqual({
      beginner: 100,
      easy: 200,
      medium: 350,
      hard: 500,
      elite: 700,
    });
    expect(arenaPointsForDifficulty("medium")).toBe(350);
    const view = arenaExerciseView(LIBRARY[0], { points: 100, position: 0 }) as unknown as Record<string, unknown>;
    expect(view.points).toBe(100);
    expect(view.hints).toBeUndefined();
    expect(view.explanation).toBeUndefined();
    expect(view.correctOption).toBeUndefined();
  });

  it("selects deterministic unique exercises matching each mix", () => {
    const balanced = selectArenaExercises(LIBRARY, {
      mix: "balanced",
      count: 3,
      seed: "contest-1",
    });
    const again = selectArenaExercises([...LIBRARY].reverse(), {
      mix: "balanced",
      count: 3,
      seed: "contest-1",
    });
    expect(balanced.map((item) => item.id)).toEqual(again.map((item) => item.id));
    expect(balanced).toHaveLength(3);
    expect(new Set(balanced.map((item) => item.id)).size).toBe(3);
    expect(balanced.some((item) => item.id === "inactive")).toBe(false);
    expect(["beginner", "easy"]).toContain(balanced[0].difficulty);
    expect(["easy", "medium"]).toContain(balanced[1].difficulty);
    expect(["hard", "elite"]).toContain(balanced[2].difficulty);

    const beginner = selectArenaExercises(LIBRARY, {
      mix: "beginner",
      count: 4,
      seed: "contest-2",
    });
    expect(beginner).toHaveLength(4);
    expect(beginner[0].difficulty).toBe("beginner");
    expect(beginner.every((item) => ["beginner", "easy", "medium"].includes(item.difficulty))).toBe(
      true
    );

    const advanced = selectArenaExercises(LIBRARY, {
      mix: "advanced",
      count: 3,
      seed: "contest-3",
    });
    expect(advanced).toHaveLength(3);
    expect(advanced.some((item) => ["medium", "hard", "elite"].includes(item.difficulty))).toBe(
      true
    );
    expect(advanced.every((item) => !["beginner", "easy"].includes(item.difficulty))).toBe(true);
    expect(selectArenaExercises([], { mix: "balanced", count: 3, seed: "x" })).toEqual([]);
  });
});

describe("arena leaderboard", () => {
  const exercises = [
    { exerciseId: "a", points: 100 },
    { exerciseId: "b", points: 350 },
    { exerciseId: "c", points: 500 },
  ];
  const participants = [
    {
      userId: "u1",
      displayName: "Asha",
      joinedAt: "2026-12-21T12:00:00.000Z",
      startedAt: "2026-12-21T12:00:00.000Z",
    },
    {
      userId: "u2",
      displayName: "Ben",
      joinedAt: "2026-12-21T12:01:00.000Z",
      startedAt: "2026-12-21T12:01:00.000Z",
    },
    {
      userId: "u3",
      displayName: "Chen",
      joinedAt: "2026-12-21T12:00:10.000Z",
      startedAt: "2026-12-21T12:00:10.000Z",
    },
    {
      userId: "u4",
      displayName: "Dana",
      joinedAt: "2026-12-21T12:02:00.000Z",
      startedAt: "2026-12-21T12:02:00.000Z",
    },
  ];

  it("counts first correct only, adds wrong-answer penalties, and breaks ties", () => {
    const submissions = [
      // Asha solves a at +60s (after one wrong) and b at +120s; penalty 60 + 120 + 60 = 240,
      // tying Chen on score/solved/penalty and winning the joinedAt tie-break.
      { userId: "u1", exerciseId: "a", correct: false, submittedAt: "2026-12-21T12:00:30.000Z" },
      { userId: "u1", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:01:00.000Z" },
      { userId: "u1", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:09:00.000Z" },
      { userId: "u1", exerciseId: "b", correct: true, submittedAt: "2026-12-21T12:02:00.000Z" },
      // Ben solves a at +60s and c at +180s from his start (12:01) => score 600, penalty 240.
      { userId: "u2", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:02:00.000Z" },
      { userId: "u2", exerciseId: "c", correct: true, submittedAt: "2026-12-21T12:04:00.000Z" },
      // Chen solves a at +60s and b at +180s from 12:00:10 => score 450, penalty 240 (tie with Ben but lower score).
      { userId: "u3", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:01:10.000Z" },
      { userId: "u3", exerciseId: "b", correct: true, submittedAt: "2026-12-21T12:03:10.000Z" },
      // Dana solves a only at +10s => score 100, penalty 10; one wrong on b adds 60 => penalty 70.
      { userId: "u4", exerciseId: "b", correct: false, submittedAt: "2026-12-21T12:02:30.000Z" },
      { userId: "u4", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:02:10.000Z" },
    ];
    const board = computeArenaLeaderboard({
      exercises,
      participants,
      submissions,
      viewerUserId: "u3",
    });
    expect(board.participantCount).toBe(4);
    expect(board.rows.map((row) => row.displayName)).toEqual(["Ben", "Asha", "Chen", "Dana"]);
    expect(board.rows[0]).toMatchObject({
      rank: 1,
      displayName: "Ben",
      score: 600,
      solvedCount: 2,
      penaltySeconds: 240,
      isViewer: false,
    });
    expect(board.rows[1]).toMatchObject({
      rank: 2,
      displayName: "Asha",
      score: 450,
      solvedCount: 2,
      penaltySeconds: 240,
    });
    expect(board.rows[2]).toMatchObject({
      rank: 3,
      displayName: "Chen",
      score: 450,
      solvedCount: 2,
      penaltySeconds: 240,
      isViewer: true,
    });
    expect(board.viewer?.rank).toBe(3);
    expect(board.rows[3]).toMatchObject({
      rank: 4,
      displayName: "Dana",
      score: 100,
      solvedCount: 1,
      penaltySeconds: 70,
    });
  });

  it("uses joined time and display name as final tie-breaks and ignores unknown exercises", () => {
    const board = computeArenaLeaderboard({
      exercises: [{ exerciseId: "a", points: 100 }],
      participants: [
        {
          userId: "b",
          displayName: "Beta",
          joinedAt: "2026-12-21T12:00:05.000Z",
          startedAt: "2026-12-21T12:00:05.000Z",
        },
        {
          userId: "a",
          displayName: "Alpha",
          joinedAt: "2026-12-21T12:00:05.000Z",
          startedAt: "2026-12-21T12:00:05.000Z",
        },
        {
          userId: "c",
          displayName: "Gamma",
          joinedAt: "2026-12-21T12:00:01.000Z",
          startedAt: "2026-12-21T12:00:01.000Z",
        },
      ],
      submissions: [
        { userId: "b", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:00:15.000Z" },
        { userId: "a", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:00:15.000Z" },
        { userId: "c", exerciseId: "a", correct: true, submittedAt: "2026-12-21T12:00:11.000Z" },
        { userId: "a", exerciseId: "unknown", correct: true, submittedAt: "2026-12-21T12:00:01.000Z" },
      ],
      viewerUserId: null,
    });
    expect(board.rows.map((row) => row.displayName)).toEqual(["Gamma", "Alpha", "Beta"]);
    expect(board.viewer).toBeNull();
  });
});
