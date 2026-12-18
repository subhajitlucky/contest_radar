import CommandPalette from "@/app/components/CommandPalette";
import Footer from "@/app/components/Footer";
import MobileNav from "@/app/components/MobileNav";
import Sidebar from "@/app/components/Sidebar";
import TopBar from "@/app/components/TopBar";
import type { Contest } from "@/lib/contestService";

export default function AppShell({
  nextContest,
  userEmail,
  children,
}: {
  nextContest: Contest | null;
  userEmail: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <CommandPalette />
      <Sidebar nextContest={nextContest} userEmail={userEmail} />
      <div className="app-main-wrap flex min-h-screen flex-col lg:pl-[276px]">
        <TopBar userEmail={userEmail} />
        <main className="app-main min-w-0 flex-1 pb-20 lg:pb-0">{children}</main>
        <Footer />
      </div>
      <MobileNav />
    </>
  );
}
