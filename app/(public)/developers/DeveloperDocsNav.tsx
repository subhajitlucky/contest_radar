"use client";

import { useEffect, useState } from "react";

const SECTIONS = [
  { id: "quickstart", label: "Quickstart" },
  { id: "endpoints", label: "Endpoints" },
  { id: "agent-data", label: "Agents & data" },
  { id: "api-keys", label: "API keys" },
  { id: "webhooks", label: "Webhooks" },
  { id: "openapi", label: "OpenAPI" },
];

export default function DeveloperDocsNav() {
  const [active, setActive] = useState("quickstart");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const elements = SECTIONS.map((section) => document.getElementById(section.id)).filter(
      (element): element is HTMLElement => Boolean(element),
    );

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];

        if (visible?.target.id) setActive(visible.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px", threshold: 0 },
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Developer documentation sections"
      className="sticky top-[7.3rem] z-30 border-b border-line bg-[var(--cr-header)] backdrop-blur-xl sm:top-16"
    >
      <div className="cr-container">
        <ul className="flex items-center gap-1 overflow-x-auto py-2">
          {SECTIONS.map((section) => {
            const isActive = active === section.id;
            return (
              <li key={section.id} className="shrink-0">
                <a
                  href={`#${section.id}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={() => setActive(section.id)}
                  className={`inline-flex h-9 items-center rounded-full px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isActive
                      ? "bg-[var(--ink)] text-[var(--bg)]"
                      : "text-muted hover:bg-panel-2 hover:text-[var(--ink)]"
                  }`}
                >
                  {section.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
