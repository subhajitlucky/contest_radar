import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Radio } from "lucide-react";
import { getTimeZone } from "@/lib/timezoneServer";
import { normalizeRoomCode } from "@/lib/watchRooms";
import WatchRoomClient from "@/app/components/watch/WatchRoomClient";

export const metadata: Metadata = {
  title: "Watch room - ContestRadar",
  description:
    "Private live Codeforces watch room with friends and teammates: live standings from public Codeforces data.",
};

export const dynamic = "force-dynamic";

export default async function WatchRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [{ code: rawCode }, timeZone] = await Promise.all([
    params,
    getTimeZone(),
  ]);
  const code = normalizeRoomCode(rawCode);

  if (!code) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="panel mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
            <Radio className="h-5 w-5 text-muted" aria-hidden="true" />
          </span>
          <h1 className="display text-2xl font-semibold tracking-tight">
            Watch room not found
          </h1>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            That watch room link doesn&apos;t look right. Head back to the
            Watch hub to open one of your rooms or join with an invite.
          </p>
          <Link href="/watch" className="btn btn-signal btn-sm mt-2">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to watch rooms
          </Link>
        </div>
      </div>
    );
  }

  return <WatchRoomClient code={code} timeZone={timeZone} />;
}
