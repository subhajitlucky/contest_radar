"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUpRight, BellRing, CalendarDays, Mail, MessageSquare, Send } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import DiscordForm from "./DiscordForm";
import EmailAlertForm from "./EmailAlertForm";
import PushSubscribe from "./PushSubscribe";

type Channel = "telegram" | "discord" | "email" | "push" | "calendar";

export type AlertChannelAvailability = Record<Channel, boolean>;

const ALL_AVAILABLE: AlertChannelAvailability = {
  telegram: true,
  discord: true,
  email: true,
  push: true,
  calendar: true,
};

const CHANNELS: Array<{
  id: Channel;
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

const UNCONFIGURED_DETAILS: Record<Channel, string> = {
  telegram:
    "Telegram bot reminders aren't configured on this deployment yet. Chat commands and scheduled reminders won't work until the server operator sets up the bot.",
  discord: "Discord reminders are turned off on this deployment.",
  email:
    "Email delivery isn't configured on this deployment yet. The form stays available for reference, but subscribing will return a 503 error until email delivery is set up.",
  push: "Browser push isn't configured on this deployment yet. Enabling push will return a 503 error until server push keys are set up.",
  calendar: "Calendar feeds are turned off on this deployment.",
};

const COMMANDS = [
  { command: "/upcoming", description: "Next five contests" },
  { command: "/platforms", description: "Counts and next round per platform" },
  { command: "/subscribe", description: "Enable reminders" },
  { command: "/status", description: "Show your settings" },
  { command: "/unsubscribe", description: "Disable reminders" },
];

function StatusBadge({ ready, full = false }: { ready: boolean; full?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${
        ready
          ? "border-signal/40 bg-signal/10 text-ink"
          : "border-line bg-panel-2 text-muted"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ready ? "bg-signal" : "bg-muted/60"}`}
        aria-hidden="true"
      />
      {ready ? "Ready" : full ? "Not configured on this deployment" : "Not configured"}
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
          <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mono text-[10px] uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge ready={ready} full />
        {action}
      </div>
    </div>
  );
}

export default function AlertsConsole({
  botUsername,
  availability = ALL_AVAILABLE,
}: {
  botUsername?: string;
  availability?: AlertChannelAvailability;
}) {
  const [channel, setChannel] = useState<Channel>("telegram");
  const availableLabels = CHANNELS.filter((item) => availability[item.id]).map(
    (item) => item.label
  );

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
    const next = CHANNELS[nextIndex];
    setChannel(next.id);
    document.getElementById(`channel-tab-${next.id}`)?.focus();
  };

  const statusWarning = (id: Channel) => {
    if (availability[id]) return null;
    return (
      <div
        role="note"
        className="mt-4 rounded-lg border border-line bg-panel-2 px-4 py-3 text-xs leading-relaxed text-muted"
      >
        <p className="font-semibold text-ink">Not configured on this deployment</p>
        <p className="mt-1">{UNCONFIGURED_DETAILS[id]}</p>
        {availableLabels.length > 0 && (
          <p className="mt-1.5">
            Still available:{" "}
            <span className="font-medium text-ink">{availableLabels.join(", ")}</span>.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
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
                  ? "border-ink/25 bg-panel text-ink"
                  : "border-transparent text-muted hover:border-line hover:bg-panel"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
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

      <div className="panel min-h-[420px] p-5 sm:p-7">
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

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
              Query contests, subscribe to reminders, and manage everything from chat.
            </p>

            {statusWarning("telegram")}

            <div className="mt-5 divide-y divide-line border-y border-line">
              {COMMANDS.map((item) => (
                <div key={item.command} className="flex items-center justify-between gap-3 py-2.5">
                  <code className="mono text-[11px] font-medium text-ink">{item.command}</code>
                  <span className="text-right text-[11px] text-muted">{item.description}</span>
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
              <p className="mt-6 text-xs text-muted">
                Telegram invite is not published yet. See the channels marked Ready for what is
                available now.
              </p>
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
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
              Post contest reminders into a Discord channel. Paste the webhook URL and
              choose platforms and lead time.
            </p>
            {statusWarning("discord")}
            <DiscordForm />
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
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
              Pick platforms and lead time. Confirm once, then reminders arrive by email.
            </p>
            {statusWarning("email")}
            <EmailAlertForm />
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
            {statusWarning("push")}
            <div className="mt-4">
              <PushSubscribe />
            </div>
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
                <a href="/api/calendar.ics" className="btn btn-outline btn-sm">
                  All platforms
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              }
            />

            {statusWarning("calendar")}

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
              Add a live feed to Google Calendar, Apple Calendar, or Outlook. New rounds appear
              automatically after each source refresh.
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
          </section>
        )}
      </div>
    </div>
  );
}
