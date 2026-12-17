import type { PlatformKey } from "@/lib/contestService";

const NODES: Array<{
  key: PlatformKey;
  left: string;
  top: string;
  short: string;
}> = [
  { key: "codeforces", left: "50%", top: "4%", short: "Codeforces" },
  { key: "leetcode", left: "86%", top: "21%", short: "LeetCode" },
  { key: "codechef", left: "89%", top: "56%", short: "CodeChef" },
  { key: "atcoder", left: "75%", top: "84%", short: "AtCoder" },
  { key: "hackerrank", left: "11%", top: "42%", short: "HackerRank" },
];

const BLIPS: Array<{ key: PlatformKey; left: string; top: string; delay: string }> = [
  { key: "codeforces", left: "62%", top: "28%", delay: "0s" },
  { key: "leetcode", left: "72%", top: "47%", delay: "0.8s" },
  { key: "codechef", left: "35%", top: "60%", delay: "1.6s" },
  { key: "atcoder", left: "44%", top: "36%", delay: "2.4s" },
  { key: "hackerrank", left: "27%", top: "41%", delay: "3.1s" },
  { key: "codeforces", left: "58%", top: "72%", delay: "3.8s" },
];

export default function RadarVisual() {
  return (
    <div className="cr-radar" aria-hidden="true">
      <div className="cr-radar-ring cr-radar-ring--1" />
      <div className="cr-radar-ring cr-radar-ring--2" />
      <div className="cr-radar-ring cr-radar-ring--3" />
      <div className="cr-radar-ring cr-radar-ring--4" />

      <svg
        className="cr-radar-axis"
        viewBox="0 0 100 100"
        fill="none"
        preserveAspectRatio="none"
      >
        <line x1="50" y1="0" x2="50" y2="100" stroke="var(--line)" strokeWidth="0.15" />
        <line x1="0" y1="50" x2="100" y2="50" stroke="var(--line)" strokeWidth="0.15" />
        <line x1="18" y1="18" x2="82" y2="82" stroke="var(--line)" strokeWidth="0.1" strokeDasharray="0.8 1.6" />
        <line x1="82" y1="18" x2="18" y2="82" stroke="var(--line)" strokeWidth="0.1" strokeDasharray="0.8 1.6" />
        {Array.from({ length: 36 }).map((_, index) => {
          const angle = (index * 10 * Math.PI) / 180;
          const inner = index % 3 === 0 ? 47.6 : 48.6;
          const x1 = 50 + Math.cos(angle) * inner;
          const y1 = 50 + Math.sin(angle) * inner;
          const x2 = 50 + Math.cos(angle) * 50;
          const y2 = 50 + Math.sin(angle) * 50;
          return (
            <line
              key={index}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--line)"
              strokeWidth={index % 3 === 0 ? "0.28" : "0.14"}
            />
          );
        })}
      </svg>

      <div className="cr-radar-sweep" />
      <div className="cr-radar-core" />

      {BLIPS.map((blip, index) => (
        <span
          key={`${blip.key}-${index}`}
          className="cr-radar-blip"
          data-platform={blip.key}
          style={{
            left: blip.left,
            top: blip.top,
            animationDelay: blip.delay,
          }}
        />
      ))}

      {NODES.map((node) => (
        <span
          key={node.key}
          className="cr-radar-node"
          data-platform={node.key}
          style={{ left: node.left, top: node.top }}
        >
          {node.short}
        </span>
      ))}
    </div>
  );
}
