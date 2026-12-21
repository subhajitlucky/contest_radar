import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hashUserId } from "@/lib/credentials";
import { isDatabaseConfigured } from "@/lib/db";
import {
  dayKeyForTimeZone,
  isValidGymDayKey,
  resolveGymTimeZone,
} from "@/lib/gym";
import {
  getFrozenDailySet,
  loadGymAttemptsForDay,
} from "@/lib/gymStore";
import { signJson, verifyJsonSignature } from "@/lib/signing";
import { gymErrorResponse, jsonNoStore, serviceUnavailable, signInRequired } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();

  const params = request.nextUrl.searchParams;
  const day = params.get("day") ?? "";
  if (!isValidGymDayKey(day)) {
    return jsonNoStore({ ok: false, error: "day must be a YYYY-MM-DD date." }, 400);
  }
  const timeZone = resolveGymTimeZone(params.get("timeZone"));
  const todayKey = dayKeyForTimeZone(timeZone);
  if (day > todayKey) {
    return jsonNoStore({ ok: false, error: "Cannot issue a receipt for a future day." }, 400);
  }

  try {
    const daily = await getFrozenDailySet(day);
    if (daily.ids.length === 0) {
      return jsonNoStore({ ok: false, error: "No Daily Radar set exists for that day." }, 404);
    }
    const dayAttempts = await loadGymAttemptsForDay(user.id, day);
    const correctIds = new Set(
      dayAttempts.filter((attempt) => attempt.correct).map((attempt) => attempt.exerciseId)
    );
    const complete = daily.ids.every((id) => correctIds.has(id));
    if (!complete) {
      return jsonNoStore(
        { ok: false, error: "Complete the Daily Radar for that day first." },
        404
      );
    }

    const credential = {
      "@context": [
        "https://www.w3.org/ns/credentials/v2",
        "https://contestradar.vercel.app/context/gym/v1",
      ],
      type: ["VerifiableCredential", "ContestRadarDailyRadarReceipt"],
      version: 1,
      issuer: "https://contestradar.vercel.app",
      issuedAt: new Date().toISOString(),
      subject: {
        userIdHash: hashUserId(user.id),
        dayKey: day,
        exercises: daily.exercises.map((exercise) => ({
          id: exercise.id,
          title: exercise.title,
          kind: exercise.kind,
          difficulty: exercise.difficulty,
          topic: exercise.topic,
        })),
        correctCount: daily.ids.length,
        dailyComplete: true,
      },
    };
    const signed = signJson(credential);
    if (!signed) {
      return jsonNoStore(
        { ok: false, error: "Receipt signing is not configured on this server." },
        503
      );
    }
    return jsonNoStore({
      ok: true,
      dayKey: day,
      receipt: credential,
      signed: {
        ...signed,
        valid: verifyJsonSignature(credential, signed.signature, signed.publicKey),
      },
    });
  } catch (error) {
    return gymErrorResponse("gym/receipt", error);
  }
}
