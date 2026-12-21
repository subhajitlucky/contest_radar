import type { NextRequest } from "next/server";
import { buildCalendarAutopilotPlan, type AutopilotPlan } from "./autopilot";
import { readRecentContestChanges } from "./contestChangeAlerts";
import { getUpcomingContests } from "./contestSchedule";
import { getPool, isDatabaseConfigured } from "./db";
import { parseTimefoldOptions, type TimefoldOptionsInput } from "./timefold";

function toInput(options: ReturnType<typeof parseTimefoldOptions>): TimefoldOptionsInput {
  return {
    timeZone: options.timeZone,
    days: options.days,
    platforms: options.platforms,
    weeklyCap: options.weeklyCap,
    dailyMinutes: options.dailyMinutes,
    maxPerDay: options.maxPerDay,
    upsolveMinutes: options.upsolveMinutes,
    sleepGuard: options.sleepGuard,
    restDay: options.restDay,
  };
}

export async function loadTeamCommonDates(userId: string): Promise<string[]> {
  if (!isDatabaseConfigured()) return [];
  const pool = getPool();
  try {
    const teams = await pool.query<{ team_id: string }>(
      "SELECT team_id::text FROM team_members WHERE user_id = $1",
      [userId]
    );
    const all = new Set<string>();
    for (const team of teams.rows) {
      const [membersResult, availabilityResult] = await Promise.all([
        pool.query<{ user_id: string }>(
          "SELECT user_id::text FROM team_members WHERE team_id = $1",
          [team.team_id]
        ),
        pool.query<{ user_id: string; dates: string[] | null }>(
          "SELECT user_id::text, dates FROM team_availability WHERE team_id = $1",
          [team.team_id]
        ),
      ]);
      const byUser = new Map(
        availabilityResult.rows.map((row) => [String(row.user_id), row.dates ?? []])
      );
      const memberIds = membersResult.rows.map((row) => String(row.user_id));
      if (memberIds.length === 0) continue;
      const sets = memberIds.map((id) => new Set(byUser.get(id) ?? []));
      for (const date of sets[0]) {
        if (sets.every((set) => set.has(date))) all.add(date);
      }
    }
    return Array.from(all).sort();
  } catch (error) {
    console.error(
      "[calendar/autopilot] team availability read failed:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
}

export async function buildAutopilotForUser(
  userId: string,
  optionsInput: TimefoldOptionsInput,
  now: number = Date.now()
): Promise<AutopilotPlan> {
  const [contests, recent, teamCommonDates] = await Promise.all([
    getUpcomingContests(),
    readRecentContestChanges(8, now),
    loadTeamCommonDates(userId),
  ]);
  return buildCalendarAutopilotPlan({
    contests,
    options: optionsInput,
    now,
    teamCommonDates,
    recentChanges: recent.map((change) => ({
      kind: change.kind,
      title: change.title,
      platform: change.platform,
      contestId: change.contestId,
    })),
  });
}

export function optionsFromRequest(request: NextRequest): TimefoldOptionsInput {
  return toInput(parseTimefoldOptions(request.nextUrl.searchParams));
}
