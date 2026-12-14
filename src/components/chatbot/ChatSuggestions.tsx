"use client";

import React from "react";
import type { SupportedLocale } from "@/i18n/messages";

const SUGGESTED_QUESTIONS: Record<SupportedLocale, string[]> = {
  en: [
    "What is SURE SAVINGS?",
    "How does this website work?",
    "How do I create a savings goal?",
    "Explain the current page",
    "What are the benefits?",
    "Contact customer care",
  ],
  bn: [
    "SURE SAVINGS কী?",
    "এই ওয়েবসাইট কীভাবে কাজ করে?",
    "কীভাবে একটি সঞ্চয় লক্ষ্য তৈরি করব?",
    "এই বর্তমান পেজটি ব্যাখ্যা করুন",
    "প্ল্যাটফর্মের সুবিধাগুলি কী?",
    "কাস্টমার কেয়ারের সাথে যোগাযোগ",
  ],
  hi: [
    "SURE SAVINGS क्या है?",
    "यह वेबसाइट कैसे काम करती है?",
    "बचत लक्ष्य कैसे बनाएं?",
    "वर्तमान पेज को समझाएं",
    "इसके क्या फायदे हैं?",
    "कस्टमर केयर से संपर्क करें",
  ],
};

export function ChatSuggestions({
  locale,
  disabled,
  onSelect,
}: {
  locale: SupportedLocale;
  disabled?: boolean;
  onSelect: (question: string) => void;
}) {
  const chips = SUGGESTED_QUESTIONS[locale] ?? SUGGESTED_QUESTIONS.en;

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested support questions">
      {chips.map((q) => (
        <button
          key={q}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(q)}
          className="rounded-full border border-[var(--chat-border)] bg-white px-3 py-1.5 text-left text-[11.5px] font-medium text-[var(--chat-deep-olive)] shadow-2xs transition hover:border-[var(--chat-forest)]/45 hover:bg-[#ededd2]/65 disabled:opacity-50"
        >
          {q}
        </button>
      ))}
    </div>
  );
}
