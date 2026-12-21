import { contestKey } from "./favorites";
import { escapeICS, toICSDate } from "./ics";
import type { Contest } from "./contestTypes";
import { buildTimefoldPlan, type TimefoldOptionsInput } from "./timefold";

export type AutopilotBlockKind = "contest" | "prep" | "upsolve" | "team-slot";

export interface AutopilotBlock {
  id: string;
  kind: AutopilotBlockKind;
  title: string;
  startTime: string;
  endTime: string;
  contestKey?: string;
  contestName?: string;
  url?: string;
  notes?: string;
}

export interface AutopilotNotice {
  kind: "info" | "warning";
  message: string;
}

export interface AutopilotPlan {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  timeZone: string;
  options: ReturnType<typeof buildTimefoldPlan>["options"];
  selectedContests: Array<{
    key: string;
    name: string;
    platform: string;
    startTime: string;
    endTime: string;
    localDate: string;
    localStart: string;
    localEnd: string;
    url: string;
    teamFriendly: boolean;
  }>;
  blocks: AutopilotBlock[];
  teamCommonDates: string[];
  skippedRequests: Array<{ title: string; reason: string }>;
  notices: AutopilotNotice[];
  totals: {
    blocks: number;
    prepBlocks: number;
    upsolveBlocks: number;
    contestBlocks: number;
    plannedMinutes: number;
    clashesDodged: number;
  };
}

function addMinutes(iso: string, deltaMs: number): string | null {
  const base = Date.parse(iso);
  if (!Number.isFinite(base)) return null;
  return new Date(base + deltaMs).toISOString();
}

function overlaps(a: { startTime: string; endTime: string }, b: { startTime: string; endTime: string }): boolean {
  const aStart = Date.parse(a.startTime);
  const aEnd = Date.parse(a.endTime);
  const bStart = Date.parse(b.startTime);
  const bEnd = Date.parse(b.endTime);
  if (![aStart, aEnd, bStart, bEnd].every(Number.isFinite)) return false;
  return aStart < bEnd && bStart < aEnd;
}

export function buildCalendarAutopilotPlan(input: {
  contests: readonly Contest[];
  options?: TimefoldOptionsInput;
  now?: number;
  teamCommonDates?: readonly string[];
  recentChanges?: ReadonlyArray<{ kind: string; title: string; platform?: string; contestId?: string }>;
}): AutopilotPlan {
  const now = input.now ?? Date.now();
  const timefoldOptions: TimefoldOptionsInput = { days: 7, ...input.options };
  const plan = buildTimefoldPlan(input.contests, timefoldOptions, now);
  const prepMinutes = 30;
  const upsolveMinutes = plan.options.upsolveMinutes;
  const teamCommon = new Set(input.teamCommonDates ?? []);

  const selectedContests = plan.selected.map((item) => ({
    key: item.key || contestKey(item.contest),
    name: item.contest.name,
    platform: item.contest.platform,
    startTime: item.contest.startTime,
    endTime: item.contest.endTime,
    localDate: item.localDate,
    localStart: item.startLocalTime,
    localEnd: item.endLocalTime,
    url: item.contest.url,
    teamFriendly: teamCommon.has(item.localDate),
  }));

  const blocks: AutopilotBlock[] = [];
  const skippedRequests: Array<{ title: string; reason: string }> = [];
  const notices: AutopilotNotice[] = [];

  for (const [index, item] of plan.selected.entries()) {
    const key = item.key || contestKey(item.contest);
    blocks.push({
      id: `contest-${index}-${key}`,
      kind: "contest",
      title: item.contest.name,
      startTime: item.contest.startTime,
      endTime: item.contest.endTime,
      contestKey: key,
      contestName: item.contest.name,
      url: item.contest.url,
      notes: `${item.localDateLabel} ${item.startLocalTime}–${item.endLocalTime} (${plan.timeZoneLabel})`,
    });
  }

  const candidates: AutopilotBlock[] = [];
  for (const item of plan.selected) {
    const key = item.key || contestKey(item.contest);
    const prepStart = addMinutes(item.contest.startTime, -prepMinutes * 60000);
    if (prepStart) {
      const prepEnd = item.contest.startTime;
      if (Date.parse(prepStart) > now) {
        candidates.push({
          id: `prep-${key}`,
          kind: "prep",
          title: `Prep: ${item.contest.name}`,
          startTime: prepStart,
          endTime: prepEnd,
          contestKey: key,
          contestName: item.contest.name,
          url: item.contest.url,
          notes: "Read the format, set up templates, and review a checklist before the round.",
        });
      }
    }
    if (upsolveMinutes > 0) {
      const upsolveEnd = addMinutes(item.contest.endTime, upsolveMinutes * 60000);
      if (upsolveEnd) {
        candidates.push({
          id: `upsolve-${key}`,
          kind: "upsolve",
          title: `Upsolve buffer: ${item.contest.name}`,
          startTime: item.contest.endTime,
          endTime: upsolveEnd,
          contestKey: key,
          contestName: item.contest.name,
          url: item.contest.url,
          notes: "Review wrong submissions, write down one lesson, and queue at most one unsolved problem.",
        });
      }
    }
  }

  candidates.sort(
    (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id)
  );
  for (const candidate of candidates) {
    if (blocks.some((block) => overlaps(block, candidate))) {
      skippedRequests.push({
        title: candidate.title,
        reason: "Overlaps another contest or protected block, so the agent left it out instead of double-booking you.",
      });
      continue;
    }
    blocks.push(candidate);
  }
  blocks.sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id));

  for (const change of input.recentChanges ?? []) {
    if (change.kind === "cancelled" || change.kind === "moved" || change.kind === "updated") {
      const label = change.kind === "cancelled" ? "cancelled" : change.kind === "moved" ? "moved" : "updated";
      notices.push({
        kind: "warning",
        message: `Schedule change noticed: ${change.title} was ${label}. Verify calendar blocks before exporting.`,
      });
      if (notices.length >= 5) break;
    }
  }

  if (teamCommon.size > 0) {
    const teamFriendlyCount = selectedContests.filter((contest) => contest.teamFriendly).length;
    notices.push({
      kind: "info",
      message:
        teamFriendlyCount > 0
          ? `${teamFriendlyCount} selected round${teamFriendlyCount === 1 ? "" : "s"} fall on team-common days.`
          : "No selected rounds fall on the team's common free days yet.",
    });
  }
  if (skippedRequests.length > 0) {
    notices.push({
      kind: "info",
      message: `${skippedRequests.length} prep/upsolve block${skippedRequests.length === 1 ? "" : "s"} skipped to avoid overlap.`,
    });
  }

  const prepBlocks = blocks.filter((block) => block.kind === "prep").length;
  const upsolveBlocks = blocks.filter((block) => block.kind === "upsolve").length;
  const contestBlocks = blocks.filter((block) => block.kind === "contest").length;
  const plannedMinutes = blocks.reduce((sum, block) => {
    const ms = Date.parse(block.endTime) - Date.parse(block.startTime);
    return sum + (Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : 0);
  }, 0);

  return {
    generatedAt: new Date(now).toISOString(),
    windowStart: plan.windowStart,
    windowEnd: plan.windowEnd,
    timeZone: plan.options.timeZone,
    options: plan.options,
    selectedContests,
    blocks,
    teamCommonDates: Array.from(teamCommon).sort(),
    skippedRequests,
    notices,
    totals: {
      blocks: blocks.length,
      prepBlocks,
      upsolveBlocks,
      contestBlocks,
      plannedMinutes,
      clashesDodged: plan.totals.clashesDodged,
    },
  };
}

export function buildAutopilotIcs(plan: AutopilotPlan, now: Date = new Date()): string {
  const stamp = toICSDate(now.toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestRadar//Calendar Autopilot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:ContestRadar Autopilot",
    "X-WR-TIMEZONE:UTC",
  ];
  for (const block of plan.blocks) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeICS(block.id)}@contestradar`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toICSDate(block.startTime)}`,
      `DTEND:${toICSDate(block.endTime)}`,
      `SUMMARY:${escapeICS(block.title)}`,
      `DESCRIPTION:${escapeICS(`${block.kind}${block.notes ? ` · ${block.notes}` : ""}`)}`,
      ...(block.url ? [`URL:${escapeICS(block.url)}`] : []),
      `CATEGORIES:${escapeICS(`autopilot-${block.kind}`)}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
