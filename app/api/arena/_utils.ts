import { NextResponse } from "next/server";
import { ARENA_STORAGE_NOT_READY_ERROR, isMissingRelationError } from "@/lib/arenaStore";
import type { ArenaContest, ArenaContestSummary } from "@/lib/arena";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function serviceUnavailable(): NextResponse {
  return jsonNoStore({ ok: false, error: "Accounts are not configured." }, 503);
}

export function signInRequired(): NextResponse {
  return jsonNoStore({ ok: false, error: "Sign in first." }, 401);
}

export function invalidOrigin(): NextResponse {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export function arenaStorageNotReady(): NextResponse {
  return jsonNoStore({ ok: false, error: ARENA_STORAGE_NOT_READY_ERROR }, 503);
}

export function arenaErrorResponse(scope: string, error: unknown): NextResponse {
  if (isMissingRelationError(error)) {
    console.error(`[${scope}] storage missing:`, error instanceof Error ? error.message : error);
    return arenaStorageNotReady();
  }
  console.error(`[${scope}] failed:`, error instanceof Error ? error.message : error);
  return jsonNoStore({ ok: false, error: "Could not complete the arena request." }, 500);
}

export function isValidArenaSlug(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 2 &&
    value.length <= 100 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  );
}

export function publicArenaContest(contest: ArenaContest) {
  return {
    slug: contest.slug,
    title: contest.title,
    description: contest.description,
    kind: contest.kind,
    track: contest.track,
    policy: contest.policy,
    startsAt: contest.startsAt,
    endsAt: contest.endsAt,
    cancelledAt: contest.cancelledAt,
    createdAt: contest.createdAt,
  };
}

export function publicArenaContestSummary(contest: ArenaContestSummary) {
  return {
    ...publicArenaContest(contest),
    status: contest.status,
    exerciseCount: contest.exerciseCount,
    participantCount: contest.participantCount,
    hostName: contest.hostName,
  };
}
