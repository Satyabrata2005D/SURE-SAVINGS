"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileUp,
  Globe,
  Lock,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";

const PROFESSION_CATEGORIES = [
  "Delivery partners",
  "Private-sector salaried professionals",
  "Doctors",
  "Business owners",
  "Entrepreneurs",
  "Others",
];

const INCOME_RANGES = [
  "₹0 (No fixed income yet)",
  "₹0 – ₹10,000 / month",
  "₹10,000 – ₹15,000 / month",
  "₹15,000 – ₹25,000 / month",
  "₹25,000 – ₹50,000 / month",
  "₹50,000+ / month",
];

interface ProfileState {
  customer_code: string;
  full_legal_name: string;
  legal_name_verified: boolean;
  email: string | null;
  phone_e164: string | null;
  phoneMasked: string;
  emailMasked: string;
  emailLocked?: boolean;
  profile_photo_object_key: string | null;
  profession_group_label: string | null;
  occupation_label: string | null;
  income_range_label: string | null;
  address_line_1: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  preferred_language: SupportedLocale;
  kycVerified?: boolean;
  kycHistory?: Array<{
    id: string;
    provider_case_reference: string;
    document_type: string;
    status: string;
    masked_identifier: string | null;
    verification_method: string;
    has_uploaded_document?: boolean;
    uploaded_doc_name?: string | null;
    uploaded_doc_size?: number | null;
    document_number_masked?: string | null;
    has_pan_document?: boolean;
    pan_number_masked?: string | null;
    has_identity_document?: boolean;
    identity_doc_type?: string | null;
    correction_instructions?: string | null;
    rejection_reason?: string | null;
    submitted_at?: string | null;
    verified_at?: string | null;
  }>;
  latestKyc: {
    status: string;
    document_type?: string;
    masked_identifier?: string;
    document_number_masked?: string | null;
    has_uploaded_document?: boolean;
    uploaded_doc_name?: string | null;
    correction_instructions?: string | null;
    rejection_reason?: string | null;
    verified_at?: string | null;
  };
  securityActivity?: Array<{ id: string; action: string; resource_type: string; reason: string | null; occurred_at: string }>;
}

function compressPhoto(file: File): Promise<string> {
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
        if (!ctx) return reject(new Error("Canvas error"));
        const scale = Math.max(size / img.width, size / img.height);
        ctx.drawImage(img, (size - img.width * scale) / 2, (size - img.height * scale) / 2, img.width * scale, img.height * scale);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export default function SettingsAndKycPage() {
  const { locale, setLocale } = useLocale();
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [sessions, setSessions] = useState<Array<{ id: string; device_label: string | null; issued_at: string; current: boolean }>>([]);
  const [aaConsents, setAaConsents] = useState<Array<{ id: string; provider_consent_reference: string; status: string }>>([]);
  const [kycCaseBanner, setKycCaseBanner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Editable REG-11 + Phone fields (Email ID remains permanently immutable)
  const [phoneInput, setPhoneInput] = useState("");
  const [professionGroup, setProfessionGroup] = useState(PROFESSION_CATEGORIES[0]);
  const [occupation, setOccupation] = useState("");
  const [incomeRange, setIncomeRange] = useState(INCOME_RANGES[2]);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string>("");

  // Supporting PAN Card + Identity Card Upload (Admin-Only Protected Review)
  const [panNumber, setPanNumber] = useState("");
  const [panFile, setPanFile] = useState<File | null>(null);
  const [identityDocType, setIdentityDocType] = useState<
    "AADHAAR" | "VOTER_ID" | "DRIVING_LICENCE" | "PASSPORT" | "OTHER_GOV_ID"
  >("AADHAAR");
  const [identityDocNumber, setIdentityDocNumber] = useState("");
  const [identityFile, setIdentityFile] = useState<File | null>(null);
  const [uploadConsent, setUploadConsent] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  // Tokenized KYC
  const [docType, setDocType] = useState<
    "PAN" | "VOTER_ID" | "DRIVING_LICENCE" | "PASSPORT" | "DIGILOCKER_TOKEN" | "AADHAAR_OFFLINE_TOKEN"
  >("DIGILOCKER_TOKEN");
  const [refHint, setRefHint] = useState("");

  const loadAll = useCallback(async () => {
    const [pRes, sRes, aaRes] = await Promise.all([
      fetch("/api/v1/profile/me", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/auth/otp", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/integrations/aa", { cache: "no-store" }).then((r) => r.json()),
    ]);
    if (pRes.success) {
      const p: ProfileState = pRes.data;
      setProfile(p);
      setPhoneInput(p.phone_e164 || "");
      setProfessionGroup(p.profession_group_label || PROFESSION_CATEGORIES[0]);
      setOccupation(p.occupation_label || "");
      setIncomeRange(p.income_range_label || INCOME_RANGES[2]);
      setCity(p.city || "");
      setDistrict(p.district || "");
      setStateName(p.state || "");
      setPinCode(p.pin_code || "");
      setPhotoPreview(p.profile_photo_object_key || "");
    }
    if (sRes.success) setSessions(sRes.data.sessions);
    if (aaRes.success) setAaConsents(aaRes.data.consents);
  }, []);

  useEffect(() => {
    void loadAll();
    if (typeof window !== "undefined") {
      const caseParam = new URLSearchParams(window.location.search).get("case");
      if (caseParam) setKycCaseBanner(caseParam);
    }
  }, [loadAll]);

  async function saveProfileChanges(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/profile/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: phoneInput.trim() || undefined,
        professionGroupLabel: professionGroup,
        occupationLabel: occupation,
        incomeRangeLabel: incomeRange,
        city,
        district,
        state: stateName,
        pinCode: pinCode || undefined,
        profilePhotoObjectKey: photoPreview || undefined,
      }),
    }).then((r) => r.json());

    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "Failed to update profile." });
      return;
    }
    setFeedback({
      kind: "ok",
      msg: "Saved your updated mobile number and profile details. Your registered email ID remains permanent.",
    });
    await loadAll();
  }

  async function switchLang(code: SupportedLocale) {
    setLocale(code);
    await fetch("/api/v1/profile/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferredLanguage: code }),
    });
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await compressPhoto(f);
      setPhotoPreview(dataUrl);
    } catch {
      setFeedback({ kind: "err", msg: "Unsupported image format." });
    }
  }

  async function submitGovIdDocument(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const cleanedPan = panNumber.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanedPan)) {
      setFeedback({
        kind: "err",
        msg: "Enter a valid 10-character PAN number (format: ABCDE1234F — 5 letters, 4 digits, 1 letter).",
      });
      return;
    }
    if (!panFile) {
      setFeedback({ kind: "err", msg: "Upload your PAN Card image (JPG/PNG/WebP) or PDF file." });
      return;
    }
    if (!identityFile) {
      setFeedback({
        kind: "err",
        msg: "Upload your supporting Identity Card image (JPG/PNG/WebP) or PDF file.",
      });
      return;
    }
    if (panFile.size > 5 * 1024 * 1024 || identityFile.size > 5 * 1024 * 1024) {
      setFeedback({ kind: "err", msg: "Each uploaded document must be 5 MB or smaller." });
      return;
    }
    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.set("panNumber", cleanedPan);
      fd.set("panFile", panFile);
      fd.set("identityDocType", identityDocType);
      fd.set("identityDocNumber", identityDocNumber.trim());
      fd.set("identityFile", identityFile);
      fd.set("consentAccepted", String(uploadConsent));

      const res = await fetch("/api/v1/kyc/document", {
        method: "POST",
        body: fd,
      }).then((r) => r.json());
      if (!res.success) {
        setFeedback({ kind: "err", msg: res.error?.message || "Document upload failed." });
        return;
      }
      setFeedback({
        kind: "ok",
        msg: `PAN Card and ${identityDocType} Identity Card uploaded securely (${res.data.provider_case_reference}). Only the Admin KYC Verification Queue can view them.`,
      });
      setPanNumber("");
      setPanFile(null);
      setIdentityDocNumber("");
      setIdentityFile(null);
      setUploadConsent(false);
      await loadAll();
    } finally {
      setUploadBusy(false);
    }
  }

  async function submitKycToken(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/v1/profile/me", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentType: docType,
        verificationMethod:
          docType === "DIGILOCKER_TOKEN"
            ? "DIGILOCKER"
            : docType === "AADHAAR_OFFLINE_TOKEN"
              ? "OFFLINE_XML_TOKEN"
              : "DOCUMENT_TOKEN",
        referenceHint: refHint,
      }),
    }).then((r) => r.json());
    if (!res.success) {
      setFeedback({ kind: "err", msg: res.error?.message || "KYC submission blocked." });
      return;
    }
    setFeedback({
      kind: "ok",
      msg: `Submitted tokenized KYC case ${res.data.provider_case_reference} for Admin review.`,
    });
    setRefHint("");
    await loadAll();
  }

  async function linkSetuAA() {
    setFeedback(null);
    const res = await fetch("/api/v1/integrations/aa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "INITIATE_CONSENT", purpose: "Read-only bank inflow telemetry for 70% savings affordability" }),
    }).then((r) => r.json());
    if (res.success) {
      setFeedback({ kind: "ok", msg: `Setu AA Sandbox consent created (${res.data.provider_consent_reference}).` });
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
          REG-11, REG-12, Q-06 &amp; CUR-04 / CUR-05
        </p>
        <h1 className="mt-1 text-2xl font-normal tracking-[-0.02em] text-[#181b16] sm:text-3xl">
          Profile Settings, Language &amp; Tokenized KYC
        </h1>
      </div>

      {kycCaseBanner && (
        <div role="status" className="rounded-2xl border border-[#485735]/30 bg-[#ededd2]/60 px-4 py-3 text-xs text-[#292f21]">
          Viewing tokenized KYC case reference: <strong className="font-mono">{kycCaseBanner}</strong>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === "err" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs ${
            feedback.kind === "err"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-[#485735]/25 bg-[#f4fdf6] text-[#292f21]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Language Selector (CUR-05) */}
      <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 text-[#485735]" />
            <div>
              <h2 className="text-sm font-semibold text-[#1e1e1c]">Interface Language (CUR-05)</h2>
              <p className="text-xs text-[#585c58]">Supports English, Bengali (বাংলা), and Hindi (हिन्दी).</p>
            </div>
          </div>
          <div className="flex gap-2">
            {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => void switchLang(code)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium ${
                  locale === code ? "bg-[#292f21] text-white" : "border border-black/15 bg-[#f7f7f5] text-[#1e1e1c]"
                }`}
              >
                {LOCALE_LABELS[code]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Editable Profile (REG-11) + Locked Name (REG-12) */}
        <section className="lg:col-span-6 rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-3">
            <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
              <UserCheck className="h-4 w-4 text-[#485735]" />
              Customer Identity &amp; Work Profile
            </h2>
            <span className="font-mono text-xs text-[#485735]">{profile?.customer_code}</span>
          </div>

          {/* REG-12 Permanently Locked Name & Permanent Registered Email ID */}
          <div className="mt-4 space-y-2.5">
            <div className="rounded-2xl border border-[#485735]/20 bg-[#f7f9f5] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#585c58]">Registered Legal Name (REG-12)</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                  <Lock className="h-3 w-3 text-[#485735]" /> Locked Forever
                </span>
              </div>
              <p className="mt-1 text-base font-semibold text-[#1e1e1c]">
                {profile?.full_legal_name || "Loading…"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#485735]/20 bg-[#f7f9f5] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#585c58]">Permanent Email ID (REG-13 · Exclusive)</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f3e0] px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                  <Lock className="h-3 w-3 text-[#485735]" /> Permanent · Cannot Edit
                </span>
              </div>
              <p className="mt-1 font-mono text-sm font-semibold text-[#1e1e1c]">
                {profile?.email || profile?.emailMasked || "Loading…"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#585c58]">
                Verified &amp; permanently locked to this account. No other account can reuse this email ID.
              </p>
            </div>
          </div>

          <form onSubmit={saveProfileChanges} className="mt-4 space-y-3.5 text-xs">
            <div className="flex items-center gap-3.5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/15 bg-[#ededd2]">
                {photoPreview && photoPreview.startsWith("data:image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoPreview} alt="Profile avatar" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-5 w-5 text-[#485735]" />
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor="upd-photo" className="block font-medium text-[#1e1e1c]">
                  Change Profile Photo (REG-11)
                </label>
                <input
                  id="upd-photo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoPick}
                  className="block text-[11px] file:mr-2.5 file:rounded-full file:border-0 file:bg-[#292f21] file:px-3 file:py-1 file:text-[11px] file:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="upd-phone" className="block font-medium text-[#1e1e1c]">
                  Mobile Number (+91){" "}
                  <span className="text-[10.5px] font-normal text-[#585c58]">
                    (Editable · Exclusive to 1 account)
                  </span>
                </label>
                <input
                  id="upd-phone"
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+919830012345"
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="upd-prof" className="block font-medium">
                  Profession Category (REG-11)
                </label>
                <select
                  id="upd-prof"
                  value={professionGroup}
                  onChange={(e) => setProfessionGroup(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                >
                  {profile?.profession_group_label &&
                    !PROFESSION_CATEGORIES.includes(profile.profession_group_label) && (
                      <option value={profile.profession_group_label}>
                        {profile.profession_group_label}
                      </option>
                    )}
                  {PROFESSION_CATEGORIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="upd-inc" className="block font-medium">
                  Salary / Income Range (REG-11)
                </label>
                <select
                  id="upd-inc"
                  value={incomeRange}
                  onChange={(e) => setIncomeRange(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                >
                  {profile?.income_range_label &&
                    !INCOME_RANGES.includes(profile.income_range_label) && (
                      <option value={profile.income_range_label}>{profile.income_range_label}</option>
                    )}
                  {INCOME_RANGES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="upd-occ" className="block font-medium">
                  Work Role Detail
                </label>
                <input
                  id="upd-occ"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="upd-city" className="block font-medium">
                  City / District
                </label>
                <input
                  id="upd-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="upd-pin" className="block font-medium">
                  PIN Code
                </label>
                <input
                  id="upd-pin"
                  pattern="[0-9]{6}"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-full bg-[#1e1e1c] py-2.5 text-xs font-semibold text-white hover:bg-[#292f21]"
            >
              Save Editable Profile Changes
            </button>
          </form>
        </section>

        {/* Government Document KYC Upload + Tokenized KYC + Setu AA + Active Sessions */}
        <div className="lg:col-span-6 space-y-5">
          <section
            id="kyc-upload"
            className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-medium text-[#1e1e1c]">
                <FileUp className="h-4 w-4 text-[#485735]" />
                KYC Identity Verification (Gov ID Upload)
              </h2>
              {profile?.kycVerified || profile?.latestKyc?.status === "VERIFIED" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#485735]/30 bg-[#e6f6e9] px-3 py-1 text-[11px] font-semibold text-[#1f5c2d]">
                  <BadgeCheck className="h-3.5 w-3.5 text-[#1f7a38]" aria-hidden="true" />
                  <span>✓ VERIFIED</span>
                </span>
              ) : profile?.latestKyc?.status === "UNDER_REVIEW" || profile?.latestKyc?.status === "SUBMITTED" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>UNDER REVIEW</span>
                </span>
              ) : (
                <span className="rounded-full bg-[#f5efe6] px-3 py-1 text-[11px] font-semibold text-[#7b521a]">
                  {profile?.latestKyc?.status ?? "NOT_SUBMITTED"}
                </span>
              )}
            </div>

            {profile?.kycVerified || profile?.latestKyc?.status === "VERIFIED" ? (
              <div className="rounded-2xl border border-[#485735]/25 bg-[#eef9f0] p-4 text-xs text-[#1f4e2a]">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <BadgeCheck className="h-5 w-5 text-[#1f7a38]" aria-hidden="true" />
                  <span>Your Account Is Authenticated &amp; Verified</span>
                </div>
                <p className="mt-1">
                  Approved by the Admin KYC Verification Queue. A green verified tick mark now appears
                  beside your name across your portal.
                </p>
              </div>
            ) : (
              <>
                {(profile?.latestKyc?.correction_instructions || profile?.latestKyc?.rejection_reason) && (
                  <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <strong>Admin KYC Note:</strong>{" "}
                    {profile.latestKyc.correction_instructions || profile.latestKyc.rejection_reason}
                  </div>
                )}
                <p className="text-xs text-[#585c58]">
                  Upload <strong>both your PAN Card and an Identity Card</strong> (JPG, PNG, WebP, or PDF up to 5 MB each). Both files are <strong>AES-256-GCM encrypted</strong> and viewable <strong>exclusively by authorized reviewers</strong> in the Admin KYC Verification Queue.
                </p>
                <form onSubmit={submitGovIdDocument} className="space-y-3.5 text-xs">
                  {/* Card 1: PAN Card */}
                  <div className="rounded-2xl border border-[#485735]/20 bg-[#f8faf6] p-3.5 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#485735]">
                      1. PAN Card (Required)
                    </p>
                    <div>
                      <label htmlFor="gov-pan-number" className="block font-medium">
                        PAN Number (Masked Automatically)
                      </label>
                      <input
                        id="gov-pan-number"
                        required
                        maxLength={10}
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                        placeholder="ABCDE1234F"
                        className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label htmlFor="gov-pan-file" className="block font-medium">
                        Upload PAN Card (JPG, PNG, WebP, PDF · Max 5 MB)
                      </label>
                      <input
                        id="gov-pan-file"
                        type="file"
                        required
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => setPanFile(e.target.files?.[0] ?? null)}
                        className="mt-1 block w-full rounded-xl border border-dashed border-[#485735]/35 bg-white p-2 text-[11px] file:mr-3 file:rounded-full file:border-0 file:bg-[#292f21] file:px-3.5 file:py-1 file:text-[11px] file:font-medium file:text-white"
                      />
                      {panFile && (
                        <p className="mt-1 text-[11px] text-[#485735]">
                          PAN selected: <strong>{panFile.name}</strong> ({Math.max(1, Math.round(panFile.size / 1024))} KB)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Card 2: Identity Card */}
                  <div className="rounded-2xl border border-[#485735]/20 bg-[#f8faf6] p-3.5 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#485735]">
                      2. Identity Card (Required)
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="gov-doc-type" className="block font-medium">
                          Identity Card Type
                        </label>
                        <select
                          id="gov-doc-type"
                          value={identityDocType}
                          onChange={(e) => setIdentityDocType(e.target.value as typeof identityDocType)}
                          className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2"
                        >
                          <option value="AADHAAR">Aadhaar Card</option>
                          <option value="VOTER_ID">Voter ID (EPIC)</option>
                          <option value="DRIVING_LICENCE">Driving Licence</option>
                          <option value="PASSPORT">Passport</option>
                          <option value="OTHER_GOV_ID">Other Government ID</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="gov-doc-number" className="block font-medium">
                          Identity Card Number (Masked)
                        </label>
                        <input
                          id="gov-doc-number"
                          required
                          minLength={4}
                          maxLength={32}
                          value={identityDocNumber}
                          onChange={(e) => setIdentityDocNumber(e.target.value)}
                          placeholder="e.g. last 4+ digits or full ID"
                          className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="gov-doc-file" className="block font-medium">
                        Upload Identity Card (JPG, PNG, WebP, PDF · Max 5 MB)
                      </label>
                      <input
                        id="gov-doc-file"
                        type="file"
                        required
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => setIdentityFile(e.target.files?.[0] ?? null)}
                        className="mt-1 block w-full rounded-xl border border-dashed border-[#485735]/35 bg-white p-2 text-[11px] file:mr-3 file:rounded-full file:border-0 file:bg-[#292f21] file:px-3.5 file:py-1 file:text-[11px] file:font-medium file:text-white"
                      />
                      {identityFile && (
                        <p className="mt-1 text-[11px] text-[#485735]">
                          ID selected: <strong>{identityFile.name}</strong> ({Math.max(1, Math.round(identityFile.size / 1024))} KB)
                        </p>
                      )}
                    </div>
                  </div>

                  <label className="flex items-start gap-2 rounded-xl bg-[#f7f9f5] p-2.5 text-[11px] text-[#292f21]">
                    <input
                      type="checkbox"
                      checked={uploadConsent}
                      onChange={(e) => setUploadConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm both my PAN Card and Identity Card belong to me and consent to
                      encrypted review exclusively by the Admin KYC Verification Queue.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={uploadBusy}
                    className="w-full rounded-full bg-[#292f21] py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-60"
                  >
                    {uploadBusy ? "Encrypting & Uploading Both Cards…" : "Upload PAN Card & Identity Card for Admin Review"}
                  </button>
                </form>
              </>
            )}

            {(profile?.kycHistory?.length ?? 0) > 0 && (
              <div className="border-t border-black/10 pt-3 space-y-1.5 text-[11px]">
                <p className="font-semibold text-[#1e1e1c]">Recent Submissions</p>
                {profile?.kycHistory?.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f7f7f5] px-3 py-2"
                  >
                    <span>
                      <strong>{item.document_type === "PAN_AND_ID" ? "PAN + Identity Card" : item.document_type}</strong>{" "}
                      ({item.document_number_masked || item.masked_identifier})
                      {item.has_pan_document && item.has_identity_document
                        ? " · Both Encrypted Docs Attached"
                        : item.has_uploaded_document
                          ? " · Encrypted Doc Attached"
                          : ""}
                    </span>
                    <span
                      className={`font-semibold ${
                        item.status === "VERIFIED"
                          ? "text-[#1f7a38]"
                          : item.status === "UNDER_REVIEW" || item.status === "SUBMITTED"
                            ? "text-amber-700"
                            : "text-red-700"
                      }`}
                    >
                      {item.status === "VERIFIED" ? "✓ VERIFIED" : item.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-medium text-[#1e1e1c]">
                <ShieldCheck className="h-4 w-4 text-[#485735]" />
                Alternative: Tokenized KYC Reference (REG-03 &amp; UIDAI Q-06)
              </h2>
            </div>
            <p className="text-xs text-[#585c58]">
              Prefer a provider token instead of uploading a file? Raw 12-digit Aadhaar numbers are blocked in the text reference field per UIDAI policy (Q-06).
            </p>
            <form onSubmit={submitKycToken} className="space-y-3 text-xs">
              <div>
                <label htmlFor="kyc-type" className="block font-medium">
                  Document Type
                </label>
                <select
                  id="kyc-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as typeof docType)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                >
                  <option value="DIGILOCKER_TOKEN">DigiLocker Token</option>
                  <option value="PAN">PAN Token</option>
                  <option value="VOTER_ID">Voter ID</option>
                  <option value="DRIVING_LICENCE">Driving Licence</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="AADHAAR_OFFLINE_TOKEN">Aadhaar Approved Offline Token</option>
                </select>
              </div>
              <div>
                <label htmlFor="kyc-hint" className="block font-medium">
                  Token Reference Hint
                </label>
                <input
                  id="kyc-hint"
                  required
                  value={refHint}
                  onChange={(e) => setRefHint(e.target.value)}
                  placeholder="e.g. DIGI-TOK-XXXX9182"
                  className="mt-1 w-full rounded-xl border border-black/15 bg-[#fcfdfd] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-full bg-[#485735] py-2.5 text-xs font-semibold text-white hover:bg-[#292f21]"
              >
                Submit KYC Token for Review
              </button>
            </form>
          </section>

          <section className="rounded-[24px] border border-black/[0.08] bg-white p-5 shadow-sm space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1e1e1c]">
                <CheckCircle2 className="h-4 w-4 text-[#485735]" />
                CUR-04 · Setu Account Aggregator Sandbox
              </h2>
              <button
                type="button"
                onClick={() => void linkSetuAA()}
                className="rounded-full border border-[#485735] px-3 py-1 text-[11px] font-medium text-[#292f21] hover:bg-[#ededd2]"
              >
                Connect Consent
              </button>
            </div>
            <p className="text-[#585c58]">
              Active AA Consents: <strong>{aaConsents.filter((c) => c.status === "GRANTED").length}</strong> (read-only bank inflow observation).
            </p>
            <div className="border-t border-black/10 pt-3">
              <p className="flex items-center gap-1.5 font-medium text-[#1e1e1c]">
                <Smartphone className="h-3.5 w-3.5 text-[#485735]" />
                Active Sessions ({sessions.length})
              </p>
              <div className="mt-2 space-y-1.5">
                {sessions.slice(0, 5).map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg bg-[#f7f7f5] px-2.5 py-1.5 text-[11px]">
                    <span>{s.device_label || "Web Session"}</span>
                    <span className="font-mono text-[#686c68]">
                      {s.current ? "Current" : new Date(s.issued_at).toLocaleDateString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {(profile?.securityActivity?.length ?? 0) > 0 && (
              <div className="border-t border-black/10 pt-3">
                <p className="font-medium text-[#1e1e1c]">Recent Security Activity</p>
                <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                  {profile!.securityActivity!.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#f8faf7] px-2.5 py-1.5 text-[10px]">
                      <span className="font-mono text-[#292f21]">{ev.action}</span>
                      <span className="text-[#686c68]">{new Date(ev.occurred_at).toLocaleString("en-IN")}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
