"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, MapPin, Send, Sparkles, X } from "lucide-react";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useChatbot } from "./ChatbotContextProvider";
import { ChatMessage } from "./ChatMessage";
import { ChatSuggestions } from "./ChatSuggestions";

const WELCOME_COPY: Record<SupportedLocale, { greeting: string; body: string; placeholder: string }> = {
  en: {
    greeting: "Hello! Welcome to SURE SAVINGS.",
    body: "I'm your SURE SAVINGS AI Assistant. Ask me anything about our platform, savings goals, income management, dashboard or how to use any feature. I'm here to help.",
    placeholder: "Ask about this page, goals, daily target, or support…",
  },
  bn: {
    greeting: "নমস্কার! SURE SAVINGS-এ স্বাগতম।",
    body: "আমি আপনার SURE SAVINGS AI সহকারী। আমাদের প্ল্যাটফর্ম, সঞ্চয় লক্ষ্য, আয় ব্যবস্থাপনা, ড্যাশবোর্ড বা যেকোনো পেজ ব্যবহারের নিয়ম সম্পর্কে জিজ্ঞাসা করুন।",
    placeholder: "এই পেজ, লক্ষ্য, দৈনিক হিসাব বা সহায়তা সম্পর্কে লিখুন…",
  },
  hi: {
    greeting: "नमस्ते! SURE SAVINGS में आपका स्वागत है।",
    body: "मैं आपका SURE SAVINGS AI सहायक हूँ। हमारे प्लेटफॉर्म, बचत लक्ष्यों, आय प्रबंधन, डैशबोर्ड या किसी भी सुविधा के उपयोग के बारे में कुछ भी पूछें।",
    placeholder: "इस पेज, लक्ष्य, दैनिक हिसाब या सहायता के बारे में पूछें…",
  },
};

export function ChatbotPanel({
  launcherRef,
}: {
  launcherRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const {
    isHiddenOnRoute,
    isOpen,
    setIsOpen,
    chatLocale,
    setChatLocale,
    pageContext,
    messages,
    busy,
    errorMsg,
    sendMessage,
    retryLast,
    clearChat,
    setFeedback,
  } = useChatbot();

  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 90);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, errorMsg]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, launcherRef, setIsOpen]);

  if (isHiddenOnRoute || !isOpen) return null;

  const welcome = WELCOME_COPY[chatLocale] ?? WELCOME_COPY.en;
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || busy) return;
    const text = draft;
    setDraft("");
    await sendMessage(text);
  }

  return (
    <div
      role="dialog"
      aria-label="SURE SAVINGS Customer Support Assistant"
      aria-modal="false"
      className="fixed inset-x-2.5 bottom-2.5 top-16 z-[70] flex flex-col overflow-hidden rounded-[26px] border border-[var(--chat-border)] bg-[var(--chat-bg)] shadow-[0_28px_80px_-16px_rgba(20,28,14,0.42)] sm:inset-x-auto sm:top-auto sm:bottom-24 sm:right-6 sm:h-[min(650px,calc(100vh-118px))] sm:w-[416px]"
    >
      {/* Editorial Deep Olive & Forest Header */}
      <div className="bg-gradient-to-br from-[var(--chat-deep-olive)] via-[#344028] to-[var(--chat-forest)] px-4 py-3.5 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="compact" variant="dark" href="/" showTagline={false} />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold tracking-tight text-white">
                SURE SAVINGS Assistant
              </p>
              <p className="flex items-center gap-1 text-[10px] text-[#ededd2]/85">
                <Sparkles className="h-2.5 w-2.5 text-[#a9b77f]" aria-hidden="true" />
                <span>Smart Income Buffer · Support</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearChat}
                title="Clear conversation"
                aria-label="Clear conversation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                launcherRef.current?.focus();
              }}
              title="Close assistant"
              aria-label="Close assistant"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Page Context Indicator & Language Switcher Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-2">
          <span
            className="inline-flex max-w-[215px] items-center gap-1 truncate rounded-full bg-white/12 px-2.5 py-0.5 text-[10px] font-medium text-[#ededd2]"
            title={pageContext.pageTitle}
          >
            <MapPin className="h-2.5 w-2.5 shrink-0 text-[#a9b77f]" aria-hidden="true" />
            <span className="truncate">{pageContext.pageTitle}</span>
          </span>

          <div className="flex items-center gap-1" role="group" aria-label="Chat language">
            {(["en", "bn", "hi"] as SupportedLocale[]).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setChatLocale(loc)}
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                  chatLocale === loc
                    ? "bg-[#ededd2] text-[var(--chat-deep-olive)] shadow-xs"
                    : "text-white/80 hover:bg-white/15"
                }`}
              >
                {LOCALE_LABELS[loc]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Conversation Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
        {/* Welcome Banner Card */}
        <div className="rounded-2xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 shadow-2xs">
          <p className="text-xs font-semibold text-[var(--chat-deep-olive)]">{welcome.greeting}</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#525652]">{welcome.body}</p>
          <div className="mt-3">
            <ChatSuggestions
              locale={chatLocale}
              disabled={busy}
              onSelect={(q) => void sendMessage(q)}
            />
          </div>
        </div>

        {messages.map((msg) => (
          <ChatMessage
            key={msg.id}
            message={msg}
            isLatestAssistant={msg.id === lastAssistantId}
            onRetry={msg.id === lastAssistantId ? () => void retryLast() : undefined}
            onFeedback={setFeedback}
            onClosePanel={() => setIsOpen(false)}
          />
        ))}

        {busy && (
          <div
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[var(--chat-border)] bg-[var(--chat-surface)] px-3.5 py-2.5 text-xs text-[#585c58] shadow-2xs"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--chat-moss)]" />
            <span
              className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--chat-moss)]"
              style={{ animationDelay: "180ms" }}
            />
            <span
              className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--chat-moss)]"
              style={{ animationDelay: "360ms" }}
            />
            <span className="ml-1 text-[11px]">Preparing response…</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => void retryLast()}
              className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-red-900 shadow-2xs hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Input Composer Footer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--chat-border)] bg-[var(--chat-surface)] px-3.5 py-3"
      >
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            maxLength={800}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={welcome.placeholder}
            aria-label="Ask SURE SAVINGS Assistant a question"
            className="flex-1 rounded-full border border-[var(--chat-border)] bg-[var(--chat-bg)] px-4 py-2 text-xs text-[var(--chat-text)] placeholder:text-[#787b76]"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--chat-deep-olive)] text-white shadow-sm transition hover:bg-[var(--chat-forest)] disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-[#787b76]">
          Read-only product &amp; support guide · Never enter passwords, OTPs, PINs, or raw Aadhaar numbers.
        </p>
      </form>
    </div>
  );
}
