import { NextResponse } from "next/server";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export function serviceUnavailable(): NextResponse {
  return jsonNoStore(
    { ok: false, error: "Accounts are not configured." },
    503,
  );
}

export function signInRequired(): NextResponse {
  return jsonNoStore({ ok: false, error: "Sign in first." }, 401);
}

export function invalidOrigin(): NextResponse {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export function teamNotFound(): NextResponse {
  return jsonNoStore({ ok: false, error: "Team not found." }, 404);
}

export function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: unknown }).code === "23505",
  );
}

export function logTeamRouteError(scope: string, error: unknown): void {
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
