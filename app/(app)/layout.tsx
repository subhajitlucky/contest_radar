import { redirect } from "next/navigation";
import AppShell from "@/app/components/AppShell";
import { getSessionUser } from "@/lib/auth";
import { getUpcomingContests } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const contests = await getUpcomingContests();
  const nextContest =
    contests.find((contest) => !/weekday|beta|trial|practice/i.test(contest.name)) ??
    contests[0] ??
    null;

  return (
    <AppShell nextContest={nextContest} userEmail={user.email}>
      {children}
    </AppShell>
  );
}
