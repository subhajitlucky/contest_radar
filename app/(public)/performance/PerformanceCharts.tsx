"use client";

import { useState } from "react";
import {
  PERFORMANCE_PLATFORM_META,
  formatRatingDelta,
  type ActivityBucket,
  type PerformanceInsights,
} from "@/lib/performance";
import { DeltaValue, formatProfileDate } from "./shared";

const CHART_WIDTH = 640;
const LINE_HEIGHT = 240;
const BAR_HEIGHT = 200;
const PAD_LEFT = 38;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;

function svgStyleText(extra: React.CSSProperties = {}): React.CSSProperties {
  return {
    fill: "var(--muted)",
    fontFamily: "var(--font-plex-mono), ui-monospace, monospace",
    fontSize: 10,
    ...extra,
  };
}

export function RatingProgressChart({
  insights,
}: {
  insights: PerformanceInsights;
}) {
  const [showTable, setShowTable] = useState(false);
  const series = insights.timeline.series;
  const totalPoints = series.reduce((sum, item) => sum + item.points.length, 0);

  if (series.length === 0 || totalPoints === 0) {
    return (
      <section
        className="panel min-w-0 p-5 sm:p-6"
        aria-labelledby="rating-progress-heading"
      >
        <h2
          id="rating-progress-heading"
          className="text-base font-semibold tracking-tight"
        >
          Rating progress
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          No rating history yet. Sync a handle with rated contests to plot your
          rating curve.
        </p>
      </section>
    );
  }

  const innerWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerHeight = LINE_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const xFor = (value: number) => PAD_LEFT + (value / 100) * innerWidth;
  const yFor = (value: number) => PAD_TOP + ((100 - value) / 100) * innerHeight;

  const summary = `Normalized rating progress across ${series.length} ${
    series.length === 1 ? "platform" : "platforms"
  }. ${series
    .map((item) => {
      const last = item.points[item.points.length - 1];
      return `${PERFORMANCE_PLATFORM_META[item.platform].label} ${item.handle}: ${
        item.points.length
      } ${item.points.length === 1 ? "contest" : "contests"}, latest rating ${last.rating}.`;
    })
    .join(" ")}`;

  const fromLabel = insights.timeline.from
    ? formatProfileDate(insights.timeline.from)
    : "";
  const toLabel = insights.timeline.to
    ? formatProfileDate(insights.timeline.to)
    : "";

  return (
    <section
      className="panel min-w-0 p-5 sm:p-6"
      aria-labelledby="rating-progress-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="rating-progress-heading"
            className="text-base font-semibold tracking-tight"
          >
            Rating progress
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Normalized 0–100% across the shared contest timeline.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-expanded={showTable}
          aria-controls="rating-progress-table"
          onClick={() => setShowTable((value) => !value)}
        >
          {showTable ? "Hide rating data table" : "Show rating data table"}
        </button>
      </div>

      <div className="mt-4 min-w-0">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${LINE_HEIGHT}`}
          className="h-auto w-full"
          role="img"
          aria-label={summary}
        >
          <title>Normalized rating progress chart</title>
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  style={{ stroke: "var(--line)" }}
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : "2 4"}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3}
                  textAnchor="end"
                  style={svgStyleText()}
                >
                  {tick}%
                </text>
              </g>
            );
          })}
          <text
            x={PAD_LEFT}
            y={LINE_HEIGHT - 8}
            style={svgStyleText({ fontSize: 9 })}
          >
            {fromLabel}
          </text>
          <text
            x={CHART_WIDTH - PAD_RIGHT}
            y={LINE_HEIGHT - 8}
            textAnchor="end"
            style={svgStyleText({ fontSize: 9 })}
          >
            {toLabel}
          </text>

          {series.map((item) => {
            const meta = PERFORMANCE_PLATFORM_META[item.platform];
            const coords = item.points.map((point) => ({
              cx: xFor(point.x),
              cy: yFor(point.y),
              point,
            }));
            return (
              <g key={`${item.platform}-${item.handle}`}>
                {coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={item.color}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={coords
                      .map(({ cx, cy }) => `${cx.toFixed(1)},${cy.toFixed(1)}`)
                      .join(" ")}
                  />
                )}
                {coords.map(({ cx, cy, point }, index) => (
                  <circle
                    key={`${item.platform}-${point.timestamp}-${index}`}
                    cx={cx}
                    cy={cy}
                    r={coords.length === 1 ? 4.5 : 3}
                    fill={item.color}
                    stroke="var(--panel)"
                    strokeWidth={1.5}
                  >
                    <title>
                      {`${meta.label} ${item.handle} — ${point.contestName}: rating ${point.rating} (${
                        point.delta === 0
                          ? "start"
                          : formatRatingDelta(point.delta)
                      }), ${formatProfileDate(point.date)}`}
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>

        {totalPoints === 1 && (
          <p className="mt-2 text-[11px] text-muted">
            One rated contest so far — the line starts after your next contest.
          </p>
        )}

        <ul
          className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-3"
          aria-label="Chart legend"
        >
          {series.map((item) => {
            const meta = PERFORMANCE_PLATFORM_META[item.platform];
            const last = item.points[item.points.length - 1];
            return (
              <li
                key={`legend-${item.platform}-${item.handle}`}
                className="flex min-w-0 items-center gap-2 text-xs"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: item.color }}
                  aria-hidden="true"
                />
                <span className="font-medium">{meta.label}</span>
                <span className="mono truncate text-[10px] text-muted">
                  {item.handle}
                </span>
                <span className="mono tabular-nums text-[10px] text-foreground">
                  {last.rating}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {showTable && (
        <div
          id="rating-progress-table"
          className="mt-4 overflow-x-auto rounded-xl border border-line"
        >
          <table className="w-full min-w-[420px] text-left text-xs">
            <caption className="sr-only">
              Rating history data for selected platforms
            </caption>
            <thead className="border-b border-line">
              <tr className="text-[11px] text-muted">
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Platform
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Contest
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Date
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  Rating
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  Delta
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {series.flatMap((item) =>
                item.points.map((point, index) => (
                  <tr key={`${item.platform}-row-${point.timestamp}-${index}`}>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {PERFORMANCE_PLATFORM_META[item.platform].label}
                    </td>
                    <td className="px-3 py-2.5">{point.contestName}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                      {formatProfileDate(point.date)}
                    </td>
                    <td className="mono px-3 py-2.5 text-right tabular-nums">
                      {point.rating}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <DeltaValue delta={point.delta} />
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ContestActivityChart({
  insights,
}: {
  insights: PerformanceInsights;
}) {
  const [range, setRange] = useState<"12m" | "90d">("12m");
  const [showTable, setShowTable] = useState(false);
  const buckets: ActivityBucket[] =
    range === "12m" ? insights.activity.monthly12 : insights.activity.weekly90;
  const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const totalInRange = buckets.reduce((sum, bucket) => sum + bucket.count, 0);

  const innerWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerHeight = BAR_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const slot = innerWidth / Math.max(1, buckets.length);
  const barWidth = Math.min(28, slot * 0.58);
  const baseline = PAD_TOP + innerHeight;

  const rangeLabel = range === "12m" ? "last 12 months" : "last 90 days";
  const summary = `Contest activity: ${insights.activity.last90Days} ${
    insights.activity.last90Days === 1 ? "contest" : "contests"
  } in the last 90 days and ${insights.activity.last365Days} in the last 365 days. Showing ${rangeLabel} with ${totalInRange} ${
    totalInRange === 1 ? "contest" : "contests"
  }.`;

  return (
    <section
      className="panel min-w-0 p-5 sm:p-6"
      aria-labelledby="contest-activity-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="contest-activity-heading"
            className="text-base font-semibold tracking-tight"
          >
            Contest activity
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {insights.activity.last90Days} in the last 90 days ·{" "}
            {insights.activity.last365Days} in the last 365 days
          </p>
        </div>
        <div
          className="inline-flex shrink-0 items-center rounded-full border border-line p-0.5"
          role="group"
          aria-label="Activity chart range"
        >
          <button
            type="button"
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
              range === "12m"
                ? "bg-foreground text-background"
                : "text-muted hover:text-foreground"
            }`}
            aria-pressed={range === "12m"}
            onClick={() => setRange("12m")}
          >
            12 months
          </button>
          <button
            type="button"
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
              range === "90d"
                ? "bg-foreground text-background"
                : "text-muted hover:text-foreground"
            }`}
            aria-pressed={range === "90d"}
            onClick={() => setRange("90d")}
          >
            90 days
          </button>
        </div>
      </div>

      <div className="mt-4 min-w-0">
        {insights.activity.last365Days === 0 && (
          <p className="mb-2 text-[11px] text-muted">
            No dated contests in the last year yet.
          </p>
        )}
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${BAR_HEIGHT}`}
          className="h-auto w-full"
          role="img"
          aria-label={summary}
        >
          <title>Contest activity bar chart</title>
          <line
            x1={PAD_LEFT}
            x2={CHART_WIDTH - PAD_RIGHT}
            y1={baseline}
            y2={baseline}
            style={{ stroke: "var(--line)" }}
            strokeWidth={1}
          />
          {buckets.map((bucket, index) => {
            const height =
              bucket.count === 0
                ? 0
                : Math.max(4, (bucket.count / maxCount) * innerHeight);
            const x = PAD_LEFT + index * slot + (slot - barWidth) / 2;
            const y = baseline - height;
            const showLabel =
              range === "12m" || index % 3 === 0 || index === buckets.length - 1;
            const centerX = PAD_LEFT + index * slot + slot / 2;
            return (
              <g key={`${range}-${bucket.key}`}>
                {height > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={height}
                    rx={2}
                    style={{ fill: "var(--signal)" }}
                  >
                    <title>
                      {`${bucket.label}: ${bucket.count} ${
                        bucket.count === 1 ? "contest" : "contests"
                      }`}
                    </title>
                  </rect>
                )}
                {bucket.count > 0 && (
                  <text
                    x={centerX}
                    y={Math.max(PAD_TOP + 8, y - 4)}
                    textAnchor="middle"
                    style={svgStyleText({ fontSize: 9 })}
                  >
                    {bucket.count}
                  </text>
                )}
                {showLabel && (
                  <text
                    x={centerX}
                    y={BAR_HEIGHT - 8}
                    textAnchor="middle"
                    style={svgStyleText({ fontSize: 9 })}
                  >
                    {bucket.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="text-[11px] text-muted">
          {totalInRange} {totalInRange === 1 ? "contest" : "contests"} shown
        </p>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-expanded={showTable}
          aria-controls="contest-activity-table"
          onClick={() => setShowTable((value) => !value)}
        >
          {showTable ? "Hide activity data table" : "Show activity data table"}
        </button>
      </div>

      {showTable && (
        <div
          id="contest-activity-table"
          className="mt-3 overflow-x-auto rounded-xl border border-line"
        >
          <table className="w-full min-w-[240px] text-left text-xs">
            <caption className="sr-only">
              Contest counts for the selected activity range
            </caption>
            <thead className="border-b border-line">
              <tr className="text-[11px] text-muted">
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Period
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  Contests
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {buckets.map((bucket) => (
                <tr key={`row-${range}-${bucket.key}`}>
                  <td className="px-3 py-2.5">{bucket.label}</td>
                  <td className="mono px-3 py-2.5 text-right tabular-nums">
                    {bucket.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
