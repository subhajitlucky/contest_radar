import { describe, expect, it } from "vitest";
import {
  canAgentBridgeSubmit,
  isArenaCodeRunVerdict,
  normalizeRunOutput,
  outputsMatch,
  truncateRunOutput,
  validateArenaCodeRunInput,
  validateArenaJudgeRunCompleteInput,
} from "./arenaStudio";

describe("Arena Studio run validation", () => {
  const base = {
    problemId: "code-multiples-sum",
    language: "python",
    sourceCode: "print(33)",
  };

  it("validates sample and custom run payloads with explicit defaults", () => {
    expect(validateArenaCodeRunInput({ ...base, mode: "sample" })).toEqual({
      ok: true,
      value: {
        ...base,
        mode: "sample",
        sampleIndex: 0,
        customInput: null,
      },
    });
    expect(validateArenaCodeRunInput({ ...base, mode: "sample", sampleIndex: 1 })).toMatchObject({
      ok: true,
      value: { sampleIndex: 1, customInput: null },
    });
    expect(validateArenaCodeRunInput({ ...base, mode: "custom", customInput: "10\n" })).toEqual({
      ok: true,
      value: { ...base, mode: "custom", sampleIndex: null, customInput: "10\n" },
    });
    expect(validateArenaCodeRunInput({ ...base, mode: "custom" })).toMatchObject({
      ok: true,
      value: { mode: "custom", customInput: "" },
    });
  });

  it("rejects invalid run payloads and enforces limits", () => {
    expect(validateArenaCodeRunInput({ ...base, mode: "batch" }).ok).toBe(false);
    expect(validateArenaCodeRunInput({ ...base, mode: "sample", sampleIndex: -1 }).ok).toBe(false);
    expect(validateArenaCodeRunInput({ ...base, mode: "sample", sampleIndex: 1.5 }).ok).toBe(false);
    expect(validateArenaCodeRunInput({ ...base, mode: "custom", customInput: 123 }).ok).toBe(false);
    expect(
      validateArenaCodeRunInput({ ...base, mode: "custom", customInput: "x".repeat(10_001) }).ok
    ).toBe(false);
    expect(validateArenaCodeRunInput({ ...base, mode: "sample", sourceCode: "  " }).ok).toBe(false);
  });

  it("validates worker run completion payloads", () => {
    const valid = {
      runId: 7,
      verdict: "ok",
      output: "33\n",
      message: "Sample passed.",
      runtimeMs: 12.4,
      workerId: "worker-1",
    };
    expect(validateArenaJudgeRunCompleteInput(valid)).toEqual({
      ok: true,
      value: {
        runId: 7,
        verdict: "ok",
        output: "33\n",
        message: "Sample passed.",
        runtimeMs: 12,
        workerId: "worker-1",
      },
    });
    expect(validateArenaJudgeRunCompleteInput({ ...valid, output: null, message: null })).toMatchObject({
      ok: true,
      value: { output: null, message: null },
    });
    expect(validateArenaJudgeRunCompleteInput({ ...valid, runId: 0 }).ok).toBe(false);
    expect(validateArenaJudgeRunCompleteInput({ ...valid, verdict: "accepted" }).ok).toBe(false);
    expect(validateArenaJudgeRunCompleteInput({ ...valid, runtimeMs: -1 }).ok).toBe(false);
    expect(validateArenaJudgeRunCompleteInput({ ...valid, workerId: "" }).ok).toBe(false);
    expect(isArenaCodeRunVerdict("ok")).toBe(true);
    expect(isArenaCodeRunVerdict("accepted")).toBe(false);
  });

  it("normalizes output and compares sample outputs host-side", () => {
    expect(normalizeRunOutput("33\r\n")).toBe("33");
    expect(normalizeRunOutput("a  \n b\t\n\n")).toBe("a\n b");
    expect(outputsMatch("YES\n", "YES")).toBe(true);
    expect(outputsMatch("YES \r\n", "YES\n")).toBe(true);
    expect(outputsMatch("yes", "YES")).toBe(false);
    expect(truncateRunOutput("abcdef", 4)).toBe("abc…");
    expect(truncateRunOutput("abc", 4)).toBe("abc");
  });

  it("only allows Agent Bridge on agent-allowed contests", () => {
    expect(canAgentBridgeSubmit("agent-allowed")).toBe(true);
    expect(canAgentBridgeSubmit("human-only")).toBe(false);
    expect(canAgentBridgeSubmit("ai-assisted")).toBe(false);
    expect(canAgentBridgeSubmit("limited-ai")).toBe(false);
  });
});
