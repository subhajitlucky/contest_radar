import { NextRequest } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import {
  GYM_DIFFICULTIES,
  GYM_KINDS,
  isGymDifficulty,
  isGymKind,
  toPublicGymExercise,
} from "@/lib/gym";
import { loadGymExercises } from "@/lib/gymStore";
import { gymErrorResponse, jsonNoStore, serviceUnavailable } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const params = request.nextUrl.searchParams;
  const rawDifficulty = params.get("difficulty");
  const rawKind = params.get("kind");
  const topic = (params.get("topic") ?? "").trim().toLowerCase();

  if (rawDifficulty && rawDifficulty !== "all" && !isGymDifficulty(rawDifficulty)) {
    return jsonNoStore({ ok: false, error: "Invalid difficulty filter." }, 400);
  }
  if (rawKind && rawKind !== "all" && !isGymKind(rawKind)) {
    return jsonNoStore({ ok: false, error: "Invalid kind filter." }, 400);
  }

  try {
    const all = await loadGymExercises();
    const filtered = all.filter((exercise) => {
      if (rawDifficulty && rawDifficulty !== "all" && exercise.difficulty !== rawDifficulty) {
        return false;
      }
      if (rawKind && rawKind !== "all" && exercise.kind !== rawKind) return false;
      if (topic && exercise.topic !== topic) return false;
      return true;
    });
    const difficultyOrder = new Map(GYM_DIFFICULTIES.map((value, index) => [value, index]));
    filtered.sort(
      (a, b) =>
        (difficultyOrder.get(a.difficulty) ?? 99) - (difficultyOrder.get(b.difficulty) ?? 99) ||
        a.title.localeCompare(b.title)
    );
    return jsonNoStore({
      ok: true,
      exercises: filtered.map(toPublicGymExercise),
      total: filtered.length,
      facets: {
        topics: Array.from(new Set(all.map((exercise) => exercise.topic))).sort(),
        difficulties: [...GYM_DIFFICULTIES],
        kinds: [...GYM_KINDS],
      },
    });
  } catch (error) {
    return gymErrorResponse("gym/exercises", error);
  }
}
