import { formatRatingDelta } from "@/lib/performance";

export function formatRatingValue(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1);
}

export function formatProfileDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function deltaToneClass(delta: number): string {
  const rounded = Math.round(delta);
  if (rounded > 0) return "text-signal";
  if (rounded < 0) return "text-hot";
  return "text-muted";
}

export function deltaSrLabel(delta: number): string {
  const rounded = Math.round(delta);
  if (rounded > 0) return `gained ${rounded} points`;
  if (rounded < 0) return `lost ${Math.abs(rounded)} points`;
  return "no rating change";
}

export function DeltaValue({
  delta,
  className = "",
}: {
  delta: number;
  className?: string;
}) {
  return (
    <span className={`mono font-semibold ${deltaToneClass(delta)} ${className}`}>
      {formatRatingDelta(delta)}
      <span className="sr-only"> ({deltaSrLabel(delta)})</span>
    </span>
  );
}
