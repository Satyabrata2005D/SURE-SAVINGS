import type { SupportedLocale } from "@/i18n/messages";
import type { FeatureAvailabilityStatus } from "../chatbot.config";

export interface ChatPageContext {
  routeId: string;
  pageTitle: string;
  pagePurpose: string;
  helpArticleId: string;
  locale: SupportedLocale;
  availableActions: string[];
  featureAvailability: Record<string, FeatureAvailabilityStatus>;
}

export const GLOBAL_FEATURE_AVAILABILITY: Record<string, FeatureAvailabilityStatus> = {
  customerRegistrationAndId: "AVAILABLE",
  mobileOtpVerification: "SANDBOX_ONLY",
  tokenizedKycSubmission: "REQUIRES_VERIFICATION",
  guidedOnboardingSetup: "AVAILABLE",
  dynamicSavingsGoals: "AVAILABLE",
  recursiveCategoryTree: "AVAILABLE",
  customerIncomeAndExpenses: "AVAILABLE",
  affordability70PercentRule: "AVAILABLE",
  dailySavingsCalendarSelfReported: "AVAILABLE",
  separateEmergencyPockets: "AVAILABLE",
  protectedCommitmentsAndCooldown: "AVAILABLE",
  moneyToReceiveLedger: "AVAILABLE",
  analyticsWhatIfSimulator: "AVAILABLE",
  reportsExportCsvXlsxPdf: "AVAILABLE",
  setuAccountAggregator: "SANDBOX_ONLY",
  livePartnerBankCustody: "REQUIRES_REGULATED_PARTNER",
  liveHumanChatTransfer: "DISABLED",
  multilingualUiEnBnHi: "AVAILABLE",
};

interface RouteDescriptor {
  routeId: string;
  match: (pathname: string) => boolean;
  pageTitle: string;
  pagePurpose: string;
  helpArticleId: string;
  availableActions: string[];
  featureAvailability: Record<string, FeatureAvailabilityStatus>;
}

const ROUTE_DESCRIPTORS: RouteDescriptor[] = [
  {
    routeId: "home",
    match: (p) => p === "/",
    pageTitle: "SURE SAVINGS Homepage (Smart Income Buffer)",
    pagePurpose:
      "Introduces SURE SAVINGS (Smart Income Buffer), explains how variable income turns into goal-protected daily savings targets, lets users test the interactive 70% surplus calculator, and provides Sign in and Sign up links.",
    helpArticleId: "product-overview",
    availableActions: [
      "Explore product overview and ecosystem flow",
      "Test interactive 70% rule sandbox calculator",
      "Sign in to an existing customer account (/auth/login)",
      "Sign up for new customer registration (/auth/register)",
    ],
    featureAvailability: {
      publicOverview: "AVAILABLE",
      interactiveFormulaSandbox: "AVAILABLE",
      signIn: "AVAILABLE",
      signUp: "AVAILABLE",
    },
  },
  {
    routeId: "auth-register",
    match: (p) => p.startsWith("/auth/register"),
    pageTitle: "New Customer Sign Up & Account Registration",
    pagePurpose:
      "Allows a new customer to register with legal name, mobile OTP, email, address, profession category, income range, tokenized KYC document reference, and DPDP consent to generate a unique SS-* Customer ID.",
    helpArticleId: "registration",
    availableActions: [
      "Upload optional profile photo",
      "Enter legal name (locked once created per account rules)",
      "Verify +91 mobile number via OTP",
      "Choose profession category and starting income range",
      "Submit tokenized KYC reference (PAN/Voter ID/DL/Passport/DigiLocker token — never raw 12-digit Aadhaar)",
      "Generate SS-* Customer ID and launch 11-step Guided Setup",
    ],
    featureAvailability: {
      accountCreation: "AVAILABLE",
      mobileOtpVerification: "SANDBOX_ONLY",
      tokenizedKycSubmission: "REQUIRES_VERIFICATION",
    },
  },
  {
    routeId: "auth-login",
    match: (p) => p.startsWith("/auth/login"),
    pageTitle: "Customer Sign In",
    pagePurpose:
      "Authenticates returning customers using their registered mobile number, email address, or SS-* Customer ID with Password or Mobile OTP.",
    helpArticleId: "authentication",
    availableActions: [
      "Switch between Phone/Email + Password and Mobile OTP Sign-In",
      "Resume incomplete 11-step onboarding if not yet finished",
      "Navigate to New Registration (/auth/register) if you do not have an account yet",
    ],
    featureAvailability: {
      passwordLogin: "AVAILABLE",
      mobileOtpLogin: "SANDBOX_ONLY",
    },
  },
  {
    routeId: "app-onboarding",
    match: (p) => p.startsWith("/app/onboarding"),
    pageTitle: "11-Step Guided Personal Setup",
    pagePurpose:
      "Step-by-step workspace builder collecting customer-defined profile details, KYC status, income sources, custom expenses, protected cash floor, first goal, categories, optional participants, emergency pockets, and receivables.",
    helpArticleId: "onboarding",
    availableActions: [
      "Jump between Steps 1 to 11",
      "Save & Continue Later to persist your exact step across sessions",
      "Configure zero-income or variable income sources",
      "Review summary in Step 11 and Activate personalized dashboard",
    ],
    featureAvailability: {
      saveAndResumeLater: "AVAILABLE",
      optionalSectionSkipping: "AVAILABLE",
      guidedActivation: "AVAILABLE",
    },
  },
  {
    routeId: "app-dashboard",
    match: (p) => p.startsWith("/app/dashboard"),
    pageTitle: "Customer Dashboard Overview",
    pagePurpose:
      "Shows the logged-in customer's six separate financial balances, personal savings goals progress, daily saving target calculator, voice/manual quick saving logger, emergency fund status, protected commitment summary, and Money to Receive totals.",
    helpArticleId: "dashboard",
    availableActions: [
      "Inspect all 6 separated balance categories",
      "Create your first savings goal or jump to Goals & Calendar",
      "Log a manual daily self-reported calendar saving",
      "Use Voice Entry in English, Bengali, or Hindi",
      "Review Protected Commitment & Money to Receive summaries",
    ],
    featureAvailability: {
      sixBalanceTaxonomy: "AVAILABLE",
      selfReportedCalendarLogging: "AVAILABLE",
      multilingualVoiceParser: "AVAILABLE",
      verifiedPartnerCustody: "REQUIRES_REGULATED_PARTNER",
    },
  },
  {
    routeId: "app-goals",
    match: (p) => p === "/app/goals" || p === "/app/goals/",
    pageTitle: "Dynamic Savings Goals",
    pagePurpose:
      "Lists all active, draft, paused, extended, or completed savings goals created by the customer and lets you create new goal plans.",
    helpArticleId: "goals",
    availableActions: [
      "Create a new custom savings goal with target amount, start date, and end date",
      "Inspect goal completion progress and remaining daily pace",
      "Open an individual goal workspace to build category trees and record calendar entries",
    ],
    featureAvailability: {
      unlimitedCustomerGoals: "AVAILABLE",
      statusTransitions: "AVAILABLE",
    },
  },
  {
    routeId: "app-goal-detail",
    match: (p) => p.startsWith("/app/goals/"),
    pageTitle: "Goal Workspace, Recursive Categories & Daily Savings Calendar",
    pagePurpose:
      "Manages one specific goal: hierarchical categories & subcategories, target allocation validation, priority filling preview, optional family participants, Asia/Kolkata daily savings calendar, and recovery/deadline extension.",
    helpArticleId: "calendar",
    availableActions: [
      "Add, rename, or archive root categories and nested subcategories",
      "Save leaf category allocations without double-counting parents",
      "Run Priority Fill Preview (Essential -> Important -> Desirable)",
      "Add or remove optional family/goal participants",
      "Log daily self-reported savings and inspect Saved / Partial / Missed / Above-Target days",
      "Pause, Resume, or Extend goal deadline under Recovery Mode",
    ],
    featureAvailability: {
      recursiveCategoryTree: "AVAILABLE",
      allocationValidation: "AVAILABLE",
      dailySavingsCalendar: "AVAILABLE",
      priorityFillPreview: "AVAILABLE",
      recoveryMode: "AVAILABLE",
    },
  },
  {
    routeId: "app-income",
    match: (p) => p.startsWith("/app/income"),
    pageTitle: "Income Management, Protected Cash Floor & Affordability",
    pagePurpose:
      "Records your own income sources, actual earnings entries, customer-defined expenses, committed obligations, and protected cash floor so the 70% surplus rule calculates realistic daily savings capacity, plus Setu AA sandbox observations.",
    helpArticleId: "income",
    availableActions: [
      "Add, edit, or archive Daily/Weekly/Monthly/Quarterly/Yearly/Irregular income sources",
      "Log actual earnings entries",
      "Update Protected Cash Floor (C) and Obligations (K)",
      "Add, edit, or archive custom recurring/one-time expenses",
      "Grant or revoke read-only Setu Account Aggregator sandbox consent",
    ],
    featureAvailability: {
      incomeAndExpenseCrud: "AVAILABLE",
      cashFloorAnd70Rule: "AVAILABLE",
      setuAccountAggregator: "SANDBOX_ONLY",
    },
  },
  {
    routeId: "app-emergency",
    match: (p) => p.startsWith("/app/emergency"),
    pageTitle: "Emergency Fund Pockets",
    pagePurpose:
      "Maintains custom emergency reserve pockets strictly separated from locked goal commitments with instant access and zero admin approval needed.",
    helpArticleId: "emergency-fund",
    availableActions: [
      "Create, edit, or archive custom emergency pockets",
      "Withdraw available emergency balance instantly with a reason",
      "Review emergency reserve ledger history",
    ],
    featureAvailability: {
      separateEmergencyPockets: "AVAILABLE",
      instantEmergencyWithdrawal: "AVAILABLE",
      partnerSimulatedCustody: "SANDBOX_ONLY",
    },
  },
  {
    routeId: "app-commitments",
    match: (p) => p.startsWith("/app/commitments"),
    pageTitle: "Protected Commitments & Early Unlock Review",
    pagePurpose:
      "Lets customers lock eligible goal plans to prevent impulse withdrawals, preview exact daily-target impact before early unlocking, handle medical emergency fast-track or 24-hour cooling-off, and configure scheduled bill-date releases.",
    helpArticleId: "protected-commitments",
    availableActions: [
      "Create a protected commitment against an active goal",
      "Preview how an early withdrawal increases required daily savings",
      "Submit an early unlock request (24h cooling-off or verified medical emergency route)",
      "Add scheduled bill-date releases",
    ],
    featureAvailability: {
      protectedCommitmentsLock: "AVAILABLE",
      withdrawalImpactPreview: "AVAILABLE",
      coolingOffAndDualApproval: "AVAILABLE",
      liveBankPayoutExecution: "REQUIRES_REGULATED_PARTNER",
    },
  },
  {
    routeId: "app-receivables",
    match: (p) => p.startsWith("/app/receivables"),
    pageTitle: "Money to Receive (Receivables Ledger)",
    pagePurpose:
      "Tracks money owed to you by tuition students, tenants, business buyers, or friends/relatives using unique REC-* codes, recurring schedules, YES/NO/PARTIAL actions, automatic carry-forward (O + D - P - A), guardian-safe reminders, and exports.",
    helpArticleId: "receivables",
    availableActions: [
      "Create new payer account with payment purpose, frequency, and expected amount",
      "Record YES (full payment), PARTIAL payment, or NO (unpaid carry-forward)",
      "Configure minor/student guardian contact routing for safe reminders",
      "Search or filter by REC-* code, name, phone, or purpose",
      "Preview reminder message before sending and export CSV / XLSX / PDF",
    ],
    featureAvailability: {
      receivablesCrudAndCarryForward: "AVAILABLE",
      guardianSafeReminders: "AVAILABLE",
      upiAutoPaymentMatching: "SANDBOX_ONLY",
    },
  },
  {
    routeId: "app-analytics",
    match: (p) => p.startsWith("/app/analytics"),
    pageTitle: "Analytics & What-If Scenario Simulator",
    pagePurpose:
      "Displays live goal completion progress from your database records and lets you test What-If changes to income, expenses, cash floor, goal target, or horizon without altering saved data.",
    helpArticleId: "analytics",
    availableActions: [
      "Inspect customer goal completion trajectories",
      "Simulate What-If changes under the 70% surplus affordability model",
    ],
    featureAvailability: {
      liveCustomerAnalytics: "AVAILABLE",
      whatIfSimulator: "AVAILABLE",
    },
  },
  {
    routeId: "app-reports",
    match: (p) => p.startsWith("/app/reports"),
    pageTitle: "Reports, Ledger Journals & Export Centre",
    pagePurpose:
      "Displays your six balances alongside immutable double-entry ledger journal history and generates downloadable CSV, XLSX, or PDF statements.",
    helpArticleId: "reports",
    availableActions: [
      "Inspect double-entry debit/credit journal postings",
      "Generate and download CSV, XLSX, or PDF exports",
    ],
    featureAvailability: {
      ledgerJournalViewer: "AVAILABLE",
      exportCenterCsvXlsxPdf: "AVAILABLE",
    },
  },
  {
    routeId: "app-ai",
    match: (p) => p.startsWith("/app/ai"),
    pageTitle: "Read-Only AI Financial Coach",
    pagePurpose:
      "Explains your precomputed ledger and affordability figures in plain language without ledger write privileges.",
    helpArticleId: "analytics",
    availableActions: [
      "Ask read-only questions about your six balances and goal pacing",
    ],
    featureAvailability: {
      readOnlyFinancialCoach: "AVAILABLE",
    },
  },
  {
    routeId: "app-notifications",
    match: (p) => p.startsWith("/app/notifications"),
    pageTitle: "Notifications & Ledger Alerts",
    pagePurpose:
      "Shows system alerts for goal activations, deposit intents, cooling-off/unlock decisions, and receivable events.",
    helpArticleId: "notifications",
    availableActions: ["Read system alerts and mark notifications as read"],
    featureAvailability: {
      inAppNotifications: "AVAILABLE",
    },
  },
  {
    routeId: "app-support",
    match: (p) => p.startsWith("/app/support"),
    pageTitle: "Customer Support Tickets & Direct Helpline",
    pagePurpose:
      "Submits auditable TKT-* customer support tickets for KYC, withdrawal assistance, or ledger queries alongside official SURE SAVINGS helpline details.",
    helpArticleId: "support",
    availableActions: [
      "Open a support ticket with priority level",
      "Call customer care (+91 94664 95878) or email suresavings2005@gmail.com",
    ],
    featureAvailability: {
      supportTickets: "AVAILABLE",
      directPhoneAndEmail: "AVAILABLE",
      liveChatTransfer: "DISABLED",
    },
  },
  {
    routeId: "app-privacy",
    match: (p) => p.startsWith("/app/privacy"),
    pageTitle: "Privacy & DPDP Consent Controls",
    pagePurpose:
      "Manages purpose-specific DPDP Act 2023 processing consents and lets customers submit data access, correction, or erasure rights requests.",
    helpArticleId: "privacy",
    availableActions: [
      "Review and toggle optional processing consents",
      "Submit a DPDP rights request",
    ],
    featureAvailability: {
      dpdpConsentControls: "AVAILABLE",
    },
  },
  {
    routeId: "app-settings",
    match: (p) => p.startsWith("/app/settings"),
    pageTitle: "Settings, Profile & Tokenized KYC",
    pagePurpose:
      "Updates profile photo, profession background, salary range, address, interface language (English, Bengali, Hindi), and tokenized KYC document verification without exposing raw Aadhaar numbers.",
    helpArticleId: "settings",
    availableActions: [
      "Switch between English, বাংলা, and हिन्दी",
      "Update profile photo, occupation, salary range, and address",
      "Submit approved tokenized KYC verification (PAN/Voter ID/DL/Passport/DigiLocker/Offline XML)",
    ],
    featureAvailability: {
      profileAndLanguageSettings: "AVAILABLE",
      legalNameLockedPerPolicy: "AVAILABLE",
      tokenizedKycSubmission: "REQUIRES_VERIFICATION",
    },
  },
];

export function resolveSafePageContext(
  pathname: string,
  locale: SupportedLocale = "en",
): ChatPageContext {
  const cleanPath = (pathname || "/").split("?")[0].split("#")[0].trim() || "/";
  const found =
    ROUTE_DESCRIPTORS.find((d) => d.match(cleanPath)) ?? ROUTE_DESCRIPTORS[0];

  return {
    routeId: found.routeId,
    pageTitle: found.pageTitle,
    pagePurpose: found.pagePurpose,
    helpArticleId: found.helpArticleId,
    locale,
    availableActions: [...found.availableActions],
    featureAvailability: { ...found.featureAvailability },
  };
}
