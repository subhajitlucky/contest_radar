import { describe, expect, it } from "vitest";
import {
  ADVANCED_PRACTICE_SETS,
  CORE_PRACTICE_SETS,
  PRACTICE_PROBLEM_COUNT,
  PRACTICE_SETS,
  parsePracticeProgress,
  practiceSetProgress,
  practiceSetTitle,
} from "./practiceSets";

describe("practice set catalog", () => {
  it("has a balanced curated core and advanced catalog", () => {
    expect(PRACTICE_SETS).toHaveLength(28);
    expect(CORE_PRACTICE_SETS).toHaveLength(19);
    expect(ADVANCED_PRACTICE_SETS).toHaveLength(9);
    expect(PRACTICE_PROBLEM_COUNT).toBe(168);
    expect(PRACTICE_SETS.every((set) => set.problems.length >= 5 && set.problems.length <= 8)).toBe(true);
  });

  it("orders sets and keeps prerequisites earlier in the sequence", () => {
    const orderById = new Map(PRACTICE_SETS.map((set) => [set.id, set.order]));
    expect(PRACTICE_SETS.map((set) => set.order)).toEqual(
      Array.from({ length: PRACTICE_SETS.length }, (_, index) => index + 1),
    );
    const ids = new Set<string>();
    for (const set of PRACTICE_SETS) {
      expect(ids.has(set.id)).toBe(false);
      ids.add(set.id);
      for (const prerequisite of set.prerequisites) {
        expect(orderById.has(prerequisite)).toBe(true);
        expect(orderById.get(prerequisite)!).toBeLessThan(set.order);
      }
    }
  });

  it("marks only the final problem as the checkpoint and uses unique problem ids", () => {
    const seen = new Set<string>();
    for (const set of PRACTICE_SETS) {
      set.problems.forEach((problem, index) => {
        expect(problem.checkpoint).toBe(index === set.problems.length - 1);
        expect(seen.has(problem.id)).toBe(false);
        seen.add(problem.id);
      });
    }
    expect(seen.size).toBe(PRACTICE_PROBLEM_COUNT);
  });

  it("links every problem to its expected external platform host", () => {
    const hosts = {
      codeforces: "codeforces.com",
      cses: "cses.fi",
      atcoder: "atcoder.jp",
      leetcode: "leetcode.com",
    } as const;
    for (const set of PRACTICE_SETS) {
      expect(set.topics.length).toBeGreaterThanOrEqual(2);
      expect(set.targetRating.length).toBeGreaterThan(0);
      for (const problem of set.problems) {
        const url = new URL(problem.url);
        expect(url.protocol).toBe("https:");
        expect(url.hostname).toBe(hosts[problem.platformKey]);
        expect(url.pathname.length).toBeGreaterThan(1);
        expect(["easy", "medium", "hard"]).toContain(problem.difficulty);
      }
    }
  });
});

describe("practice progress helpers", () => {
  it("parses saved progress defensively and drops unknown ids", () => {
    expect(parsePracticeProgress(null)).toEqual([]);
    expect(parsePracticeProgress("not json")).toEqual([]);
    expect(parsePracticeProgress('{"a":1}')).toEqual([]);
    const [first, second] = PRACTICE_SETS[0].problems;
    const raw = JSON.stringify([first.id, "unknown-id", first.id, 42, second.id]);
    expect(parsePracticeProgress(raw)).toEqual([first.id, second.id]);
  });

  it("computes per-set progress and resolves prerequisite titles", () => {
    const set = PRACTICE_SETS[0];
    const ids = new Set(set.problems.slice(0, 2).map((problem) => problem.id));
    expect(practiceSetProgress(set, ids)).toBe(2);
    expect(practiceSetProgress(set, new Set())).toBe(0);
    expect(practiceSetTitle("arrays-prefix-sums")).toBe(set.title);
    expect(practiceSetTitle("missing")).toBe("missing");
  });
});
