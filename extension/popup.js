const API = "https://contestradar.vercel.app/api/contests";
const SITE = "https://contestradar.vercel.app";
const MAX_CONTESTS = 5;

const PLATFORMS = {
  codeforces: { name: "Codeforces" },
  leetcode: { name: "LeetCode" },
  codechef: { name: "CodeChef" },
  atcoder: { name: "AtCoder" },
  hackerrank: { name: "HackerRank" },
};
const PLATFORM_KEYS = Object.keys(PLATFORMS);
const FILTERS = ["all", ...PLATFORM_KEYS];
const STORAGE_KEYS = {
  filter: "platformFilter",
  timezone: "timezone",
  lastRefresh: "lastRefresh",
};

const list = document.getElementById("list");
const refresh = document.getElementById("refresh");
const updated = document.getElementById("updated");
const filters = document.getElementById("filters");
const timezoneSelect = document.getElementById("timezone");

let contests = [];
let filter = "all";
let timezone = "ist";
let loading = false;
let error = false;
let hasLoaded = false;
let lastUpdated = null;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function storageGet(keys) {
  return new Promise((resolve) => {
    try {
      if (
        typeof chrome === "undefined" ||
        !chrome.storage ||
        !chrome.storage.local
      ) {
        resolve({});
        return;
      }
      chrome.storage.local.get(keys, (result) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve({});
          return;
        }
        resolve(result || {});
      });
    } catch {
      resolve({});
    }
  });
}

function storageSet(values) {
  try {
    if (
      typeof chrome === "undefined" ||
      !chrome.storage ||
      !chrome.storage.local
    ) {
      return;
    }
    chrome.storage.local.set(values);
  } catch {
    // Persisting preferences is best-effort.
  }
}

function localTimeZoneName() {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZoneName: "short",
    }).formatToParts(new Date());
    const match = parts.find((part) => part.type === "timeZoneName");
    if (match && match.value) return match.value;
  } catch {
    // Fall through to a generic label.
  }
  return "Local";
}

function zoneLabel(mode) {
  return mode === "ist" ? "IST" : localTimeZoneName();
}

function formatTime(iso, mode) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Time TBA";
  const options = {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  };
  if (mode === "ist") options.timeZone = "Asia/Kolkata";
  try {
    return `${date.toLocaleString("en-US", options)} ${zoneLabel(mode)}`;
  } catch {
    return `${date.toLocaleString()} Local`;
  }
}

function formatRemaining(startIso, endIso, now = Date.now()) {
  const start = new Date(startIso).getTime();
  if (!Number.isFinite(start)) return "TBA";
  const diff = start - now;
  if (diff <= 0) {
    const end = new Date(endIso).getTime();
    if (Number.isFinite(end) && end > now) return "Live now";
    return "Started";
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value) => String(value).padStart(2, "0");

  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  if (hours > 0) {
    return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  if (minutes > 0) {
    return `${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${seconds}s`;
}

function formatDuration(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return "Duration TBA";
  const total = Math.round(value);
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  if (hours > 0 && remainder > 0) return `${hours}h ${remainder}m`;
  if (hours > 0) return `${hours}h`;
  return `${remainder}m`;
}

function platformKeyFor(contest) {
  const key = contest && typeof contest.platformKey === "string"
    ? contest.platformKey
    : "";
  return Object.prototype.hasOwnProperty.call(PLATFORMS, key) ? key : "other";
}

function platformNameFor(contest, key) {
  if (key !== "other") return PLATFORMS[key].name;
  const fallback = contest && contest.platform != null
    ? String(contest.platform)
    : "Contest";
  return fallback || "Contest";
}

function contestUrl(contest) {
  const platform = encodeURIComponent(String(contest.platformKey || ""));
  const id = encodeURIComponent(String(contest.id != null ? contest.id : ""));
  return `${SITE}/contests/${platform}/${id}`;
}

function sortedContests() {
  return [...contests].sort((first, second) => {
    const firstTime = new Date(first && first.startTime).getTime();
    const secondTime = new Date(second && second.startTime).getTime();
    const safeFirst = Number.isFinite(firstTime)
      ? firstTime
      : Number.POSITIVE_INFINITY;
    const safeSecond = Number.isFinite(secondTime)
      ? secondTime
      : Number.POSITIVE_INFINITY;
    return safeFirst - safeSecond;
  });
}

function visibleContests() {
  const sorted = sortedContests();
  const filtered =
    filter === "all"
      ? sorted
      : sorted.filter(
          (contest) => contest && String(contest.platformKey) === filter
        );
  return filtered.slice(0, MAX_CONTESTS);
}

function renderContest(contest) {
  const key = platformKeyFor(contest);
  const name = contest.name != null ? String(contest.name) : "Untitled contest";
  const start = typeof contest.startTime === "string" ? contest.startTime : "";
  const end = typeof contest.endTime === "string" ? contest.endTime : "";
  const duration = formatDuration(contest.duration);
  const href = contestUrl(contest);
  const now = Date.now();

  return `
    <a class="contest" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" data-platform="${escapeHtml(key)}">
      <span class="contest-top">
        <span class="platform">
          <span class="dot" aria-hidden="true"></span>
          ${escapeHtml(platformNameFor(contest, key))}
        </span>
        <span class="countdown" data-start="${escapeHtml(start)}" data-end="${escapeHtml(end)}" aria-live="off">${escapeHtml(formatRemaining(start, end, now))}</span>
      </span>
      <span class="name">${escapeHtml(name)}</span>
      <span class="meta">
        <span>${escapeHtml(formatTime(start, timezone))}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(duration)}</span>
      </span>
    </a>
  `;
}

function loadingMarkup() {
  return `
    <div class="state" role="status">
      <span class="loading-label">
        <span class="spinner" aria-hidden="true"></span>
        Loading upcoming contests…
      </span>
    </div>
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line long"></div>
    </div>
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line long"></div>
    </div>
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line long"></div>
    </div>
  `;
}

function errorMarkup() {
  return `
    <div class="state state-error" role="alert">
      <p class="state-title">Could not reach ContestRadar.</p>
      <p class="state-copy">Check your connection and try again in a moment.</p>
      <button type="button" class="state-action" data-action="retry">Try again</button>
    </div>
  `;
}

function formatClock(date) {
  try {
    return date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  } catch {
    return date.toLocaleTimeString();
  }
}

function updateHeader() {
  refresh.disabled = loading;
  refresh.classList.toggle("is-loading", loading);
  refresh.setAttribute(
    "aria-label",
    loading ? "Refreshing contests" : "Refresh contests"
  );
  refresh.setAttribute("aria-busy", loading ? "true" : "false");
  if (list) list.setAttribute("aria-busy", loading ? "true" : "false");

  let label = "Not updated yet";
  if (loading) {
    label = "Refreshing…";
  } else if (lastUpdated) {
    label = `Updated ${formatClock(lastUpdated)}${error ? " · refresh failed" : ""}`;
  } else if (error) {
    label = "Update failed";
  }
  if (updated) updated.textContent = label;
  refresh.title = loading ? "Refreshing contests" : "Refresh contests";
}

function render() {
  if (!list) return;
  updateHeader();
  if (!hasLoaded && !loading && !error) return;

  if (loading && !hasLoaded) {
    list.innerHTML = loadingMarkup();
    return;
  }

  if (error && !hasLoaded) {
    list.innerHTML = errorMarkup();
    return;
  }

  const rows = visibleContests();
  let html = "";

  if (error) {
    html += `
      <div class="state state-inline" role="alert">
        <span>Could not refresh contests. Showing the last schedule.</span>
        <button type="button" class="state-action state-action-small" data-action="retry">Retry</button>
      </div>
    `;
  }

  if (rows.length === 0) {
    if (filter === "all") {
      html += `
        <div class="state" role="status">
          <p class="state-title">No upcoming contests found.</p>
          <p class="state-copy">Check back soon or refresh the radar.</p>
          <button type="button" class="state-action" data-action="retry">Refresh</button>
        </div>
      `;
    } else {
      const filterLabel = PLATFORMS[filter] ? PLATFORMS[filter].name : "selected platform";
      html += `
        <div class="state" role="status">
          <p class="state-title">No upcoming ${escapeHtml(filterLabel)} contests.</p>
          <p class="state-copy">Try another platform or view all upcoming contests.</p>
          <button type="button" class="state-action" data-action="clear-filter">Show all platforms</button>
        </div>
      `;
    }
  } else {
    html += rows.map(renderContest).join("");
  }

  list.innerHTML = html;
  tickCountdowns();
}

async function load() {
  if (loading) return;
  loading = true;
  error = false;
  render();

  try {
    const response = await fetch(API, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Contest request failed with status ${response.status}`);
    }
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.data)) {
      throw new Error("Unexpected contest response");
    }

    contests = payload.data.filter(
      (contest) => contest && typeof contest === "object"
    );
    hasLoaded = true;
    lastUpdated = new Date();
    error = false;
    storageSet({ [STORAGE_KEYS.lastRefresh]: lastUpdated.getTime() });
  } catch {
    error = true;
    if (!hasLoaded) contests = [];
  } finally {
    loading = false;
    render();
  }
}

function tickCountdowns() {
  if (!list) return;
  const now = Date.now();
  const nodes = list.querySelectorAll(".countdown[data-start]");
  nodes.forEach((node) => {
    const start = node.getAttribute("data-start") || "";
    const end = node.getAttribute("data-end") || "";
    const next = formatRemaining(start, end, now);
    if (node.textContent !== next) node.textContent = next;
  });
}

function updateFilterButtons() {
  if (!filters) return;
  const buttons = filters.querySelectorAll("[data-filter]");
  buttons.forEach((button) => {
    const active = button.getAttribute("data-filter") === filter;
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.classList.toggle("is-active", active);
  });
}

function applyFilter(nextFilter) {
  filter = FILTERS.includes(nextFilter) ? nextFilter : "all";
  updateFilterButtons();
  storageSet({ [STORAGE_KEYS.filter]: filter });
  render();
}

function applyTimezone(nextTimezone, persist) {
  timezone =
    String(nextTimezone || "").toLowerCase() === "local" ? "local" : "ist";
  if (timezoneSelect) timezoneSelect.value = timezone;
  if (persist) storageSet({ [STORAGE_KEYS.timezone]: timezone });
  render();
}

function handleListClick(event) {
  const target =
    event.target && event.target.closest
      ? event.target.closest("[data-action]")
      : null;
  if (!target) return;
  const action = target.getAttribute("data-action");
  if (action === "retry") {
    void load();
  } else if (action === "clear-filter") {
    applyFilter("all");
  }
}

if (refresh) {
  refresh.addEventListener("click", () => {
    void load();
  });
}

if (list) {
  list.addEventListener("click", handleListClick);
}

if (filters) {
  filters.addEventListener("click", (event) => {
    const target =
      event.target && event.target.closest
        ? event.target.closest("[data-filter]")
        : null;
    if (!target) return;
    applyFilter(target.getAttribute("data-filter") || "all");
  });
}

if (timezoneSelect) {
  timezoneSelect.addEventListener("change", () => {
    applyTimezone(timezoneSelect.value, true);
  });
}

setInterval(tickCountdowns, 1000);

async function init() {
  const stored = await storageGet([
    STORAGE_KEYS.filter,
    STORAGE_KEYS.timezone,
    STORAGE_KEYS.lastRefresh,
  ]);

  if (FILTERS.includes(stored[STORAGE_KEYS.filter])) {
    filter = stored[STORAGE_KEYS.filter];
  }

  if (typeof stored[STORAGE_KEYS.timezone] === "string") {
    timezone =
      stored[STORAGE_KEYS.timezone].toLowerCase() === "local" ? "local" : "ist";
  }

  if (
    typeof stored[STORAGE_KEYS.lastRefresh] === "number" &&
    Number.isFinite(stored[STORAGE_KEYS.lastRefresh])
  ) {
    lastUpdated = new Date(stored[STORAGE_KEYS.lastRefresh]);
  }

  if (timezoneSelect) timezoneSelect.value = timezone;
  updateFilterButtons();
  updateHeader();
  await load();
}

void init();
