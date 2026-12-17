"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Plus,
  Send,
  X,
} from "lucide-react";
import {
  COMMUNITY_MODES,
  COMMUNITY_MODE_LABELS,
  COMMUNITY_REGIONS,
  COMMUNITY_REGION_LABELS,
  COMMUNITY_TAG_SUGGESTIONS,
  COMMUNITY_TAGS_MAX,
  normalizeCommunityTag,
  validateCommunitySubmission,
  type CommunityFieldErrors,
  type CommunityMode,
  type CommunityRegion,
} from "@/lib/community";

type SubmitPayload = {
  ok?: boolean;
  error?: string;
  errors?: CommunityFieldErrors;
  message?: string;
  contest?: { id?: string; status?: string };
};

function localInputToIso(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs leading-relaxed text-hot">
      {message}
    </p>
  );
}

export default function SubmitContestForm() {
  const [title, setTitle] = useState("");
  const [organizer, setOrganizer] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [mode, setMode] = useState<CommunityMode>("online");
  const [location, setLocation] = useState("");
  const [region, setRegion] = useState<CommunityRegion>("global");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [eligibility, setEligibility] = useState("");
  const [prize, setPrize] = useState("");
  const [submitterName, setSubmitterName] = useState("");
  const [website, setWebsite] = useState("");

  const [localZone, setLocalZone] = useState("");
  const [errors, setErrors] = useState<CommunityFieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ id?: string; message: string } | null>(
    null,
  );

  useEffect(() => {
    try {
      setLocalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "local time");
    } catch {
      setLocalZone("local time");
    }
  }, []);

  function isTagSelected(tag: string): boolean {
    return tags.includes(tag);
  }

  function addTag(raw: string) {
    const pieces = raw
      .split(",")
      .map((piece) => piece.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;

    const next = [...tags];
    let hadInvalid = false;
    let hadOverflow = false;
    let added = false;

    for (const piece of pieces) {
      const normalized = normalizeCommunityTag(piece);
      if (!normalized) {
        hadInvalid = true;
        continue;
      }
      if (!next.includes(normalized)) {
        if (next.length >= COMMUNITY_TAGS_MAX) {
          hadOverflow = true;
          break;
        }
        next.push(normalized);
        added = true;
      }
    }

    setTags(next);
    if (hadInvalid || hadOverflow) {
      setErrors((previous) => ({
        ...previous,
        tags: hadOverflow
          ? `Use at most ${COMMUNITY_TAGS_MAX} tags.`
          : "Tags must be 2–24 characters using lowercase letters, numbers, and hyphens.",
      }));
    } else if (added) {
      setErrors((previous) => {
        if (!previous.tags) return previous;
        const rest = { ...previous };
        delete rest.tags;
        return rest;
      });
    }
  }

  function removeTag(tag: string) {
    setTags((previous) => previous.filter((item) => item !== tag));
  }

  function resetForm() {
    setTitle("");
    setOrganizer("");
    setUrl("");
    setDescription("");
    setStartTime("");
    setEndTime("");
    setMode("online");
    setLocation("");
    setRegion("global");
    setTags([]);
    setTagInput("");
    setEligibility("");
    setPrize("");
    setSubmitterName("");
    setWebsite("");
    setErrors({});
    setFormError("");
    setSuccess(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError("");
    setErrors({});

    const pendingTags = tagInput
      .split(",")
      .map((piece) => piece.trim())
      .filter(Boolean);
    const combinedTags = [...tags, ...pendingTags];

    const payload = {
      title,
      organizer,
      url,
      description,
      startTime: localInputToIso(startTime),
      endTime: localInputToIso(endTime),
      mode,
      location: mode === "online" ? "" : location,
      region,
      tags: combinedTags,
      eligibility,
      prize,
      submitterName,
      website,
    };

    const localValidation = validateCommunitySubmission(payload, new Date());
    if (!localValidation.ok) {
      setErrors(localValidation.errors);
      if (localValidation.errors.honeypot) {
        setFormError("Submission rejected.");
      } else {
        setFormError("Please fix the highlighted fields before submitting.");
      }
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/community/contests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      let result: SubmitPayload = {};
      try {
        result = (await response.json()) as SubmitPayload;
      } catch {
        result = {};
      }

      if (!response.ok || !result.ok) {
        if (result.errors && typeof result.errors === "object") {
          setErrors(result.errors);
        }
        if (response.status === 429) {
          setFormError("Too many submissions from this connection. Try again later.");
        } else if (response.status === 503) {
          setFormError(
            result.error ||
              "The community board is temporarily unavailable. Try again soon.",
          );
        } else {
          setFormError(
            result.error ||
              "Could not submit your contest. Check the fields and try again.",
          );
        }
        return;
      }

      setSuccess({
        id: result.contest?.id,
        message:
          result.message ||
          "Thanks! Your contest is pending moderation review. Approved contests appear on the board and in the calendar feed.",
      });
      setTags(combinedTags.map((item) => normalizeCommunityTag(item) ?? item));
      setTagInput("");
    } catch {
      setFormError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <div className="panel p-6 sm:p-10" role="status" aria-live="polite">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-signal/40 bg-signal/10 text-signal">
          <Check className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="cr-kicker mt-5">Pending moderation</p>
        <h2 className="display mt-3 text-3xl sm:text-4xl">
          Submission received.
        </h2>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
          {success.message}
        </p>
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-muted">
          No email is collected or sent. Check the community board after a
          moderator reviews it.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link href="/community" className="btn btn-signal">
            View community board
          </Link>
          <button type="button" onClick={resetForm} className="btn btn-outline">
            Submit another
          </button>
        </div>
      </div>
    );
  }

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="panel p-5 sm:p-8"
      aria-busy={submitting}
      noValidate
    >
      {hasErrors && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3.5 py-3 text-xs leading-relaxed text-[var(--ink)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-hot" aria-hidden="true" />
          <span>
            {formError || "Please fix the highlighted fields before submitting."}
          </span>
        </div>
      )}
      {!hasErrors && formError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3.5 py-3 text-xs leading-relaxed text-[var(--ink)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-hot" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <div className="space-y-6">
        <div>
          <label htmlFor="community-title" className="text-xs font-semibold text-[var(--ink)]">
            Contest title <span className="text-signal">*</span>
          </label>
          <input
            id="community-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Winter Campus Hackathon 2027"
            className="field mt-2"
            maxLength={140}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "community-title-error" : undefined}
            required
          />
          <FieldError id="community-title" message={errors.title} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="community-organizer" className="text-xs font-semibold text-[var(--ink)]">
              Organizer <span className="font-normal normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <input
              id="community-organizer"
              type="text"
              value={organizer}
              onChange={(event) => setOrganizer(event.target.value)}
              placeholder="Club, college, or community"
              className="field mt-2"
              maxLength={100}
              aria-invalid={Boolean(errors.organizer)}
              aria-describedby={errors.organizer ? "community-organizer-error" : undefined}
            />
            <FieldError id="community-organizer" message={errors.organizer} />
          </div>

          <div className="min-w-0">
            <label htmlFor="community-url" className="text-xs font-semibold text-[var(--ink)]">
              Official link <span className="text-signal">*</span>
            </label>
            <input
              id="community-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://…"
              className="field mt-2"
              maxLength={500}
              autoComplete="url"
              aria-invalid={Boolean(errors.url)}
              aria-describedby={errors.url ? "community-url-error" : "community-url-hint"}
              required
            />
            <p id="community-url-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
              Public https:// pages only. Links to localhost or private networks are rejected.
            </p>
            <FieldError id="community-url" message={errors.url} />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="community-description" className="text-xs font-semibold text-[var(--ink)]">
              Description <span className="text-signal">*</span>
            </label>
            <span className="mono text-[10px] text-muted">
              {description.length}/2000
            </span>
          </div>
          <textarea
            id="community-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={5}
            placeholder="What is the contest, who is it for, and what should participants expect?"
            className="field mt-2 resize-y"
            maxLength={2100}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description
                ? "community-description-error"
                : "community-description-hint"
            }
            required
          />
          <p id="community-description-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
            Plain text, 20–2000 characters. Paragraph breaks are preserved.
          </p>
          <FieldError id="community-description" message={errors.description} />
        </div>

        <fieldset>
          <legend className="text-xs font-semibold text-[var(--ink)]">Mode</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {COMMUNITY_MODES.map((item) => (
              <label
                key={item}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-signal ${
                  mode === item
                    ? "border-signal/60 bg-signal/10 text-[var(--ink)]"
                    : "border-line text-muted hover:border-[color-mix(in_srgb,var(--ink)_24%,var(--line))] hover:text-[var(--ink)]"
                }`}
              >
                <input
                  type="radio"
                  name="community-mode"
                  value={item}
                  checked={mode === item}
                  onChange={() => setMode(item)}
                  className="sr-only"
                />
                {COMMUNITY_MODE_LABELS[item]}
              </label>
            ))}
          </div>
          <FieldError id="community-mode" message={errors.mode} />
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="community-start" className="text-xs font-semibold text-[var(--ink)]">
              Start <span className="text-signal">*</span>
            </label>
            <input
              id="community-start"
              type="datetime-local"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              className="field mt-2 min-w-0"
              aria-invalid={Boolean(errors.startTime)}
              aria-describedby={
                errors.startTime ? "community-start-error" : "community-time-hint"
              }
              required
            />
            <FieldError id="community-start" message={errors.startTime} />
          </div>

          <div className="min-w-0">
            <label htmlFor="community-end" className="text-xs font-semibold text-[var(--ink)]">
              End <span className="text-signal">*</span>
            </label>
            <input
              id="community-end"
              type="datetime-local"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="field mt-2 min-w-0"
              aria-invalid={Boolean(errors.endTime)}
              aria-describedby={
                errors.endTime ? "community-end-error" : "community-time-hint"
              }
              required
            />
            <FieldError id="community-end" message={errors.endTime} />
          </div>
        </div>
        <p id="community-time-hint" className="-mt-2 text-xs leading-relaxed text-muted">
          Times are entered in your local timezone ({localZone || "local time"}) and stored as UTC. Events must be upcoming and run for 30 days or less.
        </p>

        {mode !== "online" && (
          <div>
            <label htmlFor="community-location" className="text-xs font-semibold text-[var(--ink)]">
              Location <span className="text-signal">*</span>
            </label>
            <input
              id="community-location"
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Venue, city, or campus"
              className="field mt-2"
              maxLength={140}
              aria-invalid={Boolean(errors.location)}
              aria-describedby={errors.location ? "community-location-error" : undefined}
              required
            />
            <FieldError id="community-location" message={errors.location} />
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="community-region" className="text-xs font-semibold text-[var(--ink)]">
              Region
            </label>
            <select
              id="community-region"
              value={region}
              onChange={(event) => setRegion(event.target.value as CommunityRegion)}
              className="field mt-2"
              aria-invalid={Boolean(errors.region)}
              aria-describedby={errors.region ? "community-region-error" : undefined}
            >
              {COMMUNITY_REGIONS.map((item) => (
                <option key={item} value={item}>
                  {COMMUNITY_REGION_LABELS[item]}
                </option>
              ))}
            </select>
            <FieldError id="community-region" message={errors.region} />
          </div>

          <div className="min-w-0">
            <label htmlFor="community-eligibility" className="text-xs font-semibold text-[var(--ink)]">
              Eligibility <span className="font-normal normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <input
              id="community-eligibility"
              type="text"
              value={eligibility}
              onChange={(event) => setEligibility(event.target.value)}
              placeholder="e.g. College students, open to all"
              className="field mt-2"
              maxLength={120}
              aria-invalid={Boolean(errors.eligibility)}
              aria-describedby={errors.eligibility ? "community-eligibility-error" : undefined}
            />
            <FieldError id="community-eligibility" message={errors.eligibility} />
          </div>
        </div>

        <div>
          <label htmlFor="community-tags" className="text-xs font-semibold text-[var(--ink)]">
            Tags <span className="font-normal normal-case tracking-normal text-muted">(up to {COMMUNITY_TAGS_MAX})</span>
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="community-tags"
              type="text"
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === ",") {
                  event.preventDefault();
                  addTag(tagInput);
                  setTagInput("");
                }
              }}
              onBlur={() => {
                if (tagInput.trim()) {
                  addTag(tagInput);
                  setTagInput("");
                }
              }}
              placeholder="Type a tag and press Enter (e.g. hackathon)"
              className="field min-w-0 flex-1"
              aria-invalid={Boolean(errors.tags)}
              aria-describedby={errors.tags ? "community-tags-error" : "community-tags-hint"}
            />
            <button
              type="button"
              onClick={() => {
                addTag(tagInput);
                setTagInput("");
              }}
              className="btn btn-outline"
              aria-label="Add tag"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>
          <p id="community-tags-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
            Lowercase kebab-case tags, 2–24 characters each. Suggestions:
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {COMMUNITY_TAG_SUGGESTIONS.map((suggestion) => {
              const selected = isTagSelected(suggestion);
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    if (selected) removeTag(suggestion);
                    else addTag(suggestion);
                  }}
                  aria-pressed={selected}
                  className={`chip transition-colors ${selected ? "chip-active" : "hover:text-[var(--ink)]"}`}
                >
                  {selected ? "✓ " : "+ "}
                  {suggestion}
                </button>
              );
            })}
          </div>
          {tags.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Selected tags">
              {tags.map((tag) => (
                <li key={tag}>
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="inline-flex items-center gap-1 rounded-full border border-signal/50 bg-signal/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-signal/20"
                    aria-label={`Remove tag ${tag}`}
                  >
                    #{tag}
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FieldError id="community-tags" message={errors.tags} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="community-prize" className="text-xs font-semibold text-[var(--ink)]">
              Prize <span className="font-normal normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <input
              id="community-prize"
              type="text"
              value={prize}
              onChange={(event) => setPrize(event.target.value)}
              placeholder="e.g. $2,000 pool + swag"
              className="field mt-2"
              maxLength={120}
              aria-invalid={Boolean(errors.prize)}
              aria-describedby={errors.prize ? "community-prize-error" : undefined}
            />
            <FieldError id="community-prize" message={errors.prize} />
          </div>

          <div className="min-w-0">
            <label htmlFor="community-submitter" className="text-xs font-semibold text-[var(--ink)]">
              Your name <span className="font-normal normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <input
              id="community-submitter"
              type="text"
              value={submitterName}
              onChange={(event) => setSubmitterName(event.target.value)}
              placeholder="Shown to moderators only"
              className="field mt-2"
              maxLength={80}
              autoComplete="name"
              aria-invalid={Boolean(errors.submitterName)}
              aria-describedby={errors.submitterName ? "community-submitter-error" : "community-submitter-hint"}
            />
            <p id="community-submitter-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
              No email is collected. This name is only visible to moderators.
            </p>
            <FieldError id="community-submitter" message={errors.submitterName} />
          </div>
        </div>

        <div className="sr-only" aria-hidden="true">
          <label htmlFor="community-website">Website</label>
          <input
            id="community-website"
            name="website"
            type="text"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <button type="submit" disabled={submitting} className="btn btn-signal" aria-busy={submitting}>
          <Send className="h-4 w-4" aria-hidden="true" />
          {submitting ? "Submitting…" : "Submit for review"}
        </button>
        <Link href="/community" className="btn btn-ghost">
          Back to board
        </Link>
        <p className="text-xs leading-relaxed text-muted">
          No account needed · Moderated before publishing
        </p>
      </div>
    </form>
  );
}
