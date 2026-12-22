import { describe, expect, it } from "vitest";
import {
  arenaProblemPublicView,
  isArenaCodeLanguage,
  isArenaCodeVerdict,
  selectArenaCodeProblems,
  validateArenaJudgeCompleteInput,
  validateCodeSubmissionInput,
  type ArenaCodeProblem,
} from "./arenaCode";
import {
  ARENA_CODE_SEED,
  ARENA_CODE_SEED_STATS,
  validateArenaCodeSeed,
} from "./arenaCodeSeed";
import { validateArenaContestInput } from "./arena";

describe("code problem seed library", () => {
  it("contains 12 valid original problems with samples and hidden tests", () => {
    expect(ARENA_CODE_SEED).toHaveLength(12);
    expect(ARENA_CODE_SEED_STATS.sampleTests).toBe(24);
    expect(ARENA_CODE_SEED_STATS.hiddenTests).toBe(48);
    expect(validateArenaCodeSeed(ARENA_CODE_SEED)).toEqual([]);
    expect(ARENA_CODE_SEED.some((entry) => entry.problem.difficulty === "beginner")).toBe(true);
    expect(ARENA_CODE_SEED.some((entry) => entry.problem.difficulty === "hard")).toBe(true);
  });

  it("flags broken seed entries", () => {
    const broken = {
      problem: {
        ...ARENA_CODE_SEED[0].problem,
        id: "Bad ID",
        starterCode: { cpp: "x" },
        timeLimitMs: 50,
      },
      tests: [{ input: "1", output: "1", isSample: true }],
    };
    const problems = validateArenaCodeSeed([broken]);
    expect(problems.some((item) => item.includes("lowercase slug"))).toBe(true);
    expect(problems.some((item) => item.includes("starter code"))).toBe(true);
    expect(problems.some((item) => item.includes("timeLimitMs"))).toBe(true);
    expect(problems.some((item) => item.includes("sample tests"))).toBe(true);
    expect(problems.some((item) => item.includes("hidden tests"))).toBe(true);
  });
});

describe("code submission validation", () => {
  it("accepts valid submissions and rejects invalid language/id/code", () => {
    const ok = validateCodeSubmissionInput({
      problemId: "code-run-length",
      language: "python",
      sourceCode: "print(input())",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.problemId).toBe("code-run-length");
      expect(ok.value.language).toBe("python");
    }
    expect(validateCodeSubmissionInput({ problemId: "Bad ID", language: "cpp", sourceCode: "x" }).ok).toBe(false);
    expect(validateCodeSubmissionInput({ problemId: "code-run-length", language: "ruby", sourceCode: "x" }).ok).toBe(false);
    expect(validateCodeSubmissionInput({ problemId: "code-run-length", language: "cpp", sourceCode: "   " }).ok).toBe(false);
    expect(
      validateCodeSubmissionInput({
        problemId: "code-run-length",
        language: "cpp",
        sourceCode: "x".repeat(65_537),
      }).ok
    ).toBe(false);
    expect(isArenaCodeLanguage("javascript")).toBe(true);
    expect(isArenaCodeLanguage("java")).toBe(false);
    expect(isArenaCodeVerdict("accepted")).toBe(true);
    expect(isArenaCodeVerdict("bogus")).toBe(false);
  });

  it("validates worker completion payloads", () => {
    const ok = validateArenaJudgeCompleteInput({
      submissionId: 12,
      verdict: "accepted",
      passedTests: 6,
      totalTests: 6,
      runtimeMs: 42,
      message: "  ",
      workerId: "worker-test",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.message).toBeNull();
      expect(ok.value.submissionId).toBe(12);
    }
    expect(validateArenaJudgeCompleteInput({ submissionId: 0, verdict: "accepted", passedTests: 0, totalTests: 0, runtimeMs: 0, workerId: "w" }).ok).toBe(false);
    expect(validateArenaJudgeCompleteInput({ submissionId: 1, verdict: "nope", passedTests: 0, totalTests: 0, runtimeMs: 0, workerId: "w" }).ok).toBe(false);
    expect(validateArenaJudgeCompleteInput({ submissionId: 1, verdict: "wrong_answer", passedTests: 4, totalTests: 3, runtimeMs: 0, workerId: "w" }).ok).toBe(false);
    expect(validateArenaJudgeCompleteInput({ submissionId: 1, verdict: "accepted", passedTests: 1, totalTests: 1, runtimeMs: -1, workerId: "w" }).ok).toBe(false);
    expect(validateArenaJudgeCompleteInput({ submissionId: 1, verdict: "accepted", passedTests: 1, totalTests: 1, runtimeMs: 1 }).ok).toBe(false);
  });
});

describe("code problem public view and selection", () => {
  const problems: ArenaCodeProblem[] = ARENA_CODE_SEED.map((entry) => entry.problem);

  it("hides hidden tests and internal fields in public views", () => {
    const entry = ARENA_CODE_SEED[0];
    const view = arenaProblemPublicView(entry.problem, {
      points: 100,
      position: 0,
      samples: [
        { input: "10\n", output: "33\n" },
        { input: "1\n", output: "0\n" },
      ],
    }) as unknown as Record<string, unknown>;
    expect(view.points).toBe(100);
    expect(view.samples).toHaveLength(2);
    expect(view.starterCode).toHaveProperty("cpp");
    expect(view.tests).toBeUndefined();
    expect(view.active).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain("999999999");
  });

  it("selects deterministic unique code problems respecting mix", () => {
    const first = selectArenaCodeProblems(problems, {
      mix: "balanced",
      count: 3,
      seed: "code-contest-1",
    });
    const again = selectArenaCodeProblems([...problems].reverse(), {
      mix: "balanced",
      count: 3,
      seed: "code-contest-1",
    });
    expect(first.map((item) => item.id)).toEqual(again.map((item) => item.id));
    expect(first).toHaveLength(3);
    expect(new Set(first.map((item) => item.id)).size).toBe(3);
    expect(["beginner", "easy"]).toContain(first[0].difficulty);
    expect(["easy", "medium"]).toContain(first[1].difficulty);
    expect(["hard", "elite"]).toContain(first[2].difficulty);

    const beginner = selectArenaCodeProblems(problems, {
      mix: "beginner",
      count: 3,
      seed: "code-contest-2",
    });
    expect(beginner.every((item) => item.difficulty !== "hard")).toBe(true);
    expect(selectArenaCodeProblems([], { mix: "balanced", count: 3, seed: "x" })).toEqual([]);
  });
});

describe("arena contest code track validation", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  const base = {
    title: "Code Sprint",
    startsAt: "2026-12-21T12:10:00.000Z",
    endsAt: "2026-12-21T12:40:00.000Z",
  };

  it("accepts code track with mix or manual problem ids", () => {
    const auto = validateArenaContestInput({ ...base, track: "code", mix: "balanced", count: 3 }, now);
    expect(auto.ok).toBe(true);
    if (auto.ok) {
      expect(auto.value.track).toBe("code");
      expect(auto.value.exerciseIds).toBeNull();
      expect(auto.value.problemIds).toBeNull();
    }
    const manual = validateArenaContestInput(
      {
        ...base,
        track: "code",
        problemIds: ["code-run-length", "code-max-subarray", "code-pair-sum-count", "code-run-length"],
      },
      now
    );
    expect(manual.ok).toBe(true);
    if (manual.ok) {
      expect(manual.value.problemIds).toEqual([
        "code-run-length",
        "code-max-subarray",
        "code-pair-sum-count",
      ]);
    }
  });

  it("rejects mixed track fields and invalid code problem lists", () => {
    expect(
      validateArenaContestInput(
        { ...base, track: "code", exerciseIds: ["beginner-floor-mod", "easy-prefix-sum", "medium-factorial-recursion"] },
        now
      ).ok
    ).toBe(false);
    expect(
      validateArenaContestInput(
        { ...base, track: "exercises", exerciseIds: null, problemIds: ["code-run-length", "code-max-subarray", "code-pair-sum-count"] },
        now
      ).ok
    ).toBe(false);
    expect(validateArenaContestInput({ ...base, track: "code", problemIds: ["only-one", "only-two"] }, now).ok).toBe(false);
    expect(validateArenaContestInput({ ...base, track: "bogus" }, now).ok).toBe(false);
  });
});
