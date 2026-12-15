"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FileCheck2,
  Globe,
  Loader2,
  MailCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";
import { loadPlanDraft, clearPlanDraft } from "@/lib/onboardingDraft";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { SixDigitOtpInput } from "@/components/auth/SixDigitOtpInput";
import { normalizeEmailAddress, normalizeIndianPhoneE164 } from "@/infrastructure/auth/phone";

const PortalAmbientRibbonCanvas = dynamic(
  () =>
    import("@/components/three/PortalAmbientRibbonCanvas").then(
      (m) => m.PortalAmbientRibbonCanvas,
    ),
  { ssr: false, loading: () => <PortalAmbientRibbonFallback variant="auth" /> },
);

const PROFESSION_CATEGORIES = [
  {
    value: "Delivery partners",
    hint: "Zomato, Flipkart, medicine delivery and all other delivery work",
  },
  {
    value: "Private-sector salaried professionals",
    hint: "Engineers, architects, MBA professionals, chartered accountants",
  },
  {
    value: "Doctors",
    hint: "Especially doctors without fixed monthly income",
  },
  {
    value: "Business owners",
    hint: "Own business, such as pharmacy or retail trade",
  },
  {
    value: "Entrepreneurs",
    hint: "People building independent ventures",
  },
  {
    value: "Others",
    hint: "Tutors, gig freelancers, technicians, or anyone else",
  },
];

const INCOME_RANGES = [
  "₹0 (No fixed income yet)",
  "₹0 – ₹10,000 / month",
  "₹10,000 – ₹15,000 / month",
  "₹15,000 – ₹25,000 / month",
  "₹25,000 – ₹50,000 / month",
  "₹50,000+ / month",
];

type GovDocType =
  | "PAN"
  | "VOTER_ID"
  | "DRIVING_LICENCE"
  | "PASSPORT"
  | "DIGILOCKER_TOKEN"
  | "AADHAAR_OFFLINE_TOKEN";

function compressImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 224;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}

function rupeesToPaise(val: string): string {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return "0";
  return String(Math.round(num * 100));
}

function addDaysIso(startIso: string, days: number): string {
  const ms = new Date(`${startIso}T00:00:00Z`).getTime() + Math.max(1, days - 1) * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export default function CustomerRegisterPage() {
  const router = useRouter();
  const { locale, setLocale } = useLocale();
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const [form, setForm] = useState({
    fullLegalName: "",
    phone: "",
    email: "",
    password: "",
    professionGroup: PROFESSION_CATEGORIES[0].value,
    occupation: "",
    incomeRange: INCOME_RANGES[2],
    preferredLanguage: locale,
    addressLine1: "",
    city: "",
    district: "",
    state: "",
    pinCode: "",
    documentType: "PAN" as GovDocType,
    kycReferenceHint: "",
    kycDocFileName: "",
    profilePhotoDataUrl: "",
    consentProcessing: true,
    consentNotifications: true,
  });

  // REG-05 Backend 6-digit Email OTP verification
  const [emailChallengeId, setEmailChallengeId] = useState("");
  const [emailOtpInput, setEmailOtpInput] = useState("");
  const [emailOtpBusy, setEmailOtpBusy] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailMaskedInfo, setEmailMaskedInfo] = useState("");
  const [verifiedEmailProof, setVerifiedEmailProof] = useState("");
  const [emailAlreadyTaken, setEmailAlreadyTaken] = useState(false);

  // Optional GOAL-01..07 Starter Plan (hydrated from landing draft if available)
  const [includeGoal, setIncludeGoal] = useState(false);
  const [goalForm, setGoalForm] = useState({
    goalName: "",
    targetRupees: "",
    days: "30",
    startDate: todayIso,
    incomeFrequency: "DAILY" as "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY",
    avgPeriodIncomeRupees: "",
    essentialExpensesRupees: "",
    cashFloorRupees: "",
    categorySummary: "",
  });

  const [importedDraftBanner, setImportedDraftBanner] = useState(false);
  const [createdResult, setCreatedResult] = useState<{ customerCode: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const draft = loadPlanDraft();
    if (!draft) return;
    setImportedDraftBanner(true);
    setIncludeGoal(true);
    setGoalForm((prev) => ({
      ...prev,
      goalName: draft.goalName || prev.goalName,
      targetRupees: String(draft.goalTargetRupees || prev.targetRupees),
      days: String(draft.goalDays || 30),
      avgPeriodIncomeRupees: String(draft.monthlyIncomeRupees || prev.avgPeriodIncomeRupees),
      essentialExpensesRupees: String(draft.essentialExpensesRupees || prev.essentialExpensesRupees),
      cashFloorRupees: String(draft.protectedCashFloorRupees || prev.cashFloorRupees),
      incomeFrequency: "MONTHLY",
      categorySummary:
        draft.categories?.map((c) => `${c.categoryName}:${c.amountRupees}`).join(", ") ||
        prev.categorySummary,
    }));
  }, []);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageToAvatarDataUrl(file);
      setForm((prev) => ({ ...prev, profilePhotoDataUrl: compressed }));
    } catch {
      setError("Please select a valid PNG, JPEG, or WebP profile photo.");
    }
  }

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailCooldown]);

  function resetEmailVerification(clearEmail = false) {
    setEmailChallengeId("");
    setEmailOtpInput("");
    setEmailError(null);
    setEmailMaskedInfo("");
    setVerifiedEmailProof("");
    setEmailAlreadyTaken(false);
    if (clearEmail) {
      setForm((prev) => ({ ...prev, email: "" }));
    }
  }

  async function handleSendEmailOtp() {
    setError(null);
    setEmailError(null);
    setEmailAlreadyTaken(false);
    let normalized: string;
    try {
      normalized = normalizeEmailAddress(form.email);
    } catch {
      setEmailError("Enter a valid email address first (REG-05).");
      return;
    }

    setEmailOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, purpose: "REGISTER_EMAIL" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.error?.code === "EMAIL_EXISTS") {
          setEmailAlreadyTaken(true);
        }
        const retrySec = Number(json.error?.details?.retryAfterSeconds || 0);
        if (retrySec > 0) setEmailCooldown(retrySec);
        setEmailError(json.error?.message || "Could not send email verification code.");
        return;
      }
      setEmailChallengeId(json.data.challengeId);
      setEmailMaskedInfo(json.data.emailMasked);
      setEmailOtpInput("");
      setEmailCooldown(Number(json.data.cooldownSeconds || 60));
    } catch {
      setEmailError("Network error while sending email verification code.");
    } finally {
      setEmailOtpBusy(false);
    }
  }

  async function handleVerifyEmailOtp() {
    setError(null);
    setEmailError(null);
    if (!/^\d{6}$/.test(emailOtpInput.trim())) {
      setEmailError("Enter all 6 digits of your email verification code.");
      return;
    }

    setEmailOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/email-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email.trim().toLowerCase(),
          otpCode: emailOtpInput.trim(),
          purpose: "REGISTER_EMAIL",
          challengeId: emailChallengeId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setEmailError(json.error?.message || "Invalid email OTP code.");
        return;
      }
      setVerifiedEmailProof(json.data.verifiedEmailProof);
    } catch {
      setEmailError("Network error while verifying email code.");
    } finally {
      setEmailOtpBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!verifiedEmailProof) {
      setError("Verify your email address with the 6-digit Email OTP before creating your account.");
      return;
    }
    if (form.phone.trim()) {
      try {
        normalizeIndianPhoneE164(form.phone);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message.replace(/^PHONE_INVALID:\s*/, "")
            : "Enter a valid 10-digit Indian (+91) mobile number or leave it blank.",
        );
        return;
      }
    }

    if (/\d{12}/.test(form.kycReferenceHint.replace(/[\s-]/g, ""))) {
      setError(
        "UIDAI Policy (Q-06): Never type a raw 12-digit Aadhaar number. Use masked digits (e.g. TOKEN-XXXX-4321), DigiLocker token, PAN, Voter ID, Driving Licence, or Passport.",
      );
      return;
    }

    setLoading(true);
    try {
      const parsedCats = goalForm.categorySummary
        .split(",")
        .map((chunk) => {
          const [name, amt] = chunk.split(":").map((s) => s.trim());
          return name
            ? { categoryName: name, allocatedAmountPaise: rupeesToPaise(amt || "0") }
            : null;
        })
        .filter((x): x is { categoryName: string; allocatedAmountPaise: string } => Boolean(x));

      const payload: Record<string, unknown> = {
        fullLegalName: form.fullLegalName,
        phone: form.phone || undefined,
        email: form.email || undefined,
        password: form.password,
        professionGroup: form.professionGroup,
        occupation: form.occupation || undefined,
        incomeRange: form.incomeRange,
        preferredLanguage: form.preferredLanguage,
        addressLine1: form.addressLine1 || undefined,
        city: form.city || undefined,
        district: form.district || undefined,
        state: form.state || undefined,
        pinCode: form.pinCode || undefined,
        profilePhotoDataUrl: form.profilePhotoDataUrl || undefined,
        verifiedEmailProof,
        consents: {
          accountProcessing: true,
          notifications: form.consentNotifications,
        },
      };

      if (form.kycReferenceHint.trim().length >= 4) {
        payload.kycSubmission = {
          documentType: form.documentType,
          verificationMethod:
            form.documentType === "DIGILOCKER_TOKEN"
              ? "DIGILOCKER"
              : form.documentType === "AADHAAR_OFFLINE_TOKEN"
                ? "OFFLINE_XML_TOKEN"
                : "DOCUMENT_TOKEN",
          referenceHint: form.kycReferenceHint.trim(),
        };
      }

      if (includeGoal && goalForm.goalName.trim() && Number(goalForm.targetRupees) > 0) {
        const daysNum = Math.max(1, Math.min(3650, Number(goalForm.days) || 30));
        payload.initialPlan = {
          goalName: goalForm.goalName,
          targetAmountPaise: rupeesToPaise(goalForm.targetRupees),
          days: daysNum,
          startDate: goalForm.startDate,
          endDate: addDaysIso(goalForm.startDate, daysNum),
          incomeFrequency: goalForm.incomeFrequency,
          averagePeriodIncomePaise: rupeesToPaise(goalForm.avgPeriodIncomeRupees),
          essentialExpensesPaise: rupeesToPaise(goalForm.essentialExpensesRupees),
          protectedCashFloorPaise: rupeesToPaise(goalForm.cashFloorRupees),
          categories: parsedCats,
        };
      }

      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `reg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.error?.code === "EMAIL_EXISTS") {
          setEmailAlreadyTaken(true);
        }
        setError(json.error?.message ?? "Registration failed.");
        return;
      }

      clearPlanDraft();
      setLocale(form.preferredLanguage);
      setCreatedResult({
        customerCode: json.data.customerCode,
        name: form.fullLegalName,
      });
    } catch {
      setError("Network error during registration.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-7 text-[#1e1e1c]">
      <PortalAmbientRibbonCanvas variant="auth" />

      <div className="relative z-10 mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 rounded-full border border-white/75 bg-white/85 px-5 py-3 shadow-sm backdrop-blur-xl">
        <BrandLogo href="/" size="auth" priority />
        <div className="flex flex-wrap items-center gap-2">
          <Globe className="h-4 w-4 text-[#585c58]" aria-hidden="true" />
          {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                setLocale(code);
                setForm((prev) => ({ ...prev, preferredLanguage: code }));
              }}
              className={`min-h-[30px] rounded-full px-3 text-xs font-medium ${
                locale === code ? "bg-[#292f21] text-white" : "border border-black/10 bg-white text-[#585c58]"
              }`}
            >
              {LOCALE_LABELS[code]}
            </button>
          ))}
          <Link href="/auth/login" className="ml-1 text-xs font-medium text-[#485735] underline underline-offset-4">
            Back to Sign in
          </Link>
        </div>
      </div>

      <main id="main-content" className="ss-glass-light relative z-10 mx-auto mt-7 max-w-4xl rounded-[32px] p-6 sm:p-9">
        {createdResult ? (
          <div className="py-6 text-center space-y-5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#e6f3e0] text-[#485735]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#485735]">
                REG-09 · UNIQUE CUSTOMER ID GENERATED
              </p>
              <h1 className="mt-2 text-2xl font-light text-[#1e1e1c]">
                Welcome to SURE SAVINGS, <strong className="font-semibold">{createdResult.name}</strong>
              </h1>
              <div className="mt-4 inline-flex items-center gap-3 rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-6 py-3">
                <span className="text-xs text-[#585c58]">Your Unique Customer ID:</span>
                <span className="font-mono text-lg font-semibold text-[#292f21]">{createdResult.customerCode}</span>
              </div>
              <p className="mt-3 text-xs text-[#585c58]">
                Note: Per REG-12, your registered name is locked; profile photo, profession, and income range can be updated anytime inside Settings.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => router.push("/app/onboarding")}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#1e1e1c] px-7 text-xs font-semibold text-white hover:bg-[#292f21]"
              >
                <span>Start Guided Personal Setup (Step-by-Step)</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => router.push("/app/dashboard")}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-black/15 bg-white px-5 text-xs font-medium text-[#1e1e1c]"
              >
                <span>Go to Dashboard</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#686c68]">
              CUSTOMER ONBOARDING · REG-01 TO REG-13
            </p>
            <h1 className="mt-1.5 text-2xl font-normal tracking-tight text-[#1e1e1c]">
              Create your SURE SAVINGS account
            </h1>
            <p className="mt-1 text-xs text-[#585c58]">
              Generates your unique <span className="font-mono">SS-000000000X</span> ID with mobile OTP verification, tokenized KYC privacy (Q-06), and profession + income configuration starting from ₹0.
            </p>

            {importedDraftBanner && (
              <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-2.5 text-xs text-[#292f21]">
                <Sparkles className="h-4 w-4 shrink-0 text-[#485735]" aria-hidden="true" />
                <span>
                  Homepage starter goal detected and attached below. Your numbers save directly into PostgreSQL on submission.
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-6">
              {/* REG-01 Profile Photo + REG-02 Immutable Legal Name */}
              <div className="rounded-2xl border border-black/10 bg-white/80 p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#485735]/25 bg-[#ededd2] text-sm font-semibold text-[#292f21]">
                    {form.profilePhotoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={form.profilePhotoDataUrl} alt="Profile preview" className="h-full w-full object-cover" />
                    ) : (
                      <Camera className="h-6 w-6 text-[#485735]" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <p className="text-xs font-semibold text-[#1e1e1c]">
                      REG-01 · Profile Photo (Editable later per REG-11)
                    </p>
                    <input
                      id="reg-photo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoUpload}
                      className="block text-xs text-[#585c58] file:mr-3 file:rounded-full file:border-0 file:bg-[#292f21] file:px-3.5 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-[#485735]"
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-name" className="block text-xs font-medium text-[#1e1e1c]">
                      REG-02 · Full Legal Name *{" "}
                      <span className="text-[10.5px] font-normal text-[#7a3e28]">
                        (Locked after registration per REG-12)
                      </span>
                    </label>
                    <input
                      id="reg-name"
                      required
                      minLength={2}
                      value={form.fullLegalName}
                      onChange={(e) => setForm({ ...form, fullLegalName: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2.5 text-sm"
                      placeholder="Enter your official full name"
                    />
                  </div>

                  {/* Optional Contact Mobile Number (Editable later in Settings · Exclusive to 1 account) */}
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-phone" className="block text-xs font-medium text-[#1e1e1c]">
                      Mobile Number (+91){" "}
                      <span className="text-[10.5px] font-normal text-[#585c58]">
                        (Optional · Editable later in Settings · Exclusive to 1 account)
                      </span>
                    </label>
                    <div className="mt-1 flex gap-2">
                      <div className="flex items-center rounded-xl border border-black/15 bg-[#ededd2]/70 px-3 py-2 text-xs font-semibold text-[#292f21]">
                        🇮🇳 +91
                      </div>
                      <input
                        id="reg-phone"
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="flex-1 rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm shadow-xs focus:border-[#485735] focus:outline-none"
                        placeholder="9830012345 (optional)"
                      />
                    </div>
                  </div>

                  {/* REG-05 Permanent Email ID + Backend 6-digit Email OTP */}
                  <div className="sm:col-span-2 rounded-2xl border border-[#485735]/20 bg-gradient-to-br from-[#f8faf5] to-[#f1f5ec] p-4 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="reg-email" className="flex items-center gap-1.5 text-xs font-medium text-[#1e1e1c]">
                        <MailCheck className="h-3.5 w-3.5 text-[#485735]" />
                        <span>
                          REG-05 · Permanent Email ID &amp; 6-Digit OTP *{" "}
                          <span className="text-[10.5px] font-normal text-[#7a3e28]">
                            (Permanent · Cannot be edited after signup)
                          </span>
                        </span>
                      </label>
                      {verifiedEmailProof ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f3e0] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#292f21]">
                            <CheckCircle2 className="h-3 w-3 text-[#485735]" />
                            Email Verified ({emailMaskedInfo || "6-digit OTP"})
                          </span>
                          <button
                            type="button"
                            onClick={() => resetEmailVerification(false)}
                            className="text-[11px] font-medium text-[#485735] underline underline-offset-2"
                          >
                            Change
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10.5px] font-medium text-[#585c58]">Single-use · Exclusive to 1 account</span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <input
                        id="reg-email"
                        type="email"
                        required
                        disabled={Boolean(verifiedEmailProof)}
                        value={form.email}
                        onChange={(e) => {
                          setForm({ ...form, email: e.target.value });
                          if (emailChallengeId || verifiedEmailProof || emailAlreadyTaken || emailError) {
                            resetEmailVerification(false);
                          }
                        }}
                        className="flex-1 min-w-[200px] rounded-xl border border-black/15 bg-white px-3.5 py-2 text-sm shadow-xs focus:border-[#485735] focus:outline-none disabled:bg-[#f2f4ef]"
                        placeholder="you@example.com"
                      />
                      <button
                        type="button"
                        disabled={emailOtpBusy || Boolean(verifiedEmailProof) || emailCooldown > 0}
                        onClick={() => void handleSendEmailOtp()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#485735] bg-white px-4 py-2 text-xs font-medium text-[#292f21] transition hover:bg-[#ededd2] disabled:opacity-50"
                      >
                        {emailOtpBusy && !emailChallengeId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>
                          {emailCooldown > 0
                            ? `Resend in ${emailCooldown}s`
                            : emailChallengeId
                              ? "Resend Email OTP"
                              : "Send Email OTP"}
                        </span>
                      </button>
                    </div>

                    {emailAlreadyTaken && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#485735]/30 bg-white px-4 py-3 text-xs shadow-xs">
                        <div>
                          <p className="font-semibold text-[#1e1e1c]">Email ID Already Registered</p>
                          <p className="mt-0.5 text-[11.5px] text-[#585c58]">
                            This email ID is already taken. You need to sign in — you do not need to sign up.
                          </p>
                        </div>
                        <Link
                          href={`/auth/login?email=${encodeURIComponent(form.email.trim())}`}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#292f21] px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-[#485735]"
                        >
                          <span>Sign in instead</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    )}

                    {emailChallengeId && !verifiedEmailProof && (
                      <div className="rounded-xl border border-black/10 bg-white p-3 space-y-2.5">
                        <span className="block text-[11px] font-medium text-[#585c58]">
                          Enter 6-digit OTP sent to {emailMaskedInfo || "your inbox"} (max 5 attempts)
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          <SixDigitOtpInput
                            idPrefix="reg-email-otp"
                            label="Email verification OTP"
                            value={emailOtpInput}
                            onChange={setEmailOtpInput}
                            disabled={emailOtpBusy}
                            error={Boolean(emailError)}
                          />
                          <button
                            type="button"
                            disabled={emailOtpBusy || emailOtpInput.length !== 6}
                            onClick={() => void handleVerifyEmailOtp()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#292f21] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#485735] disabled:opacity-50"
                          >
                            {emailOtpBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>Verify Email OTP</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {emailError && (
                      <p role="alert" className="text-[11.5px] font-medium text-red-700">
                        {emailError}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="reg-pw" className="block text-xs font-medium text-[#1e1e1c]">
                      Password (min 8 chars) *
                    </label>
                    <input
                      id="reg-pw"
                      type="password"
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2.5 text-sm"
                      placeholder="Create a strong password"
                    />
                  </div>
                </div>
              </div>

              {/* REG-06 Address + REG-07 Six Professions + REG-08 Salary Range */}
              <div className="rounded-2xl border border-black/10 bg-white/80 p-4 sm:p-5 space-y-4">
                <p className="text-xs font-semibold text-[#1e1e1c]">
                  REG-06, REG-07 &amp; REG-08 · Address &amp; Work Profile
                </p>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-addr" className="block text-xs font-medium">
                      Address Line
                    </label>
                    <input
                      id="reg-addr"
                      value={form.addressLine1}
                      onChange={(e) => setForm({ ...form, addressLine1: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="House / Street / Locality"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-state" className="block text-xs font-medium">
                      State
                    </label>
                    <input
                      id="reg-state"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="e.g. West Bengal"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-district" className="block text-xs font-medium">
                      District
                    </label>
                    <input
                      id="reg-district"
                      value={form.district}
                      onChange={(e) => setForm({ ...form, district: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="e.g. Kolkata"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-city" className="block text-xs font-medium">
                      City / Town
                    </label>
                    <input
                      id="reg-city"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="e.g. Kolkata"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-pin" className="block text-xs font-medium">
                      6-Digit PIN Code
                    </label>
                    <input
                      id="reg-pin"
                      pattern="[0-9]{6}"
                      value={form.pinCode}
                      onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="e.g. 700019"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-prof" className="block text-xs font-medium">
                      REG-07 · Profession Category (6 Supported Groups)
                    </label>
                    <select
                      id="reg-prof"
                      value={form.professionGroup}
                      onChange={(e) => setForm({ ...form, professionGroup: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2.5 text-sm"
                    >
                      {PROFESSION_CATEGORIES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.value} — {p.hint}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-income" className="block text-xs font-medium">
                      REG-08 · Income / Salary Range (from ₹0)
                    </label>
                    <select
                      id="reg-income"
                      value={form.incomeRange}
                      onChange={(e) => setForm({ ...form, incomeRange: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2.5 text-sm"
                    >
                      {INCOME_RANGES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-occ" className="block text-xs font-medium">
                      Specific Role / Business Detail (Optional)
                    </label>
                    <input
                      id="reg-occ"
                      value={form.occupation}
                      onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3.5 py-2 text-sm"
                      placeholder="e.g. Zomato Delivery Partner, Medicine Store Owner, Independent Clinic Doctor"
                    />
                  </div>
                </div>
              </div>

              {/* REG-03 + Q-06 Tokenized Gov ID Verification */}
              <div className="rounded-2xl border border-[#485735]/20 bg-[#f4fdf6] p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-2">
                  <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#485735]" />
                  <div>
                    <p className="text-xs font-semibold text-[#1e1e1c]">
                      REG-03 &amp; Q-06 · Government ID Verification (Tokenized · UIDAI Safe)
                    </p>
                    <p className="text-[11px] text-[#585c58]">
                      SURE SAVINGS supports PAN, Voter ID, Driving Licence, Passport, DigiLocker token, or Offline Aadhaar XML token. Per UIDAI (Q-06), raw 12-digit Aadhaar numbers and photocopies are rejected.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-doc-type" className="block text-xs font-medium">
                      Select Government ID
                    </label>
                    <select
                      id="reg-doc-type"
                      value={form.documentType}
                      onChange={(e) => setForm({ ...form, documentType: e.target.value as GovDocType })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                    >
                      <option value="PAN">PAN Card Token</option>
                      <option value="VOTER_ID">Voter ID Card</option>
                      <option value="DRIVING_LICENCE">Driving Licence</option>
                      <option value="PASSPORT">Indian Passport</option>
                      <option value="DIGILOCKER_TOKEN">DigiLocker Verification Token</option>
                      <option value="AADHAAR_OFFLINE_TOKEN">Aadhaar Approved Offline Token (Non-Photocopy)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-doc-ref" className="block text-xs font-medium">
                      Masked ID / Provider Token Reference
                    </label>
                    <input
                      id="reg-doc-ref"
                      value={form.kycReferenceHint}
                      onChange={(e) => setForm({ ...form, kycReferenceHint: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      placeholder="e.g. PAN-XXXX1234K or DIGI-TOK-8821"
                    />
                  </div>
                </div>
              </div>

              {/* Optional First Savings Goal */}
              <div className="rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#1e1e1c]">
                  <span>Set my first Goal &amp; Income Plan now (optional — also available right inside Portal)</span>
                  <input
                    type="checkbox"
                    checked={includeGoal}
                    onChange={(e) => setIncludeGoal(e.target.checked)}
                    className="h-4 w-4 accent-[#485735]"
                  />
                </label>

                {includeGoal && (
                  <div className="grid grid-cols-1 gap-3 border-t border-black/10 pt-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-gname" className="block text-[11px] font-medium text-[#585c58]">
                        Goal Name
                      </label>
                      <input
                        id="reg-gname"
                        value={goalForm.goalName}
                        onChange={(e) => setGoalForm({ ...goalForm, goalName: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-gtgt" className="block text-[11px] font-medium text-[#585c58]">
                        Goal Target (₹)
                      </label>
                      <input
                        id="reg-gtgt"
                        type="number"
                        min="1"
                        value={goalForm.targetRupees}
                        onChange={(e) => setGoalForm({ ...goalForm, targetRupees: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-freq" className="block text-[11px] font-medium text-[#585c58]">
                        GOAL-02 · Earning Pattern
                      </label>
                      <select
                        id="reg-freq"
                        value={goalForm.incomeFrequency}
                        onChange={(e) =>
                          setGoalForm({
                            ...goalForm,
                            incomeFrequency: e.target.value as typeof goalForm.incomeFrequency,
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      >
                        <option value="DAILY">Daily</option>
                        <option value="WEEKLY">Weekly</option>
                        <option value="MONTHLY">Monthly</option>
                        <option value="QUARTERLY">Quarterly</option>
                        <option value="YEARLY">Yearly</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="reg-gdays" className="block text-[11px] font-medium text-[#585c58]">
                        Days Needed (e.g. 30, 45) &amp; Start Date
                      </label>
                      <div className="mt-1 flex gap-2">
                        <input
                          id="reg-gdays"
                          type="number"
                          min="1"
                          value={goalForm.days}
                          onChange={(e) => setGoalForm({ ...goalForm, days: e.target.value })}
                          className="w-20 rounded-xl border border-black/15 bg-white px-2.5 py-2 text-xs"
                        />
                        <input
                          type="date"
                          aria-label="Goal Start Date"
                          value={goalForm.startDate}
                          onChange={(e) => setGoalForm({ ...goalForm, startDate: e.target.value })}
                          className="flex-1 rounded-xl border border-black/15 bg-white px-2.5 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="reg-gcats" className="block text-[11px] font-medium text-[#585c58]">
                        Category Split (Name:Rupees, comma-separated)
                      </label>
                      <input
                        id="reg-gcats"
                        value={goalForm.categorySummary}
                        onChange={(e) => setGoalForm({ ...goalForm, categorySummary: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-black/10 bg-[#f7f7f5] p-4 text-xs text-[#585c58]">
                <p className="font-semibold text-[#1e1e1c]">DPDP Act 2023 — Purpose-Specific Consents</p>
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    required
                    checked={form.consentProcessing}
                    onChange={(e) => setForm({ ...form, consentProcessing: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    I consent to SURE SAVINGS processing my goal, category, income, and ledger records under Model A planning rules.
                  </span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={form.consentNotifications}
                    onChange={(e) => setForm({ ...form, consentNotifications: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>I consent to receive optional savings reminders and receivable status alerts.</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#485735]/20 bg-[#f7f9f5] px-4 py-3 text-xs">
                <span className="font-semibold text-[#1e1e1c]">Email Verification</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    verifiedEmailProof
                      ? "bg-[#e6f3e0] text-[#292f21]"
                      : "bg-white border border-black/10 text-[#585c58]"
                  }`}
                >
                  {verifiedEmailProof ? <CheckCircle2 className="h-3 w-3 text-[#485735]" /> : null}
                  Email 6-Digit OTP: {verifiedEmailProof ? "Verified" : "Pending (Required)"}
                </span>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !verifiedEmailProof}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white transition hover:bg-[#292f21] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{loading ? "Generating Customer ID & Ledger…" : "Create Account & Generate Customer ID"}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
