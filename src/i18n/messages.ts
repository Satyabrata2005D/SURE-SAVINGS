export type SupportedLocale = "en" | "bn" | "hi";

export const LOCALE_LABELS: Record<SupportedLocale, string> = {
  en: "English",
  bn: "বাংলা",
  hi: "हिन्दी",
};

export interface LocaleCatalog {
  brand: string;
  tagline: string;
  nav: {
    overview: string;
    ecosystem: string;
    portal: string;
    admin: string;
    signIn: string;
    signUp: string;
    requestDemo: string;
  };
  hero: {
    eyebrow: string;
    headlineLine1: string;
    headlineLine2: string;
    subtitle: string;
    scrollCue: string;
    demoBadge: string;
  };
  balances: {
    plannedAllocation: string;
    plannedAllocationDesc: string;
    selfReportedSavings: string;
    selfReportedSavingsDesc: string;
    pendingDeposit: string;
    pendingDepositDesc: string;
    verifiedDeposit: string;
    verifiedDepositDesc: string;
    availableEmergency: string;
    availableEmergencyDesc: string;
    lockedCommitment: string;
    lockedCommitmentDesc: string;
    outstanding: string;
    partialPayment: string;
  };
  portalNav: {
    dashboard: string;
    earnings: string;
    transactions: string;
    bills: string;
    spending: string;
    incomeGap: string;
    subscriptions: string;
    reports: string;
    goals: string;
    emergency: string;
    receivables: string;
    analytics: string;
    ai: string;
    notifications: string;
    support: string;
    settings: string;
    logout: string;
  };
  common: {
    save: string;
    cancel: string;
    create: string;
    submit: string;
    loading: string;
    modelABanner: string;
    selfReportedTag: string;
    simulatedTag: string;
    verifiedTag: string;
    yesReceived: string;
    noNotReceived: string;
    partialPayment: string;
    sendReminder: string;
  };
}

export const MESSAGES: Record<SupportedLocale, LocaleCatalog> = {
  en: {
    brand: "SURE SAVINGS",
    tagline: "Smart Income Buffer",
    nav: {
      overview: "Overview",
      ecosystem: "Ecosystem",
      portal: "Portal",
      admin: "Admin",
      signIn: "Sign in",
      signUp: "Sign up",
      requestDemo: "Explore demo",
    },
    hero: {
      eyebrow: "SMART INCOME BUFFER",
      headlineLine1: "A calmer standard",
      headlineLine2: "for goal-protected savings",
      subtitle:
        "Turn irregular daily earnings into customer-defined savings goals, dynamic 70% surplus daily targets, isolated emergency reserves, and structured receivables tracking.",
      scrollCue: "Scroll to explore",
      demoBadge: "DEMONSTRATION FIXTURE · MODEL A TRACKING & SANDBOX",
    },
    balances: {
      plannedAllocation: "Planned allocation",
      plannedAllocationDesc: "Customer-defined target split across categories (planning only).",
      selfReportedSavings: "Self-reported savings",
      selfReportedSavingsDesc: "Manual daily calendar entries logged by customer (non-custodial).",
      pendingDeposit: "Pending deposit",
      pendingDepositDesc: "Deposit intent awaiting provider confirmation.",
      verifiedDeposit: "Verified deposited balance",
      verifiedDepositDesc: "Double-entry custody mirror confirmed by provider (Simulated in Model A).",
      availableEmergency: "Available emergency balance",
      availableEmergencyDesc: "Separate instant reserve untouched by commitment locks.",
      lockedCommitment: "Locked commitment balance",
      lockedCommitmentDesc: "Protected goal reserve governed by cooling-off & dual approval.",
      outstanding: "Outstanding",
      partialPayment: "Partial payment",
    },
    portalNav: {
      dashboard: "Overview",
      earnings: "Daily Earnings",
      transactions: "Transactions",
      bills: "Bills & EMIs",
      spending: "Spending & Heatmap",
      incomeGap: "Income Gap",
      subscriptions: "Subscriptions",
      reports: "Monthly Report",
      goals: "Goals & Calendar",
      emergency: "Emergency Shield",
      receivables: "Client Payments",
      analytics: "Analytics & What-If",
      ai: "AI Advisor",
      notifications: "Notifications",
      support: "Support",
      settings: "Settings & KYC",
      logout: "Sign out",
    },
    common: {
      save: "Save",
      cancel: "Cancel",
      create: "Create",
      submit: "Submit",
      loading: "Loading…",
      modelABanner:
        "Model A Mode: Your money remains in your own bank. Events marked SIMULATED or SELF-REPORTED are separate from live regulated custody.",
      selfReportedTag: "SELF-REPORTED",
      simulatedTag: "SIMULATED",
      verifiedTag: "PARTNER-VERIFIED",
      yesReceived: "YES (Received)",
      noNotReceived: "NO (Unpaid)",
      partialPayment: "Partial",
      sendReminder: "Preview & Send Reminder",
    },
  },
  bn: {
    brand: "SURE SAVINGS",
    tagline: "স্মার্ট ইনকাম বাফার",
    nav: {
      overview: "সারসংক্ষেপ",
      ecosystem: "ইকোসিস্টেম",
      portal: "পোর্টাল",
      admin: "অ্যাডমিন",
      signIn: "সাইন ইন",
      signUp: "সাইন আপ",
      requestDemo: "ডেমো দেখুন",
    },
    hero: {
      eyebrow: "স্মার্ট ইনকাম বাফার",
      headlineLine1: "একটি শান্ত ও স্পষ্ট মানদণ্ড",
      headlineLine2: "সুরক্ষিত লক্ষ্য-ভিত্তিক সঞ্চয়ের জন্য",
      subtitle:
        "প্রতিদিনের অনিয়মিত আয়কে আপনার নিজের তৈরি সঞ্চয় লক্ষ্য, ৭০% উদ্বৃত্ত নিয়মভিত্তিক দৈনিক লক্ষ্য, আলাদা জরুরি তহবিল এবং প্রাপ্য হিসাব ব্যবস্থায় রূপান্তর করুন।",
      scrollCue: "দেখতে স্ক্রল করুন",
      demoBadge: "ডেমো প্রদর্শনী · মডেল A ট্র্যাকিং ও স্যান্ডবক্স",
    },
    balances: {
      plannedAllocation: "পরিকল্পিত বরাদ্দ",
      plannedAllocationDesc: "গ্রাহকের নির্ধারিত খাতভিত্তিক পরিকল্পনা (শুধু পরিকল্পনা)।",
      selfReportedSavings: "নিজের লেখা সঞ্চয়",
      selfReportedSavingsDesc: "গ্রাহকের নিজে লেখা দৈনিক সঞ্চয়ের হিসাব (ব্যাংক জমা নয়)।",
      pendingDeposit: "জমা অপেক্ষমাণ",
      pendingDepositDesc: "প্রোভাইডারের চূড়ান্ত নিশ্চয়তার অপেক্ষায় থাকা জমা।",
      verifiedDeposit: "যাচাইকৃত জমা",
      verifiedDepositDesc: "প্রোভাইডার দ্বারা নিশ্চিতকৃত ডাবল-এন্ট্রি জমা (মডেল A-তে সিমুলেটেড)।",
      availableEmergency: "ব্যবহারযোগ্য জরুরি সঞ্চয়",
      availableEmergencyDesc: "সুরক্ষিত লকের বাইরে থাকা তাৎক্ষণিক জরুরি তহবিল।",
      lockedCommitment: "সুরক্ষিত প্রতিশ্রুতিবদ্ধ অর্থ",
      lockedCommitmentDesc: "কুলিং-অফ ও দ্বৈত অনুমোদন দ্বারা নিয়ন্ত্রিত সুরক্ষিত সঞ্চয়।",
      outstanding: "বকেয়া",
      partialPayment: "আংশিক পরিশোধ",
    },
    portalNav: {
      dashboard: "ড্যাশবোর্ড",
      earnings: "দৈনিক আয়",
      transactions: "লেনদেন",
      bills: "বিল ও ইএমআই",
      spending: "খরচ ও হিটম্যাপ",
      incomeGap: "আয়-বিরতি",
      subscriptions: "সাবস্ক্রিপশন",
      reports: "মাসিক রিপোর্ট",
      goals: "লক্ষ্য ও ক্যালেন্ডার",
      emergency: "জরুরি তহবিল",
      receivables: "পাওনা টাকা (Collect)",
      analytics: "বিশ্লেষণ ও হোয়াট-ইফ",
      ai: "AI উপদেষ্টা",
      notifications: "বিজ্ঞপ্তি",
      support: "সহায়তা",
      settings: "সেটিংস ও KYC",
      logout: "লগ আউট",
    },
    common: {
      save: "সংরক্ষণ করুন",
      cancel: "বাতিল",
      create: "তৈরি করুন",
      submit: "জমা দিন",
      loading: "লোড হচ্ছে…",
      modelABanner:
        "মডেল A মোড: আপনার টাকা আপনার নিজের ব্যাংকেই থাকে। SIMULATED বা SELF-REPORTED হিসাব আসল ব্যাংক জমার থেকে আলাদা।",
      selfReportedTag: "স্ব-প্রতিবেদিত",
      simulatedTag: "সিমুলেটেড",
      verifiedTag: "যাচাইকৃত",
      yesReceived: "হ্যাঁ (পাওয়া গেছে)",
      noNotReceived: "না (বকেয়া)",
      partialPayment: "আংশিক",
      sendReminder: "রিমাইন্ডার প্রিভিউ ও পাঠান",
    },
  },
  hi: {
    brand: "SURE SAVINGS",
    tagline: "स्मार्ट इनकम बफर",
    nav: {
      overview: "सारांश",
      ecosystem: "इकोसिस्टम",
      portal: "पोर्टल",
      admin: "एडमिन",
      signIn: "साइन इन",
      signUp: "साइन अप",
      requestDemo: "डेमो देखें",
    },
    hero: {
      eyebrow: "स्मार्ट इनकम बफर",
      headlineLine1: "एक शांत और स्पष्ट मानक",
      headlineLine2: "लक्ष्य-सुरक्षित बचत के लिए",
      subtitle:
        "अनियमित दैनिक आय को अपने द्वारा बनाए गए बचत लक्ष्यों, 70% अधिशेष नियम आधारित दैनिक लक्ष्य, अलग आपातकालीन फंड और प्राप्य खाते में बदलें।",
      scrollCue: "देखने के लिए स्क्रॉल करें",
      demoBadge: "डेमो प्रदर्शन · मॉडल A ट्रैकिंग और सैंडबॉक्स",
    },
    balances: {
      plannedAllocation: "नियोजित आवंटन",
      plannedAllocationDesc: "ग्राहक द्वारा तय श्रेणी-वार लक्ष्य योजना (केवल योजना)।",
      selfReportedSavings: "स्वयं घोषित बचत",
      selfReportedSavingsDesc: "ग्राहक द्वारा कैलेंडर में दर्ज दैनिक बचत (गैर-कस्टोडियल)।",
      pendingDeposit: "जमा लंबित",
      pendingDepositDesc: "प्रदाता की अंतिम पुष्टि की प्रतीक्षा में जमा निर्देश।",
      verifiedDeposit: "सत्यापित जमा",
      verifiedDepositDesc: "डबल-एंट्री लेज़र द्वारा सत्यापित राशि (मॉडल A में सिमुलेटेड)।",
      availableEmergency: "उपलब्ध आपातकालीन राशि",
      availableEmergencyDesc: "लॉक की गई प्रतिबद्धताओं से अलग त्वरित आपातकालीन फंड।",
      lockedCommitment: "लॉक की गई प्रतिबद्ध राशि",
      lockedCommitmentDesc: "कूलिंग-ऑफ़ और दोहरी मंजूरी से सुरक्षित बचत।",
      outstanding: "बकाया",
      partialPayment: "आंशिक भुगतान",
    },
    portalNav: {
      dashboard: "डैशबोर्ड",
      earnings: "दैनिक आय",
      transactions: "लेन-देन",
      bills: "बिल व ईएमआई",
      spending: "खर्च व हीटमैप",
      incomeGap: "आय अंतराल",
      subscriptions: "सब्सक्रिप्शन",
      reports: "मासिक रिपोर्ट",
      goals: "लक्ष्य व कैलेंडर",
      emergency: "आपातकालीन फंड",
      receivables: "मिलने वाला पैसा",
      analytics: "विश्लेषण व व्हाट-इफ",
      ai: "AI सलाहकार",
      notifications: "सूचनाएँ",
      support: "सहायता",
      settings: "सेटिंग्स व KYC",
      logout: "साइन आउट",
    },
    common: {
      save: "सहेजें",
      cancel: "रद्द करें",
      create: "बनाएँ",
      submit: "जमा करें",
      loading: "लोड हो रहा है…",
      modelABanner:
        "मॉडल A मोड: आपका पैसा आपके अपने बैंक खाते में रहता है। SIMULATED या SELF-REPORTED प्रविष्टियाँ वास्तविक बैंक जमा से अलग हैं।",
      selfReportedTag: "स्व-घोषित",
      simulatedTag: "सिमुलेटेड",
      verifiedTag: "सत्यापित",
      yesReceived: "हाँ (प्राप्त)",
      noNotReceived: "नहीं (बकाया)",
      partialPayment: "आंशिक",
      sendReminder: "रिमाइंडर पूर्वावलोकन व भेजें",
    },
  },
};

export function getMessages(locale: string | undefined | null): LocaleCatalog {
  if (locale === "bn") return MESSAGES.bn;
  if (locale === "hi") return MESSAGES.hi;
  return MESSAGES.en;
}
