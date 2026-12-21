"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";

type Mandate = {
  id: string;
  name: string;
  maxAmountCents: number;
  currency: string;
  allowedPlatforms: string[];
  expiresAt: string;
  active: boolean;
  revokedAt: string | null;
  createdAt: string;
  signed?: { algorithm: string; keyId: string; valid: boolean } | null;
};

type Registration = {
  id: string;
  contestKey: string;
  platform: string;
  contestId: string;
  contestName: string;
  contestUrl: string;
  startsAt: string | null;
  feeCents: number;
  currency: string;
  status: string;
  mandateId: string | null;
  checklist: string[];
  notes: string | null;
  cancelledAt: string | null;
  createdAt: string;
};

type UpcomingContest = {
  id: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  url: string;
};

const PLATFORMS = [
  { key: "codeforces", label: "Codeforces" },
  { key: "leetcode", label: "LeetCode" },
  { key: "codechef", label: "CodeChef" },
  { key: "atcoder", label: "AtCoder" },
  { key: "hackerrank", label: "HackerRank" },
];

const STATUS_STYLES: Record<string, string> = {
  draft: "opacity-70",
  awaiting_approval: "border-amber-500/40 text-amber-400",
  ready: "border-signal/40 text-signal",
  registered: "border-emerald-500/35 text-emerald-400",
  cancelled: "opacity-60",
};

function formatMoney(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function RegistrationsClient() {
  const [mandates, setMandates] = useState<Mandate[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [contests, setContests] = useState<UpcomingContest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const [mandateName, setMandateName] = useState("Monthly contest fees");
  const [mandateAmount, setMandateAmount] = useState("1500");
  const [mandateCurrency, setMandateCurrency] = useState("INR");
  const [mandatePlatforms, setMandatePlatforms] = useState<string[]>(["codeforces"]);
  const [mandateExpiry, setMandateExpiry] = useState(() =>
    toLocalInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
  );

  const [selectedContestKey, setSelectedContestKey] = useState("");
  const [platform, setPlatform] = useState("codeforces");
  const [contestId, setContestId] = useState("");
  const [contestName, setContestName] = useState("");
  const [contestUrl, setContestUrl] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [feeAmount, setFeeAmount] = useState("0");
  const [currency, setCurrency] = useState("INR");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    try {
      const [mandatesResponse, registrationsResponse, contestsResponse] = await Promise.all([
        fetch("/api/agent/mandates", { cache: "no-store" }),
        fetch("/api/agent/registrations", { cache: "no-store" }),
        fetch("/api/contests", { cache: "no-store" }),
      ]);
      const mandatesPayload = (await mandatesResponse.json()) as {
        ok?: boolean;
        mandates?: Mandate[];
        error?: string;
      };
      if (!mandatesResponse.ok || !mandatesPayload.ok) {
        throw new Error(mandatesPayload.error || "Could not load mandates.");
      }
      const registrationsPayload = (await registrationsResponse.json()) as {
        ok?: boolean;
        registrations?: Registration[];
        error?: string;
      };
      if (!registrationsResponse.ok || !registrationsPayload.ok) {
        throw new Error(registrationsPayload.error || "Could not load registrations.");
      }
      setMandates(
        (mandatesPayload.mandates ?? []).filter((mandate) => mandate.active && !mandate.revokedAt)
      );
      setRegistrations(registrationsPayload.registrations ?? []);
      try {
        const contestsPayload = (await contestsResponse.json()) as { data?: UpcomingContest[] };
        setContests(Array.isArray(contestsPayload.data) ? contestsPayload.data.slice(0, 60) : []);
      } catch {
        setContests([]);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load registrations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleMandatePlatform = (key: string) => {
    setMandatePlatforms((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const createMandate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy("mandate");
    try {
      const expiresMs = Date.parse(mandateExpiry);
      if (!Number.isFinite(expiresMs)) throw new Error("Choose a valid expiry date.");
      const response = await fetch("/api/agent/mandates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: mandateName,
          maxAmount: Number(mandateAmount),
          currency: mandateCurrency,
          allowedPlatforms: mandatePlatforms,
          expiresAt: new Date(expiresMs).toISOString(),
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not create mandate.");
      setMessage("Scoped mandate created and signed.");
      await load();
    } catch (mandateError) {
      setError(mandateError instanceof Error ? mandateError.message : "Could not create mandate.");
    } finally {
      setBusy(null);
    }
  };

  const revokeMandate = async (id: string) => {
    setError("");
    setBusy(`mandate-${id}`);
    try {
      const response = await fetch(`/api/agent/mandates?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not revoke mandate.");
      setMessage("Mandate revoked.");
      await load();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke mandate.");
    } finally {
      setBusy(null);
    }
  };

  const applyContest = (key: string) => {
    setSelectedContestKey(key);
    const contest = contests.find((item) => `${item.platformKey}:${item.id}` === key);
    if (!contest) return;
    setPlatform(contest.platformKey);
    setContestId(String(contest.id));
    setContestName(contest.name);
    setContestUrl(contest.url);
    setStartsAt(toLocalInput(contest.startTime));
  };

  const prepareRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy("prepare");
    try {
      const startsMs = startsAt ? Date.parse(startsAt) : NaN;
      const response = await fetch("/api/agent/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          contestId,
          contestName,
          contestUrl,
          startsAt: Number.isFinite(startsMs) ? new Date(startsMs).toISOString() : null,
          feeAmount: Number(feeAmount),
          currency,
          notes: notes || null,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        registration?: Registration;
        coverage?: { covered: boolean; reason: string };
        note?: string;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not prepare registration.");
      setMessage(
        `Prepared (${payload.registration?.status ?? "draft"}). ${payload.coverage?.reason ?? ""} ${payload.note ?? ""}`.trim()
      );
      setContestId("");
      setContestName("");
      setContestUrl("");
      setStartsAt("");
      setNotes("");
      await load();
    } catch (prepareError) {
      setError(prepareError instanceof Error ? prepareError.message : "Could not prepare registration.");
    } finally {
      setBusy(null);
    }
  };

  const updateRegistration = async (id: string, status: string) => {
    setError("");
    setMessage("");
    setBusy(`reg-${id}-${status}`);
    try {
      const response = await fetch("/api/agent/registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        note?: string;
        registration?: Registration;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not update registration.");
      setMessage(
        `Marked ${payload.registration?.contestName ?? "entry"} as ${payload.registration?.status ?? status}. ${payload.note ?? ""}`.trim()
      );
      await load();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update registration.");
    } finally {
      setBusy(null);
    }
  };

  const deleteRegistration = async (id: string) => {
    setError("");
    setBusy(`delete-${id}`);
    try {
      const response = await fetch(`/api/agent/registrations?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not delete registration.");
      await load();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete registration.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
        Loading registrations &amp; mandates…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
          {message}
        </p>
      )}

      <p className="rounded-xl border border-line bg-panel-2 px-4 py-3 text-[11px] leading-relaxed text-muted">
        <strong className="font-semibold text-ink">No fake submissions or payments.</strong> ContestRadar prepares a
        local registration draft with a checklist and checks fee coverage against a signed scoped mandate. You still
        open the official page to register and pay; marking an entry “registered” is your own confirmation.
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel overflow-hidden" aria-labelledby="mandates-heading">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <KeyRound className="h-4 w-4 text-signal" aria-hidden="true" />
            <h2 id="mandates-heading" className="text-sm font-semibold">
              Scoped fee mandates
            </h2>
          </div>
          <form onSubmit={createMandate} className="space-y-3 border-b border-line p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="eyebrow">Mandate name</span>
                <input
                  className="field mt-1.5"
                  value={mandateName}
                  onChange={(event) => setMandateName(event.target.value)}
                  maxLength={80}
                  required
                />
              </label>
              <label className="block">
                <span className="eyebrow">Max per entry</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="field mt-1.5"
                  value={mandateAmount}
                  onChange={(event) => setMandateAmount(event.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="eyebrow">Currency</span>
                <select
                  className="field mt-1.5"
                  value={mandateCurrency}
                  onChange={(event) => setMandateCurrency(event.target.value)}
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="eyebrow">Expires</span>
                <input
                  type="datetime-local"
                  className="field mt-1.5"
                  value={mandateExpiry}
                  onChange={(event) => setMandateExpiry(event.target.value)}
                  required
                />
              </label>
            </div>
            <fieldset>
              <legend className="eyebrow">Allowed platforms (leave all off for any platform)</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PLATFORMS.map((entry) => {
                  const active = mandatePlatforms.includes(entry.key);
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className={`chip ${active ? "chip-active" : ""}`}
                      onClick={() => toggleMandatePlatform(entry.key)}
                      aria-pressed={active}
                    >
                      {entry.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <button type="submit" className="btn btn-signal btn-sm" disabled={busy === "mandate"}>
              {busy === "mandate" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Create signed mandate
            </button>
          </form>
          <div className="p-5">
            {mandates.length === 0 ? (
              <p className="text-xs leading-relaxed text-muted">
                No active mandates. Free contests still become “ready”; paid contests wait in “awaiting approval” until
                a matching mandate covers the fee.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {mandates.map((mandate) => (
                  <li key={mandate.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{mandate.name}</p>
                      <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                        {formatMoney(mandate.maxAmountCents, mandate.currency)} cap · expires{" "}
                        {new Date(mandate.expiresAt).toLocaleString()}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        Platforms: {mandate.allowedPlatforms.length > 0 ? mandate.allowedPlatforms.join(", ") : "any"}
                        {mandate.signed?.valid ? " · Ed25519 signed" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm shrink-0 text-hot"
                      onClick={() => void revokeMandate(mandate.id)}
                      disabled={busy === `mandate-${mandate.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel overflow-hidden" aria-labelledby="prepare-heading">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <ClipboardCheck className="h-4 w-4 text-signal" aria-hidden="true" />
            <h2 id="prepare-heading" className="text-sm font-semibold">
              Prepare a registration draft
            </h2>
          </div>
          <form onSubmit={prepareRegistration} className="space-y-3 p-5">
            {contests.length > 0 && (
              <label className="block">
                <span className="eyebrow">Load from upcoming schedule (optional)</span>
                <select
                  className="field mt-1.5"
                  value={selectedContestKey}
                  onChange={(event) => applyContest(event.target.value)}
                >
                  <option value="">Choose a round to prefill…</option>
                  {contests.map((contest) => (
                    <option key={`${contest.platformKey}:${contest.id}`} value={`${contest.platformKey}:${contest.id}`}>
                      {contest.name} · {contest.platform}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="eyebrow">Platform</span>
                <select
                  className="field mt-1.5"
                  value={platform}
                  onChange={(event) => setPlatform(event.target.value)}
                >
                  {PLATFORMS.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="eyebrow">Contest ID</span>
                <input
                  className="field mt-1.5"
                  value={contestId}
                  onChange={(event) => setContestId(event.target.value)}
                  required
                  maxLength={80}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="eyebrow">Contest name</span>
                <input
                  className="field mt-1.5"
                  value={contestName}
                  onChange={(event) => setContestName(event.target.value)}
                  required
                  maxLength={200}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="eyebrow">Official URL</span>
                <input
                  type="url"
                  className="field mt-1.5"
                  value={contestUrl}
                  onChange={(event) => setContestUrl(event.target.value)}
                  placeholder="https://codeforces.com/contests"
                  required
                />
              </label>
              <label className="block">
                <span className="eyebrow">Starts at (optional)</span>
                <input
                  type="datetime-local"
                  className="field mt-1.5"
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="eyebrow">Fee (0 = free)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className="field mt-1.5"
                    value={feeAmount}
                    onChange={(event) => setFeeAmount(event.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Currency</span>
                  <select
                    className="field mt-1.5"
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value)}
                  >
                    <option value="INR">INR</option>
                    <option value="USD">USD</option>
                  </select>
                </label>
              </div>
              <label className="block sm:col-span-2">
                <span className="eyebrow">Notes (optional)</span>
                <input
                  className="field mt-1.5"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Team entry, need ID card, deadline Friday"
                  maxLength={500}
                />
              </label>
            </div>
            <button type="submit" className="btn btn-signal btn-sm" disabled={busy === "prepare"}>
              {busy === "prepare" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Prepare draft &amp; check fee coverage
            </button>
          </form>
        </section>
      </div>

      <section className="panel overflow-hidden" aria-labelledby="registrations-heading">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h2 id="registrations-heading" className="text-sm font-semibold">
            Registration tracker
          </h2>
          <span className="mono text-[10px] text-muted">{registrations.length} entries</span>
        </div>
        <div className="p-5">
          {registrations.length === 0 ? (
            <p className="text-xs leading-relaxed text-muted">
              No registration drafts yet. Prepare one above to get a checklist, fee eligibility check, and status
              tracker.
            </p>
          ) : (
            <ul className="space-y-4">
              {registrations.map((registration) => (
                <li key={registration.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <a
                        href={registration.contestUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold hover:text-signal"
                      >
                        {registration.contestName}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                        {registration.platform} · {registration.contestId} ·{" "}
                        {registration.feeCents > 0
                          ? formatMoney(registration.feeCents, registration.currency)
                          : "Free entry"}
                        {registration.startsAt
                          ? ` · starts ${new Date(registration.startsAt).toLocaleString()}`
                          : ""}
                      </p>
                    </div>
                    <span className={`chip shrink-0 ${STATUS_STYLES[registration.status] ?? ""}`}>
                      {registration.status.replace("_", " ")}
                    </span>
                  </div>

                  {registration.mandateId && (
                    <p className="mt-2 text-[11px] text-muted">
                      Covered by mandate <code className="mono text-[10px]">{registration.mandateId.slice(0, 8)}</code>
                    </p>
                  )}

                  <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {registration.checklist.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-signal" aria-hidden="true" />
                        {item}
                      </li>
                    ))}
                  </ul>

                  {registration.notes && (
                    <p className="mt-2 text-[11px] text-muted">Notes: {registration.notes}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    {registration.status === "awaiting_approval" && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void updateRegistration(registration.id, "ready")}
                        disabled={busy !== null}
                      >
                        Re-check mandate coverage
                      </button>
                    )}
                    {registration.status === "ready" && (
                      <button
                        type="button"
                        className="btn btn-signal btn-sm"
                        onClick={() => void updateRegistration(registration.id, "registered")}
                        disabled={busy !== null}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        I registered on the official page
                      </button>
                    )}
                    {(registration.status === "draft" ||
                      registration.status === "awaiting_approval" ||
                      registration.status === "ready") && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void updateRegistration(registration.id, "cancelled")}
                        disabled={busy !== null}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-hot"
                      onClick={() => void deleteRegistration(registration.id)}
                      disabled={busy !== null}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-muted">
        Need a portable summary of your activity?{" "}
        <Link href="/profile" className="font-semibold text-signal underline-offset-4 hover:underline">
          Build a selective-disclosure passport on your profile →
        </Link>
      </p>
    </div>
  );
}
