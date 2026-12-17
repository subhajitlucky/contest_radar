import { NextResponse } from "next/server";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export const CF_HANDLE_REQUIRED_CREATE =
  "Link your Codeforces handle in Profile before creating a watch room.";
export const CF_HANDLE_REQUIRED_JOIN =
  "Link your Codeforces handle in Profile before joining a watch room.";
export const OWNER_CLOSE_ERROR = "Owner must close the room.";
export const OWNER_ONLY_CLOSE_ERROR =
  "Only the room owner can close this room.";

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export function serviceUnavailable(): NextResponse {
  return jsonNoStore(
    { ok: false, error: "Watch rooms are not configured." },
    503,
  );
}

export function signInRequired(): NextResponse {
  return jsonNoStore({ ok: false, error: "Sign in first." }, 401);
}

export function invalidOrigin(): NextResponse {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export function roomNotFound(): NextResponse {
  return jsonNoStore({ ok: false, error: "Watch room not found." }, 404);
}

export function cfHandleRequired(message: string): NextResponse {
  return jsonNoStore(
    { ok: false, code: "cf_handle_required", error: message },
    400,
  );
}

export function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: unknown }).code === "23505",
  );
}

export function logWatchRouteError(scope: string, error: unknown): void {
  console.error(
    `[${scope}] failed:`,
    error instanceof Error ? error.message : error,
  );
}

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function toIso(value: Date | string): string {
  return new Date(value).toISOString();
}

export function toIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
