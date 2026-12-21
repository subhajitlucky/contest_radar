import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { toPublicGymExercise } from "@/lib/gym";
import { loadGymExerciseById } from "@/lib/gymStore";
import { gymErrorResponse, jsonNoStore, serviceUnavailable } from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const { id } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80) {
    return jsonNoStore({ ok: false, error: "Exercise not found." }, 404);
  }
  try {
    const exercise = await loadGymExerciseById(id);
    if (!exercise || !exercise.active) {
      return jsonNoStore({ ok: false, error: "Exercise not found." }, 404);
    }
    return jsonNoStore({ ok: true, exercise: toPublicGymExercise(exercise) });
  } catch (error) {
    return gymErrorResponse("gym/exercises/[id]", error);
  }
}

export async function POST() {
  return NextResponse.json(
    { ok: false, error: "Method not allowed." },
    { status: 405, headers: { "Cache-Control": "no-store" } }
  );
}
