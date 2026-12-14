"use client";

import React from "react";
import { MessageSquareHeart, X } from "lucide-react";
import { useChatbot } from "./ChatbotContextProvider";

export function ChatbotLauncher({
  buttonRef,
}: {
  buttonRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const { isHiddenOnRoute, isOpen, setIsOpen } = useChatbot();

  if (isHiddenOnRoute) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[65]">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={isOpen ? "Close SURE SAVINGS Assistant" : "Open SURE SAVINGS AI Assistant"}
        aria-expanded={isOpen}
        title="Ask SURE SAVINGS AI Support"
        className="ss-chat-float group relative inline-flex h-14 items-center gap-2.5 rounded-full border border-[#a9b77f]/45 bg-gradient-to-br from-[var(--chat-deep-olive)] via-[#334025] to-[var(--chat-forest)] px-4 text-white shadow-[0_18px_40px_-10px_rgba(24,36,16,0.55)] transition-transform duration-200 hover:-translate-y-0.5 hover:scale-[1.02]"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#ededd2] text-[var(--chat-deep-olive)] transition-transform group-hover:scale-105">
          {isOpen ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <MessageSquareHeart className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <span className="hidden pr-1 text-xs font-semibold tracking-tight sm:inline">
          {isOpen ? "Close Help" : "Ask SURE SAVINGS AI"}
        </span>
      </button>
    </div>
  );
}
