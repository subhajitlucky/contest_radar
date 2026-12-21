import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  dayKeyForTimeZone,
  evaluateGymExercise,
  isGymSource,
  resolveGymTimeZone,
} from "@/lib/gym";
import { loadGymExerciseById, saveGymAttempt } from "@/lib/gymStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { gymErrorResponse, invalidOrigin, jsonNoStore, serviceUnavailable } from "../_utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const exerciseId = typeof raw.exerciseId === "string" ? raw.exerciseId.trim() : "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(exerciseId) || exerciseId.length > 80) {
    return jsonNoStore({ ok: false, error: "Invalid exercise id." }, 400);
  }

  let response: string | null = null;
  if (typeof raw.response === "string") response = raw.response;
  else if (typeof raw.response === "number" && Number.isFinite(raw.response)) response = String(raw.response);
  if (response === null || response.length > 2000) {
    return jsonNoStore({ ok: false, error: "Provide a response (max 2000 characters)." }, 400);
  }

  const hintsUsed = raw.hintsUsed === undefined ? 0 : raw.hintsUsed;
  if (
    typeof hintsUsed !== "number" ||
    !Number.isInteger(hintsUsed) ||
    hintsUsed < 0 ||
    hintsUsed > 20
  ) {
    return jsonNoStore({ ok: false, error: "hintsUsed must be an integer between 0 and 20." }, 400);
  }
  const elapsedSeconds = raw.elapsedSeconds === undefined ? 0 : raw.elapsedSeconds;
  if (
    typeof elapsedSeconds !== "number" ||
    !Number.isInteger(elapsedSeconds) ||
    elapsedSeconds < 0 ||
    elapsedSeconds > 7200
  ) {
    return jsonNoStore(
      { ok: false, error: "elapsedSeconds must be an integer between 0 and 7200." },
      400
    );
  }
  const sourceRaw = raw.source === undefined ? "practice" : raw.source;
  const source = isGymSource(sourceRaw) ? sourceRaw : null;
  if (!source) {
    return jsonNoStore({ ok: false, error: "source must be daily or practice." }, 400);
  }
  const timeZone = resolveGymTimeZone(
    typeof raw.timeZone === "string"
      ? raw.timeZone
      : request.nextUrl.searchParams.get("timeZone")
  );

  const user = await getSessionUser();
  const limit = user
    ? await rateLimit("gym-attempt", user.id, 120, 60)
    : await rateLimit("gym-attempt-guest", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  try {
    const exercise = await loadGymExerciseById(exerciseId);
    if (!exercise || !exercise.active) {
      return jsonNoStore({ ok: false, error: "Exercise not found." }, 404);
    }
    const evaluation = evaluateGymExercise(exercise, response);
    const dayKey = dayKeyForTimeZone(timeZone);
    const boundedHints = Math.min(hintsUsed, exercise.hints.length);

    if (user) {
      await saveGymAttempt({
        userId: user.id,
        exerciseId,
        correct: evaluation.correct,
        response,
        hintsUsed: boundedHints,
        elapsedSeconds,
        source,
        dayKey,
        timeZone,
      });
    }

    return jsonNoStore({
      ok: true,
      correct: evaluation.correct,
      correctOption: evaluation.correctOption,
      correctAnswer: evaluation.correctAnswer,
      acceptedAnswers: evaluation.acceptedAnswers,
      explanation: evaluation.explanation,
      dayKey,
      saved: Boolean(user),
    });
  } catch (error) {
    return gymErrorResponse("gym/attempts", error);
  }
}
