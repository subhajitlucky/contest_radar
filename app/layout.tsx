import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Sans } from "next/font/google";
import { headers } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import AnalyticsTracker from "@/app/components/AnalyticsTracker";
import OfflineIndicator from "@/app/components/OfflineIndicator";
import ServiceWorkerRegister from "@/app/components/ServiceWorkerRegister";
import WebMcpBridge from "@/app/components/WebMcpBridge";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ContestRadar — Live coding contest radar",
  description:
    "One live schedule for Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank. Free alerts, calendar feeds, and zero noise.",
  keywords: [
    "coding contests",
    "competitive programming",
    "Codeforces",
    "LeetCode",
    "CodeChef",
    "AtCoder",
    "HackerRank",
    "contest tracker",
  ],
  authors: [{ name: "ContestRadar" }],
  applicationName: "ContestRadar",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "ContestRadar",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    title: "ContestRadar — Live coding contest radar",
    description:
      "One live schedule for five platforms. Free alerts, calendar feeds, and zero noise.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#060607" },
    { media: "(prefers-color-scheme: light)", color: "#f4f1ea" },
  ],
};

const THEME_INIT = `(function(){try{var t=localStorage.getItem('cr-theme');if(t!=='light'&&t!=='dark'){t='dark';}document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body
        className={`${instrumentSans.variable} ${plexMono.variable} min-h-screen antialiased`}
      >
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT }}
        />
        <OfflineIndicator />
        {children}
        <ServiceWorkerRegister />
        <WebMcpBridge />
        <AnalyticsTracker />
        <Analytics />
      </body>
    </html>
  );
}
