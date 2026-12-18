import type { MetadataRoute } from "next";

const BASE_URL = "https://contestradar.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "", changeFrequency: "daily", priority: 1 },
    { path: "/contests", changeFrequency: "daily", priority: 0.9 },
    { path: "/practice", changeFrequency: "weekly", priority: 0.7 },
    { path: "/virtual", changeFrequency: "weekly", priority: 0.6 },
    { path: "/leaderboard", changeFrequency: "daily", priority: 0.6 },
    { path: "/alerts", changeFrequency: "weekly", priority: 0.8 },
    { path: "/companion", changeFrequency: "weekly", priority: 0.8 },
    { path: "/copilot", changeFrequency: "weekly", priority: 0.8 },
    { path: "/postmortem", changeFrequency: "weekly", priority: 0.8 },
    { path: "/calendar", changeFrequency: "weekly", priority: 0.7 },
    { path: "/timefold", changeFrequency: "weekly", priority: 0.8 },
    { path: "/performance", changeFrequency: "weekly", priority: 0.8 },
    { path: "/community", changeFrequency: "daily", priority: 0.8 },
    { path: "/support", changeFrequency: "monthly", priority: 0.4 },
    { path: "/about", changeFrequency: "monthly", priority: 0.4 },
    { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
    { path: "/developers", changeFrequency: "monthly", priority: 0.4 },
    { path: "/credentials", changeFrequency: "monthly", priority: 0.4 },
    { path: "/status", changeFrequency: "daily", priority: 0.5 },
  ];

  return routes.map((route) => ({
    url: `${BASE_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
