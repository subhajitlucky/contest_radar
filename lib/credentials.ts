import { createHash } from "node:crypto";
import type { SkillGraph } from "./skillGraph";

export type SkillCredentialSubject = {
  userIdHash: string;
  handles: Array<{
    platform: string;
    handle: string;
    rating: number | null;
    tier: string;
    verified: boolean;
  }>;
  overallLevel: string;
  overallRank: number;
  linkedHandles: number;
  verifiedHandles: number;
};

export type SkillCredential = {
  "@context": ["https://www.w3.org/ns/credentials/v2", "https://contestradar.vercel.app/context/skill/v1"];
  type: ["VerifiableCredential", "ContestRadarSkillCredential"];
  version: 1;
  issuer: string;
  issuedAt: string;
  subject: SkillCredentialSubject;
};

export function hashUserId(userId: string): string {
  return createHash("sha256").update(`contestradar:subject:${userId}`).digest("hex").slice(0, 24);
}

export function buildSkillCredential(
  userId: string,
  graph: SkillGraph,
  now: number | Date = Date.now()
): SkillCredential {
  const issuedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  return {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://contestradar.vercel.app/context/skill/v1",
    ],
    type: ["VerifiableCredential", "ContestRadarSkillCredential"],
    version: 1,
    issuer: "https://contestradar.vercel.app",
    issuedAt,
    subject: {
      userIdHash: hashUserId(userId),
      handles: graph.platforms.map((entry) => ({
        platform: entry.platform,
        handle: entry.handle,
        rating: entry.rating,
        tier: entry.tier.label,
        verified: entry.verified,
      })),
      overallLevel: graph.overall.label,
      overallRank: graph.overall.level,
      linkedHandles: graph.linkedCount,
      verifiedHandles: graph.verifiedCount,
    },
  };
}
