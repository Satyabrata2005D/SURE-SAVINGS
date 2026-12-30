"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, KeyRound, Lock, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { FloatingSentenceReveal } from "@/components/motion/FloatingSentenceReveal";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";

const PortalAmbientRibbonCanvas = dynamic(
  () =>
    import("@/components/three/PortalAmbientRibbonCanvas").then(
      (m) => m.PortalAmbientRibbonCanvas,
    ),
  { ssr: false, loading: () => <PortalAmbientRibbonFallback variant="auth" /> },
);

const PortalHeroHabitat3D = dynamic(
  () => import("@/components/three/PortalHeroHabitat3D").then((m) => m.PortalHeroHabitat3D),
  { ssr: false },
);

const DEMO_PERSONAS = [
  {
    code: "SS-0000000001",
    name: "Rohan Das",
    badge: "Gig < ₹15k/mo",
    role: "Delivery Partner · ₹12,000/mo · ₹900 Starter Goal (Q-07 benchmark)",
    email: "rohan.delivery@demo.suresavings.in",
  },
  {
    code: "SS-0000000002",
    name: "Ananya Roy",
    badge: "Gig ₹14.2k/mo",
    role: "Part-Time Delivery & Shifts · ₹14,200/mo · ₹1,200 Goal",
    email: "ananya.gig@demo.suresavings.in",
  },
  {
    code: "SS-0000000003",
    name: "Arjun Sen",
    badge: "Family Planner",
    role: "Tuition & Family Goals (₹25k + ₹30k) · Money to Collect Ledger",
    email: "arjun.family@demo.suresavings.in",
  },
];

export default function CustomerLoginPage() {
  const router = useRouter();
  const { locale, setLocale } = useLocale();
  const isProdMode = process.env.NEXT_PUBLIC_SURE_SAVINGS_ENV === "PRODUCTION";
  const [authMode, setAuthMode] = useState<"PASSWORD" | "OTP">("PASSWORD");
  const [identifier, setIdentifier] = useState(isProdMode ? "" : "arjun.family@demo.suresavings.in");
  const [password, setPassword] = useState(isProdMode ? "" : "SureSave@2026");

  // Returning user Mobile OTP login state (REG-10)
  const [otpPhone, setOtpPhone] = useState("");
  const [otpChallengeId, setOtpChallengeId] = useState("");
  const [otpUserId, setOtpUserId] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirectNoticeEmail, setRedirectNoticeEmail] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefillEmail = new URLSearchParams(window.location.search).get("email")?.trim();
    if (prefillEmail) {
      setAuthMode("PASSWORD");
      setIdentifier(prefillEmail);
      setPassword("");
      setRedirectNoticeEmail(prefillEmail);
    }
  }, []);

  async function handleLogin(e: React.FormEvent, overrideEmail?: string) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: overrideEmail ?? identifier,
          password: overrideEmail ? "SureSave@2026" : password,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message ?? "Sign in failed.");
        return;
      }
      if (json.data?.preferredLanguage) {
        setLocale(json.data.preferredLanguage);
      }
      if (json.data?.onboardingCompleted === false) {
        router.push("/app/onboarding");
      } else {
        router.push("/app/dashboard");
      }
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  async function sendLoginOtp() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEND_LOGIN_OTP", phone: otpPhone }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error?.message || "Could not send login OTP.");
        return;
      }
      setOtpChallengeId(json.data.challengeId);
      setOtpUserId(json.data.userId);
      setDemoOtpHint(json.data.sandboxDemoOtp ?? null);
      if (json.data.sandboxDemoOtp) {
        setOtpCode(json.data.sandboxDemoOtp);
      }
    } finally {
      setLoading(false);
    }
  }

  async function verifyLoginOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VERIFY_LOGIN_OTP",
          challengeId: otpChallengeId,
          userId: otpUserId,
          otpCode,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error?.message || "OTP verification failed.");
        return;
      }
      if (json.data?.preferredLanguage) {
        setLocale(json.data.preferredLanguage);
      }
      if (json.data?.onboardingCompleted === false) {
        router.push("/app/onboarding");
      } else {
        router.push("/app/dashboard");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-7 text-[#1e1e1c]">
      <PortalAmbientRibbonCanvas variant="auth" />

      <div className="relative z-10 mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 rounded-full border border-white/75 bg-white/80 px-5 py-3 shadow-sm backdrop-blur-xl">
        <BrandLogo href="/" size="auth" priority />
        <div className="flex flex-wrap items-center gap-2">
          <Globe className="h-4 w-4 text-[#585c58]" aria-hidden="true" />
          {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLocale(code)}
              className={`min-h-[32px] rounded-full px-3 text-xs font-medium transition ${
                locale === code
                  ? "bg-[#292f21] text-white"
                  : "border border-black/10 bg-white/80 text-[#585c58] hover:bg-[#ededd2]"
              }`}
            >
              {LOCALE_LABELS[code]}
            </button>
          ))}
          <Link
            href="/admin"
            className="ml-1 inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#292f21]/20 bg-[#f7f7f5] px-3.5 text-xs font-medium text-[#292f21] transition hover:bg-[#292f21] hover:text-white"
          >
            <Lock className="h-3 w-3" aria-hidden="true" />
            Admin Portal
          </Link>
        </div>
      </div>

      <main
        id="main-content"
        className="relative z-10 mx-auto mt-7 grid max-w-5xl grid-cols-1 gap-7 md:grid-cols-[1.06fr_0.94fr]"
      >
        <section className="ss-glass-light rounded-[32px] p-7 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-[#485735]/25 bg-white/90 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-[#485735]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              CUSTOMER SIGN-IN · REG-10
            </p>
            <Link href="/admin" className="text-[11px] font-medium text-[#485735] underline underline-offset-4">
              Isolated Admin Portal →
            </Link>
          </div>

          <FloatingSentenceReveal
            as="h1"
            immediate
            className="mt-3 text-3xl font-light tracking-[-0.03em] text-[#1e1e1c]"
            clauses={[
              { text: "Enter your", muted: true },
              { text: "SURE SAVINGS", accent: true },
              { text: "Vault" },
            ]}
          />
          <p className="mt-1.5 text-xs leading-relaxed text-[#2e322e]">
            Returning customers sign in using their registered mobile number or email address (REG-10). Customer and admin authentication remain strictly isolated (ADM-01).
          </p>

          {redirectNoticeEmail && (
            <div className="mt-4 rounded-2xl border border-[#485735]/30 bg-[#f4f9f1] px-4 py-2.5 text-xs text-[#292f21]">
              <strong>Account found:</strong>{" "}
              <span className="font-mono">{redirectNoticeEmail}</span> is already registered. Sign in below — you do not need to sign up again.
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-black/10 bg-[#f4f6f1] p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode("PASSWORD");
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
                authMode === "PASSWORD" ? "bg-[#292f21] text-white shadow-sm" : "text-[#4a4f49] hover:text-[#1e1e1c]"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Phone / Email + Password
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode("OTP");
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
                authMode === "OTP" ? "bg-[#292f21] text-white shadow-sm" : "text-[#4a4f49] hover:text-[#1e1e1c]"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Mobile OTP Sign-In
            </button>
          </div>

          {authMode === "PASSWORD" ? (
            <form onSubmit={(e) => handleLogin(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-medium text-[#1e1e1c]">
                  Registered Mobile Number, Email, or Customer ID (SS-*)
                </label>
                <input
                  id="login-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  placeholder="+919830012345 or email@example.com"
                  className="mt-1.5 w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-sm shadow-inner"
                />
              </div>

              <div>
                <label htmlFor="login-pw" className="block text-xs font-medium text-[#1e1e1c]">
                  Password
                </label>
                <input
                  id="login-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="mt-1.5 w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-sm shadow-inner"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#292f21] disabled:opacity-60"
              >
                <span>{loading ? "Authenticating…" : "Sign in"}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          ) : isProdMode ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3.5 text-xs leading-relaxed text-amber-950">
                <p className="font-semibold">SMS OTP delivery is not connected yet</p>
                <p className="mt-1">
                  This production environment currently verifies accounts via <strong>6-digit Email OTP</strong> (SMTP). Live SMS OTP sign-in requires connecting an SMS gateway (e.g., Twilio, MSG91, or Firebase Phone Auth).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("PASSWORD");
                  setError(null);
                }}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#292f21]"
              >
                <span>Continue with Phone / Email + Password</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <form onSubmit={verifyLoginOtp} className="mt-5 space-y-4">
              <div>
                <label htmlFor="otp-phone" className="block text-xs font-medium text-[#1e1e1c]">
                  Registered Mobile Number (+91)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="otp-phone"
                    type="tel"
                    required
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    placeholder="+919830000003"
                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-2.5 text-sm shadow-inner"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void sendLoginOtp()}
                    className="shrink-0 rounded-2xl border border-[#485735] bg-[#f4fdf6] px-4 py-2.5 text-xs font-medium text-[#292f21] hover:bg-[#ededd2]"
                  >
                    Send OTP
                  </button>
                </div>
              </div>

              {otpChallengeId && (
                <div className="rounded-2xl border border-[#485735]/25 bg-[#f4fdf6] p-3.5 space-y-2.5 text-xs">
                  {demoOtpHint && (
                    <p className="text-[#292f21]">
                      Staging Sandbox OTP: <strong className="font-mono text-sm">{demoOtpHint}</strong>
                    </p>
                  )}
                  <label htmlFor="otp-login-code" className="block font-medium text-[#1e1e1c]">
                    Enter 6-Digit OTP
                  </label>
                  <input
                    id="otp-login-code"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 font-mono text-sm tracking-[0.2em]"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !otpChallengeId}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1e1e1c] px-5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#292f21] disabled:opacity-60"
              >
                <span>{loading ? "Verifying OTP…" : "Verify OTP & Sign in"}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          )}

          <div className="mt-5 rounded-2xl border border-[rgba(30,30,28,0.08)] bg-[#f7f7f5] px-4 py-3 text-[11px] text-[#585c58]">
            <strong>Account rules (REG-12 / REG-13):</strong> One phone number and one email address belong strictly to one account. Lost contact recovery is routed through Admin Support identity checks.
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-black/10 pt-4 text-xs">
            <span className="text-[#585c58]">New to SURE SAVINGS?</span>
            <Link href="/auth/register" className="font-semibold text-[#485735] underline underline-offset-4">
              Register &amp; receive Customer ID →
            </Link>
          </div>
        </section>

        <Spatial3DCard
          maxTiltDeg={2.4}
          glowColor="rgba(169, 183, 127, 0.22)"
          className="rounded-[32px]"
        >
          <aside className="flex h-full flex-col justify-between gap-4 rounded-[32px] border border-white/45 bg-[#f4f7f1]/90 p-6 shadow-[0_24px_60px_-14px_rgba(24,31,18,0.16)] backdrop-blur-2xl sm:p-7">
            <div className="space-y-4">
              <PortalHeroHabitat3D
                progressRatio={0.74}
                accentMode="emerald"
                label="Smart Income Buffer Sanctuary"
                sublabel="Protected Lock + Open Emergency"
              />

              {!isProdMode ? (
                <>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#292f21]">
                    <ShieldCheck className="h-4 w-4 text-[#485735]" aria-hidden="true" />
                    <span>STAGING DEMONSTRATION PROFILES (NON-PRODUCTION)</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#585c58]">
                    Select a seeded staging persona to test pre-populated records, or create your own blank customer account via registration &amp; guided onboarding.
                  </p>

                  <div className="space-y-2.5">
                    {DEMO_PERSONAS.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        disabled={loading}
                        onClick={(e) => {
                          setIdentifier(p.email);
                          setPassword("SureSave@2026");
                          void handleLogin(e as unknown as React.FormEvent, p.email);
                        }}
                        className="ss-card-hover group relative w-full overflow-hidden rounded-2xl border border-black/10 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#485735]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1e1e1c]">{p.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-[#f4fdf6] border border-[#485735]/20 px-2 py-0.5 text-[10px] font-medium text-[#485735]">
                              {p.badge}
                            </span>
                            <span className="rounded-full bg-[#ededd2] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#292f21]">
                              {p.code}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-[#585c58]">{p.role}</p>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-3 rounded-2xl border border-[#485735]/20 bg-white p-4 text-xs text-[#2e322e]">
                  <p className="font-semibold text-[#1e1e1c]">100% Customer-Driven Production Workspace</p>
                  <p>
                    Every account manages its own isolated PostgreSQL records: personal income streams, expenses, protected cash floor, custom goal category trees, emergency pockets, and receivables.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3 text-[11px] text-[#585c58]">
              <span>Governance &amp; Unlock Desk (ADM-01):</span>
              <Link href="/admin" className="font-semibold text-[#1e1e1c] underline underline-offset-4">
                Enter Separate Admin Portal →
              </Link>
            </div>
          </aside>
        </Spatial3DCard>
      </main>
    </div>
  );
}
