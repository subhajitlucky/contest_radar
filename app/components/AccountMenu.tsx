"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { LayoutDashboard, ListChecks, LogOut, UserRound } from "lucide-react";

export default function AccountMenu({ email }: { email?: string | null }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Account menu"
        className="flex h-9 w-9 items-center justify-center rounded-md border border-line text-muted transition-colors hover:border-ink/25 hover:text-ink"
      >
        <UserRound className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-line bg-[var(--bg)] p-2 shadow-2xl"
        >
          <div className="border-b border-line px-3 pb-2.5 pt-1.5">
            <p className="eyebrow">Signed in</p>
            <p className="mt-1 truncate text-xs text-muted" title={email ?? undefined}>
              {email ?? "Account"}
            </p>
          </div>
          <div className="py-1.5">
            <Link
              prefetch={false}
              href="/dashboard"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-panel-2 hover:text-ink"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </Link>
            <Link
              prefetch={false}
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-panel-2 hover:text-ink"
            >
              <UserRound className="h-4 w-4" aria-hidden="true" />
              Profile
            </Link>
            <Link
              prefetch={false}
              href="/upsolve"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-panel-2 hover:text-ink"
            >
              <ListChecks className="h-4 w-4" aria-hidden="true" />
              Upsolve queue
            </Link>
          </div>
          <form action="/api/auth/logout" method="post" className="border-t border-line pt-1.5">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-muted transition-colors hover:bg-panel-2 hover:text-ink"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
