export const PASSPORT_FIELD_META: Record<string, { label: string; note: string }> = {
  handles: {
    label: "Handles",
    note: "Linked platforms, ratings, tiers, and verified badges",
  },
  achievements: {
    label: "Achievements",
    note: "Overall level, contest count, streaks, and upsolve count",
  },
  integrity: {
    label: "Integrity",
    note: "AI-use attestations and matching contest policies",
  },
  teams: {
    label: "Teams",
    note: "Team names, roles, and join dates",
  },
  activity: {
    label: "Recent activity",
    note: "Latest rated contests, ranks, and rating deltas",
  },
  credentials: {
    label: "Published credentials",
    note: "Stable verification links for your signed skill, Arena, Daily Radar, and integrity credentials",
  },
};

export const PASSPORT_FIELD_ORDER = [
  "handles",
  "achievements",
  "integrity",
  "teams",
  "activity",
  "credentials",
] as const;
