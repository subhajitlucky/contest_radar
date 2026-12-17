"use client";

import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  History,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { Contest } from "@/lib/contestTypes";
import {
  COMPANION_CHECKLIST_STORAGE_KEY,
  COMPANION_SNAPSHOT_STORAGE_KEY,
  COMPANION_TIMEZONE_EVENT,
  addChecklistCustomItem,
  buildChecklist,
  buildCompanionContestHref,
  buildCompanionContestIcs,
  buildCompanionIcsFilename,
  buildCompanionSchedule,
  buildScheduleStatusNotice,
  checklistProgress,
  checklistScopeKey,
  companionContestKey,
  deleteChecklistCustomItem,
  formatTodayLabel,
  getChecklistItems,
  getChecklistScope,
  getInstallUiState,
  isStandaloneDisplay,
  normalizeCompanionContest,
  parseChecklistStore,
  parseScheduleSnapshot,
  parseTimeZoneCookie,
  resetChecklistScope,
  resolveCompanionTimeZone,
  serializeChecklistStore,
  serializeScheduleSnapshot,
  toggleChecklistItem,
  type CompanionScheduleSnapshot,
} from "@/lib/companion";
import { timeZoneLabel } from "@/lib/timezone";
import AgendaTimeline from "./AgendaTimeline";
import ChecklistCard from "./ChecklistCard";
import CompanionExtras from "./CompanionExtras";
import NowNext from "./NowNext";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type LoadState =
  | { status: "loading" }
  | { status: "ready"; contests: Contest[] }
  | { status: "error"; message: string };

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard?.writeText &&
      window.isSecureContext
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based fallback below.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export default function CompanionClient({
  initialTimeZone,
}: {
  initialTimeZone: string;
}) {
  const [timeZone, setTimeZone] = useState(() =>
    resolveCompanionTimeZone(initialTimeZone),
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [usingSnapshot, setUsingSnapshot] = useState(false);
  const [snapshotSavedAt, setSnapshotSavedAt] = useState<string | null>(null);
  const [online, setOnline] = useState(true);

  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    null,
  );
  const [installed, setInstalled] = useState(false);
  const [installAnnouncement, setInstallAnnouncement] = useState("");

  const [checklistRaw, setChecklistRaw] = useState("{}");
  const [checklistReady, setChecklistReady] = useState(false);
  const [checklistInput, setChecklistInput] = useState("");
  const [checklistError, setChecklistError] = useState<{
    scope: string;
    message: string;
  } | null>(null);
  const [checklistAnnouncement, setChecklistAnnouncement] = useState("");

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const copyTimerRef = useRef<number | null>(null);

  // Tick once per second so countdowns and status transitions stay fresh.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Reflect the active cr_tz cookie on load and when the header selector changes.
  useEffect(() => {
    const sync = () => {
      const fromCookie = parseTimeZoneCookie(document.cookie);
      if (fromCookie) setTimeZone(fromCookie);
    };
    sync();
    window.addEventListener(COMPANION_TIMEZONE_EVENT, sync);
    return () => window.removeEventListener(COMPANION_TIMEZONE_EVENT, sync);
  }, []);

  // Online/offline indicator.
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Restore checklists once on mount, then persist every change.
  useEffect(() => {
    try {
      const parsed = parseChecklistStore(
        window.localStorage.getItem(COMPANION_CHECKLIST_STORAGE_KEY),
      );
      setChecklistRaw(serializeChecklistStore(parsed));
    } catch {
      setChecklistRaw("{}");
    }
    setChecklistReady(true);
  }, []);

  useEffect(() => {
    if (!checklistReady) return;
    try {
      window.localStorage.setItem(COMPANION_CHECKLIST_STORAGE_KEY, checklistRaw);
    } catch {
      // Storage can be blocked; the checklist stays usable in memory.
    }
  }, [checklistReady, checklistRaw]);

  // PWA install prompt capture + standalone detection.
  useEffect(() => {
    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    const iosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone,
    );
    if (
      isStandaloneDisplay({
        mediaMatches: Boolean(media?.matches),
        iosStandalone,
      })
    ) {
      setInstalled(true);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
      setInstallAnnouncement("ContestRadar installed.");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Fetch live schedule on mount and on explicit retry; fall back to snapshot.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadState({ status: "loading" });
    setUsingSnapshot(false);
    setSnapshotSavedAt(null);

    async function load() {
      try {
        const response = await fetch("/api/contests", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(
            `The schedule API responded with status ${response.status}.`,
          );
        }
        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          throw new Error("The schedule API returned an unexpected response.");
        }
        if (
          !payload ||
          typeof payload !== "object" ||
          Array.isArray(payload) ||
          (payload as { success?: unknown }).success === false ||
          !Array.isArray((payload as { data?: unknown }).data)
        ) {
          throw new Error("The schedule API returned an unexpected response.");
        }

        const rawData = (payload as { data: unknown[] }).data;
        const contests = rawData
          .map(normalizeCompanionContest)
          .filter((contest): contest is Contest => contest !== null);
        if (!active) return;

        setLoadState({ status: "ready", contests });
        try {
          window.localStorage.setItem(
            COMPANION_SNAPSHOT_STORAGE_KEY,
            serializeScheduleSnapshot(contests, Date.now()),
          );
        } catch {
          // Snapshot persistence is best-effort only.
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;

        let snapshot: CompanionScheduleSnapshot | null = null;
        try {
          snapshot = parseScheduleSnapshot(
            window.localStorage.getItem(COMPANION_SNAPSHOT_STORAGE_KEY),
          );
        } catch {
          snapshot = null;
        }

        if (snapshot) {
          setLoadState({ status: "ready", contests: snapshot.contests });
          setUsingSnapshot(true);
          setSnapshotSavedAt(snapshot.savedAt);
          return;
        }

        setLoadState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "The schedule request failed.",
        });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const schedule = useMemo(
    () =>
      loadState.status === "ready"
        ? buildCompanionSchedule(loadState.contests, { now: nowMs, timeZone })
        : null,
    [loadState, nowMs, timeZone],
  );

  const primaryContest = schedule?.primary?.contest ?? null;
  const scopeKey = checklistScopeKey(primaryContest);
  const defaultItems = useMemo(
    () => buildChecklist(primaryContest),
    [primaryContest],
  );
  const checklistStore = useMemo(
    () => parseChecklistStore(checklistRaw),
    [checklistRaw],
  );
  const checklistState = useMemo(
    () => getChecklistScope(checklistStore, scopeKey),
    [checklistStore, scopeKey],
  );
  const checklistItems = useMemo(
    () => getChecklistItems(defaultItems, checklistState),
    [defaultItems, checklistState],
  );
  const progress = useMemo(
    () => checklistProgress(checklistItems),
    [checklistItems],
  );
  const visibleChecklistError =
    checklistError && checklistError.scope === scopeKey
      ? checklistError.message
      : null;

  const notice =
    loadState.status === "ready"
      ? buildScheduleStatusNotice({
          offline: !online,
          usingSnapshot,
          savedAt: snapshotSavedAt,
          nowMs,
          timeZone,
        })
      : null;

  const installUi = getInstallUiState({
    installed,
    promptAvailable: installPrompt !== null,
  });

  function handleToggleChecklist(itemId: string) {
    setChecklistRaw((raw) => toggleChecklistItem(raw, scopeKey, itemId));
  }

  function handleAddChecklist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = addChecklistCustomItem(
      checklistRaw,
      scopeKey,
      defaultItems.length,
      checklistInput,
    );
    if (!result.ok) {
      setChecklistError({ scope: scopeKey, message: result.error });
      return;
    }
    setChecklistRaw(result.raw);
    setChecklistInput("");
    setChecklistError(null);
    setChecklistAnnouncement(
      `Added "${result.item.label}" to the checklist.`,
    );
  }

  function handleDeleteCustom(itemId: string) {
    const item = checklistItems.find((entry) => entry.id === itemId);
    setChecklistRaw((raw) => deleteChecklistCustomItem(raw, scopeKey, itemId));
    setChecklistError(null);
    setChecklistAnnouncement(
      `Removed "${item?.label ?? "custom item"}" from the checklist.`,
    );
  }

  function handleResetChecklist() {
    setChecklistRaw((raw) => resetChecklistScope(raw, scopeKey));
    setChecklistError(null);
    setChecklistAnnouncement("Checklist reset.");
  }

  async function handleInstallClick() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        setInstalled(true);
        setInstallAnnouncement("ContestRadar install accepted.");
      } else if (choice) {
        setInstallAnnouncement(
          "Install dismissed. You can install later from your browser menu.",
        );
      }
      setInstallPrompt(null);
    } catch {
      setInstallPrompt(null);
      setInstallAnnouncement(
        "Install prompt unavailable. Use your browser menu → Add to Home Screen.",
      );
    }
  }

  function handleDownloadIcs(contest: Contest) {
    const ics = buildCompanionContestIcs(contest);
    const filename = buildCompanionIcsFilename(contest);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setAnnouncement(`Downloaded ${filename}.`);
  }

  async function handleCopyLink(contest: Contest) {
    const href = buildCompanionContestHref(contest);
    const url = `${window.location.origin}${href}`;
    const copied = await writeClipboard(url);
    if (!copied) {
      setAnnouncement(
        "Couldn't copy the link automatically. Open the contest and copy the address bar.",
      );
      return;
    }
    const key = companionContestKey(contest);
    setCopiedKey(key);
    setAnnouncement(`Copied link for ${contest.name}.`);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey(null);
      copyTimerRef.current = null;
    }, 2200);
  }

  const zone = timeZoneLabel(timeZone);

  return (
    <div
      className="min-w-0 space-y-5 sm:space-y-6"
      data-using-snapshot={usingSnapshot ? "true" : "false"}
    >
      {/* Status + install bar */}
      <section
        aria-label="Companion status and install"
        data-install-state={installUi.kind}
        className="panel min-w-0 overflow-hidden"
      >
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
          <div className="min-w-0">
            <p className="eyebrow" suppressHydrationWarning>
              Contest day · {formatTodayLabel(nowMs, timeZone)}
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <span>
                Times in{" "}
                <span className="font-medium text-ink">{zone}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="mono text-[11px]">{timeZone}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              data-online={online ? "true" : "false"}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 mono text-[10px] font-semibold uppercase tracking-[0.08em] ${
                online
                  ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              {online ? (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              {online ? "Online" : "Offline"}
            </span>
            {installUi.kind === "prompt" && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="btn btn-signal btn-sm min-h-10"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {installUi.label}
              </button>
            )}
            {installUi.kind === "installed" && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-2.5 mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                <CheckCircle2
                  className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                {installUi.label}
              </span>
            )}
          </div>
        </div>
        {installUi.kind !== "installed" && (
          <p className="flex items-start gap-2 border-t border-line px-4 py-2.5 text-xs leading-relaxed text-muted sm:px-5">
            <Smartphone
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal"
              aria-hidden="true"
            />
            <span>
              {installUi.kind === "manual" ? (
                <>
                  <span className="font-medium text-ink">Install: </span>
                  {installUi.hint}
                </>
              ) : (
                installUi.hint
              )}
            </span>
          </p>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {installAnnouncement}
        </p>
      </section>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          data-notice-kind={notice.kind}
          className="panel flex min-w-0 flex-col gap-3 border-amber-500/40 bg-amber-500/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            {usingSnapshot ? (
              <History
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
            ) : (
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
            )}
            <p className="min-w-0 break-words text-sm leading-relaxed text-ink">
              {notice.message}
            </p>
          </div>
          {usingSnapshot && (
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="btn btn-outline btn-sm min-h-10 shrink-0 self-start sm:self-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry live
            </button>
          )}
        </div>
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-5">
          {loadState.status === "error" ? (
            <div
              className="panel flex flex-col items-center gap-3 px-6 py-14 text-center"
              role="alert"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="display text-2xl font-semibold tracking-tight">
                Couldn&apos;t load the schedule.
              </h2>
              <p className="max-w-md break-words text-sm leading-relaxed text-muted">
                {loadState.message} Check your connection and try again. A saved
                snapshot loads automatically when one is available on this
                device.
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setAttempt((value) => value + 1)}
                  className="btn btn-signal min-h-11"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Try again
                </button>
                <Link href="/contests" className="btn btn-outline min-h-11">
                  Browse contests
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              <NowNext
                loading={loadState.status === "loading"}
                schedule={schedule}
                nowMs={nowMs}
                timeZone={timeZone}
                onDownloadIcs={handleDownloadIcs}
                onCopyLink={(contest) => void handleCopyLink(contest)}
                copiedKey={copiedKey}
              />
              <AgendaTimeline
                loading={loadState.status === "loading"}
                schedule={schedule}
                nowMs={nowMs}
                timeZone={timeZone}
                onRetry={() => setAttempt((value) => value + 1)}
              />
            </>
          )}
        </div>

        <div className="min-w-0">
          <ChecklistCard
            contest={primaryContest}
            scopeKey={scopeKey}
            items={checklistItems}
            progress={progress}
            inputValue={checklistInput}
            error={visibleChecklistError}
            announcement={checklistAnnouncement}
            onInputChange={setChecklistInput}
            onAdd={handleAddChecklist}
            onToggle={handleToggleChecklist}
            onDeleteCustom={handleDeleteCustom}
            onReset={handleResetChecklist}
          />
        </div>
      </div>

      <CompanionExtras />

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
