import { describe, expect, it } from "vitest";
import { selectDailyExercises } from "./gym";
import {
  GYM_SEED_EXERCISES,
  GYM_SEED_STATS,
  validateGymSeed,
} from "./gymSeed";

describe("Mastery Gym seed library", () => {
  it("contains 48 valid original exercises with the planned level spread", () => {
    expect(GYM_SEED_EXERCISES).toHaveLength(48);
    expect(GYM_SEED_STATS.byDifficulty).toEqual({
      beginner: 12,
      easy: 12,
      medium: 12,
      hard: 9,
      elite: 3,
    });
    expect(validateGymSeed(GYM_SEED_EXERCISES)).toEqual([]);
    expect(new Set(GYM_SEED_EXERCISES.map((item) => item.id)).size).toBe(48);
  });

  it("covers every kind and a broad topic range", () => {
    const kinds = new Set(GYM_SEED_EXERCISES.map((item) => item.kind));
    expect([...kinds].sort()).toEqual(["complexity", "debug", "edge", "fix", "predict"]);
    const topics = new Set(GYM_SEED_EXERCISES.map((item) => item.topic));
    expect(topics.size).toBeGreaterThanOrEqual(12);
    const choice = GYM_SEED_EXERCISES.filter((item) => item.responseMode === "choice");
    const text = GYM_SEED_EXERCISES.filter((item) => item.responseMode === "text");
    expect(choice.length).toBeGreaterThan(10);
    expect(text.length).toBeGreaterThan(10);
  });

  it("supports the three Daily Radar bands across days", () => {
    for (const day of ["2026-12-21", "2026-12-22", "2026-12-23", "2026-01-01"]) {
      const daily = selectDailyExercises(GYM_SEED_EXERCISES, day);
      expect(daily).toHaveLength(3);
      expect(new Set(daily.map((item) => item.id)).size).toBe(3);
      expect(["beginner", "easy"]).toContain(daily[0].difficulty);
      expect(["easy", "medium"]).toContain(daily[1].difficulty);
      expect(["hard", "elite"]).toContain(daily[2].difficulty);
      expect(new Set(daily.map((item) => item.kind)).size).toBeGreaterThanOrEqual(2);
    }
  });

  it("flags invalid seed entries", () => {
    const broken = {
      ...GYM_SEED_EXERCISES[0],
      id: "Bad ID",
      hints: ["only one"],
      acceptedAnswers: [],
      responseMode: "text" as const,
    };
    const problems = validateGymSeed([broken, broken]);
    expect(problems.some((problem) => problem.includes("lowercase slug"))).toBe(true);
    expect(problems.some((problem) => problem.includes("duplicate id"))).toBe(true);
    expect(problems.some((problem) => problem.includes("2-3 hints"))).toBe(true);
    expect(problems.some((problem) => problem.includes("acceptedAnswers"))).toBe(true);
  });
});
