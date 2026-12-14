"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SupportedLocale } from "@/i18n/messages";
import { resolveSafePageContext, type ChatPageContext } from "@/chatbot/page-context/resolver";
import type { ChatUiMessage } from "./ChatMessage";

interface ChatbotContextValue {
  isHiddenOnRoute: boolean;
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chatLocale: SupportedLocale;
  setChatLocale: (loc: SupportedLocale) => void;
  pageContext: ChatPageContext;
  messages: ChatUiMessage[];
  busy: boolean;
  errorMsg: string | null;
  sendMessage: (text: string) => Promise<void>;
  retryLast: () => Promise<void>;
  clearChat: () => void;
  setFeedback: (id: string, kind: "helpful" | "unhelpful") => void;
}

const ChatbotContext = createContext<ChatbotContextValue | null>(null);

export function ChatbotContextProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const { locale: siteLocale } = useLocale();
  const isHiddenOnRoute = pathname.startsWith("/admin");

  const [isOpen, setIsOpen] = useState(false);
  const [chatLocale, setChatLocale] = useState<SupportedLocale>(siteLocale);
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionId] = useState(() => `ss-chat-${Math.random().toString(36).slice(2, 10)}`);

  // Sync chatbot language selector cleanly whenever site-wide locale changes
  useEffect(() => {
    setChatLocale(siteLocale);
  }, [siteLocale]);

  const pageContext = useMemo(
    () => resolveSafePageContext(pathname, chatLocale),
    [pathname, chatLocale],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean || busy) return;

      setErrorMsg(null);
      const userMsg: ChatUiMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        content: clean,
      };

      const historySnapshot = messages
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 500) }));

      setMessages((prev) => [...prev.slice(-24), userMsg]);
      setBusy(true);

      try {
        const res = await fetch("/api/v1/chatbot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            message: clean,
            pathname,
            locale: chatLocale,
            pageContext: {
              routeId: pageContext.routeId,
              pageTitle: pageContext.pageTitle,
              helpArticleId: pageContext.helpArticleId,
            },
            history: historySnapshot,
          }),
        });

        const json = await res.json();
        if (!res.ok || !json.success) {
          setErrorMsg(json.error?.message || "Unable to get a response right now.");
          return;
        }

        const data = json.data;
        const botMsg: ChatUiMessage = {
          id: data.requestId || `a-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          mode: data.mode,
          modelUsed: data.modelUsed,
          showContactCard: data.showContactCard,
          contactInfo: data.contactInfo,
          suggestedLinks: data.suggestedLinks,
        };
        setMessages((prev) => [...prev.slice(-25), botMsg]);
      } catch {
        setErrorMsg(
          "Network issue while reaching SURE SAVINGS Assistant. You can also call +91 94664 95878 or email suresavings2005@gmail.com.",
        );
      } finally {
        setBusy(false);
      }
    },
    [busy, chatLocale, messages, pageContext, pathname, sessionId],
  );

  const retryLast = useCallback(async () => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser || busy) return;
    await sendMessage(lastUser.content);
  }, [busy, messages, sendMessage]);

  const clearChat = useCallback(() => {
    setMessages([]);
    setErrorMsg(null);
  }, []);

  const setFeedback = useCallback((id: string, kind: "helpful" | "unhelpful") => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, feedback: kind } : m)),
    );
  }, []);

  const value: ChatbotContextValue = {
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
  };

  return <ChatbotContext.Provider value={value}>{children}</ChatbotContext.Provider>;
}

export function useChatbot(): ChatbotContextValue {
  const ctx = useContext(ChatbotContext);
  if (!ctx) {
    throw new Error("useChatbot must be used within ChatbotContextProvider");
  }
  return ctx;
}
