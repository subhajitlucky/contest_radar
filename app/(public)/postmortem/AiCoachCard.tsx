"use client";

import {
  type FormEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Check,
  Copy,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  AI_COACH_DEFAULT_BASE_URL,
  AI_COACH_DEFAULT_MODEL,
  AI_COACH_SETTINGS_EVENT,
  AI_COACH_STORAGE_KEY,
  AiCoachError,
  buildAiCoachPrompt,
  clearAiCoachSettings,
  generateAiCoach,
  getSessionStorageSafe,
  notifyAiCoachSettingsChanged,
  parseAiCoachSettings,
  saveAiCoachSettings,
  type AiCoachSettingsErrors,
} from "@/lib/aiCoach";
import type { PostmortemSelection } from "@/lib/postmortem";
import { copyTextToClipboard } from "./clipboard";

function subscribeSettings(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(AI_COACH_SETTINGS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(AI_COACH_SETTINGS_EVENT, callback);
  };
}

function getSettingsSnapshot(): string | null {
  const storage = getSessionStorageSafe();
  if (!storage) return null;
  try {
    return storage.getItem(AI_COACH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export default function AiCoachCard({ selection }: { selection: PostmortemSelection }) {
  const settingsRaw = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
    () => null,
  );
  const settings = useMemo(() => parseAiCoachSettings(settingsRaw), [settingsRaw]);

  const [baseUrl, setBaseUrl] = useState(AI_COACH_DEFAULT_BASE_URL);
  const [model, setModel] = useState(AI_COACH_DEFAULT_MODEL);
  const [apiKey, setApiKey] = useState("");
  const [fieldErrors, setFieldErrors] = useState<AiCoachSettingsErrors>({});
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState("");
  const [copied, setCopied] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const requestRef = useRef(0);

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = saveAiCoachSettings(getSessionStorageSafe(), {
      baseUrl,
      model,
      apiKey,
    });
    if (!result.ok) {
      setFieldErrors(result.errors);
      return;
    }
    setFieldErrors({});
    setApiKey("");
    setAiError(null);
    notifyAiCoachSettingsChanged();
    setAnnouncement("AI settings saved for this browser session only.");
  };

  const handleClear = () => {
    requestRef.current += 1;
    clearAiCoachSettings(getSessionStorageSafe());
    notifyAiCoachSettingsChanged();
    setBaseUrl(AI_COACH_DEFAULT_BASE_URL);
    setModel(AI_COACH_DEFAULT_MODEL);
    setApiKey("");
    setFieldErrors({});
    setAiError(null);
    setAiLoading(false);
    setCopied(false);
    setAnnouncement("AI settings cleared from this browser session.");
  };

  const handleGenerate = async () => {
    if (!settings || aiLoading) return;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setAiLoading(true);
    setAiError(null);
    setCopied(false);
    setAnnouncement("Generating AI coaching from the local report.");
    try {
      const prompt = buildAiCoachPrompt({ analytics: selection.analytics });
      const text = await generateAiCoach({ settings, prompt });
      if (requestId !== requestRef.current) return;
      setAiResult(text);
      setAnnouncement("AI coaching is ready.");
    } catch (error) {
      if (requestId !== requestRef.current) return;
      setAiError(
        error instanceof AiCoachError
          ? error.message
          : "Could not generate AI coaching right now. Try again.",
      );
      setAnnouncement("AI coaching request failed.");
    } finally {
      if (requestId === requestRef.current) setAiLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!aiResult) return;
    const ok = await copyTextToClipboard(aiResult);
    setCopied(ok);
    setAnnouncement(ok ? "AI coaching copied to clipboard." : "Could not copy AI coaching automatically.");
  };

  return (
    <section
      aria-labelledby="ai-coach-heading"
      className="pm-no-print min-w-0"
    >
      <div className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Optional · Bring your own key
            </p>
            <h3
              id="ai-coach-heading"
              className="mt-1.5 text-lg font-semibold tracking-tight sm:text-xl"
            >
              AI Coach
            </h3>
          </div>
          <span
            className={`chip shrink-0 ${
              settings
                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                : ""
            }`}
          >
            {settings ? "Key saved for this session" : "Local report works without AI"}
          </span>
        </div>

        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
          The deterministic report above always works for free. Optionally connect your own
          OpenAI-compatible provider for an extra coaching pass grounded in this report. Your
          API key is stored only in this browser tab&apos;s sessionStorage — never in
          localStorage or ContestRadar&apos;s database — and is sent only to the provider you
          choose in the Authorization header. Requests go directly from your browser to that
          provider, and AI results are not saved server-side.
        </p>

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-line bg-panel-2/50 px-3 py-2.5 text-xs leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
          <p>
            Bring-your-own-key: no key is ever sent to ContestRadar. Because the browser calls
            your provider directly, that provider must allow browser (CORS) requests. Nothing is
            generated automatically — you choose when to click Generate.
          </p>
        </div>

        {settings ? (
          <div className="mt-4 rounded-lg border border-line bg-panel-2/40 p-4">
            <p className="eyebrow">Saved for this browser session</p>
            <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-muted">Model</dt>
                <dd className="break-all font-medium">{settings.model}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">Base URL</dt>
                <dd className="break-all font-medium">{settings.baseUrl}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              API key saved in this tab&apos;s sessionStorage only and hidden from view.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={aiLoading}
                className="btn btn-signal btn-sm disabled:cursor-not-allowed disabled:opacity-70"
                aria-busy={aiLoading}
              >
                {aiLoading ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {aiLoading ? "Generating AI coaching…" : "Generate AI coaching"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="btn btn-outline btn-sm"
              >
                Clear settings
              </button>
              {aiLoading && (
                <span className="text-[11px] text-muted" role="status">
                  Contacting your provider directly from this browser…
                </span>
              )}
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            noValidate
            className="mt-4 space-y-3"
            aria-label="AI provider settings"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="ai-coach-base-url" className="eyebrow">
                  Base URL
                </label>
                <input
                  id="ai-coach-base-url"
                  name="baseUrl"
                  type="url"
                  value={baseUrl}
                  onChange={(event) => {
                    setBaseUrl(event.target.value);
                    if (fieldErrors.baseUrl) {
                      setFieldErrors((previous) => ({ ...previous, baseUrl: undefined }));
                    }
                  }}
                  className="field mt-1.5 font-mono text-xs"
                  placeholder={AI_COACH_DEFAULT_BASE_URL}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={fieldErrors.baseUrl ? true : undefined}
                  aria-describedby={
                    fieldErrors.baseUrl
                      ? "ai-coach-base-url-hint ai-coach-base-url-error"
                      : "ai-coach-base-url-hint"
                  }
                />
                <p id="ai-coach-base-url-hint" className="mt-1 text-[11px] leading-relaxed text-muted">
                  https://… with no trailing slash. http:// is allowed only for localhost or
                  127.0.0.1.
                </p>
                {fieldErrors.baseUrl && (
                  <p
                    id="ai-coach-base-url-error"
                    role="alert"
                    className="mt-1 text-xs leading-relaxed text-hot"
                  >
                    {fieldErrors.baseUrl}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="ai-coach-model" className="eyebrow">
                  Model
                </label>
                <input
                  id="ai-coach-model"
                  name="model"
                  type="text"
                  value={model}
                  onChange={(event) => {
                    setModel(event.target.value);
                    if (fieldErrors.model) {
                      setFieldErrors((previous) => ({ ...previous, model: undefined }));
                    }
                  }}
                  className="field mt-1.5 font-mono text-xs"
                  placeholder={AI_COACH_DEFAULT_MODEL}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={fieldErrors.model ? true : undefined}
                  aria-describedby={
                    fieldErrors.model ? "ai-coach-model-error" : undefined
                  }
                />
                {fieldErrors.model && (
                  <p
                    id="ai-coach-model-error"
                    role="alert"
                    className="mt-1 text-xs leading-relaxed text-hot"
                  >
                    {fieldErrors.model}
                  </p>
                )}
              </div>
            </div>

            <div className="min-w-0">
              <label htmlFor="ai-coach-api-key" className="eyebrow">
                API key
              </label>
              <input
                id="ai-coach-api-key"
                name="apiKey"
                type="password"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  if (fieldErrors.apiKey) {
                    setFieldErrors((previous) => ({ ...previous, apiKey: undefined }));
                  }
                }}
                className="field mt-1.5 font-mono text-xs"
                placeholder="Your provider API key"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={fieldErrors.apiKey ? true : undefined}
                aria-describedby={
                  fieldErrors.apiKey
                    ? "ai-coach-api-key-hint ai-coach-api-key-error"
                    : "ai-coach-api-key-hint"
                }
              />
              <p id="ai-coach-api-key-hint" className="mt-1 text-[11px] leading-relaxed text-muted">
                Kept in sessionStorage for this tab only and sent only in the Authorization
                header to the provider base URL above.
              </p>
              {fieldErrors.apiKey && (
                <p
                  id="ai-coach-api-key-error"
                  role="alert"
                  className="mt-1 text-xs leading-relaxed text-hot"
                >
                  {fieldErrors.apiKey}
                </p>
              )}
              {fieldErrors.form && (
                <p role="alert" className="mt-1 text-xs leading-relaxed text-hot">
                  {fieldErrors.form}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className="btn btn-outline btn-sm">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Save for this browser session
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled
                className="btn btn-signal btn-sm disabled:cursor-not-allowed disabled:opacity-60"
                title="Save a key in this browser session first"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Generate AI coaching
              </button>
              <span className="text-[11px] text-muted">
                Save a key to enable generation.
              </span>
            </div>
          </form>
        )}

        {aiError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-hot"
          >
            {aiError}
          </p>
        )}

        {aiResult && (
          <div className="mt-4 rounded-lg border border-line bg-panel-2/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="eyebrow flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                AI coaching · grounded in this report
              </p>
              <button
                type="button"
                onClick={handleCopy}
                className="btn btn-outline btn-sm"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Copy coaching
              </button>
            </div>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
              {aiResult}
            </p>
            {copied && (
              <p className="mt-2 text-[11px] text-muted" role="status">
                Copied to clipboard.
              </p>
            )}
          </div>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>
      </div>
    </section>
  );
}
