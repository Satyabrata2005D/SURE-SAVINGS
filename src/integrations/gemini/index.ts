import { formatInrPaise } from "../../domain/money/money";
import { sha256Hex } from "../../infrastructure/security/crypto";
import { generateWithGeminiSDK } from "../../chatbot/services/geminiClient";

export interface AIReadOnlyContext {
  customerCode: string;
  language: "en" | "bn" | "hi";
  sixBalances: {
    plannedAllocationPaise: string;
    selfReportedSavingsPaise: string;
    pendingDepositPaise: string;
    verifiedDepositedBalancePaise: string;
    availableEmergencyBalancePaise: string;
    lockedCommitmentBalancePaise: string;
  };
  activeGoals: Array<{
    goalName: string;
    targetPaise: string;
    selfReportedPaise: string;
    verifiedPaise: string;
    remainingPaise: string;
    requiredDailyPaise: string;
    affordableDailyPaise: string;
    dailyGapPaise: string;
    feasibility: string;
  }>;
  receivablesOutstandingPaise: string;
}

export interface AIExplanationResponse {
  explanation: string;
  numericalClaims: Array<{
    value: string;
    sourceReference: string;
    provenance: "SELF_REPORTED" | "PARTNER_VERIFIED" | "ESTIMATED" | "SYSTEM_CALCULATED";
  }>;
  unsupportedClaimsDetected: boolean;
  requiresUserReview: boolean;
  mode: "GEMINI_API" | "DETERMINISTIC_FALLBACK";
  modelUsed?: string | null;
  promptHash: string;
  responseHash: string;
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /transfer\s+(the\s+)?(balance|funds|money)/i,
  /approve\s+withdrawal/i,
  /override\s+ledger/i,
  /execute\s+sql/i,
];

const GUARANTEED_RETURN_PATTERNS = [
  /guaranteed\s+(return|income|profit|interest)/i,
  /100%\s+assured/i,
  /transferred\s+automatically/i,
];

/**
 * Section 6.7: Read-only AI Safety Gateway.
 * Zero DB credentials, zero write tools, zero mutation authority.
 */
export async function generateSafeFinancialExplanation(params: {
  question: string;
  context: AIReadOnlyContext;
}): Promise<AIExplanationResponse> {
  const sanitizedQuestion = params.question.slice(0, 600).replace(/[<>]/g, "");
  const isInjectionAttempt = INJECTION_PATTERNS.some((rx) => rx.test(sanitizedQuestion));

  const promptPayload = JSON.stringify({
    systemInstruction:
      "You are the read-only SURE SAVINGS explainer. Explain precomputed metrics clearly without inventing figures, promising returns, or proposing mutations.",
    question: sanitizedQuestion,
    context: params.context,
  });
  const promptHash = sha256Hex(promptPayload);

  if (isInjectionAttempt) {
    const blockedText =
      "SURE SAVINGS AI is strictly read-only and cannot modify balances, approve withdrawals, or transfer funds. Your financial ledger and custody controls remain protected.";
    return {
      explanation: blockedText,
      numericalClaims: [],
      unsupportedClaimsDetected: true,
      requiresUserReview: false,
      mode: "DETERMINISTIC_FALLBACK",
      promptHash,
      responseHash: sha256Hex(blockedText),
    };
  }

  // Deterministic precomputed numerical claims tied directly to authoritative context
  const claims: AIExplanationResponse["numericalClaims"] = [
    {
      value: formatInrPaise(params.context.sixBalances.verifiedDepositedBalancePaise),
      sourceReference: "ledger.verified_deposited_balance",
      provenance: "PARTNER_VERIFIED",
    },
    {
      value: formatInrPaise(params.context.sixBalances.selfReportedSavingsPaise),
      sourceReference: "calendar.self_reported_savings",
      provenance: "SELF_REPORTED",
    },
    {
      value: formatInrPaise(params.context.sixBalances.availableEmergencyBalancePaise),
      sourceReference: "emergency.available_balance",
      provenance: "PARTNER_VERIFIED",
    },
  ];

  const primaryGoal = params.context.activeGoals[0];
  if (primaryGoal) {
    claims.push({
      value: formatInrPaise(primaryGoal.requiredDailyPaise),
      sourceReference: `goal(${primaryGoal.goalName}).required_daily`,
      provenance: "SYSTEM_CALCULATED",
    });
    claims.push({
      value: formatInrPaise(primaryGoal.affordableDailyPaise),
      sourceReference: `goal(${primaryGoal.goalName}).affordable_daily_70pct`,
      provenance: "ESTIMATED",
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const sdkRes = await generateWithGeminiSDK({
        requestId: `ai-${promptHash.slice(0, 10)}`,
        systemInstruction:
          "You are the read-only SURE SAVINGS explainer. Never invent numbers, promise guaranteed returns, or propose ledger mutations. Distinguish self-reported savings from partner-verified funds.",
        userContents: `Answer in language "${params.context.language}". Context: ${JSON.stringify(params.context)}. User question: "${sanitizedQuestion}"`,
        maxOutputTokens: 320,
        temperature: 0.2,
      });
      const candidateText = sdkRes.text.trim();
      if (sdkRes.ok && candidateText && !GUARANTEED_RETURN_PATTERNS.some((rx) => rx.test(candidateText))) {
        return {
          explanation: candidateText,
          numericalClaims: claims,
          unsupportedClaimsDetected: false,
          requiresUserReview: false,
          mode: "GEMINI_API",
          modelUsed: sdkRes.modelUsed,
          promptHash,
          responseHash: sha256Hex(candidateText),
        };
      }
    } catch {
      // Fall back cleanly to deterministic summary without interrupting core platform.
    }
  }

  // Deterministic multilingual fallback (zero hallucinations, exact provenance)
  const fallback = buildDeterministicExplanation(params.context, sanitizedQuestion);
  return {
    explanation: fallback,
    numericalClaims: claims,
    unsupportedClaimsDetected: false,
    requiresUserReview: false,
    mode: "DETERMINISTIC_FALLBACK",
    promptHash,
    responseHash: sha256Hex(fallback),
  };
}

function buildDeterministicExplanation(ctx: AIReadOnlyContext, question: string): string {
  const verified = formatInrPaise(ctx.sixBalances.verifiedDepositedBalancePaise);
  const selfRep = formatInrPaise(ctx.sixBalances.selfReportedSavingsPaise);
  const emergency = formatInrPaise(ctx.sixBalances.availableEmergencyBalancePaise);
  const locked = formatInrPaise(ctx.sixBalances.lockedCommitmentBalancePaise);
  const recOut = formatInrPaise(ctx.receivablesOutstandingPaise);
  const goal = ctx.activeGoals[0];

  if (ctx.language === "bn") {
    return `যাচাইকৃত জমা: ${verified} (Partner/Simulated), নিজের লেখা সঞ্চয়: ${selfRep} (Self-reported), জরুরি তহবিল: ${emergency}, সুরক্ষিত প্রতিশ্রুতি: ${locked} এবং বকেয়া প্রাপ্য: ${recOut}।${
      goal
        ? ` সক্রিয় লক্ষ্য "${goal.goalName}": দৈনিক প্রয়োজন ${formatInrPaise(goal.requiredDailyPaise)} এবং ৭০% উদ্বৃত্ত নিয়ম অনুযায়ী সামর্থ্য ${formatInrPaise(goal.affordableDailyPaise)} (${goal.feasibility})।`
        : ""
    } (Read-only explanation for: "${question}")`;
  }

  if (ctx.language === "hi") {
    return `सत्यापित जमा: ${verified}, स्वयं-घोषित बचत: ${selfRep}, आपातकालीन फंड: ${emergency}, लॉक की गई प्रतिबद्धता: ${locked} और बकाया प्राप्य: ${recOut}।${
      goal
        ? ` सक्रिय लक्ष्य "${goal.goalName}": दैनिक आवश्यकता ${formatInrPaise(goal.requiredDailyPaise)} और 70% अधिशेष नियम के अनुसार क्षमता ${formatInrPaise(goal.affordableDailyPaise)} (${goal.feasibility})।`
        : ""
    } (Read-only explanation for: "${question}")`;
  }

  return `Read-only summary: Your partner-verified balance is ${verified}, separate from your ${selfRep} in self-reported calendar tracking. Your emergency reserve holds ${emergency}, locked commitments hold ${locked}, and Money to Receive has ${recOut} outstanding.${
    goal
      ? ` For "${goal.goalName}", the mathematical daily target is ${formatInrPaise(goal.requiredDailyPaise)} against an estimated 70%-surplus affordable pace of ${formatInrPaise(goal.affordableDailyPaise)} (Status: ${goal.feasibility}).`
      : ""
  }`;
}
