import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  buildGymProgress,
  dayKeyForTimeZone,
  resolveGymTimeZone,
  toPublicGymExercise,
} from "@/lib/gym";
import {
  getFrozenDailySet,
  loadGymAttemptsForDay,
  loadGymAttemptsForUser,
  loadGymExercises,
} from "@/lib/gymStore";
import { gymErrorResponse, jsonNoStore, serviceUnavailable } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  try {
    const timeZone = resolveGymTimeZone(request.nextUrl.searchParams.get("timeZone"));
    const dayKey = dayKeyForTimeZone(timeZone);
    const user = await getSessionUser();
    const daily = await getFrozenDailySet(dayKey);

    const dayAttempts = user ? await loadGymAttemptsForDay(user.id, dayKey) : [];
    const status: Record<string, { attempted: boolean; correct: boolean }> = {};
    for (const exercise of daily.exercises) {
      const attempts = dayAttempts.filter((attempt) => attempt.exerciseId === exercise.id);
      status[exercise.id] = {
        attempted: attempts.length > 0,
        correct: attempts.some((attempt) => attempt.correct),
      };
    }

    let progress = null;
    if (user) {
      const [exercises, allAttempts] = await Promise.all([
        loadGymExercises(),
        loadGymAttemptsForUser(user.id),
      ]);
      progress = buildGymProgress({
        exercises,
        attempts: allAttempts,
        todayKey: dayKey,
        dailyExerciseIds: daily.exercises.map((exercise) => exercise.id),
      });
    }

    return jsonNoStore({
      ok: true,
      dayKey,
      timeZone,
      signedIn: Boolean(user),
      exercises: daily.exercises.map(toPublicGymExercise),
      status,
      progress,
    });
  } catch (error) {
    return gymErrorResponse("gym/daily", error);
  }
}
