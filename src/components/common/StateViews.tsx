"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CloudOff, Inbox, Info } from "lucide-react";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
    >
      <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>You appear to be offline. Cached views remain readable; changes wait until you reconnect.</span>
    </div>
  );
}

export function LoadingSkeleton({ label = "Loading data…" }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3 rounded-2xl border border-black/[0.08] bg-white p-6">
      <div className="h-4 w-40 animate-pulse rounded bg-black/10" />
      <div className="h-8 w-56 animate-pulse rounded bg-black/10" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
        <div className="h-20 animate-pulse rounded-xl bg-black/[0.06]" />
        <div className="h-20 animate-pulse rounded-xl bg-black/[0.06]" />
        <div className="h-20 animate-pulse rounded-xl bg-black/[0.06]" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/20 bg-[#f9faf7] px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#ededd2] text-[#292f21]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-[#1e1e1c]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#585c58]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
    >
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[36px] rounded-full border border-red-300 bg-white px-3.5 text-xs font-semibold text-red-800 hover:bg-red-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function AssumptionsFooter({
  assumptions,
  asOfLabel,
}: {
  assumptions: string[];
  asOfLabel?: string;
}) {
  if (assumptions.length === 0) return null;
  return (
    <aside className="rounded-2xl border border-black/[0.08] bg-[#f8faf6] p-4 text-[11px] text-[#4e534d]">
      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#292f21]">
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          Assumptions &amp; Calculation Basis
        </span>
        {asOfLabel && <span className="font-mono text-[10.5px] font-normal text-[#686c68]">{asOfLabel}</span>}
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-4">
        {assumptions.map((a, idx) => (
          <li key={idx}>{a}</li>
        ))}
      </ul>
    </aside>
  );
}
