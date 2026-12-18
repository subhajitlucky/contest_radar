import { describe, expect, it } from "vitest";
import {
  classifyContestChange,
  contestChangeMessage,
  contestChangePushPayload,
  type SnapshotChangeRow,
} from "./contestChangeAlerts";
import type { ContestRecord } from "./contestDiff";

function record(overrides: Partial<ContestRecord> = {}): ContestRecord {
  return {
    platform: "codeforces",
    contestId: "2277",
    name: "Codeforces Round 2277 (Div. 2)",
    url: "https://codeforces.com/contest/2277",
    startTime: "2026-12-20T14:05:00.000Z",
    endTime: "2026-12-20T16:05:00.000Z",
    durationMinutes: 120,
    type: "Div. 2",
    difficulty: "Medium-Hard",
    participants: 8000,
    description: "Standard contest",
    isActive: true,
    ...overrides,
  };
}

function row(overrides: Partial<SnapshotChangeRow> = {}): SnapshotChangeRow {
  return {
    id: "42",
    platform: "codeforces",
    contest_id: "2277",
    change_type: "updated",
    snapshot_at: "2026-12-18T10:00:00.000Z",
    previous: record(),
    current: record(),
    ...overrides,
  };
}

describe("contest change classification", () => {
  const now = Date.parse("2026-12-18T10:00:00.000Z");

  it("classifies a start-time shift as moved", () => {
    const change = classifyContestChange(
      row({
        current: record({
          startTime: "2026-12-20T15:05:00.000Z",
          endTime: "2026-12-20T17:05:00.000Z",
        }),
      }),
      now
    );
    expect(change).not.toBeNull();
    expect(change?.kind).toBe("moved");
    expect(change?.previousStart).toBe("2026-12-20T14:05:00.000Z");
    expect(change?.nextStart).toBe("2026-12-20T15:05:00.000Z");
  });

  it("classifies name/link changes as updated", () => {
    const change = classifyContestChange(
      row({ current: record({ name: "Codeforces Round 2277 (Div. 1 + Div. 2)" }) }),
      now
    );
    expect(change?.kind).toBe("updated");
  });

  it("ignores cosmetic updates, added contests, and malformed snapshots", () => {
    expect(
      classifyContestChange(
        row({
          previous: record({ participants: 8000 }),
          current: record({ participants: 9000, description: "Updated" }),
        }),
        now
      )
    ).toBeNull();
    expect(
      classifyContestChange(
        row({ change_type: "added", previous: null, current: record() }),
        now
      )
    ).toBeNull();
    expect(
      classifyContestChange(row({ change_type: "removed", previous: null, current: null }), now)
    ).toBeNull();
  });

  it("classifies future removals as cancelled and ignores finished rounds", () => {
    const future = classifyContestChange(
      row({ change_type: "removed", current: null }),
      now
    );
    expect(future?.kind).toBe("cancelled");

    const past = classifyContestChange(
      row({
        change_type: "removed",
        previous: record({
          startTime: "2026-12-10T14:05:00.000Z",
          endTime: "2026-12-10T16:05:00.000Z",
        }),
        current: null,
      }),
      now
    );
    expect(past).toBeNull();
  });
});

describe("contest change messages", () => {
  const moved = classifyContestChange(
    row({
      current: record({
        startTime: "2026-12-20T15:05:00.000Z",
        endTime: "2026-12-20T17:05:00.000Z",
      }),
    }),
    Date.parse("2026-12-18T10:00:00.000Z")
  )!;
  const cancelled = classifyContestChange(
    row({ change_type: "removed", current: null }),
    Date.parse("2026-12-18T10:00:00.000Z")
  )!;

  it("builds a moved email with old and new IST times and unsubscribe link", () => {
    const message = contestChangeMessage(
      moved,
      "https://contestradar.vercel.app/api/alerts/unsubscribe?token=t"
    );
    expect(message.subject).toBe("Contest moved: Codeforces Round 2277 (Div. 2)");
    expect(message.text).toContain("→");
    expect(message.text).toContain("IST");
    expect(message.text).toContain("https://codeforces.com/contest/2277");
    expect(message.text).toContain("unsubscribe?token=t");
  });

  it("builds a cancellation message and push payload", () => {
    const message = contestChangeMessage(cancelled);
    expect(message.subject).toContain("removed");
    expect(message.text).toContain("no longer listed");
    expect(message.text).toContain("Previously scheduled:");
    const push = contestChangePushPayload(cancelled);
    expect(push.title).toContain("Contest removed");
    expect(push.url).toBe("https://codeforces.com/contest/2277");
  });
});
