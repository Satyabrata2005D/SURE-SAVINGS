import crypto from "node:crypto";
import type { SupportedLocale } from "@/i18n/messages";
import {
  getChatbotConfig,
  SERVICE_UNAVAILABLE_FALLBACK,
  SURE_SAVINGS_PUBLIC_INFO,
} from "../chatbot.config";
import { resolveSafePageContext, type ChatPageContext } from "../page-context/resolver";
import { buildGroundedGeminiPrompt, type ConversationTurn } from "../prompts/systemPrompt";
import { retrieveRelevantKnowledge } from "../retrieval/retriever";
import {
  runPreChatGuards,
  scrubSensitiveForLog,
  validateAndSanitizeModelReply,
} from "../safety/guards";
import { generateWithGeminiSDK } from "./geminiClient";

export interface ChatbotNavigationLink {
  label: string;
  href: string;
}

export interface ChatbotReplyPayload {
  requestId: string;
  reply: string;
  locale: SupportedLocale;
  mode: "GEMINI_API" | "GUARDED_POLICY" | "FALLBACK_UNAVAILABLE";
  modelUsed: string | null;
  routeId: string;
  pageTitle: string;
  showContactCard: boolean;
  contactInfo: {
    brandName: string;
    phoneDisplay: string;
    phoneDial: string;
    email: string;
    liveTransferNote: string;
  } | null;
  suggestedLinks: ChatbotNavigationLink[];
  latencyMs: number;
}

interface RateBucket {
  timestamps: number[];
  sessionTotal: number;
  lastMessageHash?: string;
  lastReply?: ChatbotReplyPayload;
  lastReplyAt?: number;
}

const g = globalThis as unknown as {
  __ssChatbotRateMap?: Map<string, RateBucket>;
};

function getRateMap(): Map<string, RateBucket> {
  if (!g.__ssChatbotRateMap) {
    g.__ssChatbotRateMap = new Map();
  }
  return g.__ssChatbotRateMap;
}

function buildContactCard(locale: SupportedLocale) {
  const liveTransferNote =
    locale === "bn"
      ? "আমি সরাসরি এই চ্যাটটি কোনো মানব প্রতিনিধির কাছে স্থানান্তর করতে পারি না, তবে আপনি নিচের অফিসিয়াল ফোন নম্বর বা ইমেলের মাধ্যমে SURE SAVINGS সাপোর্ট টিমের সাথে যোগাযোগ করতে পারেন।"
      : locale === "hi"
        ? "मैं अभी इस चैट को सीधे किसी मानव प्रतिनिधि को ट्रांसफर नहीं कर सकता, लेकिन आप नीचे दिए गए आधिकारिक फोन नंबर या ईमेल के ज़रिए SURE SAVINGS सपोर्ट टीम से संपर्क कर सकते हैं।"
        : "I cannot directly transfer this conversation to a human agent yet, but you can contact the SURE SAVINGS support team using the official phone number or email below.";

  return {
    brandName: SURE_SAVINGS_PUBLIC_INFO.brandName,
    phoneDisplay: SURE_SAVINGS_PUBLIC_INFO.supportPhoneDisplay,
    phoneDial: SURE_SAVINGS_PUBLIC_INFO.supportPhoneDial,
    email: SURE_SAVINGS_PUBLIC_INFO.supportEmail,
    liveTransferNote,
  };
}

export async function handleChatbotTurn(params: {
  sessionKey: string;
  message: string;
  pathname: string;
  uiLocale: SupportedLocale;
  clientPageContext?: Partial<ChatPageContext>;
  history?: ConversationTurn[];
}): Promise<
  | { ok: true; data: ChatbotReplyPayload }
  | { ok: false; code: "INVALID_REQUEST" | "RATE_LIMITED"; message: string; status: number }
> {
  const t0 = Date.now();
  const requestId = `chat-${crypto.randomUUID().slice(0, 12)}`;
  const config = getChatbotConfig();

  const rawMessage = params.message.trim();
  if (!rawMessage) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "Please enter a question to continue.",
      status: 400,
    };
  }
  if (rawMessage.length > config.maxMessageChars) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: `Please keep your message under ${config.maxMessageChars} characters.`,
      status: 400,
    };
  }

  // Per-session & sliding window rate limiting + duplicate tap guard
  const now = Date.now();
  const rateMap = getRateMap();
  const bucket = rateMap.get(params.sessionKey) ?? { timestamps: [], sessionTotal: 0 };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < 60_000);

  if (bucket.timestamps.length >= config.maxRequestsPerMinute) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      message: "Too many messages sent briefly. Please pause a few seconds before asking again.",
      status: 429,
    };
  }
  if (bucket.sessionTotal >= config.maxSessionMessages) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      message: "You reached the session message cap. Clear chat to start a fresh conversation.",
      status: 429,
    };
  }

  const msgHash = crypto
    .createHash("sha256")
    .update(`${params.pathname}|${params.uiLocale}|${rawMessage}`)
    .digest("hex");

  if (
    bucket.lastMessageHash === msgHash &&
    bucket.lastReply &&
    bucket.lastReplyAt &&
    now - bucket.lastReplyAt < config.dedupWindowMs
  ) {
    return { ok: true, data: bucket.lastReply };
  }

  bucket.timestamps.push(now);
  bucket.sessionTotal += 1;
  rateMap.set(params.sessionKey, bucket);

  // Authoritative server-side route resolution (never trust arbitrary URLs/scripts from client)
  const basePageContext = resolveSafePageContext(params.pathname, params.uiLocale);
  const preGuard = runPreChatGuards(rawMessage, params.uiLocale);
  const effectiveLocale = preGuard.detectedLocale;
  const safePageContext: ChatPageContext = {
    ...basePageContext,
    locale: effectiveLocale,
  };

  if (!preGuard.allowed && preGuard.forcedReply) {
    const guardedPayload: ChatbotReplyPayload = {
      requestId,
      reply: preGuard.forcedReply,
      locale: effectiveLocale,
      mode: "GUARDED_POLICY",
      modelUsed: null,
      routeId: safePageContext.routeId,
      pageTitle: safePageContext.pageTitle,
      showContactCard: preGuard.wantsSupportContact,
      contactInfo: preGuard.wantsSupportContact ? buildContactCard(effectiveLocale) : null,
      suggestedLinks:
        preGuard.reason === "FINANCIAL_MUTATION"
          ? [
              { label: "Go to Dashboard", href: "/app/dashboard" },
              { label: "Contact Support Desk", href: "/app/support" },
            ]
          : preGuard.wantsSupportContact
            ? [{ label: "Go to Support Desk", href: "/app/support" }]
            : [],
      latencyMs: Date.now() - t0,
    };
    console.info(
      JSON.stringify({
        event: "chatbot.guard.blocked",
        requestId,
        reason: preGuard.reason,
        routeId: safePageContext.routeId,
        preview: scrubSensitiveForLog(rawMessage),
      }),
    );
    return { ok: true, data: guardedPayload };
  }

  // Grounded public KB retrieval scoped strictly to PUBLIC_CUSTOMER_INFORMATION
  const articles = retrieveRelevantKnowledge({
    query: rawMessage,
    pageContext: safePageContext,
    limit: 3,
  });

  const navMap = new Map<string, ChatbotNavigationLink>();
  for (const art of articles) {
    if (art.navigationCta && art.navigationCta.href.startsWith("/")) {
      navMap.set(art.navigationCta.href, art.navigationCta);
    }
  }
  const suggestedLinks = Array.from(navMap.values()).slice(0, 2);

  const boundedHistory = (params.history ?? []).slice(-config.maxHistoryTurns);
  const { systemInstruction, userContents } = buildGroundedGeminiPrompt({
    question: rawMessage,
    targetLocale: effectiveLocale,
    pageContext: safePageContext,
    retrievedArticles: articles,
    history: boundedHistory,
    wantsSupportContact: preGuard.wantsSupportContact,
  });

  const geminiRes = await generateWithGeminiSDK({
    requestId,
    systemInstruction,
    userContents,
    maxOutputTokens: config.maxOutputTokens,
    temperature: config.temperature,
  });

  let finalReply: string;
  let mode: ChatbotReplyPayload["mode"];
  let modelUsed: string | null = geminiRes.modelUsed;

  if (geminiRes.ok) {
    const checked = validateAndSanitizeModelReply(geminiRes.text, effectiveLocale);
    if (checked.safe) {
      finalReply = checked.text;
      mode = "GEMINI_API";
    } else {
      finalReply = checked.text || SERVICE_UNAVAILABLE_FALLBACK[effectiveLocale];
      mode = checked.text ? "GUARDED_POLICY" : "FALLBACK_UNAVAILABLE";
      modelUsed = null;
    }
  } else {
    finalReply = SERVICE_UNAVAILABLE_FALLBACK[effectiveLocale];
    mode = "FALLBACK_UNAVAILABLE";
    modelUsed = null;
  }

  const payload: ChatbotReplyPayload = {
    requestId,
    reply: finalReply,
    locale: effectiveLocale,
    mode,
    modelUsed,
    routeId: safePageContext.routeId,
    pageTitle: safePageContext.pageTitle,
    showContactCard: preGuard.wantsSupportContact || mode === "FALLBACK_UNAVAILABLE",
    contactInfo:
      preGuard.wantsSupportContact || mode === "FALLBACK_UNAVAILABLE"
        ? buildContactCard(effectiveLocale)
        : null,
    suggestedLinks,
    latencyMs: Date.now() - t0,
  };

  bucket.lastMessageHash = msgHash;
  bucket.lastReply = payload;
  bucket.lastReplyAt = now;
  rateMap.set(params.sessionKey, bucket);

  return { ok: true, data: payload };
}
