import { timingSafeEqual } from "node:crypto";

export function secureEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function hasValidBearerToken(authorization: string | null, secret: string): boolean {
  if (!secret) return false;
  return secureEquals(authorization ?? "", `Bearer ${secret}`);
}
