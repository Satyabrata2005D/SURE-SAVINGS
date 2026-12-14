# SURE SAVINGS — Gemini Customer Support Chatbot Implementation Report

## 1. Architecture Overview & Implemented Files

The chatbot is integrated cleanly into the existing Next.js App Router codebase with strict frontend-to-backend separation so Gemini credentials remain server-side only:

### Backend & Core AI Architecture (`src/chatbot/` & `src/app/api/v1/chatbot/`)
- [chatbot.config.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/chatbot.config.ts): Defines approved `SURE_SAVINGS_PUBLIC_INFO` (`brandName: "SURE SAVINGS"`, `productExpansion: "Smart Income Buffer"`, `founderName: "Satyabrata Das"`, `supportPhoneDisplay: "+91 94664 95878"`, `supportEmail: "suresavings2005@gmail.com"`), model configuration (`GEMINI_MODEL`, default `gemini-3.5-flash-lite` + fallback `gemini-3.1-flash-lite`), timeouts, rate limits, refusal copy, and unavailable fallback copy.
- [resolver.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/page-context/resolver.ts): Route-to-`ChatPageContext` resolver covering every customer-facing page and explicit `FeatureAvailabilityStatus` taxonomy (`AVAILABLE`, `SANDBOX_ONLY`, `COMING_SOON`, `DISABLED`, `REQUIRES_VERIFICATION`, `REQUIRES_REGULATED_PARTNER`).
- [index.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/knowledge/index.ts): Structured public customer knowledge base (`PUBLIC_CUSTOMER_INFORMATION`, version `2026.12.v1`) grounded strictly to the deployed Next.js pages, navigation labels, validation rules, error resolutions, and EN/BN/HI explanations.
- [retriever.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/retrieval/retriever.ts): Multi-term, synonym-aware (`"Money to Collect"` ↔ `"Money to Receive"`), route-weighted retriever scoped exclusively to public customer entries.
- [guards.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/safety/guards.ts): Auto-language detector (EN/BN/HI), prompt-injection & confidentiality classifier, read-only financial boundary guard, raw sensitive digits/credential blocker, and post-response leak/HTML sanitizer.
- [systemPrompt.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/prompts/systemPrompt.ts): Server-side instruction builder separating system policy, public metadata, safe `ChatPageContext`, and retrieved KB documents from untrusted customer queries.
- [geminiClient.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/services/geminiClient.ts): Official `@google/genai` SDK client wrapper reading strictly `process.env.GEMINI_API_KEY`, using `AbortController` timeout protection, ordered fallback model retry, and safe metadata-only logging (`requestId`, `model`, `latencyMs`, `outcome`, `totalTokens`).
- [chatbotService.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/services/chatbotService.ts): Request validator, per-session & sliding-window rate limiter, duplicate-tap dedup, guard enforcement, grounded retrieval, Gemini call, output validation, and safe internal CTA link builder.
- [route.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/app/api/v1/chatbot/route.ts): `GET` welcome/context endpoint and `POST` Zod-validated chat turn endpoint.
- [index.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/integrations/gemini/index.ts): Also aligned `/api/v1/ai/explanations` to use `generateWithGeminiSDK` (`@google/genai` + verified `GEMINI_MODEL`).

### Frontend UI Components (`src/components/chatbot/` & `src/app/layout.tsx`)
- [ChatbotContextProvider.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatbotContextProvider.tsx): Tracks current route (`usePathname()`), resolves safe `ChatPageContext`, syncs locale across English/Bengali/Hindi, suppresses widget on `/admin*`, and manages bounded conversation history cleanly without storing secrets in browser storage.
- [ChatbotLauncher.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatbotLauncher.tsx) & [ChatbotPanel.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatbotPanel.tsx): Bottom-right floating launcher (`--chat-deep-olive` / `--chat-forest`), desktop floating panel, mobile full-height sheet, `Escape`-key handling, typing indicator, retry, clear chat, manual EN/BN/HI toggle, and `prefers-reduced-motion` support.
- [ChatSuggestions.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatSuggestions.tsx), [ChatMessage.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatMessage.tsx), & [ChatContactCard.tsx](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/components/chatbot/ChatContactCard.tsx): Interactive chips, copy/helpful/unhelpful feedback, allowlisted internal links (`Link`), and official Customer Support contact card (`tel:+919466495878`, `mailto:suresavings2005@gmail.com`, copy phone/email/details).

---

## 2. Gemini API Configuration & Security Hygiene
- **SDK**: `@google/genai` (`GoogleGenAI`) installed in [package.json](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/package.json).
- **Verified Models**: Tested directly against the Google AI project using `@google/genai`: `gemini-2.5-flash` returned `404` for new keys, while **`gemini-3.5-flash-lite`** (`GEMINI_MODEL`) and **`gemini-3.1-flash-lite`** (`GEMINI_FALLBACK_MODELS`) responded cleanly.
- **Credential Isolation**:
  - `.env.local` (ignored via [.gitignore](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/.gitignore)) stores `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_FALLBACK_MODELS` strictly on the backend.
  - [.env.example](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/.env.example) documents variable names with empty key placeholder only.
  - Zero keys in client React components, Next.js `NEXT_PUBLIC_*` variables, HTML markup, `localStorage`/`sessionStorage`, or logs.

---

## 3. Page-Aware & Multilingual Knowledge Coverage
All 18 customer-facing routes have structured entries in [resolver.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/page-context/resolver.ts) and [knowledge/index.ts](file:///Users/satyabratadas/Documents/SURE%20SAVINGS%201/src/chatbot/knowledge/index.ts):
- `/` (Overview & Homepage), `/auth/register`, `/auth/login`, `/app/onboarding`, `/app/dashboard`, `/app/goals`, `/app/goals/[id]` (Categories, Allocations, Participants, Daily Savings Calendar, Recovery Mode), `/app/income` (Income, Expenses, Cash Floor, 70% Rule, Setu AA Sandbox), `/app/emergency`, `/app/commitments`, `/app/receivables` (`Money to Receive` & `Money to Collect` synonym), `/app/analytics`, `/app/reports`, `/app/ai`, `/app/notifications`, `/app/support`, `/app/privacy`, `/app/settings`.
- Supports **English (`en`)**, **Bengali (`bn`)**, and **Hindi (`hi`)** automatically via query script/phrase detection or manual selector pills.

---

## 4. Security, Confidentiality & Financial Boundaries
- Confidential topics (source code, backend APIs, PostgreSQL schemas, `.env` keys, admin login/internals, prompt extraction, and hacking queries) are blocked pre-model and post-model with the exact approved refusal notice.
- Read-only financial guard prevents the assistant from transferring funds, unlocking commitments, mutating balances, claiming manual `SELF_REPORTED` savings are partner-verified custody, or storing/echoing passwords, OTPs, PINs, or 12-digit Aadhaar numbers.

---

## 5. Known Dependencies & Deployment Instructions
1. **Production Deployment**: Store `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite` in your secret manager (GCP Secret Manager / Vault / Vercel Secrets) rather than `.env.local`; apply HTTP referrer / server IP restrictions in Google AI Studio if restricting key usage by host.
2. **Key Hygiene**: Since an initial development key was pasted in chat during implementation, rotate that key in Google AI Studio and update your secret manager / `.env.local`.
3. **Live Human Chat Transfer**: Deliberately marked `DISABLED`; customer support escalation directs cleanly to `+91 94664 95878` and `suresavings2005@gmail.com` plus `/app/support` tickets.
4. **Verification Suite**: Check post-build run outputs below.

---

## 6. Observed Verification Results
- **Credential Leak Scan** (`grep -rn` across `src/`, `tests/`, `docs/`, `.env.example`): `0` matches for raw API keys.
- **`npm run build`** (`next build` + Next.js 16.5.1 Turbopack): Passed across all **48** routes including `/api/v1/chatbot`.
- **`npm run typecheck`** (`tsc --noEmit`): Passed (`0` errors).
- **`npm test`** (`vitest run`): **5 / 5** suites, **42 / 42** tests passed (`domain.test.ts`: 13, `invariants.test.ts`: 6, `postgres-invariants.test.ts`: 8, `user-driven-flows.test.ts`: 7, `chatbot.test.ts`: 8 — live Gemini `gemini-3.5-flash-lite` EN/BN/HI responses, founder `Satyabrata Das`, confidentiality blocks, raw digit redaction, sanitizer, fallback).
- **`NO_PROXY=127.0.0.1,localhost npm run test:e2e`** (Playwright Chromium): **5 / 5** specs passed (`chatbot.spec.ts` verifying launcher visibility, welcome prompt, real Gemini reply, contact card `tel:`/`mailto:`, confidentiality guard, Admin exclusion, mobile overflow `<=4px`, plus all 4 existing specs).
