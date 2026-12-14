"use client";

import React, { useState } from "react";
import { Check, Copy, Mail, Phone, ShieldCheck } from "lucide-react";

export interface ContactCardInfo {
  brandName: string;
  phoneDisplay: string;
  phoneDial: string;
  email: string;
  liveTransferNote: string;
}

export function ChatContactCard({ info }: { info: ContactCardInfo }) {
  const [copiedField, setCopiedField] = useState<"phone" | "email" | "all" | null>(null);

  async function copyText(text: string, field: "phone" | "email" | "all") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failure silently
    }
  }

  return (
    <div className="mt-2.5 rounded-2xl border border-[var(--chat-border)] bg-[var(--chat-bg)] p-3.5 text-xs shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.07] pb-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--chat-forest)]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          SURE SAVINGS CUSTOMER SUPPORT
        </span>
        <button
          type="button"
          onClick={() =>
            void copyText(
              `SURE SAVINGS Customer Support\nPhone: ${info.phoneDisplay}\nEmail: ${info.email}`,
              "all",
            )
          }
          className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[10px] font-medium text-[var(--chat-text)] hover:bg-[#ededd2]"
        >
          {copiedField === "all" ? <Check className="h-3 w-3 text-[#485735]" /> : <Copy className="h-3 w-3" />}
          <span>{copiedField === "all" ? "Copied" : "Copy Details"}</span>
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-[#525652]">
        {info.liveTransferNote}
      </p>

      <div className="mt-2.5 space-y-1.5 rounded-xl border border-black/[0.06] bg-white p-2.5 font-mono text-[11px] text-[var(--chat-text)]">
        <div className="flex items-center justify-between gap-2">
          <span>Phone: {info.phoneDisplay}</span>
          <button
            type="button"
            onClick={() => void copyText(info.phoneDisplay, "phone")}
            className="text-[10px] font-sans font-semibold text-[var(--chat-forest)] underline underline-offset-2"
          >
            {copiedField === "phone" ? "Copied" : "Copy Phone Number"}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate">Email: {info.email}</span>
          <button
            type="button"
            onClick={() => void copyText(info.email, "email")}
            className="shrink-0 text-[10px] font-sans font-semibold text-[var(--chat-forest)] underline underline-offset-2"
          >
            {copiedField === "email" ? "Copied" : "Copy Email Address"}
          </button>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <a
          href={`tel:${info.phoneDial}`}
          className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full bg-[var(--chat-deep-olive)] px-3 text-[11px] font-semibold text-white transition hover:bg-[var(--chat-forest)]"
        >
          <Phone className="h-3 w-3" aria-hidden="true" />
          <span>CALL CUSTOMER CARE</span>
        </a>
        <a
          href={`mailto:${info.email}?subject=${encodeURIComponent("SURE SAVINGS Customer Support Inquiry")}`}
          className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full border border-[var(--chat-forest)]/30 bg-white px-3 text-[11px] font-semibold text-[var(--chat-deep-olive)] transition hover:bg-[#ededd2]"
        >
          <Mail className="h-3 w-3" aria-hidden="true" />
          <span>SEND EMAIL</span>
        </a>
      </div>
    </div>
  );
}
