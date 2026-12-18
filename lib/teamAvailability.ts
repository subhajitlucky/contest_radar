export const TEAM_AVAILABILITY_DAYS = 7;
export const TEAM_AVAILABILITY_MAX_DAYS = 14;

function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function upcomingDateKeys(
  now: number | Date = Date.now(),
  days: number = TEAM_AVAILABILITY_DAYS
): string[] {
  const base = now instanceof Date ? now : new Date(now);
  const safe = Number.isNaN(base.getTime()) ? new Date() : base;
  const start = Date.UTC(
    safe.getUTCFullYear(),
    safe.getUTCMonth(),
    safe.getUTCDate()
  );
  const count = Math.max(1, Math.min(TEAM_AVAILABILITY_MAX_DAYS, Math.floor(days)));
  return Array.from({ length: count }, (_, index) =>
    utcDateKey(new Date(start + index * 24 * 60 * 60 * 1000))
  );
}

export function validateAvailabilityDates(
  value: unknown,
  now: number | Date = Date.now()
):
  | { ok: true; dates: string[] }
  | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: "dates must be an array of YYYY-MM-DD strings." };
  }
  const allowed = new Set(upcomingDateKeys(now, TEAM_AVAILABILITY_MAX_DAYS));
  const selected = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item)) {
      return { ok: false, error: "Each date must be in YYYY-MM-DD format." };
    }
    if (!allowed.has(item)) {
      return { ok: false, error: "Dates must fall within the next 14 days." };
    }
    selected.add(item);
  }
  return { ok: true, dates: Array.from(selected).sort() };
}

export type MemberAvailability = {
  userId: string;
  displayName: string;
  dates: string[];
};

export function computeCommonAvailability(
  members: readonly MemberAvailability[]
): { commonDates: string[]; memberCount: number } {
  if (members.length === 0) return { commonDates: [], memberCount: 0 };
  const sets = members.map((member) => new Set(member.dates));
  const first = Array.from(sets[0]).sort();
  return {
    commonDates: first.filter((date) => sets.every((set) => set.has(date))),
    memberCount: members.length,
  };
}

export function suggestedContestsOnDates<T extends { startTime: string }>(
  contests: readonly T[],
  dates: readonly string[]
): T[] {
  const allowed = new Set(dates);
  if (allowed.size === 0) return [];
  return contests.filter((contest) => allowed.has(contest.startTime.slice(0, 10)));
}
