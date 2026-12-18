import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { validateUpsolveInput, type UpsolveStatus } from "@/lib/upsolve";
import {
  addUpsolveItem,
  deleteUpsolveItem,
  listUpsolveItems,
  setUpsolveItemStatus,
  upsolveCounts,
} from "@/lib/upsolveStore";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const statusRaw = request.nextUrl.searchParams.get("status") ?? "all";
  const status: UpsolveStatus | "all" =
    statusRaw === "todo" || statusRaw === "doing" || statusRaw === "done" ? statusRaw : "all";
  try {
    const [items, counts] = await Promise.all([
      listUpsolveItems(user.id, status),
      upsolveCounts(user.id),
    ]);
    return json({ ok: true, status, items, counts });
  } catch (error) {
    console.error("[api/upsolve] list failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load upsolve queue." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-upsolve", user.id, 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const payload = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const action = typeof payload.action === "string" ? payload.action : "";

  try {
    if (action === "add") {
      const validation = validateUpsolveInput(payload);
      if (!validation.ok) return json({ ok: false, error: validation.error }, 400);
      const item = await addUpsolveItem(user.id, validation.value, { source: "manual" });
      return json({ ok: true, item }, 201);
    }
    if (action === "complete" || action === "reopen" || action === "stop" || action === "delete") {
      const id = typeof payload.id === "string" || typeof payload.id === "number" ? String(payload.id) : "";
      if (!/^\d+$/.test(id)) return json({ ok: false, error: "Invalid item id." }, 400);
      if (action === "delete") {
        const deleted = await deleteUpsolveItem(user.id, id);
        if (!deleted) return json({ ok: false, error: "Item not found." }, 404);
        return json({ ok: true, deleted: id });
      }
      const status: UpsolveStatus =
        action === "complete" ? "done" : action === "stop" ? "doing" : "todo";
      const item = await setUpsolveItemStatus(user.id, id, status);
      if (!item) return json({ ok: false, error: "Item not found." }, 404);
      return json({ ok: true, item });
    }
    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (error) {
    console.error("[api/upsolve] action failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not update upsolve queue." }, 500);
  }
}
