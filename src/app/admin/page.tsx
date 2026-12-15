"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileBadge2,
  KeyRound,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { SixDigitOtpInput } from "@/components/auth/SixDigitOtpInput";

const PortalAmbientRibbonCanvas = dynamic(
  () =>
    import("@/components/three/PortalAmbientRibbonCanvas").then(
      (m) => m.PortalAmbientRibbonCanvas,
    ),
  { ssr: false, loading: () => <PortalAmbientRibbonFallback variant="admin" /> },
);

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

const SEEDED_ADMINS = [
  {
    code: "ADM-001",
    seat: 1,
    email: "superadmin@suresavings.in",
    label: "Super Admin & Risk",
    scope: "7-Seat Governance · Full Audit",
  },
  {
    code: "ADM-002",
    seat: 2,
    email: "approver1@suresavings.in",
    label: "Withdrawal Approver I",
    scope: "First-Stage Approval Signoff",
  },
  {
    code: "ADM-003",
    seat: 3,
    email: "approver2@suresavings.in",
    label: "Withdrawal Approver II",
    scope: "Independent Second Approver",
  },
  {
    code: "ADM-004",
    seat: 4,
    email: "kyc.ops@suresavings.in",
    label: "KYC & Support Ops",
    scope: "Tokenized KYC · Reconciliation",
  },
];

const SEAT_SLOTS = [1, 2, 3, 4, 5, 6, 7];

type GovIdType = "PAN" | "AADHAAR" | "VOTER_ID" | "PASSPORT" | "DRIVING_LICENCE" | "OTHER";

interface LiveSeatStatus {
  maxSeats: number;
  activeSeats: number;
  availableSeats: number;
  canRegister: boolean;
  seats: Array<{ seatNumber: number; occupied: boolean; adminCode: string | null }>;
}

async function compressUploadedImage(file: File, maxDim = 960): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read uploaded image."));
    reader.readAsDataURL(file);
  });

  if (typeof window === "undefined") return dataUrl;
  const img = new window.Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Unsupported image format."));
    img.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", 0.82);
}

const GOV_ID_META: Record<GovIdType, { label: string; placeholder: string; hint: string }> = {
  PAN: {
    label: "PAN Card Number",
    placeholder: "ABCDE1234F",
    hint: "10-character Permanent Account Number (stored masked & hashed).",
  },
  AADHAAR: {
    label: "Aadhaar Number / VID",
    placeholder: "12-digit Aadhaar or 16-digit VID",
    hint: "Only masked XXXX-XXXX-last4 and SHA-256 hash are stored for privacy.",
  },
  VOTER_ID: {
    label: "Voter ID (EPIC) Number",
    placeholder: "e.g. WB/01/123456",
    hint: "Electoral Photo Identity Card number + ID photo.",
  },
  PASSPORT: {
    label: "Passport Number",
    placeholder: "e.g. Z1234567",
    hint: "Valid Indian Passport document number + photo page.",
  },
  DRIVING_LICENCE: {
    label: "Driving Licence Number",
    placeholder: "e.g. WB0120200012345",
    hint: "Regional Transport Office DL number + front card photo.",
  },
  OTHER: {
    label: "Other Government ID Number",
    placeholder: "Enter official government ID number",
    hint: "Gazetted officer / institutional government-recognized ID + photo.",
  },
};

export default function AdminGatewayPage() {
  const router = useRouter();

  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [seatStatus, setSeatStatus] = useState<LiveSeatStatus | null>(null);

  // Sign-In state
  const [email, setEmail] = useState("approver1@suresavings.in");
  const [password, setPassword] = useState("AdminVault@2026");
  const [showPass, setShowPass] = useState(false);
  const [mfaCode, setMfaCode] = useState("246810");
  const [loginMfaBusy, setLoginMfaBusy] = useState(false);
  const [loginMfaInfo, setLoginMfaInfo] = useState<string | null>(null);
  const [loginMfaCooldown, setLoginMfaCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Self-Registration state
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPass, setShowRegPass] = useState(false);
  const [regPhoto, setRegPhoto] = useState("");

  // Email OTP state (Admin Registration)
  const [otpChallengeId, setOtpChallengeId] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpMasked, setOtpMasked] = useState("");
  const [otpErr, setOtpErr] = useState<string | null>(null);
  const [verifiedEmailProof, setVerifiedEmailProof] = useState("");
  const [emailExistsSwitch, setEmailExistsSwitch] = useState(false);

  // Gov ID & Portal Login Supporting Docs state
  const [govIdType, setGovIdType] = useState<GovIdType>("PAN");
  const [govIdNumber, setGovIdNumber] = useState("");
  const [govIdPhoto, setGovIdPhoto] = useState("");
  const [portalLoginId, setPortalLoginId] = useState("");
  const [supportingDocPhoto, setSupportingDocPhoto] = useState("");
  const [supportingDocName, setSupportingDocName] = useState("");
  const [regError, setRegError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);

  const loadSeatStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/register", { cache: "no-store" });
      const json = await res.json();
      if (json.success && json.data) {
        const live = json.data as LiveSeatStatus;
        setSeatStatus(live);
        // When deployed in production with 0 seeded admins, clear staging default creds cleanly
        if (live.activeSeats === 0) {
          setEmail((prev) => (prev === "approver1@suresavings.in" ? "" : prev));
          setPassword((prev) => (prev === "AdminVault@2026" ? "" : prev));
          setMfaCode((prev) => (prev === "246810" ? "" : prev));
        }
      }
    } catch {
      // Ignore network hiccups during initial seat status polling
    }
  }, []);

  useEffect(() => {
    void loadSeatStatus();
  }, [loadSeatStatus]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpCooldown]);

  useEffect(() => {
    if (loginMfaCooldown <= 0) return;
    const t = setTimeout(() => setLoginMfaCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [loginMfaCooldown]);

  const activeSeatCount = seatStatus?.activeSeats ?? 4;
  const maxSeatCount = seatStatus?.maxSeats ?? 7;
  const availableSeatCount = seatStatus?.availableSeats ?? 3;
  const selectedOperator = SEEDED_ADMINS.find((a) => a.email === email);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, mfaCode }),
      });
      const json = await res.json();
      if (!json.success) {
        setErrorMsg(json.error?.message || "Invalid admin credentials or MFA assertion.");
        return;
      }
      router.push("/admin/dashboard");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendLoginMfaOtp() {
    setErrorMsg(null);
    setLoginMfaInfo(null);
    const trimmed = email.trim();
    if (!trimmed.includes("@")) {
      setErrorMsg("Enter your registered admin email address to receive a 6-digit Login MFA OTP.");
      return;
    }
    setLoginMfaBusy(true);
    try {
      const res = await fetch("/api/v1/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed.toLowerCase(), purpose: "ADMIN_LOGIN_MFA" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const retry = Number(json.error?.details?.retryAfterSeconds || 0);
        if (retry > 0) setLoginMfaCooldown(retry);
        setErrorMsg(json.error?.message || "Failed to send Login MFA OTP.");
        return;
      }
      setLoginMfaCooldown(Number(json.data.cooldownSeconds || 60));
      setMfaCode("");
      setLoginMfaInfo(`6-digit Login MFA OTP sent to ${json.data.emailMasked}. Check your inbox.`);
    } catch {
      setErrorMsg("Network error while requesting Login MFA OTP.");
    } finally {
      setLoginMfaBusy(false);
    }
  }

  async function handleSendAdminRegOtp() {
    setOtpErr(null);
    setEmailExistsSwitch(false);
    const normalized = regEmail.trim().toLowerCase();
    if (!normalized || !normalized.includes("@")) {
      setOtpErr("Enter a valid institutional or personal email address first.");
      return;
    }
    setOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, purpose: "REGISTER_ADMIN_EMAIL" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.error?.code === "EMAIL_EXISTS") setEmailExistsSwitch(true);
        const retry = Number(json.error?.details?.retryAfterSeconds || 0);
        if (retry > 0) setOtpCooldown(retry);
        setOtpErr(json.error?.message || "Could not dispatch admin email OTP.");
        return;
      }
      setOtpChallengeId(json.data.challengeId);
      setOtpMasked(json.data.emailMasked);
      setOtpInput("");
      setOtpCooldown(Number(json.data.cooldownSeconds || 60));
    } catch {
      setOtpErr("Network error while sending admin verification OTP.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyAdminRegOtp() {
    setOtpErr(null);
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setOtpErr("Enter all 6 numeric digits from your verification email.");
      return;
    }
    setOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/email-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail.trim().toLowerCase(),
          otpCode: otpInput.trim(),
          purpose: "REGISTER_ADMIN_EMAIL",
          challengeId: otpChallengeId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setOtpErr(json.error?.message || "Incorrect or expired 6-digit OTP.");
        return;
      }
      setVerifiedEmailProof(json.data.verifiedEmailProof);
    } catch {
      setOtpErr("Network error while verifying admin email OTP.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleAdminPhotoFile(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (dataUrl: string) => void,
    fieldLabel: string,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRegError(null);
    try {
      const compressed = await compressUploadedImage(file, 960);
      setter(compressed);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : `Could not process ${fieldLabel}.`);
    }
  }

  async function handleRegisterAdmin(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);

    if (!verifiedEmailProof) {
      setRegError("Verify your email address with the 6-digit Email OTP before registering.");
      return;
    }
    if (!regPhoto) {
      setRegError("Upload your administrator profile photo.");
      return;
    }
    if (!govIdPhoto) {
      setRegError("Upload the photo of your selected Government ID document.");
      return;
    }
    if (!portalLoginId.trim()) {
      setRegError("Enter your Admin Portal Login ID number.");
      return;
    }
    if (!supportingDocPhoto) {
      setRegError("Upload your supporting identification document.");
      return;
    }

    setRegBusy(true);
    try {
      const res = await fetch("/api/v1/admin/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: regName.trim(),
          email: regEmail.trim().toLowerCase(),
          phone: regPhone.trim(),
          password: regPassword,
          verifiedEmailProof,
          profilePhotoDataUrl: regPhoto,
          govIdType,
          govIdNumber: govIdNumber.trim(),
          govIdPhotoDataUrl: govIdPhoto,
          portalLoginId: portalLoginId.trim(),
          supportingDocPhotoDataUrl: supportingDocPhoto,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRegError(json.error?.message || "Could not complete admin registration.");
        await loadSeatStatus();
        return;
      }
      router.push("/admin/dashboard");
    } catch {
      setRegError("Network error while creating admin account.");
    } finally {
      setRegBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden px-4 py-6 text-white sm:px-8 sm:py-8">
      <PortalAmbientRibbonCanvas variant="admin" />

      {/* Top Structured Navigation Shell */}
      <header className="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-full border border-white/15 bg-[#151a12]/88 px-5 py-3 shadow-[0_16px_42px_-12px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
        <div className="flex items-center gap-3.5">
          <BrandLogo
            href="/"
            brandName="SURE SAVINGS"
            tagline="GOVERNANCE GATEWAY"
            variant="dark"
            size="portal"
            priority
          />
          <Link
            href="/"
            className="hidden items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 sm:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Overview</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a9b77f]/40 bg-[#26301d]/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#ededd2]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#b6ce6c]" />
            Strictly Isolated Admin Plane
          </span>
          <Link
            href="/auth/login"
            className="hidden rounded-full border border-white/15 px-3 py-1 text-[11px] text-white/75 hover:bg-white/10 hover:text-white md:inline-block"
          >
            Customer Portal →
          </Link>
        </div>
      </header>

      {/* Two-Column Institutional Governance Grid */}
      <main
        id="main-content"
        className="relative z-10 mx-auto mt-6 grid max-w-6xl grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
      >
        {/* Left Dark Frosted Command & Live 7-Seat Telemetry Column */}
        <section className="flex flex-col justify-between gap-5 rounded-[32px] border border-white/15 bg-[#151b12]/90 p-6 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.55)] backdrop-blur-2xl sm:p-7 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#a9b77f]/35 bg-[#242e1b] px-3 py-1 text-[11px] font-medium text-[#ededd2]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#b6ce6c]" aria-hidden="true" />
                PostgreSQL {maxSeatCount}-Seat Cap · Lock 740027
              </span>
              <span className="font-mono text-[11px] text-[#b6ce6c]">
                {activeSeatCount} / {maxSeatCount} Occupied
              </span>
            </div>

            <h1 className="text-3xl font-light leading-tight tracking-[-0.03em] text-white sm:text-4xl">
              SURE SAVINGS <span className="font-normal text-[#b6ce6c]">Operational Governance</span>
            </h1>

            <p className="text-xs leading-relaxed text-[#d3d9d1] sm:text-[13px]">
              Isolated HTTP-only cookie audience (
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-[#ededd2]">
                ss_admin_session
              </code>
              ), permanent immutable admin emails, KYC document verification, and mandatory 2FA. Only up to{" "}
              <strong className="text-white">{maxSeatCount} active admins</strong> may hold seats concurrently until an existing account is permanently deleted.
            </p>

            {/* Live 3D Seat Vault + Visual 7-Seat Occupancy Matrix */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[175px_1fr]">
              <div className="min-h-[186px]">
                <PortalHeroHabitat3D
                  progressRatio={activeSeatCount / maxSeatCount}
                  accentMode="obsidian"
                  label={`${activeSeatCount} / ${maxSeatCount} Seats`}
                  sublabel={`${availableSeatCount} Open Slot${availableSeatCount === 1 ? "" : "s"}`}
                  className="h-full"
                />
              </div>

              <div className="flex flex-col justify-between rounded-[22px] border border-white/12 bg-black/30 p-4">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-[#a9b77f]">
                  <span>Advisory Seat Registry</span>
                  <span>Max {maxSeatCount}</span>
                </div>

                <div className="my-2 grid grid-cols-7 gap-1.5">
                  {SEAT_SLOTS.map((slot) => {
                    const liveSlot = seatStatus?.seats.find((s) => s.seatNumber === slot);
                    const occupied = liveSlot ? liveSlot.occupied : slot <= activeSeatCount;
                    const activeSlot = selectedOperator?.seat === slot;
                    return (
                      <div
                        key={slot}
                        title={
                          occupied
                            ? `Seat #${slot}: ${liveSlot?.adminCode || "Active Admin"}`
                            : `Seat #${slot}: Open for registration`
                        }
                        className={`flex flex-col items-center justify-center rounded-xl border py-2 text-center transition ${
                          activeSlot
                            ? "border-[#b6ce6c] bg-[#3b4d24] text-white"
                            : occupied
                              ? "border-white/20 bg-white/10 text-[#ededd2]"
                              : "border-dashed border-white/20 bg-transparent text-white/45"
                        }`}
                      >
                        <span className="font-mono text-[10px] font-semibold">S{slot}</span>
                        <span
                          className={`mt-1 h-1.5 w-1.5 rounded-full ${
                            occupied ? "bg-[#b6ce6c]" : "bg-white/20"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#cfd5cd]">
                  {availableSeatCount > 0 ? (
                    <>
                      <strong className="text-[#b6ce6c]">{availableSeatCount} open admin seat(s)</strong> available for new verification &amp; onboarding.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#f3b6a4]">Seat limit reached ({maxSeatCount}/{maxSeatCount}).</strong> Wait until an active admin permanently deletes their account.
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Seeded Staging Quick Selectors (only active when staging admins exist) */}
          {activeSeatCount > 0 ? (
            <div className="rounded-[24px] border border-white/12 bg-black/35 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#a9b77f]">
                  Staging Operator Presets (Dual-Approval Testing)
                </span>
                <Users className="h-3.5 w-3.5 text-[#a9b77f]" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SEEDED_ADMINS.map((adm) => {
                  const selected = email === adm.email;
                  return (
                    <button
                      key={adm.code}
                      type="button"
                      onClick={() => {
                        setMode("signin");
                        setEmail(adm.email);
                        setPassword("AdminVault@2026");
                        setMfaCode("246810");
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        selected
                          ? "border-[#b6ce6c] bg-[#2d3b1e] text-white shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)]"
                          : "border-white/10 bg-white/[0.04] text-[#dce1d9] hover:border-white/25 hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#ededd2]">
                          {adm.code}
                        </span>
                        <span className="rounded-full bg-black/30 px-2 py-0.5 text-[9px] text-[#b6ce6c]">
                          Seat #{adm.seat}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-white">{adm.label}</div>
                      <div className="mt-0.5 text-[10px] text-[#aeb5ab]">{adm.scope}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-[24px] border border-[#b6ce6c]/30 bg-[#232d19]/90 p-5 text-xs text-[#e3eadc]">
              <p className="font-semibold text-[#b6ce6c] uppercase tracking-[0.14em] text-[10px]">
                Fresh Production Deployment Detected (0 / {maxSeatCount} Admins)
              </p>
              <p className="mt-1.5 leading-relaxed">
                No demo administrators are seeded in production. Switch to{" "}
                <strong className="text-white">Admin Registration</strong> on the right panel to verify your email via 6-digit OTP, upload your Government ID and credentials, and activate the first seat.
              </p>
              <button
                type="button"
                onClick={() => setMode("register")}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#b6ce6c] px-4 py-2 text-xs font-semibold text-[#151b12] transition hover:bg-[#cde18c]"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Register First Admin Account
              </button>
            </div>
          )}
        </section>

        {/* Right Crisp White Structured Admin Sign-In + Admin Registration Panel */}
        <section className="flex flex-col justify-between rounded-[32px] border border-white/40 bg-[#fcfdfd] p-6 text-[#1e1e1c] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.5)] sm:p-8 lg:col-span-7">
          <div>
            {/* Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-4">
              <div className="inline-flex rounded-full bg-[#f0f2ed] p-1">
                <button
                  type="button"
                  onClick={() => setMode("signin")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    mode === "signin"
                      ? "bg-[#292f21] text-white shadow-sm"
                      : "text-[#494e47] hover:text-[#1e1e1c]"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Admin Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode("register")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    mode === "register"
                      ? "bg-[#292f21] text-white shadow-sm"
                      : "text-[#494e47] hover:text-[#1e1e1c]"
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Register New Admin ({availableSeatCount} left)
                </button>
              </div>

              <span className="rounded-full border border-[#485735]/25 bg-[#f4fdf6] px-3 py-1 font-mono text-[10px] font-semibold text-[#292f21]">
                {activeSeatCount} / {maxSeatCount} ACTIVE SEATS
              </span>
            </div>

            {mode === "signin" ? (
              <>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-[#1e1e1c]">
                      Operator Sign-In &amp; MFA Assertion
                    </h2>
                    <p className="text-xs text-[#585c58]">
                      {selectedOperator
                        ? `Selected preset: ${selectedOperator.code} (${selectedOperator.label})`
                        : "Enter your registered Admin Email or Portal Login ID (e.g. ADM-001) and password."}
                    </p>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 rounded-2xl border border-[#b43c3c]/30 bg-[#fff2f2] px-4 py-3 text-xs text-[#8b2828]"
                  >
                    {errorMsg}
                  </div>
                )}

                {loginMfaInfo && (
                  <div className="mt-4 rounded-2xl border border-[#485735]/30 bg-[#f2f9ef] px-4 py-2.5 text-xs text-[#292f21]">
                    {loginMfaInfo}
                  </div>
                )}

                <form onSubmit={handleSignIn} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="adm-email" className="mb-1.5 block text-xs font-semibold text-[#1e1e1c]">
                      Admin Email or Portal Login ID (e.g. ADM-001)
                    </label>
                    <input
                      id="adm-email"
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@domain.com or ADM-001"
                      className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-sm text-[#1e1e1c] shadow-inner focus:border-[#485735]"
                    />
                  </div>

                  <div>
                    <label htmlFor="adm-pass" className="mb-1.5 block text-xs font-semibold text-[#1e1e1c]">
                      Vault Password (Argon2id verified)
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="adm-pass"
                        type={showPass ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-2xl border border-black/15 bg-white py-3 pl-4 pr-11 text-sm text-[#1e1e1c] shadow-inner focus:border-[#485735]"
                      />
                      <button
                        type="button"
                        aria-label={showPass ? "Hide password" : "Show password"}
                        onClick={() => setShowPass((v) => !v)}
                        className="absolute right-3.5 text-[#585c58] hover:text-[#1e1e1c]"
                      >
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="adm-mfa" className="block text-xs font-semibold text-[#1e1e1c]">
                        6-Digit Login MFA OTP / Staging Code
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={loginMfaBusy || loginMfaCooldown > 0}
                          onClick={handleSendLoginMfaOtp}
                          className="rounded-full border border-[#485735]/35 bg-[#f2f9ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21] hover:bg-[#e5f3df] disabled:opacity-60"
                        >
                          {loginMfaCooldown > 0
                            ? `Resend MFA OTP (${loginMfaCooldown}s)`
                            : loginMfaBusy
                              ? "Sending..."
                              : "Send Email MFA OTP"}
                        </button>
                        {selectedOperator && (
                          <button
                            type="button"
                            onClick={() => setMfaCode("246810")}
                            className="rounded-full bg-[#ededd2] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#292f21] hover:bg-[#dce3b8]"
                          >
                            Fill Staging MFA: 246810
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="relative flex items-center">
                      <KeyRound className="absolute left-3.5 h-4 w-4 text-[#585c58]" aria-hidden="true" />
                      <input
                        id="adm-mfa"
                        required
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        placeholder="Enter 6-digit MFA code"
                        className="w-full rounded-2xl border border-black/15 bg-white py-3 pl-10 pr-4 font-mono text-sm tracking-widest text-[#1e1e1c] shadow-inner focus:border-[#485735]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#292f21] px-5 text-sm font-semibold text-white shadow-[0_14px_30px_-8px_rgba(41,47,33,0.45)] transition hover:bg-[#485735] disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4 text-[#b6ce6c]" aria-hidden="true" />
                    <span>{busy ? "Verifying Admin Seat & MFA..." : "Enter Admin Governance Desk"}</span>
                  </button>
                </form>
              </>
            ) : (
              /* ADMIN SELF-REGISTRATION FLOW */
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-[#1e1e1c]">
                      New Administrator Onboarding &amp; KYC
                    </h2>
                    <p className="text-xs text-[#585c58]">
                      Register with 6-digit Email OTP verification, Government ID, Photo, and Portal Credentials. Registered email is permanent.
                    </p>
                  </div>
                </div>

                {!seatStatus?.canRegister && seatStatus !== null ? (
                  <div
                    role="alert"
                    className="mt-5 rounded-2xl border border-[#b43c3c]/35 bg-[#fff2f2] p-5 text-xs text-[#8b2828] space-y-2"
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      Maximum Limit Reached ({maxSeatCount} / {maxSeatCount} Active Admins)
                    </div>
                    <p className="leading-relaxed">
                      All {maxSeatCount} administrator seats are currently registered and occupied. Nobody else can register until one of the currently registered administrators permanently deletes their account from{" "}
                      <strong>Admin Account Settings</strong>.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleRegisterAdmin} className="mt-4 space-y-4">
                    {regError && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-[#b43c3c]/30 bg-[#fff2f2] px-4 py-3 text-xs text-[#8b2828]"
                      >
                        {regError}
                      </div>
                    )}

                    {/* Section A: Profile + Email OTP + Phone + Photo */}
                    <div className="rounded-2xl border border-black/[0.08] bg-[#f7f9f5] p-4 space-y-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        1. Administrator Identity &amp; Permanent Email Verification
                      </p>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-adm-name" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            Full Legal Name *
                          </label>
                          <input
                            id="reg-adm-name"
                            required
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            placeholder="e.g. Satyabrata Das"
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="reg-adm-phone" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            Unique Mobile Number (+91) *
                          </label>
                          <input
                            id="reg-adm-phone"
                            required
                            value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)}
                            placeholder="+91 98XXXXXXXX"
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                      </div>

                      {/* Permanent Email ID + 6-digit OTP */}
                      <div className="rounded-xl border border-[#485735]/20 bg-white p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="reg-adm-email" className="flex items-center gap-1.5 text-xs font-semibold text-[#1e1e1c]">
                            <Mail className="h-3.5 w-3.5 text-[#485735]" />
                            Permanent Admin Email ID *
                          </label>
                          {verifiedEmailProof ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e9f5eb] px-2.5 py-0.5 text-[10px] font-semibold text-[#292f21]">
                              <CheckCircle2 className="h-3 w-3 text-[#485735]" />
                              Email Verified (Permanent)
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#686c68]">
                              Cannot be modified after registration
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <input
                            id="reg-adm-email"
                            type="email"
                            required
                            disabled={Boolean(verifiedEmailProof)}
                            value={regEmail}
                            onChange={(e) => {
                              setRegEmail(e.target.value);
                              setEmailExistsSwitch(false);
                              setOtpErr(null);
                            }}
                            placeholder="admin@company.com"
                            className="flex-1 min-w-[200px] rounded-xl border border-black/15 bg-white px-3 py-2 text-xs disabled:bg-[#f5f7f2]"
                          />
                          {!verifiedEmailProof && (
                            <button
                              type="button"
                              disabled={otpBusy || otpCooldown > 0}
                              onClick={handleSendAdminRegOtp}
                              className="rounded-full bg-[#292f21] px-4 py-2 text-xs font-semibold text-white hover:bg-[#485735] disabled:opacity-60"
                            >
                              {otpCooldown > 0
                                ? `Resend (${otpCooldown}s)`
                                : otpChallengeId
                                  ? "Resend 6-Digit OTP"
                                  : "Send 6-Digit OTP"}
                            </button>
                          )}
                        </div>

                        {otpErr && (
                          <div className="rounded-xl bg-[#fff2f2] px-3 py-2 text-[11px] text-[#8b2828]">
                            {otpErr}
                            {emailExistsSwitch && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEmail(regEmail.trim().toLowerCase());
                                  setMode("signin");
                                }}
                                className="ml-2 underline font-semibold text-[#292f21]"
                              >
                                Go to Admin Sign In →
                              </button>
                            )}
                          </div>
                        )}

                        {otpChallengeId && !verifiedEmailProof && (
                          <div className="space-y-2 pt-1">
                            <p className="text-[11px] text-[#494e47]">
                              Enter the 6-digit verification code sent to <strong>{otpMasked}</strong>:
                            </p>
                            <div className="flex flex-wrap items-center gap-2.5">
                              <SixDigitOtpInput
                                idPrefix="adm-reg-otp"
                                label="Admin email OTP"
                                value={otpInput}
                                onChange={setOtpInput}
                                disabled={otpBusy}
                                error={Boolean(otpErr)}
                              />
                              <button
                                type="button"
                                disabled={otpBusy || otpInput.trim().length !== 6}
                                onClick={handleVerifyAdminRegOtp}
                                className="rounded-full bg-[#485735] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292f21] disabled:opacity-50"
                              >
                                {otpBusy ? "Verifying..." : "Verify Code"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Password & Profile Photo */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-adm-pass" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            Create Vault Password (8+ chars) *
                          </label>
                          <div className="relative flex items-center">
                            <input
                              id="reg-adm-pass"
                              type={showRegPass ? "text" : "password"}
                              required
                              minLength={8}
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              placeholder="Min 8 characters"
                              className="w-full rounded-xl border border-black/15 bg-white py-2 pl-3 pr-9 text-xs"
                            />
                            <button
                              type="button"
                              aria-label={showRegPass ? "Hide password" : "Show password"}
                              onClick={() => setShowRegPass((v) => !v)}
                              className="absolute right-2.5 text-[#585c58]"
                            >
                              {showRegPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="reg-adm-photo" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            Profile Photo Upload *
                          </label>
                          <div className="flex items-center gap-2.5">
                            <label
                              htmlFor="reg-adm-photo"
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#485735]/40 bg-white px-3 py-2 text-xs font-medium text-[#292f21] hover:bg-[#f2f9ef]"
                            >
                              <Camera className="h-3.5 w-3.5 text-[#485735]" />
                              <span>{regPhoto ? "Change Photo" : "Upload Photo"}</span>
                            </label>
                            <input
                              id="reg-adm-photo"
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => void handleAdminPhotoFile(e, setRegPhoto, "profile photo")}
                            />
                            {regPhoto && (
                              <img
                                src={regPhoto}
                                alt="Admin profile preview"
                                className="h-9 w-9 rounded-full border border-[#485735]/30 object-cover"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Section B: Government ID Type + Number + ID Photo */}
                    <div className="rounded-2xl border border-black/[0.08] bg-[#f7f9f5] p-4 space-y-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        2. Government Identity Verification &amp; ID Photo
                      </p>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-gov-type" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            Government ID Type *
                          </label>
                          <select
                            id="reg-gov-type"
                            value={govIdType}
                            onChange={(e) => setGovIdType(e.target.value as GovIdType)}
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                          >
                            <option value="PAN">PAN Card</option>
                            <option value="AADHAAR">Aadhaar Card / VID</option>
                            <option value="VOTER_ID">Voter ID (EPIC)</option>
                            <option value="PASSPORT">Passport</option>
                            <option value="DRIVING_LICENCE">Driving Licence</option>
                            <option value="OTHER">Other Government Document</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="reg-gov-num" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                            {GOV_ID_META[govIdType].label} *
                          </label>
                          <input
                            id="reg-gov-num"
                            required
                            value={govIdNumber}
                            onChange={(e) => setGovIdNumber(e.target.value)}
                            placeholder={GOV_ID_META[govIdType].placeholder}
                            className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs"
                          />
                          <p className="mt-1 text-[10px] text-[#686c68]">{GOV_ID_META[govIdType].hint}</p>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="reg-gov-photo" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                          Upload Photo of Selected Government ID ({govIdType}) *
                        </label>
                        <div className="flex flex-wrap items-center gap-3">
                          <label
                            htmlFor="reg-gov-photo"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#485735]/40 bg-white px-3.5 py-2 text-xs font-medium text-[#292f21] hover:bg-[#f2f9ef]"
                          >
                            <Upload className="h-3.5 w-3.5 text-[#485735]" />
                            <span>{govIdPhoto ? "Replace Government ID Photo" : "Upload Government ID Photo"}</span>
                          </label>
                          <input
                            id="reg-gov-photo"
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => void handleAdminPhotoFile(e, setGovIdPhoto, "Government ID photo")}
                          />
                          {govIdPhoto && (
                            <div className="flex items-center gap-2 text-[11px] text-[#292f21]">
                              <img
                                src={govIdPhoto}
                                alt="Government ID preview"
                                className="h-10 w-16 rounded-lg border border-[#485735]/30 object-cover"
                              />
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" />
                              <span>ID Photo Ready</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Section C: Admin Portal Login ID + Supporting Identification Document */}
                    <div className="rounded-2xl border border-black/[0.08] bg-[#f7f9f5] p-4 space-y-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
                        3. Admin Portal Login ID &amp; Supporting Identification Document
                      </p>

                      <div>
                        <label htmlFor="reg-portal-id" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                          Admin Portal Login ID *
                        </label>
                        <input
                          id="reg-portal-id"
                          required
                          value={portalLoginId}
                          onChange={(e) => setPortalLoginId(e.target.value)}
                          placeholder="Enter Admin Portal Login Number (e.g. ADM-001)"
                          className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <label htmlFor="reg-sup-photo" className="mb-1 block text-xs font-semibold text-[#1e1e1c]">
                          Supporting Identification Document *
                        </label>
                        <div className="flex flex-wrap items-center gap-3">
                          <label
                            htmlFor="reg-sup-photo"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#485735]/40 bg-white px-3.5 py-2 text-xs font-medium text-[#292f21] hover:bg-[#f2f9ef]"
                          >
                            <FileBadge2 className="h-3.5 w-3.5 text-[#485735]" />
                            <span>
                              {supportingDocPhoto
                                ? "Change Supporting Document"
                                : "Upload Supporting Identification Document"}
                            </span>
                          </label>
                          <input
                            id="reg-sup-photo"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setRegError(null);
                              if (file.type === "application/pdf") {
                                if (file.size > 520_000) {
                                  setRegError("PDF document must be under 500 KB.");
                                  return;
                                }
                                const pdfUrl = await new Promise<string>((resolve, reject) => {
                                  const reader = new FileReader();
                                  reader.onload = () => resolve(String(reader.result || ""));
                                  reader.onerror = () => reject(new Error("Could not read PDF document."));
                                  reader.readAsDataURL(file);
                                });
                                setSupportingDocPhoto(pdfUrl);
                                setSupportingDocName(file.name);
                                return;
                              }
                              setSupportingDocName(file.name);
                              await handleAdminPhotoFile(e, setSupportingDocPhoto, "supporting identification document");
                            }}
                          />
                          {supportingDocPhoto && (
                            <div className="flex items-center gap-2 text-[11px] text-[#292f21]">
                              {supportingDocPhoto.startsWith("data:image/") && (
                                <img
                                  src={supportingDocPhoto}
                                  alt="Supporting identification document preview"
                                  className="h-10 w-16 rounded-lg border border-[#485735]/30 object-cover"
                                />
                              )}
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#485735]" />
                              <span>{supportingDocName || "Supporting Document Uploaded"}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={regBusy || !verifiedEmailProof}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#292f21] px-5 text-sm font-semibold text-white shadow-[0_14px_30px_-8px_rgba(41,47,33,0.45)] transition hover:bg-[#485735] disabled:opacity-55"
                    >
                      <UserPlus className="h-4 w-4 text-[#b6ce6c]" aria-hidden="true" />
                      <span>
                        {regBusy
                          ? "Activating Admin Seat & Credentials..."
                          : "Complete Admin Registration & Enter Portal"}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Institutional Control Boundary Footer inside Panel */}
          <div className="mt-6 space-y-2.5 rounded-2xl border border-black/[0.07] bg-[#f4f7f2] p-4 text-xs">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
              Enforced Security Invariants
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px] text-[#3a3f3a]">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                Permanent Immutable Email
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                Distinct Dual Approvers
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                {maxSeatCount}-Seat Hard PostgreSQL Cap
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 mx-auto mt-6 max-w-6xl rounded-full border border-white/10 bg-black/45 px-5 py-2.5 text-center text-[11px] text-white/80 backdrop-blur-md">
        SURE SAVINGS Institutional Operations · Every administrative mutation is immutably appended to PostgreSQL SHA-256 hash-chained audit records.
      </footer>
    </div>
  );
}
