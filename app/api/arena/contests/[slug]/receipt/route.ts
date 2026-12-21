import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hashUserId } from "@/lib/credentials";
import { loadArenaReceiptData } from "@/lib/arenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { signJson, verifyJsonSignature } from "@/lib/signing";
import {
  arenaErrorResponse,
  isValidArenaSlug,
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const limit = await rateLimit("arena-receipt", user.id, 30, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
  try {
    const result = await loadArenaReceiptData(slug, user.id);
    if (!result.ok) {
      const status =
        result.code === "not_found"
          ? 404
          : result.code === "not_joined"
            ? 403
            : 409;
      return jsonNoStore({ ok: false, error: result.error }, status);
    }
    const { contest, viewer, exercises, problems, participantCount, hostName } = result.detail;
    const solvedIds = new Set(viewer?.solvedExerciseIds ?? []);
    const solvedProblemIds = new Set(viewer?.solvedProblemIds ?? []);
    const solvedExercises = exercises
      .filter((exercise) => solvedIds.has(exercise.id))
      .map((exercise) => ({
        id: exercise.id,
        title: exercise.title,
        kind: exercise.kind,
        difficulty: exercise.difficulty,
        topic: exercise.topic,
        points: exercise.points,
      }));
    const solvedProblems = problems
      .filter((problem) => solvedProblemIds.has(problem.id))
      .map((problem) => ({
        id: problem.id,
        title: problem.title,
        difficulty: problem.difficulty,
        topic: problem.topic,
        points: problem.points,
      }));
    const credential = {
      "@context": [
        "https://www.w3.org/ns/credentials/v2",
        "https://contestradar.vercel.app/context/arena/v1",
      ],
      type: ["VerifiableCredential", "ContestRadarArenaResultReceipt"],
      version: 1,
      issuer: "https://contestradar.vercel.app",
      issuedAt: new Date().toISOString(),
      subject: {
        userIdHash: hashUserId(user.id),
        contest: {
          slug: contest.slug,
          title: contest.title,
          kind: contest.kind,
          policy: contest.policy,
          startsAt: contest.startsAt,
          endsAt: contest.endsAt,
        },
        hostName,
        rank: viewer?.rank ?? null,
        participantCount,
        score: viewer?.score ?? 0,
        solvedCount: solvedExercises.length + solvedProblems.length,
        penaltySeconds: viewer?.penaltySeconds ?? 0,
        solvedExercises,
        solvedProblems,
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
      receipt: credential,
      signed: {
        ...signed,
        valid: verifyJsonSignature(credential, signed.signature, signed.publicKey),
      },
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/receipt", error);
  }
}
