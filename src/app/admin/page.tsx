"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";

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

export default function AdminSignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("approver1@suresavings.in");
  const [password, setPassword] = useState("AdminVault@2026");
  const [showPass, setShowPass] = useState(false);
  const [mfaCode, setMfaCode] = useState("246810");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedOperator = SEEDED_ADMINS.find((a) => a.email === email) ?? SEEDED_ADMINS[1];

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

      {/* Balanced Full-Height Two-Column Institutional Governance Grid */}
      <main
        id="main-content"
        className="relative z-10 mx-auto mt-6 grid max-w-6xl grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
      >
        {/* Left Dark Frosted Command & 7-Seat Telemetry Column */}
        <section className="flex flex-col justify-between gap-5 rounded-[32px] border border-white/15 bg-[#151b12]/90 p-6 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.55)] backdrop-blur-2xl sm:p-7 lg:col-span-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#a9b77f]/35 bg-[#242e1b] px-3 py-1 text-[11px] font-medium text-[#ededd2]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#b6ce6c]" aria-hidden="true" />
                PostgreSQL 7-Seat Hard Limit · Trigger 740027
              </span>
              <span className="font-mono text-[11px] text-[#b6ce6c]">4 / 7 Occupied</span>
            </div>

            <h1 className="text-3xl font-light leading-tight tracking-[-0.03em] text-white sm:text-4xl">
              SURE SAVINGS <span className="font-normal text-[#b6ce6c]">Operational Governance</span>
            </h1>

            <p className="text-xs leading-relaxed text-[#d3d9d1] sm:text-[13px]">
              Isolated HTTP-only cookie audience (
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-[#ededd2]">
                ss_admin_session
              </code>
              ), Argon2id password verification, and mandatory MFA assertion. Customer sessions cannot invoke admin routes.
            </p>

            {/* Live 3D Seat Vault + Visual 7-Seat Occupancy Matrix */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[198px_1fr]">
              <div className="min-h-[196px]">
                <PortalHeroHabitat3D
                  progressRatio={4 / 7}
                  accentMode="obsidian"
                  label="4 / 7 Seats"
                  sublabel="Lock 740027"
                  className="h-full"
                />
              </div>

              <div className="flex flex-col justify-between rounded-[22px] border border-white/12 bg-black/30 p-4">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-[#a9b77f]">
                  <span>Advisory Seat Registry</span>
                  <span>Max 7</span>
                </div>

                <div className="my-2 grid grid-cols-7 gap-1.5">
                  {SEAT_SLOTS.map((slot) => {
                    const occupied = slot <= 4;
                    const activeSlot = selectedOperator.seat === slot;
                    return (
                      <div
                        key={slot}
                        className={`flex flex-col items-center justify-center rounded-xl border py-2 text-center transition ${activeSlot
                          ? "border-[#b6ce6c] bg-[#3b4d24] text-white"
                          : occupied
                            ? "border-white/20 bg-white/10 text-[#ededd2]"
                            : "border-dashed border-white/15 bg-transparent text-white/40"
                          }`}
                      >
                        <span className="font-mono text-[10px] font-semibold">S{slot}</span>
                        <span
                          className={`mt-1 h-1.5 w-1.5 rounded-full ${occupied ? "bg-[#b6ce6c]" : "bg-white/20"
                            }`}
                        />
                      </div>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#cfd5cd]">
                  Database trigger <code className="text-[#ededd2]">enforce_admin_seat_limit()</code> blocks Seat #8 creation atomically.
                </p>
              </div>
            </div>
          </div>

          {/* Structured Staging Operator RBAC Switcher */}
          <div className="rounded-[24px] border border-white/12 bg-black/35 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#a9b77f]">
                Quick Select Staging Operator (Dual-Approval Testing)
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
                      setEmail(adm.email);
                      setPassword("AdminVault@2026");
                      setMfaCode("246810");
                    }}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${selected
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
                    <div className="mt-1 text-xs font-medium text-white">{adm.label}</div>
                    <div className="mt-0.5 text-[10px] text-[#aeb5ab]">{adm.scope}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Crisp White Structured MFA Sign-In Workstation (Matches Left Column Height) */}
        <section className="flex flex-col justify-between rounded-[32px] border border-white/40 bg-[#fcfdfd] p-7 text-[#1e1e1c] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.5)] sm:p-9 lg:col-span-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#292f21] text-[#ededd2]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-[#1e1e1c]">
                    Operator Sign-In &amp; MFA Assertion
                  </h2>
                  <p className="text-xs text-[#585c58]">
                    Signing in as <strong className="font-mono text-[#292f21]">{selectedOperator.code}</strong> · {selectedOperator.label}
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-[#485735]/25 bg-[#f4fdf6] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#292f21]">
                SEAT #{selectedOperator.seat}
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[#b43c3c]/30 bg-[#fff2f2] px-4 py-3 text-xs text-[#8b2828]"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSignIn} className="mt-6 space-y-4">
              <div>
                <label htmlFor="adm-email" className="mb-1.5 block text-xs font-semibold text-[#1e1e1c]">
                  Operator Institutional Email
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="adm-mfa" className="block text-xs font-semibold text-[#1e1e1c]">
                    6-Digit Hardware / Authenticator MFA Code
                  </label>
                  <button
                    type="button"
                    onClick={() => setMfaCode("246810")}
                    className="rounded-full bg-[#ededd2] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#292f21] hover:bg-[#dce3b8]"
                  >
                    Fill Staging MFA: 246810
                  </button>
                </div>
                <div className="relative flex items-center">
                  <KeyRound className="absolute left-3.5 h-4 w-4 text-[#585c58]" aria-hidden="true" />
                  <input
                    id="adm-mfa"
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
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
          </div>

          {/* Institutional Control Boundary Footer inside Panel */}
          <div className="mt-6 space-y-2.5 rounded-2xl border border-black/[0.07] bg-[#f4f7f2] p-4 text-xs">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#485735]">
              Enforced Security Invariants
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px] text-[#3a3f3a]">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                Zero Direct Balance Edits
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                Distinct Dual Approvers
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#485735]" aria-hidden="true" />
                SHA-256 Audit Chained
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
