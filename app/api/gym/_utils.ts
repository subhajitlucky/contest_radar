import { NextResponse } from "next/server";
import { isMissingRelationError } from "@/lib/gymStore";
import { GYM_STORAGE_NOT_READY_ERROR } from "@/lib/gymStore";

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

export function gymStorageNotReady(): NextResponse {
  return jsonNoStore({ ok: false, error: GYM_STORAGE_NOT_READY_ERROR }, 503);
}

export function gymErrorResponse(scope: string, error: unknown): NextResponse {
  if (isMissingRelationError(error)) {
    console.error(
      `[${scope}] storage missing:`,
      error instanceof Error ? error.message : error
    );
    return gymStorageNotReady();
  }
  console.error(`[${scope}] failed:`, error instanceof Error ? error.message : error);
  return jsonNoStore({ ok: false, error: "Could not complete the gym request." }, 500);
}
