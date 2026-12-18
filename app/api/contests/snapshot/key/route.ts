import { NextResponse } from "next/server";
import { keyIdForPublicKey, publicKeyBase64, signingConfigured } from "@/lib/signing";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!signingConfigured()) {
    return NextResponse.json({ ok: false, error: "Snapshot signing is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const publicKey = publicKeyBase64();
  if (!publicKey) {
    return NextResponse.json({ ok: false, error: "Could not load signing key." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    {
      ok: true,
      algorithm: "Ed25519",
      keyId: keyIdForPublicKey(publicKey),
      publicKey,
      format: "SPKI DER base64",
      canonicalization: "JSON with recursively sorted object keys; sign raw UTF-8 bytes",
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
