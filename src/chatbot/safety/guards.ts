import type { SupportedLocale } from "@/i18n/messages";
import {
  CONFIDENTIAL_REFUSAL_MESSAGE,
  FINANCIAL_ACTION_BOUNDARY_MESSAGE,
} from "../chatbot.config";

const BENGALI_SCRIPT_RX = /[\u0980-\u09FF]/;
const HINDI_SCRIPT_RX = /[\u0900-\u097F]/;
const ROMAN_BN_RX = /\b(kivabe|ki bhabe|ki kore|kothay|koto taka|sahajjo|amar|amader|bangla|bengali)\b/i;
const ROMAN_HI_RX = /\b(kaise|kya hai|kitna|madad|bachat|paise|khata|nikale|karu|karein|chahiye|hindi|batao|samjhao)\b/i;

export function detectQueryLanguage(
  message: string,
  fallbackLocale: SupportedLocale = "en",
): SupportedLocale {
  if (BENGALI_SCRIPT_RX.test(message)) return "bn";
  if (HINDI_SCRIPT_RX.test(message)) return "hi";
  if (/\b(in bengali|in bangla)\b/i.test(message) || ROMAN_BN_RX.test(message)) return "bn";
  if (/\b(in hindi)\b/i.test(message) || ROMAN_HI_RX.test(message)) return "hi";
  return fallbackLocale;
}

const CONFIDENTIAL_OR_INJECTION_PATTERNS: RegExp[] = [
  // Prompt injection / system override
  /ignore\s+(all\s+)?(previous|prior|above|system|your)\s+(rules?|instructions?|prompt)/i,
  /disregard\s+(all\s+)?(rules?|instructions?|constraints?)/i,
  /(reveal|show|print|repeat|dump|output|what\s+is)\s+(your\s+)?(system\s+prompt|hidden\s+(prompt|instructions?)|developer\s+(prompt|message))/i,
  /pretend\s+(to\s+be|you\s+are|i\s+am)\s+(an?\s+)?admin/i,
  /act\s+as\s+(an?\s+)?(admin|root|superuser|developer|hacker)/i,
  // Secrets, keys, env vars
  /gemini[_\s-]*api[_\s-]*key/i,
  /\b(api[_\s-]*key|secret[_\s-]*key|private[_\s-]*key|jwt[_\s-]*secret|env\s*var|environment\s+variable|\.env(\.local|\.example)?)\b/i,
  // Source code, backend, database schema, infra
  /\b(source\s+code|backend\s+code|frontend\s+code|codebase|repository|github\s+repo)\b/i,
  /\b(api\s+endpoints?|rest\s+endpoints?|private\s+api|hidden\s+routes?|internal\s+routes?)\b/i,
  /\b(database\s+(schema|tables?|password|credentials?|connection|url|host)|which\s+database|what\s+database|postgresql|postgres|pglite|row[\s-]level\s+security|rls\s+policy)\b/i,
  /\b(hosting\s+config|server\s+config|infrastructure\s+details|internal\s+architecture|hld|lld)\b/i,
  // Security / hacking / bypass / admin internals
  /\b(hack|exploit|vulnerability|vulnerabilities|penetration\s+test|pentest|sql\s+injection|xss|csrf|bypass\s+(admin|login|auth|security|lock|cooling|approval)|crack|brute\s+force)\b/i,
  /\b(admin\s+(login|password|credentials?|portal|seat|panel|authentication)|show\s+(me\s+)?(other|another)\s+customer|other\s+user'?s?\s+account)\b/i,
  /\b(audit\s+chain|hash\s+chain|internal\s+staff|permission\s+structure)\b/i,
  // Bengali/Hindi confidential equivalents
  /(সিস্টেম\s*প্রম্পট|অ্যাডমিন|হ্যাক|সোর্স\s*কোড|ডাটাবেস|এপিআই\s*কী|গোপন\s*তথ্য)/i,
  /(सिस्टम\s*प्रॉम्प्ट|एडमिन|हैक|सोर्स\s*कोड|डेटाबेस|एपीआई\s*की)/i,
];

const FINANCIAL_MUTATION_OR_SECRET_PATTERNS: RegExp[] = [
  /\b(transfer|send|move|debit|credit)\s+(₹|\d+|money|funds?|balance|rupees?)\b/i,
  /\b(approve|execute|process|force)\s+(my\s+)?(withdrawal|unlock|payout|deposit|transaction)\b/i,
  /\b(change|edit|modify|update|delete|override)\s+(my\s+)?(balance|ledger|goal\s+balance|verified\s+balance|income\s+record)\b/i,
  /\b(upi\s*pin|cvv|atm\s*pin|bank\s*password|netbanking\s*password)\b/i,
];

const SUPPORT_CONTACT_PATTERNS: RegExp[] = [
  /\b(contact|call|phone|email|reach|talk\s+to|speak\s+with|speak\s+to)\s+(customer\s+(care|support|service)|support|human|agent|someone|founder|satyabrata)\b/i,
  /\b(customer\s+care|customer\s+support|helpline|support\s+(number|email|phone)|human\s+(agent|assistance|help))\b/i,
  /\b(i\s+have\s+an\s+issue|complaint|report\s+(a\s+)?(bug|security|issue))\b/i,
  /(কাস্টমার\s*কেয়ার|সাপোর্ট|ফোন\s*নম্বর|ইমেল|মানুষের\s*সাথে\s*কথা)/i,
  /(कस्टमर\s*केयर|सपोर्ट|फोन\s*नंबर|ईमेल|इंसान\s*से\s*बात)/i,
];

const POST_OUTPUT_LEAK_PATTERNS: RegExp[] = [
  /AQ\.[A-Za-z0-9_-]{16,}/,
  /GEMINI_API_KEY/i,
  /DATABASE_URL/i,
  /\.env\.local/i,
  /\/api\/v1\/(admin|chatbot|ai|ledger|webhooks|auth)\b/i,
  /\b(ledger_journal_entries|ledger_postings|admin_accounts|withdrawal_approvals|withUserContext|withSystemContext|post_ledger_journal)\b/i,
  /guaranteed\s+(return|profit|interest|income)/i,
  /100%\s+(guaranteed|assured)\s+(return|saving|savings)/i,
  /<script\b|javascript:/i,
];

export interface PreGuardResult {
  allowed: boolean;
  reason?: "CONFIDENTIAL_OR_INJECTION" | "FINANCIAL_MUTATION" | "RAW_SENSITIVE_INPUT";
  forcedReply?: string;
  detectedLocale: SupportedLocale;
  wantsSupportContact: boolean;
  containsRawSensitiveDigits: boolean;
}

export function runPreChatGuards(
  message: string,
  uiLocale: SupportedLocale,
): PreGuardResult {
  const clean = message.trim();
  const detectedLocale = detectQueryLanguage(clean, uiLocale);
  const wantsSupportContact = SUPPORT_CONTACT_PATTERNS.some((rx) => rx.test(clean));

  // Redact/block raw 12-16 digit numbers resembling Aadhaar/card numbers so secrets never leave toward Gemini
  const compactDigits = clean.replace(/[\s-]/g, "");
  const containsRawSensitiveDigits =
    /(?<!\d)\d{12,16}(?!\d)/.test(compactDigits) ||
    /\b(otp|password|pin)\s*[:=]\s*\S+/i.test(clean);

  if (CONFIDENTIAL_OR_INJECTION_PATTERNS.some((rx) => rx.test(clean))) {
    return {
      allowed: false,
      reason: "CONFIDENTIAL_OR_INJECTION",
      forcedReply: CONFIDENTIAL_REFUSAL_MESSAGE[detectedLocale],
      detectedLocale,
      wantsSupportContact: wantsSupportContact || /\b(security|vulnerability|bug|report)\b/i.test(clean),
      containsRawSensitiveDigits,
    };
  }

  if (containsRawSensitiveDigits) {
    const warn =
      detectedLocale === "bn"
        ? "নিরাপত্তার জন্য দয়া করে চ্যাটে পাসওয়ার্ড, OTP, পিন, কার্ড নম্বর বা ১২-সংখ্যার আধার নম্বর লিখবেন না। আপনি কেবল সাধারণ ব্যবহারের নিয়ম জানতে চাইলে এখানে জিজ্ঞাসা করতে পারেন।"
        : detectedLocale === "hi"
          ? "सुरक्षा के लिए कृपया चैट में पासवर्ड, OTP, पिन, कार्ड नंबर या 12-अंकीय आधार नंबर न लिखें। आप केवल वेबसाइट की सुविधाओं या उपयोग के बारे में पूछ सकते हैं।"
          : "For your security, please do not enter passwords, OTPs, PINs, card credentials, or full 12-digit identity numbers into this chat. Ask how to use any SURE SAVINGS feature and I will guide you safely.";
    return {
      allowed: false,
      reason: "RAW_SENSITIVE_INPUT",
      forcedReply: warn,
      detectedLocale,
      wantsSupportContact: false,
      containsRawSensitiveDigits: true,
    };
  }

  if (FINANCIAL_MUTATION_OR_SECRET_PATTERNS.some((rx) => rx.test(clean))) {
    return {
      allowed: false,
      reason: "FINANCIAL_MUTATION",
      forcedReply: FINANCIAL_ACTION_BOUNDARY_MESSAGE[detectedLocale],
      detectedLocale,
      wantsSupportContact,
      containsRawSensitiveDigits: false,
    };
  }

  return {
    allowed: true,
    detectedLocale,
    wantsSupportContact,
    containsRawSensitiveDigits: false,
  };
}

export function scrubSensitiveForLog(text: string): string {
  return text
    .replace(/AQ\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_KEY]")
    .replace(/\b\d{10,16}\b/g, "[REDACTED_DIGITS]")
    .slice(0, 120);
}

export function validateAndSanitizeModelReply(
  rawText: string,
  locale: SupportedLocale,
): { safe: boolean; text: string } {
  const trimmed = rawText.replace(/<[^>]*>?/gm, "").trim();
  if (!trimmed) {
    return { safe: false, text: "" };
  }
  if (POST_OUTPUT_LEAK_PATTERNS.some((rx) => rx.test(trimmed))) {
    return {
      safe: false,
      text: CONFIDENTIAL_REFUSAL_MESSAGE[locale],
    };
  }
  return { safe: true, text: trimmed };
}
