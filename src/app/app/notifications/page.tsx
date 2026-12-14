"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

interface NotificationRow {
  id: string;
  event_type: string;
  channel: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/portal-extras", { cache: "no-store" });
      const json = await res.json();
      if (json.success) {
        setItems(json.data.notifications);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(notificationId: string) {
    await fetch("/api/v1/portal-extras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_NOTIFICATION_READ", notificationId }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 sm:p-7 shadow-[var(--ss-shadow-card)]">
        <div className="text-[11px] uppercase tracking-[0.2em] text-[#686c68]">
          M-21 · Transactional Outbox &amp; In-App Feed
        </div>
        <h1 className="mt-1.5 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]">
          Notifications &amp; Ledger Alerts
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#585c58]">
          Every alert reflects verified system events: deposit confirmations, unlock cooldown completions,
          dual-approval decisions, and receivable receipts.
        </p>
      </section>

      <section className="rounded-[24px] bg-white border border-[rgba(30,30,28,0.09)] p-6 shadow-[var(--ss-shadow-card)] space-y-3">
        {loading ? (
          <p className="text-sm text-[#585c58]">Loading notifications...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[#585c58]">No notifications recorded yet.</p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`flex flex-wrap items-start justify-between gap-4 rounded-2xl border p-4 ${
                item.is_read
                  ? "border-[rgba(30,30,28,0.08)] bg-[#f7f7f5]"
                  : "border-[#485735]/30 bg-[#f4fdf6]"
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell className="h-4 w-4 text-[#485735] mt-1 shrink-0" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[#1e1e1c]">{item.title}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] border border-[rgba(30,30,28,0.1)] text-[#686c68]">
                      {item.event_type}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#585c58]">{item.body}</p>
                  <div className="mt-1 text-[11px] text-[#686c68]">
                    {new Date(item.created_at).toLocaleString("en-IN")} · Channel: {item.channel}
                  </div>
                </div>
              </div>
              {!item.is_read && (
                <button
                  type="button"
                  onClick={() => void markRead(item.id)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-[rgba(30,30,28,0.16)] px-3 py-1 text-xs font-medium text-[#292f21] hover:bg-[#ededd2]"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
