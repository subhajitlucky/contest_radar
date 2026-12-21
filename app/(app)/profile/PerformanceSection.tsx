"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  HANDLES_UPDATED_EVENT,
  PERFORMANCE_PLATFORMS,
  PERFORMANCE_PLATFORM_META,
  coercePerformanceProfile,
  performanceSharePath,
  validatePerformanceHandle,
  type PerformancePlatform,
  type PerformanceProfile,
  type RatingPoint,
} from "@/lib/performance";

interface SavedHandle {
  platform: PerformancePlatform;
  handle: string;
  normalizedHandle: string;
  profileUrl: string;
  rating: number | null;
  maxRating: number | null;
  rankTitle: string;
  contestsCount: number;
  history: RatingPoint[];
  tagStats: Record<string, number>;
  lastSyncedAt: string | null;
  lastError: string | null;
  profile: PerformanceProfile;
}

function platformOrder(platform: PerformancePlatform): number {
  return PERFORMANCE_PLATFORMS.indexOf(platform);
}

function sortHandles(handles: SavedHandle[]): SavedHandle[] {
  return [...handles].sort(
    (a, b) => platformOrder(a.platform) - platformOrder(b.platform),
  );
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readSavedHandle(value: unknown): SavedHandle | null {
  const record = asObject(value);
  if (!record) return null;
  const validation = validatePerformanceHandle(record.platform, record.handle);
  if (!validation.ok) return null;
  const profile = coercePerformanceProfile(
    record.profile,
    validation.platform,
    validation.normalizedHandle,
  );
  if (!profile) return null;

  return {
    platform: profile.platform,
    handle: profile.handle,
    normalizedHandle: validation.normalizedHandle,
    profileUrl: profile.profileUrl,
    rating: profile.rating,
    maxRating: profile.maxRating,
    rankTitle: profile.rankTitle,
    contestsCount: profile.contestsCount,
    history: profile.history,
    tagStats: profile.tagStats,
    lastSyncedAt:
      typeof record.lastSyncedAt === "string" ? record.lastSyncedAt : null,
    lastError:
      typeof record.lastError === "string" && record.lastError.trim()
        ? record.lastError
        : null,
    profile,
  };
}

function formatSyncedAt(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not synced yet";
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function formatRating(value: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export default function PerformanceSection() {
  const router = useRouter();
  const [handles, setHandles] = useState<SavedHandle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [platform, setPlatform] = useState<PerformancePlatform>("codeforces");
  const [handleInput, setHandleInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [busy, setBusy] = useState<Partial<Record<PerformancePlatform, "sync" | "delete">>>({});
  const [rowErrors, setRowErrors] = useState<Partial<Record<PerformancePlatform, string>>>({});
  const [rowWarnings, setRowWarnings] = useState<Partial<Record<PerformancePlatform, string>>>({});

  const loadHandles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/user/handles", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const body = asObject(payload) ?? {};
      if (!response.ok || body.ok !== true) {
        setLoadError(
          typeof body.error === "string" && body.error.trim()
            ? body.error
            : "Could not load linked handles.",
        );
        return;
      }
      const rawHandles = Array.isArray(body.handles) ? body.handles : [];
      setHandles(
        sortHandles(
          rawHandles
            .map(readSavedHandle)
            .filter((item): item is SavedHandle => item !== null),
        ),
      );
    } catch {
      setLoadError("Network error. Could not load linked handles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHandles();
  }, [loadHandles]);

  useEffect(() => {
    const onHandlesUpdated = () => {
      void loadHandles();
    };
    window.addEventListener(HANDLES_UPDATED_EVENT, onHandlesUpdated);
    return () => window.removeEventListener(HANDLES_UPDATED_EVENT, onHandlesUpdated);
  }, [loadHandles]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const validation = validatePerformanceHandle(platform, handleInput);
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/user/handles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          platform: validation.platform,
          handle: validation.handle,
        }),
      });
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const body = asObject(payload) ?? {};

      if (!response.ok || body.ok !== true) {
        setFormError(
          typeof body.error === "string" && body.error.trim()
            ? body.error
            : "Could not link that handle.",
        );
        return;
      }

      const saved = readSavedHandle(body.handle);
      if (saved) {
        setHandles((current) =>
          sortHandles([
            ...current.filter((item) => item.platform !== saved.platform),
            saved,
          ]),
        );
      }
      setHandleInput("");
      window.dispatchEvent(new Event(HANDLES_UPDATED_EVENT));
      router.refresh();

      const warning = typeof body.warning === "string" && body.warning.trim()
        ? body.warning.trim()
        : null;
      if (warning) {
        setFormNotice(warning);
        if (saved) {
          setRowWarnings((current) => ({ ...current, [saved.platform]: warning }));
        }
      } else {
        const meta = PERFORMANCE_PLATFORM_META[validation.platform];
        setFormNotice(
          `Linked ${saved?.handle ?? validation.handle} on ${meta.label}.`,
        );
      }
    } catch {
      setFormError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const syncHandle = async (handle: SavedHandle) => {
    const key = handle.platform;
    const meta = PERFORMANCE_PLATFORM_META[key];
    setBusy((current) => ({ ...current, [key]: "sync" }));
    setRowErrors((current) => ({ ...current, [key]: "" }));
    setRowWarnings((current) => ({ ...current, [key]: "" }));
    setFormNotice(null);

    try {
      const response = await fetch(
        `/api/user/handles/${encodeURIComponent(handle.platform)}`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        },
      );
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const body = asObject(payload) ?? {};
      const updated = readSavedHandle(body.handle);
      if (updated) {
        setHandles((current) =>
          sortHandles(
            current.map((item) => (item.platform === key ? updated : item)),
          ),
        );
      }

      if (response.ok && body.ok === true) {
        const warning = typeof body.warning === "string" && body.warning.trim()
          ? body.warning.trim()
          : "";
        if (warning) {
          setRowWarnings((current) => ({ ...current, [key]: warning }));
        } else {
          setFormNotice(
            `Synced ${updated?.handle ?? handle.handle} on ${meta.label}.`,
          );
          setHandleInput("");
        }
        window.dispatchEvent(new Event(HANDLES_UPDATED_EVENT));
        router.refresh();
        return;
      }

      setRowErrors((current) => ({
        ...current,
        [key]:
          typeof body.error === "string" && body.error.trim()
            ? body.error
            : "Could not sync handle.",
      }));
    } catch {
      setRowErrors((current) => ({
        ...current,
        [key]: "Network error. Try again.",
      }));
    } finally {
      setBusy((current) => ({ ...current, [key]: undefined }));
    }
  };

  const unlinkHandle = async (handle: SavedHandle) => {
    const key = handle.platform;
    setBusy((current) => ({ ...current, [key]: "delete" }));
    setRowErrors((current) => ({ ...current, [key]: "" }));
    setRowWarnings((current) => ({ ...current, [key]: "" }));
    setFormNotice(null);

    try {
      const response = await fetch(
        `/api/user/handles/${encodeURIComponent(handle.platform)}`,
        {
          method: "DELETE",
          headers: { Accept: "application/json" },
        },
      );
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const body = asObject(payload) ?? {};
      if (!response.ok || body.ok !== true) {
        setRowErrors((current) => ({
          ...current,
          [key]:
            typeof body.error === "string" && body.error.trim()
              ? body.error
              : "Could not unlink handle.",
        }));
        return;
      }
      setHandles((current) => current.filter((item) => item.platform !== key));
      setFormNotice(`Unlinked ${handle.handle} from your profile.`);
      window.dispatchEvent(new Event(HANDLES_UPDATED_EVENT));
      router.refresh();
    } catch {
      setRowErrors((current) => ({
        ...current,
        [key]: "Network error. Try again.",
      }));
    } finally {
      setBusy((current) => ({ ...current, [key]: undefined }));
    }
  };

  const sharePath = performanceSharePath(
    handles.map((item) => ({ platform: item.platform, handle: item.handle })),
  );
  const currentMeta = PERFORMANCE_PLATFORM_META[platform];

  return (
    <div id="performance-handles" className="panel min-w-0 scroll-mt-24 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Link2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Performance tracker
          </p>
          <h2 className="mt-1.5 text-base font-semibold tracking-tight">
            Linked platform handles
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
            Save handles for Codeforces, AtCoder, LeetCode, CodeChef, and
            HackerRank. Sync updates ratings, contest history, and practice
            insights on your public performance page.
          </p>
        </div>
        <Link href={sharePath} className="btn btn-outline btn-sm shrink-0">
          Open public performance page
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="space-y-4 px-5 py-5">
        <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
          <div className="grid min-w-0 gap-2.5 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-end">
            <div className="min-w-0">
              <label htmlFor="profile-handle-platform" className="eyebrow mb-1.5 block">
                Platform
              </label>
              <select
                id="profile-handle-platform"
                value={platform}
                onChange={(event) => {
                  setPlatform(event.target.value as PerformancePlatform);
                  setFormError(null);
                }}
                className="field h-10 w-full"
              >
                {PERFORMANCE_PLATFORMS.map((key) => (
                  <option key={key} value={key}>
                    {PERFORMANCE_PLATFORM_META[key].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="profile-handle-input" className="eyebrow mb-1.5 block">
                Handle
              </label>
              <input
                id="profile-handle-input"
                value={handleInput}
                onChange={(event) => {
                  setHandleInput(event.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={currentMeta.placeholder}
                className="field h-10"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={64}
                aria-describedby="profile-handle-hint"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn btn-signal h-10 w-full disabled:opacity-60 sm:w-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Adding…" : "Add handle"}
            </button>
          </div>
          <p id="profile-handle-hint" className="text-[11px] text-muted">
            {currentMeta.label}: {currentMeta.handleHint}
          </p>
          {formError && (
            <p role="alert" className="text-xs text-hot">
              {formError}
            </p>
          )}
          {formNotice && (
            <p role="status" className="text-xs text-signal">
              {formNotice}
            </p>
          )}
        </form>

        {loading && (
          <p role="status" className="text-xs text-muted">
            Loading linked handles…
          </p>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hot/40 bg-panel-2 px-3 py-2.5"
          >
            <p className="text-xs text-hot">{loadError}</p>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void loadHandles()}
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {!loading && !loadError && handles.length === 0 && (
          <p className="rounded-lg border border-line bg-panel-2/50 px-3 py-3 text-xs leading-relaxed text-muted">
            No platform handles saved yet. Add a handle above to keep ratings,
            contest history, and practice insights in one place.
          </p>
        )}

        {handles.length > 0 && (
          <ul className="space-y-3" aria-label="Saved platform handles">
            {handles.map((item) => {
              const meta = PERFORMANCE_PLATFORM_META[item.platform];
              const rowBusy = busy[item.platform];
              const rowError = rowErrors[item.platform];
              const rowWarning = rowWarnings[item.platform];
              return (
                <li
                  key={item.platform}
                  data-platform={item.platform}
                  className="min-w-0 rounded-xl border border-line bg-panel-2/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="platform-dot shrink-0" aria-hidden="true" />
                      <span className="break-all text-sm font-semibold">
                        {item.handle}
                      </span>
                      <span className="chip">{meta.label}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm disabled:opacity-60"
                        disabled={Boolean(rowBusy)}
                        onClick={() => void syncHandle(item)}
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${rowBusy === "sync" ? "animate-spin" : ""}`}
                          aria-hidden="true"
                        />
                        {rowBusy === "sync" ? "Syncing…" : "Sync"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm disabled:opacity-60"
                        disabled={Boolean(rowBusy)}
                        onClick={() => void unlinkHandle(item)}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        {rowBusy === "delete" ? "Unlinking…" : "Unlink"}
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    <span>
                      Rating{" "}
                      <span className="mono text-ink">
                        {formatRating(item.rating)}
                      </span>
                    </span>
                    <span>
                      Peak{" "}
                      <span className="mono text-ink">
                        {formatRating(item.maxRating)}
                      </span>
                    </span>
                    <span>
                      Contests{" "}
                      <span className="mono text-ink">{item.contestsCount}</span>
                    </span>
                    <span>{item.rankTitle}</span>
                    <span className="mono">
                      {formatSyncedAt(item.lastSyncedAt)}
                    </span>
                    <a
                      href={item.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-signal hover:underline"
                    >
                      Profile
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      <span className="sr-only"> on {meta.label} (opens in a new tab)</span>
                    </a>
                  </div>

                  {item.lastError && (
                    <p className="mt-1.5 break-words text-[11px] text-muted">
                      Last sync error: {item.lastError}
                    </p>
                  )}
                  {rowWarning && (
                    <p role="status" className="mt-1.5 break-words text-[11px] text-muted">
                      {rowWarning}
                    </p>
                  )}
                  {rowError && (
                    <p role="alert" className="mt-1.5 break-words text-[11px] text-hot">
                      {rowError}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
