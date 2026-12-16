const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function isoWeekStartMs(timestampSeconds: number): number {
  const date = new Date(timestampSeconds * 1000);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - daysSinceMonday,
  );
}

export function getWeekStreaks(timestamps: number[]): { current: number; longest: number } {
  if (timestamps.length === 0) return { current: 0, longest: 0 };

  const weeks = [...new Set(timestamps.map(isoWeekStartMs))].sort((a, b) => a - b);
  let longest = 1;
  let run = 1;

  for (let i = 1; i < weeks.length; i += 1) {
    if (weeks[i] - weeks[i - 1] === WEEK_MS) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }

  const present = new Set(weeks);
  let cursor = isoWeekStartMs(Date.now() / 1000);
  if (!present.has(cursor)) cursor -= WEEK_MS;

  let current = 0;
  while (present.has(cursor)) {
    current += 1;
    cursor -= WEEK_MS;
  }

  return { current, longest: Math.max(longest, current) };
}
