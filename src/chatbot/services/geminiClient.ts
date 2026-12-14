import { GoogleGenAI } from "@google/genai";
import { getChatbotConfig } from "../chatbot.config";

export interface GeminiGenerationResult {
  ok: boolean;
  text: string;
  modelUsed: string | null;
  latencyMs: number;
  outcome: "SUCCESS" | "NO_API_KEY" | "TIMEOUT" | "UPSTREAM_ERROR";
  totalTokens?: number;
}

let cachedClient: GoogleGenAI | null = null;
let cachedKeyFingerprint = "";

function getGenAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  // Re-instantiate if environment key rotated without storing raw key globally
  const fingerprint = `${key.length}:${key.slice(0, 4)}:${key.slice(-4)}`;
  if (!cachedClient || cachedKeyFingerprint !== fingerprint) {
    cachedClient = new GoogleGenAI({ apiKey: key });
    cachedKeyFingerprint = fingerprint;
  }
  return cachedClient;
}

export async function generateWithGeminiSDK(params: {
  requestId: string;
  systemInstruction: string;
  userContents: string;
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<GeminiGenerationResult> {
  const t0 = Date.now();
  const ai = getGenAiClient();
  if (!ai) {
    return {
      ok: false,
      text: "",
      modelUsed: null,
      latencyMs: Date.now() - t0,
      outcome: "NO_API_KEY",
    };
  }

  const config = getChatbotConfig();
  const candidates = [config.primaryModel, ...config.fallbackModels];
  let lastOutcome: GeminiGenerationResult["outcome"] = "UPSTREAM_ERROR";

  for (const model of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.userContents,
        config: {
          systemInstruction: params.systemInstruction,
          maxOutputTokens: params.maxOutputTokens ?? config.maxOutputTokens,
          temperature: params.temperature ?? config.temperature,
          abortSignal: controller.signal,
        },
      });
      clearTimeout(timer);

      const text = response.text?.trim() ?? "";
      const latencyMs = Date.now() - t0;
      const totalTokens = response.usageMetadata?.totalTokenCount;

      if (text) {
        console.info(
          JSON.stringify({
            event: "chatbot.gemini.call",
            requestId: params.requestId,
            model,
            latencyMs,
            outcome: "SUCCESS",
            totalTokens: totalTokens ?? null,
          }),
        );
        return {
          ok: true,
          text,
          modelUsed: model,
          latencyMs,
          outcome: "SUCCESS",
          totalTokens,
        };
      }
    } catch (err) {
      clearTimeout(timer);
      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.message.toLowerCase().includes("abort"));
      lastOutcome = isAbort ? "TIMEOUT" : "UPSTREAM_ERROR";
      console.warn(
        JSON.stringify({
          event: "chatbot.gemini.retry",
          requestId: params.requestId,
          model,
          outcome: lastOutcome,
          latencyMs: Date.now() - t0,
        }),
      );
    }
  }

  return {
    ok: false,
    text: "",
    modelUsed: null,
    latencyMs: Date.now() - t0,
    outcome: lastOutcome,
  };
}
