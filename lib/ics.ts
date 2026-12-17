import type { Contest } from "@/lib/contestService";
import { buildValarmLines, type CommunityCalendarEvent } from "@/lib/community";

export function toICSDate(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function escapeICS(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function toEvent(contest: Contest, stamp: string): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${contest.platformKey}-${contest.id}@contestradar`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${toICSDate(contest.startTime)}`,
    `DTEND:${toICSDate(contest.endTime)}`,
    `SUMMARY:${escapeICS(`${contest.name} (${contest.platform})`)}`,
    `DESCRIPTION:${escapeICS(
      [
        contest.description ?? "",
        `Duration: ${contest.duration} minutes`,
        `Type: ${contest.type}`,
      ]
        .filter(Boolean)
        .join("\n")
    )}`,
    `URL:${contest.url}`,
    "END:VEVENT",
  ];
}

export function buildCommunityEventLines(
  event: CommunityCalendarEvent,
  stamp: string
): string[] {
  const description = [
    event.organizer ? `Organizer: ${event.organizer}` : "",
    event.description,
    event.url,
  ]
    .filter((line) => line.trim().length > 0)
    .join("\n");

  return [
    "BEGIN:VEVENT",
    `UID:community-${event.id}@contestradar`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${toICSDate(event.startTime)}`,
    `DTEND:${toICSDate(event.endTime)}`,
    `SUMMARY:${escapeICS(event.title)}`,
    `DESCRIPTION:${escapeICS(description)}`,
    `URL:${event.url}`,
    `LOCATION:${escapeICS(event.location ?? "")}`,
    `CATEGORIES:${event.tags.map((tag) => escapeICS(tag)).join(",")}`,
    ...buildValarmLines({
      triggerMinutes: 60,
      description: "Contest starts in 1 hour",
    }),
    "END:VEVENT",
  ];
}

export function buildCalendar(
  contests: Contest[],
  stamp: string,
  calendarName = "ContestRadar"
): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestRadar//Contest Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeICS(calendarName)}`,
    "X-WR-TIMEZONE:UTC",
    ...contests.flatMap((contest) => toEvent(contest, stamp)),
    "END:VCALENDAR",
  ].join("\r\n");
}

export function buildCommunityContestCalendar(
  events: CommunityCalendarEvent[],
  stamp: string,
  calendarName = "ContestRadar Community Contests"
): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestRadar//Community Contests Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeICS(calendarName)}`,
    "X-WR-TIMEZONE:UTC",
    ...events.flatMap((event) => buildCommunityEventLines(event, stamp)),
    "END:VCALENDAR",
  ].join("\r\n");
}

export function buildCalendarWithCommunity(
  contests: Contest[],
  communityEvents: CommunityCalendarEvent[],
  stamp: string,
  calendarName = "ContestRadar"
): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestRadar//Contest Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeICS(calendarName)}`,
    "X-WR-TIMEZONE:UTC",
    ...contests.flatMap((contest) => toEvent(contest, stamp)),
    ...communityEvents.flatMap((event) => buildCommunityEventLines(event, stamp)),
    "END:VCALENDAR",
  ].join("\r\n");
}
