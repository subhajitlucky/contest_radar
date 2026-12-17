"use client";

import { Fragment, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  BellRing,
  CalendarDays,
  Clock,
  Mail,
  MessageSquare,
  Send,
} from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import DiscordForm from "./DiscordForm";
import EmailAlertForm from "./EmailAlertForm";
import PushSubscribe from "./PushSubscribe";

export type AlertChannel = "telegram" | "discord" | "email" | "push" | "calendar";

export type AlertChannelAvailability = Record<AlertChannel, boolean>;

const ALL_AVAILABLE: AlertChannelAvailability = {
  telegram: true,
  discord: true,
  email: true,
  push: true,
  calendar: true,
};

const CHANNELS: Array<{
  id: AlertChannel;
  label: string;
  description: string;
  icon: typeof Send;
}> = [
  {
    id: "telegram",
    label: "Telegram",
    description: "Chat commands and reminders",
    icon: Send,
  },
  {
    id: "discord",
    label: "Discord",
    description: "Server webhook reminders",
    icon: MessageSquare,
  },
  {
    id: "email",
    label: "Email",
    description: "Double opt-in reminders",
    icon: Mail,
  },
  {
    id: "push",
    label: "Push",
    description: "Native browser notifications",
    icon: BellRing,
  },
  {
    id: "calendar",
    label: "Calendar",
    description: "Subscribe once, stay current",
    icon: CalendarDays,
  },
];

const UNAVAILABLE_COPY: Record<AlertChannel, { title: string; detail: string }> = {
  telegram: {
    title: "Telegram reminders are coming soon",
    detail: "Chat commands and scheduled Telegram reminders aren't switched on for this site yet.",
  },
  discord: {
    title: "Discord reminders are coming soon",
    detail: "Server webhook reminders aren't switched on for this site yet.",
  },
  email: {
    title: "Email alerts are coming soon",
    detail: "Double opt-in email reminders aren't switched on for this site yet.",
  },
  push: {
    title: "Browser push is coming soon",
    detail: "Native browser notifications aren't switched on for this site yet.",
  },
  calendar: {
    title: "Calendar feeds are coming soon",
    detail: "Live calendar subscriptions aren't switched on for this site yet.",
  },
};

const COMMANDS = [
  { command: "/upcoming", description: "Next five contests" },
  { command: "/platforms", description: "Counts and next round per platform" },
  { command: "/subscribe", description: "Enable reminders" },
  { command: "/status", description: "Show your settings" },
  { command: "/lead <minutes>", description: "Set reminder lead time" },
  { command: "/snooze 1h|1d|1w|off", description: "Pause or resume reminders" },
  { command: "/digest on|off", description: "Weekly email digest preference" },
  { command: "/unsubscribe", description: "Disable reminders" },
];

function StatusBadge({ ready }: { ready: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${
        ready
          ? "border-signal/40 bg-signal/10 text-ink"
          : "border-line bg-panel-2 text-muted"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ready ? "bg-signal" : "bg-muted/50"}`}
        aria-hidden="true"
      />
      {ready ? "Ready" : "Soon"}
    </span>
  );
}

function PanelHeading({
  icon: Icon,
  title,
  eyebrow,
  ready,
  action,
}: {
  icon: typeof Send;
  title: string;
  eyebrow: string;
  ready: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-md border border-line">
          <Icon
            className={`h-4 w-4 ${ready ? "text-signal" : "text-muted"}`}
            aria-hidden="true"
          />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mono text-[10px] uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge ready={ready} />
        {action}
      </div>
    </div>
  );
}

function UnavailableNotice({
  channel,
  availableChannels,
  onSelect,
}: {
  channel: AlertChannel;
  availableChannels: Array<{ id: AlertChannel; label: string }>;
  onSelect: (id: AlertChannel) => void;
}) {
  const copy = UNAVAILABLE_COPY[channel];
  const item = CHANNELS.find((entry) => entry.id === channel);
  const Icon = item?.icon ?? Clock;
  const calendarAvailable = availableChannels.some((entry) => entry.id === "calendar");

  return (
    <div
      role="note"
      className="mt-5 rounded-xl border border-dashed border-line bg-panel-2/60 p-5 sm:p-6"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-panel">
        <Icon className="h-4 w-4 text-muted" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-4 flex items-center gap-1.5">
        <Clock className="h-3 w-3" aria-hidden="true" />
        Coming soon
      </p>
      <h3 className="mt-1.5 text-base font-semibold tracking-tight text-ink">{copy.title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{copy.detail}</p>

      {availableChannels.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-sm leading-relaxed text-muted">
            Still available:{" "}
            {availableChannels.map((option, index) => (
              <Fragment key={option.id}>
                {index > 0 && ", "}
                <button
                  type="button"
                  onClick={() => onSelect(option.id)}
                  className="font-medium text-ink underline decoration-line underline-offset-4 transition-colors hover:text-signal"
                >
                  {option.label}
                </button>
              </Fragment>
            ))}
            .
          </p>
          {calendarAvailable && channel !== "calendar" && (
            <a
              href="/api/calendar.ics"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-signal hover:underline"
            >
              Open the live calendar feed
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export default function AlertsConsole({
  botUsername,
  availability = ALL_AVAILABLE,
  initialChannel,
}: {
  botUsername?: string;
  availability?: AlertChannelAvailability;
  initialChannel?: AlertChannel;
}) {
  const [channel, setChannel] = useState<AlertChannel>(() => {
    if (initialChannel) return initialChannel;
    return CHANNELS.find((item) => availability[item.id])?.id ?? "calendar";
  });

  const availableChannels = CHANNELS.filter((item) => availability[item.id]);
  const hasUnavailable = CHANNELS.some((item) => !availability[item.id]);

  const selectChannel = (next: AlertChannel, focusTab = false) => {
    setChannel(next);
    if (focusTab) {
      document.getElementById(`channel-tab-${next}`)?.focus();
    }
  };

  const selectRelativeTab = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % CHANNELS.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + CHANNELS.length) % CHANNELS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = CHANNELS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    selectChannel(CHANNELS[nextIndex].id, true);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
      <div>
        <div
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:block lg:space-y-1.5"
          role="tablist"
          aria-label="Alert channels"
        >
          {CHANNELS.map((item, index) => {
            const Icon = item.icon;
            const active = channel === item.id;
            const ready = availability[item.id];
            return (
              <button
                key={item.id}
                id={`channel-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`channel-${item.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setChannel(item.id)}
                onKeyDown={(event) => selectRelativeTab(event, index)}
                className={`flex flex-col items-start gap-2 rounded-lg border px-3 py-3 text-left transition-colors lg:flex-row lg:items-center ${
                  active
                    ? ready
                      ? "border-ink/25 bg-panel text-ink"
                      : "border-line bg-panel-2/70 text-ink"
                    : ready
                      ? "border-transparent text-muted hover:border-line hover:bg-panel hover:text-ink"
                      : "border-transparent text-muted hover:border-line hover:bg-panel/60 hover:text-ink"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    ready
                      ? active
                        ? "text-signal"
                        : "text-muted"
                      : "text-muted/60"
                  }`}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="block text-[13px] font-medium leading-tight">
                      {item.label}
                    </span>
                    <StatusBadge ready={ready} />
                  </span>
                  <span className="mt-1 hidden text-[11px] leading-tight text-muted lg:block">
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {hasUnavailable && (
          <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted">
            Soon channels are rolling out. Ready channels work today.
          </p>
        )}
      </div>

      <div className="panel min-h-[420px] p-5 sm:p-7">
        <p className="mb-5 rounded-md border border-line bg-panel-2/50 px-3 py-2 text-[11px] leading-relaxed text-muted">
          Mix and match destinations: enable email, Telegram, Discord, and browser push
          together. Each destination keeps its own platforms, lead times, extra reminders, and
          digest preferences; saving the same email or webhook updates that destination instead
          of duplicating it.
        </p>

        {channel === "telegram" && (
          <section
            id="channel-telegram"
            role="tabpanel"
            aria-labelledby="channel-tab-telegram"
            tabIndex={0}
          >
            <PanelHeading
              icon={Send}
              title="Telegram bot"
              eyebrow="On-demand and scheduled"
              ready={availability.telegram}
            />

            {!availability.telegram ? (
              <UnavailableNotice
                channel="telegram"
                availableChannels={availableChannels}
                onSelect={(next) => selectChannel(next, true)}
              />
            ) : (
              <>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                  Query contests, subscribe to reminders, snooze alerts, and manage everything
                  from chat.
                </p>

                <div className="mt-5 divide-y divide-line border-y border-line">
                  {COMMANDS.map((item) => (
                    <div
                      key={item.command}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <code className="mono text-[11px] font-medium text-ink">
                        {item.command}
                      </code>
                      <span className="text-right text-[11px] text-muted">
                        {item.description}
                      </span>
                    </div>
                  ))}
                </div>

                {botUsername ? (
                  <a
                    href={`https://t.me/${botUsername}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-signal mt-6"
                  >
                    Open @{botUsername}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <p className="mt-6 text-xs leading-relaxed text-muted">
                    Telegram invite is not published yet. Ready channels work right away.
                  </p>
                )}
              </>
            )}
          </section>
        )}

        {channel === "discord" && (
          <section
            id="channel-discord"
            role="tabpanel"
            aria-labelledby="channel-tab-discord"
            tabIndex={0}
          >
            <PanelHeading
              icon={MessageSquare}
              title="Discord reminders"
              eyebrow="Server webhook"
              ready={availability.discord}
            />
            {!availability.discord ? (
              <UnavailableNotice
                channel="discord"
                availableChannels={availableChannels}
                onSelect={(next) => selectChannel(next, true)}
              />
            ) : (
              <>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                  Post contest reminders into a Discord channel. Paste the webhook URL and
                  choose platforms and lead time.
                </p>
                <DiscordForm />
              </>
            )}
          </section>
        )}

        {channel === "email" && (
          <section
            id="channel-email"
            role="tabpanel"
            aria-labelledby="channel-tab-email"
            tabIndex={0}
          >
            <PanelHeading
              icon={Mail}
              title="Email alerts"
              eyebrow="Double opt-in"
              ready={availability.email}
            />
            {!availability.email ? (
              <UnavailableNotice
                channel="email"
                availableChannels={availableChannels}
                onSelect={(next) => selectChannel(next, true)}
              />
            ) : (
              <>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                  Pick platforms and lead time, then optionally add per-platform overrides,
                  extra reminders, or a weekly digest. Confirm once, then reminders arrive by
                  email.
                </p>
                <EmailAlertForm />
              </>
            )}
          </section>
        )}

        {channel === "push" && (
          <section
            id="channel-push"
            role="tabpanel"
            aria-labelledby="channel-tab-push"
            tabIndex={0}
          >
            <PanelHeading
              icon={BellRing}
              title="Browser push"
              eyebrow="Native notifications"
              ready={availability.push}
            />
            {!availability.push ? (
              <UnavailableNotice
                channel="push"
                availableChannels={availableChannels}
                onSelect={(next) => selectChannel(next, true)}
              />
            ) : (
              <div className="mt-4">
                <PushSubscribe />
              </div>
            )}
          </section>
        )}

        {channel === "calendar" && (
          <section
            id="channel-calendar"
            role="tabpanel"
            aria-labelledby="channel-tab-calendar"
            tabIndex={0}
          >
            <PanelHeading
              icon={CalendarDays}
              title="Calendar feeds"
              eyebrow="Subscribe once"
              ready={availability.calendar}
              action={
                availability.calendar ? (
                  <a href="/api/calendar.ics" className="btn btn-outline btn-sm">
                    All platforms
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : undefined
              }
            />

            {!availability.calendar ? (
              <UnavailableNotice
                channel="calendar"
                availableChannels={availableChannels}
                onSelect={(next) => selectChannel(next, true)}
              />
            ) : (
              <>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                  Add a live feed to Google Calendar, Apple Calendar, or Outlook. New rounds
                  appear automatically after each source refresh.
                </p>

                <div className="mt-5 divide-y divide-line border-y border-line">
                  {(Object.keys(PLATFORM_META) as PlatformKey[]).map((key) => (
                    <a
                      key={key}
                      href={`/api/calendar.ics?platform=${key}`}
                      data-platform={key}
                      className="flex items-center justify-between gap-3 py-3 text-[13px] transition-colors hover:text-signal"
                    >
                      <span className="flex items-center gap-2">
                        <span className="platform-dot" aria-hidden="true" />
                        {PLATFORM_META[key].name}
                      </span>
                      <span className="mono text-[10px] uppercase tracking-wider text-muted">
                        .ics feed
                      </span>
                    </a>
                  ))}
                </div>

                <div className="mt-5 rounded-md border border-line bg-panel-2 p-3">
                  <p className="eyebrow">Embed this calendar</p>
                  <code className="mt-2 block break-all font-mono text-[10px] leading-relaxed text-muted">
                    {`<iframe src="https://contestradar.vercel.app/embed/calendar?platform=codeforces" width="380" height="520" title="ContestRadar calendar"></iframe>`}
                  </code>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
