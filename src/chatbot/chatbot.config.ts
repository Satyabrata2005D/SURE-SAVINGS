import type { SupportedLocale } from "@/i18n/messages";

export const SURE_SAVINGS_PUBLIC_INFO = {
  brandName: "SURE SAVINGS",
  productExpansion: "Smart Income Buffer",
  founderName: "Satyabrata Das",
  supportPhoneDisplay: "+91 94664 95878",
  supportPhoneDial: "+919466495878",
  supportEmail: "suresavings2005@gmail.com",
} as const;

export type FeatureAvailabilityStatus =
  | "AVAILABLE"
  | "SANDBOX_ONLY"
  | "COMING_SOON"
  | "DISABLED"
  | "REQUIRES_VERIFICATION"
  | "REQUIRES_REGULATED_PARTNER";

export interface ChatbotConfig {
  primaryModel: string;
  fallbackModels: string[];
  maxMessageChars: number;
  maxHistoryTurns: number;
  maxOutputTokens: number;
  temperature: number;
  requestTimeoutMs: number;
  maxRequestsPerMinute: number;
  maxSessionMessages: number;
  dedupWindowMs: number;
}

export function getChatbotConfig(): ChatbotConfig {
  const configuredPrimary = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const envFallbacks = (process.env.GEMINI_FALLBACK_MODELS || "gemini-3.1-flash-lite")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const fallbackModels = Array.from(
    new Set(envFallbacks.filter((m) => m !== configuredPrimary)),
  );

  return {
    primaryModel: configuredPrimary,
    fallbackModels,
    maxMessageChars: 800,
    maxHistoryTurns: 8,
    maxOutputTokens: 700,
    temperature: 0.25,
    requestTimeoutMs: 9500,
    maxRequestsPerMinute: 24,
    maxSessionMessages: 60,
    dedupWindowMs: 2500,
  };
}

export const CONFIDENTIAL_REFUSAL_MESSAGE: Record<SupportedLocale, string> = {
  en: "Sorry, technical implementation details, internal infrastructure and security-related information of SURE SAVINGS are confidential. I can help you understand the customer-facing features and explain how to use the website.",
  bn: "দুঃখিত, SURE SAVINGS-এর প্রযুক্তিগত বাস্তবায়ন, অভ্যন্তরীণ পরিকাঠামো এবং নিরাপত্তা সংক্রান্ত তথ্য গোপনীয়। আমি আপনাকে গ্রাহক-মুখী বৈশিষ্ট্যগুলি বুঝতে এবং ওয়েবসাইটটি কীভাবে ব্যবহার করতে হয় তা ব্যাখ্যা করতে সাহায্য করতে পারি।",
  hi: "क्षमा करें, SURE SAVINGS के तकनीकी कार्यान्वयन विवरण, आंतरिक बुनियादी ढांचे और सुरक्षा संबंधी जानकारी गोपनीय हैं। मैं आपको ग्राहक-संबंधी सुविधाओं को समझने और वेबसाइट का उपयोग करने के तरीके बताने में मदद कर सकता हूँ।",
};

export const FINANCIAL_ACTION_BOUNDARY_MESSAGE: Record<SupportedLocale, string> = {
  en: "I am an informational assistant and cannot directly transfer money, approve withdrawals, modify balances, or change your financial records. Please use the dedicated verified buttons inside your authenticated SURE SAVINGS account screen, or contact support if you need help.",
  bn: "আমি কেবল একজন তথ্য সহায়তাকারী এবং সরাসরি টাকা স্থানান্তর, উত্তোলন অনুমোদন বা আপনার আর্থিক হিসাব পরিবর্তন করতে পারি না। অনুগ্রহ করে আপনার লগইন করা SURE SAVINGS অ্যাকাউন্টের সংশ্লিষ্ট পেজ ব্যবহার করুন অথবা সহায়তার জন্য কাস্টমার কেয়ারে যোগাযোগ করুন।",
  hi: "मैं केवल एक सूचनात्मक सहायक हूँ और सीधे पैसे ट्रांसफर करने, निकासी स्वीकृत करने या आपके वित्तीय रिकॉर्ड बदलने का कार्य नहीं कर सकता। कृपया अपने लॉगिन किए गए SURE SAVINGS खाते के संबंधित पेज का उपयोग करें या सहायता के लिए कस्टमर केयर से संपर्क करें।",
};

export const SERVICE_UNAVAILABLE_FALLBACK: Record<SupportedLocale, string> = {
  en: "I'm temporarily unable to answer. You can still explore the SURE SAVINGS help sections or contact customer support at +91 94664 95878 or suresavings2005@gmail.com.",
  bn: "আমি সাময়িকভাবে উত্তর দিতে পারছি না। আপনি এখনও SURE SAVINGS-এর সহায়তা বিভাগগুলি দেখতে পারেন অথবা +91 94664 95878 বা suresavings2005@gmail.com-এ গ্রাহক সহায়তার সাথে যোগাযোগ করতে পারেন।",
  hi: "मैं अस्थायी रूप से उत्तर देने में असमर्थ हूँ। आप अभी भी SURE SAVINGS के सहायता अनुभाग देख सकते हैं या +91 94664 95878 या suresavings2005@gmail.com पर ग्राहक सहायता से संपर्क कर सकते हैं।",
};
