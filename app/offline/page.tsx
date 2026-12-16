/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigations are intentional on the offline fallback page so links work without cached JS chunks. */
import type { Metadata } from "next";
import { CalendarDays, RefreshCw, WifiOff } from "lucide-react";

export const metadata: Metadata = {
  title: "Offline — ContestRadar",
  description:
    "You are offline. Pages you visited recently and the last-known contest schedule may still be available.",
  robots: { index: false, follow: false },
};

const OFFLINE_PAGE_STYLES = `
html:has(.offline-page) {
  background: #0b0b0c;
}
html[data-theme="light"]:has(.offline-page) {
  background: #f6f5f1;
}
.offline-page {
  --off-bg: #0b0b0c;
  --off-panel: #111113;
  --off-ink: #f4f3ef;
  --off-muted: #9b9b96;
  --off-line: #27272b;
  --off-signal: #ff5a2a;
  --off-signal-ink: #100704;
  position: fixed;
  inset: 0;
  overflow-y: auto;
  display: flex;
  background: var(--off-bg);
  color: var(--off-ink);
}
html[data-theme="light"] .offline-page {
  --off-bg: #f6f5f1;
  --off-panel: #fbfaf7;
  --off-ink: #121212;
  --off-muted: #6a6a66;
  --off-line: #dedcd4;
  --off-signal: #c2410c;
  --off-signal-ink: #fffaf5;
}
.offline-page .off-shell {
  box-sizing: border-box;
  margin: auto;
  width: 100%;
  max-width: 72rem;
  padding: clamp(1.5rem, 5vw, 4rem) clamp(1.25rem, 5vw, 2rem);
  font-family: var(--font-instrument-sans), ui-sans-serif, system-ui, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.offline-page *,
.offline-page *::before,
.offline-page *::after {
  box-sizing: border-box;
}
.offline-page .off-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-family: var(--font-plex-mono), ui-monospace, SFMono-Regular, Menlo, monospace;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  font-size: 0.68rem;
  line-height: 1.2;
  color: var(--off-signal);
}
.offline-page h1 {
  margin: 1rem 0 0;
  max-width: 42rem;
  font-size: clamp(2.25rem, 6vw, 3.5rem);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 0.98;
}
.offline-page h1 .off-accent {
  color: var(--off-signal);
}
.offline-page .off-lede {
  margin: 1.25rem 0 0;
  max-width: 36rem;
  color: var(--off-muted);
  font-size: 1rem;
  line-height: 1.65;
}
.offline-page .off-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 2rem;
}
.offline-page .off-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0 1rem;
  border: 1px solid transparent;
  border-radius: 9px;
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
}
.offline-page .off-btn-signal {
  background: var(--off-signal);
  color: var(--off-signal-ink);
}
.offline-page .off-btn-signal:hover {
  background: color-mix(in srgb, var(--off-signal) 88%, var(--off-ink));
}
.offline-page .off-btn-outline {
  border-color: var(--off-line);
  color: var(--off-ink);
  background: transparent;
}
.offline-page .off-btn-outline:hover {
  border-color: color-mix(in srgb, var(--off-ink) 28%, var(--off-line));
  background: var(--off-panel);
}
.offline-page .off-btn-ghost {
  color: var(--off-muted);
  background: transparent;
}
.offline-page .off-btn-ghost:hover {
  color: var(--off-ink);
  background: var(--off-panel);
}
.offline-page a:focus-visible {
  outline: 2px solid var(--off-signal);
  outline-offset: 3px;
}
.offline-page .off-pages {
  margin-top: 2.75rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--off-line);
  max-width: 36rem;
}
.offline-page .off-pages-label {
  margin: 0 0 0.7rem;
  font-family: var(--font-plex-mono), ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--off-muted);
}
.offline-page .off-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.offline-page .off-links a {
  display: inline-flex;
  align-items: center;
  min-height: 2rem;
  padding: 0.35rem 0.65rem;
  border: 1px solid var(--off-line);
  border-radius: 6px;
  color: var(--off-ink);
  font-size: 0.78rem;
  text-decoration: none;
  transition: border-color 160ms ease, color 160ms ease;
}
.offline-page .off-links a:hover {
  border-color: var(--off-signal);
  color: var(--off-signal);
}
.offline-page .off-tip {
  margin: 2rem 0 0;
  max-width: 36rem;
  color: var(--off-muted);
  font-size: 0.78rem;
  line-height: 1.6;
}
`;

export default function OfflinePage() {
  return (
    <main className="offline-page" aria-labelledby="offline-title">
      <style dangerouslySetInnerHTML={{ __html: OFFLINE_PAGE_STYLES }} />
      <div className="off-shell">
        <p className="off-eyebrow">
          <WifiOff size={15} aria-hidden="true" />
          Offline
        </p>
        <h1 id="offline-title">
          You&apos;re <span className="off-accent">offline</span>.
        </h1>
        <p className="off-lede">
          ContestRadar can&apos;t reach the network right now. Pages you visited recently and the
          last-known contest schedule are still available from this device.
        </p>

        <div className="off-actions">
          <a href="/offline" className="off-btn off-btn-signal">
            <RefreshCw size={16} aria-hidden="true" />
            Try again
          </a>
          <a href="/contests" className="off-btn off-btn-outline">
            <CalendarDays size={16} aria-hidden="true" />
            Open last-known schedule
          </a>
          <a href="/" className="off-btn off-btn-ghost">
            Home
          </a>
        </div>

        <nav className="off-pages" aria-label="Cached pages">
          <p className="off-pages-label">Cached pages</p>
          <ul className="off-links">
            <li>
              <a href="/contests">Contests</a>
            </li>
            <li>
              <a href="/status">Status</a>
            </li>
            <li>
              <a href="/leaderboard">Leaderboard</a>
            </li>
            <li>
              <a href="/about">About</a>
            </li>
          </ul>
        </nav>

        <p className="off-tip">
          Tip: install ContestRadar from your browser menu to open it from your home screen and
          keep the schedule one tap away.
        </p>
      </div>
    </main>
  );
}
