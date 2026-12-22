import type { Metadata } from "next";
import AnalyticsAdminClient from "./AnalyticsAdminClient";

export const metadata: Metadata = {
  title: "Analytics - ContestRadar",
  robots: { index: false, follow: false },
};

export default function AdminAnalyticsPage() {
  return <AnalyticsAdminClient />;
}
