"use client";

import { useState, type FormEvent } from "react";
import { BarChart3, LoaderCircle, LockKeyhole } from "lucide-react";

type Summary = {
  days: number;
  generatedAt: string;
  today: { pageViews: number; uniqueSessions: number; signedInViews: number; liveSessions: number };
  period: { pageViews: number; uniqueSessions: number; botViews: number };
  allTime: { pageViews: number; uniqueSessions: number; users: number };
  topPages: Array<{ path: string; views: number; uniqueSessions: number }>;
  topReferrers: Array<{ host: string; visits: number }>;
  countries: Array<{ country: string; visits: number }>;
  devices: Array<{ device: string; visits: number }>;
  funnel: Record<string, number>;
};

const FUNNEL_LABELS: Array<[string, string]> = [
  ["visitors", "Unique visitors"],
  ["signups", "New signups"],
  ["linkedHandles", "Linked a handle"],
  ["gymParticipants", "Tried Mastery Gym"],
  ["arenaParticipants", "Joined Radar Arena"],
  ["codeSolvers", "Accepted code"],
  ["credentialPublishers", "Published credential"],
  ["agentOwners", "Created arena agent"],
];

export default function AnalyticsAdminClient() {
  const [token, setToken] = useState("");
  const [days, setDays] = useState("7");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/analytics?days=${encodeURIComponent(days)}`, {
        headers: { Authorization: `Bearer ${token.trim()}` },
        cache: "no-store",
      });
      const payload = (await response.json()) as ({ ok?: boolean; error?: string } & Summary);
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load analytics.");
      setSummary(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-8">
      <header className="border-b border-line pb-6">
        <p className="eyebrow flex items-center gap-2">
          <BarChart3 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Private operations dashboard
        </p>
        <h1 className="display mt-3 text-4xl font-bold tracking-[-0.05em]">Visitor &amp; funnel analytics</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          First-party aggregate page views and product funnel counts. Enter the moderation token
          to view; tokens stay in this tab and are sent only as an Authorization header.
        </p>
      </header>
      <form onSubmit={load} className="panel mt-6 grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end">
        <label>
          <span className="eyebrow">Moderation token</span>
          <span className="relative mt-1.5 block">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
              autoComplete="off"
              className="field pl-9 text-xs"
              placeholder="COMMUNITY_MODERATION_TOKEN"
            />
          </span>
        </label>
        <label>
          <span className="eyebrow">Window</span>
          <select value={days} onChange={(event) => setDays(event.target.value)} className="field mt-1.5 text-xs">
            <option value="1">Today (1d)</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
        </label>
        <button type="submit" disabled={loading} className="btn btn-signal btn-sm">
          {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />}
          {loading ? "Loading…" : "Load analytics"}
        </button>
      </form>
      {error && <p role="alert" className="mt-4 rounded-xl border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-hot">{error}</p>}
      {summary && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Live sessions (5 min)", summary.today.liveSessions],
              ["Today · IST page views", summary.today.pageViews],
              ["Today · unique sessions", summary.today.uniqueSessions],
              [`Last ${summary.days}d · unique sessions`, summary.period.uniqueSessions],
            ].map(([label, value]) => (
              <div key={String(label)} className="panel p-4">
                <p className="eyebrow">{label}</p>
                <p className="display mt-2 text-3xl font-bold tracking-[-0.04em]">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="panel overflow-hidden">
              <div className="border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">Funnel · last {summary.days} days</h2></div>
              <ul className="divide-y divide-line">
                {FUNNEL_LABELS.map(([key, label]) => (
                  <li key={key} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                    <span className="text-muted">{label}</span>
                    <span className="mono font-semibold">{summary.funnel[key] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel overflow-hidden">
              <div className="border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">Top pages · last {summary.days} days</h2></div>
              <ul className="divide-y divide-line">
                {summary.topPages.length === 0 ? (
                  <li className="px-5 py-4 text-xs text-muted">No page views recorded yet.</li>
                ) : summary.topPages.map((row) => (
                  <li key={row.path} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                    <code className="mono min-w-0 truncate">{row.path}</code>
                    <span className="mono shrink-0 text-muted">{row.views} views · {row.uniqueSessions} sessions</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel overflow-hidden">
              <div className="border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">Referrers · last {summary.days} days</h2></div>
              <ul className="divide-y divide-line">
                {summary.topReferrers.length === 0 ? (
                  <li className="px-5 py-4 text-xs text-muted">No external referrers yet.</li>
                ) : summary.topReferrers.map((row) => (
                  <li key={row.host} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                    <span className="min-w-0 truncate">{row.host}</span>
                    <span className="mono text-muted">{row.visits}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel overflow-hidden">
              <div className="border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">Countries &amp; devices · last {summary.days} days</h2></div>
              <div className="grid gap-3 p-5 sm:grid-cols-2">
                <ul className="space-y-1.5 text-xs">
                  {summary.countries.length === 0 ? <li className="text-muted">No country data yet.</li> : summary.countries.map((row) => (
                    <li key={row.country} className="flex justify-between gap-2"><span>{row.country}</span><span className="mono text-muted">{row.visits}</span></li>
                  ))}
                </ul>
                <ul className="space-y-1.5 text-xs">
                  {summary.devices.map((row) => (
                    <li key={row.device} className="flex justify-between gap-2"><span>{row.device}</span><span className="mono text-muted">{row.visits}</span></li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
          <p className="text-[10px] text-muted">
            All-time: {summary.allTime.pageViews} page views · {summary.allTime.uniqueSessions} unique sessions · {summary.allTime.users} accounts. Bots excluded from visitor counts. Generated {new Date(summary.generatedAt).toLocaleString()}.
          </p>
        </div>
      )}
    </div>
  );
}
