import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isValidCodeforcesHandle } from "@/lib/copilot";
import CopilotClient from "./CopilotClient";

export const metadata: Metadata = {
  title: "Contest Copilot - ContestRadar",
  description:
    "Free contest copilot for Codeforces coders: upcoming round picks matched to your rating, a weekly prep checklist, and a post-contest recap with upsolve tasks. No login required.",
};

export const dynamic = "force-dynamic";

async function loadInitialHandle(): Promise<{
  initialHandle: string | null;
  signedIn: boolean;
}> {
  let user = null;
  try {
    user = await getSessionUser();
  } catch (error) {
    console.error("[copilot] failed to read session:", error);
  }
  if (!user) return { initialHandle: null, signedIn: false };
  if (!isDatabaseConfigured()) return { initialHandle: null, signedIn: true };

  try {
    const result = await getPool().query<{ cf_handle: string | null }>(
      "SELECT cf_handle FROM users WHERE id = $1",
      [user.id],
    );
    const handle = result.rows[0]?.cf_handle?.trim() ?? "";

    return {
      initialHandle: handle && isValidCodeforcesHandle(handle) ? handle : null,
      signedIn: true,
    };
  } catch (error) {
    console.error("[copilot] failed to load linked Codeforces handle:", error);
    return { initialHandle: null, signedIn: true };
  }
}

export default async function CopilotPage() {
  const { initialHandle, signedIn } = await loadInitialHandle();
  return <CopilotClient initialHandle={initialHandle} signedIn={signedIn} />;
}
