import AppShell from "@/app/components/AppShell";
import Footer from "@/app/components/Footer";
import PublicHeader from "@/app/components/public/PublicHeader";
import { loadSidebarContest } from "@/lib/appShell";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getSessionUser();

  // Signed-in users keep the dashboard shell everywhere, including public
  // feature routes reached from the sidebar. This prevents sidebar navigation
  // from dropping them back onto the marketing/public header mid-session.
  if (user) {
    const nextContest = await loadSidebarContest();
    return (
      <AppShell nextContest={nextContest} userEmail={user.email}>
        {children}
      </AppShell>
    );
  }

  const authEnabled = Boolean(
    process.env.DATABASE_URL &&
      process.env.RESEND_API_KEY &&
      process.env.ALERT_FROM_EMAIL,
  );

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <PublicHeader
        signedIn={false}
        authEnabled={authEnabled}
        userEmail={null}
      />
      <main id="main" className="public-main">
        {children}
      </main>
      <Footer mobileNav={false} />
    </>
  );
}
