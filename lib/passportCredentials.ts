import { hashUserId } from "./credentials";

export const CREDENTIAL_ISSUER = "https://contestradar.vercel.app";
export const CREDENTIAL_CONTEXT_BASE = "https://www.w3.org/ns/credentials/v2";

export interface PassportCredentialExerciseSummary {
  id: string;
  title: string;
  kind: string;
  difficulty: string;
  topic: string;
}

export function buildDailyRadarReceipt(input: {
  userId: string;
  dayKey: string;
  exercises: PassportCredentialExerciseSummary[];
  issuedAt?: string;
}) {
  return {
    "@context": [CREDENTIAL_CONTEXT_BASE, `${CREDENTIAL_ISSUER}/context/gym/v1`],
    type: ["VerifiableCredential", "ContestRadarDailyRadarReceipt"],
    version: 1 as const,
    issuer: CREDENTIAL_ISSUER,
    issuedAt: input.issuedAt ?? new Date().toISOString(),
    subject: {
      userIdHash: hashUserId(input.userId),
      dayKey: input.dayKey,
      exercises: input.exercises.map((exercise) => ({
        id: exercise.id,
        title: exercise.title,
        kind: exercise.kind,
        difficulty: exercise.difficulty,
        topic: exercise.topic,
      })),
      correctCount: input.exercises.length,
      dailyComplete: true,
    },
  };
}

export interface ArenaReceiptContest {
  slug: string;
  title: string;
  kind: string;
  policy: string;
  startsAt: string;
  endsAt: string;
}

export interface ArenaReceiptSolvedExercise {
  id: string;
  title: string;
  kind: string;
  difficulty: string;
  topic: string;
  points: number;
}

export interface ArenaReceiptSolvedProblem {
  id: string;
  title: string;
  difficulty: string;
  topic: string;
  points: number;
}

export function buildArenaResultReceipt(input: {
  userId: string;
  contest: ArenaReceiptContest;
  hostName: string | null;
  rank: number | null;
  participantCount: number;
  score: number;
  penaltySeconds: number;
  solvedExercises: ArenaReceiptSolvedExercise[];
  solvedProblems: ArenaReceiptSolvedProblem[];
  issuedAt?: string;
}) {
  return {
    "@context": [CREDENTIAL_CONTEXT_BASE, `${CREDENTIAL_ISSUER}/context/arena/v1`],
    type: ["VerifiableCredential", "ContestRadarArenaResultReceipt"],
    version: 1 as const,
    issuer: CREDENTIAL_ISSUER,
    issuedAt: input.issuedAt ?? new Date().toISOString(),
    subject: {
      userIdHash: hashUserId(input.userId),
      contest: {
        slug: input.contest.slug,
        title: input.contest.title,
        kind: input.contest.kind,
        policy: input.contest.policy,
        startsAt: input.contest.startsAt,
        endsAt: input.contest.endsAt,
      },
      hostName: input.hostName,
      rank: input.rank,
      participantCount: input.participantCount,
      score: input.score,
      solvedCount: input.solvedExercises.length + input.solvedProblems.length,
      penaltySeconds: input.penaltySeconds,
      solvedExercises: input.solvedExercises.map((exercise) => ({ ...exercise })),
      solvedProblems: input.solvedProblems.map((problem) => ({ ...problem })),
    },
  };
}
