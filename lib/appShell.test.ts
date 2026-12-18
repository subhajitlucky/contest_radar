import { describe, expect, it } from "vitest";
import { selectSidebarContest } from "./appShell";
import type { Contest } from "./contestTypes";

function contest(id: string, name: string): Contest {
  return {
    id,
    name,
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime: "2026-12-20T14:00:00.000Z",
    endTime: "2026-12-20T16:00:00.000Z",
    duration: 120,
    type: "Div. 2",
    url: `https://codeforces.com/contest/${id}`,
    phase: "BEFORE",
    isRegistrationOpen: true,
  };
}

describe("selectSidebarContest", () => {
  it("skips practice/experimental rounds for the next-up card", () => {
    const contests = [
      contest("1", "E2E Practice Round"),
      contest("2", "Weekly Beta Trial"),
      contest("3", "Codeforces Round 1024"),
    ];
    expect(selectSidebarContest(contests)?.id).toBe("3");
  });

  it("falls back to the first contest and handles empty schedules", () => {
    const contests = [contest("1", "Weekly Practice Round")];
    expect(selectSidebarContest(contests)?.id).toBe("1");
    expect(selectSidebarContest([])).toBeNull();
  });
});
