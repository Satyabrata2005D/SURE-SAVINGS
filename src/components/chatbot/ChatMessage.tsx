"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, RotateCcw, ThumbsDown, ThumbsUp } from "lucide-react";
import { ChatContactCard, type ContactCardInfo } from "./ChatContactCard";

export interface ChatUiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: "GEMINI_API" | "GUARDED_POLICY" | "FALLBACK_UNAVAILABLE";
  modelUsed?: string | null;
  showContactCard?: boolean;
  contactInfo?: ContactCardInfo | null;
  suggestedLinks?: Array<{ label: string; href: string }>;
  feedback?: "helpful" | "unhelpful";
}

export function ChatMessage({
  message,
  isLatestAssistant,
  onRetry,
  onFeedback,
  onClosePanel,
}: {
  message: ChatUiMessage;
  isLatestAssistant?: boolean;
  onRetry?: () => void;
  onFeedback?: (id: string, kind: "helpful" | "unhelpful") => void;
  onClosePanel?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission failure
    }
  }

  return (
    <div className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-2xs ${
          isUser
            ? "rounded-br-sm bg-gradient-to-br from-[var(--chat-deep-olive)] to-[var(--chat-forest)] text-white"
            : "rounded-bl-sm border border-[var(--chat-border)] bg-[var(--chat-surface)] text-[var(--chat-text)]"
        }`}
      >
        {/* Plain safe multi-paragraph rendering (never raw HTML / dangerous scripts) */}
        <div className="space-y-1.5 whitespace-pre-wrap break-words">
          {message.content.split(/\n{2,}/).map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>

        {/* Allowlisted safe internal navigation buttons */}
        {!isUser && message.suggestedLinks && message.suggestedLinks.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-black/[0.06] pt-2">
            {message.suggestedLinks
              .filter((lnk) => lnk.href.startsWith("/"))
              .map((lnk) => (
                <Link
                  key={lnk.href}
                  href={lnk.href}
                  onClick={() => onClosePanel?.()}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--chat-forest)]/25 bg-[#f4fdf6] px-2.5 py-1 text-[11px] font-semibold text-[var(--chat-deep-olive)] transition hover:bg-[#ededd2]"
                >
                  <span>{lnk.label}</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              ))}
          </div>
        )}

        {/* Integrated official Customer Support card */}
        {!isUser && message.showContactCard && message.contactInfo && (
          <ChatContactCard info={message.contactInfo} />
        )}
      </div>

      {/* Assistant message micro-actions */}
      {!isUser && (
        <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[10.5px] text-[#686c68]">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 hover:text-[var(--chat-text)]"
            aria-label="Copy answer"
          >
            {copied ? <Check className="h-3 w-3 text-[#485735]" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          {onFeedback && (
            <>
              <button
                type="button"
                aria-label="Mark response helpful"
                aria-pressed={message.feedback === "helpful"}
                onClick={() => onFeedback(message.id, "helpful")}
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition ${
                  message.feedback === "helpful"
                    ? "bg-[#ededd2] font-semibold text-[#292f21]"
                    : "hover:text-[var(--chat-text)]"
                }`}
              >
                <ThumbsUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label="Mark response unhelpful"
                aria-pressed={message.feedback === "unhelpful"}
                onClick={() => onFeedback(message.id, "unhelpful")}
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition ${
                  message.feedback === "unhelpful"
                    ? "bg-amber-100 font-semibold text-amber-900"
                    : "hover:text-[var(--chat-text)]"
                }`}
              >
                <ThumbsDown className="h-3 w-3" />
              </button>
            </>
          )}

          {isLatestAssistant && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 hover:text-[var(--chat-text)]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
