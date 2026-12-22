"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BadgeCheck,
  Copy,
  IdCard,
  LoaderCircle,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";

type PassportHandle = {
  platform: string;
  handle: string;
  rating: number | null;
  maxRating: number | null;
  tier: string;
  verified: boolean;
};

type FullPassport = {
  issuedAt: string;
  subject: {
    userIdHash: string;
    handles?: PassportHandle[];
    achievements?: {
      overallLevel: string;
      overallRank: number;
      linkedHandles: number;
      verifiedHandles: number;
      contestsCount: number;
      currentStreak: number;
      longestStreak: number;
      upsolveCompleted: number;
      integrityAttestations: number;
      teamsCount: number;
    };
    integrity?: Array<{ id: string; platform: string; contestName: string; aiUse: string; policy: string; createdAt: string }>;
    teams?: Array<{ id: string; name: string; role: string; joinedAt: string }>;
    activity?: Array<{ contestId: number; contestName: string; rank: number; date: string; ratingDelta: number }>;
    credentials?: Array<{ id: string; credentialType: string; title: string; issuedAt: string; verifyPath: string }>;
  };
  disclosure?: string[];
  signed?: {
    algorithm: string;
    keyId: string;
    valid: boolean;
    signature: string;
    publicKey: string;
  } | null;
};

type ShareRow = {
  id: string;
  label: string | null;
  fields: string[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
};

const FIELD_OPTIONS = [
  { id: "handles", label: "Handles", note: "Linked platforms, ratings, tiers, verified badges" },
  { id: "achievements", label: "Achievements", note: "Overall level, contest count, streaks, upsolve count" },
  { id: "integrity", label: "Integrity", note: "AI-use attestations and policy matches" },
  { id: "teams", label: "Teams", note: "Team names, roles, and join dates" },
  { id: "activity", label: "Recent activity", note: "Latest rated contests, ranks, and rating deltas" },
  { id: "credentials", label: "Published credentials", note: "Stable verification links for signed skill, Arena, Daily Radar, and integrity credentials" },
] as const;

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function PassportPanel() {
  const [passport, setPassport] = useState<FullPassport | null>(null);
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [fields, setFields] = useState<string[]>(["handles", "achievements", "integrity", "credentials"]);
  const [label, setLabel] = useState("Recruiter / coach share");
  const [expiresInDays, setExpiresInDays] = useState("30");
  const [creating, setCreating] = useState(false);
  const [createdLink, setCreatedLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyShare, setBusyShare] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/passport", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        passport?: FullPassport;
        shares?: ShareRow[];
      };
      if (!response.ok || !payload.ok || !payload.passport) {
        throw new Error(payload.error || "Could not load the passport.");
      }
      setPassport(payload.passport);
      setShares(payload.shares ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load the passport.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleField = (field: string) => {
    setFields((prev) => (prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field]));
  };

  const createShare = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setCreatedLink("");
    setCreating(true);
    try {
      const days = expiresInDays === "" ? undefined : Number(expiresInDays);
      const response = await fetch("/api/user/passport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_share",
          fields,
          label: label || null,
          ...(days !== undefined ? { expiresInDays: days } : {}),
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        share?: { token: string; urlPath: string; fields: string[]; expiresAt: string | null };
      };
      if (!response.ok || !payload.ok || !payload.share) {
        throw new Error(payload.error || "Could not create the share link.");
      }
      setCreatedLink(`${window.location.origin}${payload.share.urlPath}`);
      setMessage("Selective-disclosure share link created. Copy it now — the raw token is shown only once.");
      await load();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create the share link.");
    } finally {
      setCreating(false);
    }
  };

  const revokeShare = async (id: string) => {
    setError("");
    setBusyShare(id);
    try {
      const response = await fetch("/api/user/passport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_share", id }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not revoke the share link.");
      setMessage("Share link revoked.");
      await load();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke the share link.");
    } finally {
      setBusyShare(null);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(createdLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the link.");
    }
  };

  if (loading) {
    return (
      <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
        Building portable passport…
      </div>
    );
  }

  const achievements = passport?.subject.achievements;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <IdCard className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Portable skill &amp; reputation passport</h2>
        </div>
        {passport?.signed?.valid ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
            <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Ed25519 signed · key {passport.signed.keyId}
          </span>
        ) : (
          <span className="text-[10px] text-muted">Signing key not configured on server</span>
        )}
      </div>

      <div className="space-y-4 p-5">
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
        {createdLink && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-signal/35 bg-signal/5 p-3">
            <code className="mono min-w-0 flex-1 truncate text-[11px]">{createdLink}</code>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyLink()}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        )}

        {passport && achievements && (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Overall level</p>
                <p className="mt-1 text-lg font-semibold">{achievements.overallLevel}</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Handles</p>
                <p className="mt-1 text-lg font-semibold">
                  {achievements.linkedHandles} ({achievements.verifiedHandles} verified)
                </p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Contest streak</p>
                <p className="mt-1 text-lg font-semibold">{achievements.currentStreak}w</p>
                <p className="mt-0.5 text-[10px] text-muted">Longest {achievements.longestStreak}w</p>
              </div>
              <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                <p className="eyebrow">Trust signals</p>
                <p className="mt-1 text-sm font-semibold">
                  {achievements.upsolveCompleted} upsolved · {achievements.integrityAttestations} attested ·{" "}
                  {achievements.teamsCount} teams
                </p>
              </div>
            </div>

            {(passport.subject.handles?.length ?? 0) > 0 && (
              <ul className="flex flex-wrap gap-2">
                {passport.subject.handles?.map((handle) => (
                  <li key={`${handle.platform}-${handle.handle}`} className="chip">
                    {handle.platform} · {handle.handle}
                    {handle.rating ? ` · ${handle.rating}` : ""}
                    {handle.verified ? " · verified" : ""}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <form onSubmit={createShare} className="space-y-3 rounded-xl border border-line bg-panel-2 p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Share2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Create a selective-disclosure share link
          </p>
          <fieldset>
            <legend className="eyebrow">Fields to disclose</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {FIELD_OPTIONS.map((option) => {
                const checked = fields.includes(option.id);
                return (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs ${
                      checked ? "border-signal/45 bg-signal/5" : "border-line"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={checked}
                      onChange={() => toggleField(option.id)}
                    />
                    <span>
                      <span className="block font-semibold">{option.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{option.note}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="eyebrow">Label (private)</span>
              <input
                className="field mt-1.5"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                maxLength={80}
                placeholder="For coach review"
              />
            </label>
            <label className="block">
              <span className="eyebrow">Expires in days (blank = never)</span>
              <input
                type="number"
                min={1}
                max={365}
                className="field mt-1.5"
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(event.target.value)}
                placeholder="30"
              />
            </label>
          </div>
          <button type="submit" className="btn btn-signal btn-sm" disabled={creating || fields.length === 0}>
            {creating ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Create signed share link
          </button>
        </form>

        {shares.length > 0 && (
          <div>
            <p className="eyebrow">Your share links</p>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {shares.map((share) => {
                const expired =
                  share.expiresAt !== null && new Date(share.expiresAt).getTime() <= Date.now();
                const active = !share.revokedAt && !expired;
                return (
                  <li key={share.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">{share.label ?? "Untitled share"}</p>
                      <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                        {share.fields.join(", ")} · created {formatDate(share.createdAt)} ·{" "}
                        {share.expiresAt ? `expires ${formatDate(share.expiresAt)}` : "no expiry"}
                      </p>
                      <span className="chip mt-1.5">
                        {share.revokedAt ? "revoked" : expired ? "expired" : "active"}
                      </span>
                    </div>
                    {active && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0 text-hot"
                        onClick={() => void revokeShare(share.id)}
                        disabled={busyShare === share.id}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Revoke
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              Only a hash of each share token is stored — copy a link when it is created; it cannot be recovered later.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
