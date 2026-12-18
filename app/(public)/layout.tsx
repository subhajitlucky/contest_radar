import AppShell from "@/app/components/AppShell";
import Footer from "@/app/components/Footer";
import PublicHeader from "@/app/components/public/PublicHeader";
import { getSessionUser } from "@/lib/auth";
import { getUpcomingContests } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getSessionUser();
  const authEnabled = Boolean(
    process.env.DATABASE_URL &&
      process.env.RESEND_API_KEY &&
      process.env.ALERT_FROM_EMAIL,
  );

  if (user) {
    const contests = await getUpcomingContests();
    const nextContest =
      contests.find((contest) => !/weekday|beta|trial|practice/i.test(contest.name)) ??
      contests[0] ??
      null;

    return <AppShell nextContest={nextContest}>{children}</AppShell>;
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <PublicHeader signedIn={false} authEnabled={authEnabled} />
      <main id="main" className="public-main">
        {children}
      </main>
      <Footer mobileNav={false} />
    </>
  );
}
