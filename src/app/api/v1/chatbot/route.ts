import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/contracts/api";
import { SURE_SAVINGS_PUBLIC_INFO } from "@/chatbot/chatbot.config";
import { resolveSafePageContext } from "@/chatbot/page-context/resolver";
import { handleChatbotTurn } from "@/chatbot/services/chatbotService";
import type { SupportedLocale } from "@/i18n/messages";

const ChatRequestSchema = z.object({
  sessionId: z.string().min(4).max(120).optional(),
  message: z.string().min(1).max(1200),
  pathname: z.string().max(240).default("/"),
  locale: z.enum(["en", "bn", "hi"]).default("en"),
  pageContext: z
    .object({
      routeId: z.string().max(64).optional(),
      pageTitle: z.string().max(120).optional(),
      helpArticleId: z.string().max(64).optional(),
    })
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(600),
      }),
    )
    .max(10)
    .default([]),
});

export async function GET(req: NextRequest) {
  const pathname = req.nextUrl.searchParams.get("pathname") || "/";
  const localeParam = req.nextUrl.searchParams.get("locale");
  const locale: SupportedLocale =
    localeParam === "bn" || localeParam === "hi" ? localeParam : "en";

  const ctx = resolveSafePageContext(pathname, locale);

  return apiSuccess({
    greeting: "Hello! Welcome to SURE SAVINGS.",
    supportingMessage:
      "I'm your SURE SAVINGS AI Assistant. Ask me anything about our platform, savings goals, income management, dashboard or how to use any feature. I'm here to help.",
    publicInfo: SURE_SAVINGS_PUBLIC_INFO,
    pageContext: ctx,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const input = ChatRequestSchema.parse(raw);

    const ipHint =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("user-agent")?.slice(0, 32) ||
      "anon";
    const sessionKey = `${input.sessionId ?? "web"}:${ipHint}`;

    const result = await handleChatbotTurn({
      sessionKey,
      message: input.message,
      pathname: input.pathname,
      uiLocale: input.locale,
      clientPageContext: input.pageContext,
      history: input.history,
    });

    if (!result.ok) {
      return apiError(result.code, result.message);
    }

    return apiSuccess(result.data);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return apiError("INVALID_REQUEST", "Invalid chat message format.");
    }
    return apiError(
      "INTERNAL_ERROR",
      "Unable to process your request right now. Please try again or contact customer support.",
    );
  }
}
