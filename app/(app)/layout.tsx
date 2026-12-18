import { redirect } from "next/navigation";
import AppShell from "@/app/components/AppShell";
import { getSessionUser } from "@/lib/auth";
import { loadSidebarContest } from "@/lib/appShell";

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

  const nextContest = await loadSidebarContest();

  return (
    <AppShell nextContest={nextContest} userEmail={user.email}>
      {children}
    </AppShell>
  );
}
