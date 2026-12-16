export const FRESH_WINDOW_MS = 15 * 60 * 1000;

export type RefreshFreshnessState = "fresh" | "stale" | "unknown";

export type RefreshFreshness = {
  label: string;
  state: RefreshFreshnessState;
};

/**
 * Describes the last recorded source refresh without inventing a timestamp when
 * none is available. The clock is passed in so callers can keep the label live.
 */
export function refreshFreshness(
  lastRefreshAt: string | null | undefined,
  now: number,
): RefreshFreshness {
  if (!lastRefreshAt) {
    return { label: "Live sources", state: "unknown" };
  }

  const timestamp = new Date(lastRefreshAt).getTime();
  if (!Number.isFinite(timestamp)) {
    return { label: "Live sources", state: "unknown" };
  }

  const age = Math.max(0, now - timestamp);
  let relative = "just now";
  if (age >= 86_400_000) {
    relative = `${Math.floor(age / 86_400_000)}d ago`;
  } else if (age >= 3_600_000) {
    relative = `${Math.floor(age / 3_600_000)}h ago`;
  } else if (age >= 60_000) {
    relative = `${Math.floor(age / 60_000)}m ago`;
  }

  return {
    label: `Sources refreshed ${relative}`,
    state: age <= FRESH_WINDOW_MS ? "fresh" : "stale",
  };
}
