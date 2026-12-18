import type { Contest } from "./contestService";
import { getUpcomingContests } from "./contestSchedule";

/**
 * Pick the contest shown in the shell's "Next up" card. Prefers the first
 * non-practice / non-experimental round and falls back to the soonest one.
 */
export function selectSidebarContest(contests: readonly Contest[]): Contest | null {
  return (
    contests.find((contest) => !/weekday|beta|trial|practice/i.test(contest.name)) ??
    contests[0] ??
    null
  );
}

/**
 * Safe loader for layouts: a schedule/source failure should never prevent a
 * signed-in page from rendering its shell.
 */
export async function loadSidebarContest(): Promise<Contest | null> {
  try {
    return selectSidebarContest(await getUpcomingContests());
  } catch (error) {
    console.error(
      "[appShell] Could not load next contest for sidebar:",
      error instanceof Error ? error.message : error
    );
    return null;
  }
}
