import { describe, expect, it } from "vitest";
import {
  addDaysToDayKey,
  buildGymProgress,
  computeDayStreaks,
  dayKeyForTimeZone,
  evaluateGymExercise,
  isValidGymDayKey,
  normalizeGymTextAnswer,
  resolveGymTimeZone,
  selectDailyExercises,
  toPublicGymExercise,
  type GymAttemptRecord,
  type GymExercise,
} from "./gym";

function exercise(overrides: Partial<GymExercise> = {}): GymExercise {
  return {
    id: "ex-1",
    title: "Sample exercise",
    version: 1,
    kind: "predict",
    difficulty: "easy",
    topic: "arrays",
    prompt: "What is printed?",
    code: "print(1 + 1)",
    language: "python",
    responseMode: "text",
    options: [],
    correctOption: null,
    acceptedAnswers: ["2"],
    hints: ["Add the two numbers."],
    explanation: "1 + 1 is 2.",
    estimatedSeconds: 60,
    active: true,
    ...overrides,
  };
}

function choiceExercise(overrides: Partial<GymExercise> = {}): GymExercise {
  return exercise({
    id: "ex-choice",
    kind: "debug",
    responseMode: "choice",
    options: ["Line 1", "Line 2", "Line 3"],
    correctOption: 1,
    acceptedAnswers: [],
    ...overrides,
  });
}

describe("gym answer evaluation", () => {
  it("normalizes text answers and evaluates accepted variants", () => {
    expect(normalizeGymTextAnswer("  `Hello   World` ")).toBe("hello world");
    expect(normalizeGymTextAnswer('"[0, 1]"')).toBe("[0, 1]");
    const ex = exercise({ acceptedAnswers: ["[0, 1]", "[0,1]"] });
    expect(evaluateGymExercise(ex, " [0,1] ").correct).toBe(true);
    expect(evaluateGymExercise(ex, '"[0, 1]"').correct).toBe(true);
    expect(evaluateGymExercise(ex, "[0, 2]").correct).toBe(false);
    expect(evaluateGymExercise(ex, "").correct).toBe(false);
  });

  it("evaluates choice answers by option index and rejects invalid indexes", () => {
    const ex = choiceExercise();
    expect(evaluateGymExercise(ex, "1")).toMatchObject({
      correct: true,
      correctOption: 1,
      correctAnswer: "Line 2",
    });
    expect(evaluateGymExercise(ex, 1).correct).toBe(true);
    expect(evaluateGymExercise(ex, "0").correct).toBe(false);
    expect(evaluateGymExercise(ex, "not-a-number").correct).toBe(false);
    expect(evaluateGymExercise(ex, "99").correct).toBe(false);
    expect(evaluateGymExercise(ex, "-1").correct).toBe(false);
  });

  it("strips answer fields from public exercise views while keeping hints", () => {
    const ex = choiceExercise();
    const publicView = toPublicGymExercise(ex) as Record<string, unknown>;
    expect(publicView.correctOption).toBeUndefined();
    expect(publicView.acceptedAnswers).toBeUndefined();
    expect(publicView.explanation).toBeUndefined();
    expect(publicView.options).toEqual(ex.options);
    expect(publicView.hints).toEqual(ex.hints);
    expect(ex.options).not.toBe(publicView.options);
  });
});

describe("gym day keys and streaks", () => {
  it("computes timezone-aware day keys and falls back to Asia/Kolkata", () => {
    const instant = Date.parse("2026-12-21T19:00:00.000Z");
    expect(dayKeyForTimeZone("Asia/Kolkata", instant)).toBe("2026-12-22");
    expect(dayKeyForTimeZone("UTC", instant)).toBe("2026-12-21");
    expect(dayKeyForTimeZone("America/Los_Angeles", instant)).toBe("2026-12-21");
    expect(dayKeyForTimeZone("Not/AZone", instant)).toBe("2026-12-22");
    expect(resolveGymTimeZone("  UTC ")).toBe("UTC");
    expect(resolveGymTimeZone("bogus")).toBe("Asia/Kolkata");
    expect(resolveGymTimeZone(null)).toBe("Asia/Kolkata");
  });

  it("validates and adds days across month/year boundaries", () => {
    expect(isValidGymDayKey("2026-12-31")).toBe(true);
    expect(isValidGymDayKey("2026-02-29")).toBe(false);
    expect(isValidGymDayKey("2026-13-01")).toBe(false);
    expect(addDaysToDayKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDayKey("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("computes current and longest streaks with yesterday grace and future filtering", () => {
    expect(computeDayStreaks([], "2026-12-21")).toEqual({ current: 0, longest: 0 });
    expect(
      computeDayStreaks(["2026-12-19", "2026-12-20", "2026-12-21"], "2026-12-21")
    ).toEqual({ current: 3, longest: 3 });
    expect(
      computeDayStreaks(["2026-12-20"], "2026-12-21")
    ).toEqual({ current: 1, longest: 1 });
    expect(
      computeDayStreaks(["2026-12-18", "2026-12-19", "2026-12-21"], "2026-12-21")
    ).toEqual({ current: 1, longest: 2 });
    expect(
      computeDayStreaks(["2026-12-19", "2026-12-20", "2026-12-22"], "2026-12-21")
    ).toEqual({ current: 2, longest: 2 });
  });
});

describe("gym daily selection", () => {
  const library: GymExercise[] = [
    exercise({ id: "b1", difficulty: "beginner", kind: "predict", topic: "math" }),
    exercise({ id: "b2", difficulty: "beginner", kind: "debug", topic: "arrays" }),
    exercise({ id: "e1", difficulty: "easy", kind: "edge", topic: "strings" }),
    exercise({ id: "e2", difficulty: "easy", kind: "complexity", topic: "sorting" }),
    exercise({ id: "m1", difficulty: "medium", kind: "fix", topic: "dp" }),
    exercise({ id: "m2", difficulty: "medium", kind: "debug", topic: "graphs" }),
    exercise({ id: "h1", difficulty: "hard", kind: "predict", topic: "trees" }),
    exercise({ id: "h2", difficulty: "hard", kind: "edge", topic: "math" }),
    exercise({ id: "el1", difficulty: "elite", kind: "complexity", topic: "graphs" }),
    exercise({ id: "el2", difficulty: "elite", kind: "fix", topic: "dp" }),
  ];

  it("is deterministic, unique, and balanced across daily bands", () => {
    const first = selectDailyExercises(library, "2026-12-21");
    const reversed = selectDailyExercises([...library].reverse(), "2026-12-21");
    expect(first.map((item) => item.id)).toEqual(reversed.map((item) => item.id));
    expect(first).toHaveLength(3);
    expect(new Set(first.map((item) => item.id)).size).toBe(3);
    expect(["beginner", "easy"]).toContain(first[0].difficulty);
    expect(["easy", "medium"]).toContain(first[1].difficulty);
    expect(["hard", "elite"]).toContain(first[2].difficulty);
    expect(new Set(first.map((item) => item.kind)).size).toBe(3);
  });

  it("changes selection across days and skips inactive exercises", () => {
    const ids = new Set<string>();
    for (const day of ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]) {
      for (const item of selectDailyExercises(library, day)) ids.add(item.id);
    }
    expect(ids.size).toBeGreaterThan(3);
    const onlyActive = selectDailyExercises(
      library.map((item) => (item.id === "b1" ? { ...item, active: false } : item)),
      "2026-12-21"
    );
    expect(onlyActive.some((item) => item.id === "b1")).toBe(false);
    expect(selectDailyExercises([], "2026-12-21")).toEqual([]);
  });
});

describe("gym progress", () => {
  it("aggregates accuracy, mastery, daily completion, and recent attempts", () => {
    const exercises = [
      exercise({ id: "a", topic: "arrays", kind: "predict" }),
      exercise({ id: "b", topic: "arrays", kind: "debug", difficulty: "medium" }),
      exercise({ id: "c", topic: "dp", kind: "fix", difficulty: "hard" }),
      exercise({ id: "d", topic: "dp", kind: "edge", difficulty: "easy" }),
    ];
    const attempts: GymAttemptRecord[] = [
      {
        exerciseId: "a",
        correct: true,
        hintsUsed: 0,
        elapsedSeconds: 30,
        source: "daily",
        dayKey: "2026-12-20",
        createdAt: "2026-12-20T10:00:00.000Z",
      },
      {
        exerciseId: "a",
        correct: true,
        hintsUsed: 0,
        elapsedSeconds: 20,
        source: "daily",
        dayKey: "2026-12-21",
        createdAt: "2026-12-21T10:00:00.000Z",
      },
      {
        exerciseId: "b",
        correct: false,
        hintsUsed: 1,
        elapsedSeconds: 60,
        source: "practice",
        dayKey: "2026-12-21",
        createdAt: "2026-12-21T10:05:00.000Z",
      },
      {
        exerciseId: "b",
        correct: true,
        hintsUsed: 0,
        elapsedSeconds: 40,
        source: "daily",
        dayKey: "2026-12-21",
        createdAt: "2026-12-21T10:06:00.000Z",
      },
      {
        exerciseId: "c",
        correct: true,
        hintsUsed: 2,
        elapsedSeconds: 120,
        source: "daily",
        dayKey: "2026-12-21",
        createdAt: "2026-12-21T10:10:00.000Z",
      },
      {
        exerciseId: "removed",
        correct: true,
        hintsUsed: 0,
        elapsedSeconds: 10,
        source: "practice",
        dayKey: "2026-12-21",
        createdAt: "2026-12-21T10:11:00.000Z",
      },
    ];
    const progress = buildGymProgress({
      exercises,
      attempts,
      todayKey: "2026-12-21",
      dailyExerciseIds: ["a", "b", "c"],
      recentLimit: 3,
    });

    expect(progress.totalAttempts).toBe(6);
    expect(progress.correctAttempts).toBe(5);
    expect(progress.accuracyPercent).toBe(83);
    expect(progress.solvedExercises).toBe(4);
    expect(progress.totalExercises).toBe(4);
    expect(progress.streakCurrent).toBe(2);
    expect(progress.streakLongest).toBe(2);
    expect(progress.dailyComplete).toBe(true);
    expect(progress.dailyCorrectCount).toBe(3);
    expect(progress.dailyTotal).toBe(3);
    expect(progress.topics).toEqual([
      { topic: "arrays", total: 2, attempted: 2, solved: 2, masteryPercent: 100 },
      { topic: "dp", total: 2, attempted: 1, solved: 1, masteryPercent: 50 },
    ]);
    expect(progress.recentAttempts).toHaveLength(3);
    expect(progress.recentAttempts.every((item) => item.exerciseId !== "removed")).toBe(true);
  });

  it("handles empty attempts and incomplete daily sets", () => {
    const progress = buildGymProgress({
      exercises: [exercise()],
      attempts: [],
      todayKey: "2026-12-21",
      dailyExerciseIds: ["ex-1"],
    });
    expect(progress.accuracyPercent).toBe(0);
    expect(progress.streakCurrent).toBe(0);
    expect(progress.dailyComplete).toBe(false);
    expect(progress.dailyCorrectCount).toBe(0);
    expect(progress.dailyTotal).toBe(1);
  });
});
