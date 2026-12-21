import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { buildGymProgress, resolveGymTimeZone } from "@/lib/gym";
import { loadGymSnapshotForUser } from "@/lib/gymStore";
import { gymErrorResponse, jsonNoStore, serviceUnavailable, signInRequired } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  try {
    const timeZone = resolveGymTimeZone(request.nextUrl.searchParams.get("timeZone"));
    const snapshot = await loadGymSnapshotForUser(user.id, timeZone);
    const progress = buildGymProgress({
      exercises: snapshot.exercises,
      attempts: snapshot.attempts,
      todayKey: snapshot.dayKey,
      dailyExerciseIds: snapshot.daily.ids,
    });
    return jsonNoStore({
      ok: true,
      dayKey: snapshot.dayKey,
      timeZone,
      progress,
    });
  } catch (error) {
    return gymErrorResponse("gym/progress", error);
  }
}
