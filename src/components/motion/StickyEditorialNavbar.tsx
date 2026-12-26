"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  FileSpreadsheet,
  Globe,
  HeartPulse,
  Lock,
  Menu,
  ReceiptText,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";
import { BrandLogo } from "@/components/brand/BrandLogo";

const FEATURE_GROUPS = [
  {
    title: "Savings & Buffer Engine",
    items: [
      {
        label: "Dynamic Goals & Reality Check",
        desc: "T_new = R ÷ D dynamic daily targets",
        href: "/app/goals",
        icon: Target,
      },
      {
        label: "70% Surplus & Cash Floor",
        desc: "Safe daily pacing protecting groceries & rent",
        href: "/#interactive-sandbox",
        icon: Sliders,
      },
      {
        label: "Time-Locked Emergency Fund",
        desc: "Maturity locks, admin approval & PDF payslips",
        href: "/app/emergency",
        icon: Lock,
      },
      {
        label: "Money to Receive (ADV-12)",
        desc: "Carry-forward ledger & guardian routing",
        href: "/app/receivables",
        icon: ReceiptText,
      },
    ],
  },
  {
    title: "Intelligence & Governance",
    items: [
      {
        label: "Goal & Emergency PDF Payslips",
        desc: "Downloadable date-wise PDF statements",
        href: "/app/goals",
        icon: FileSpreadsheet,
      },
      {
        label: "Read-Only Gemini Coach",
        desc: "Cashflow explainability without write access",
        href: "/app/ai",
        icon: Sparkles,
      },
      {
        label: "Settings, KYC & Support",
        desc: "EN/BN/HI preferences, alerts & tickets",
        href: "/app/settings",
        icon: HeartPulse,
      },
      {
        label: "Isolated 7-Seat Admin Plane",
        desc: "Trigger 740027, dual approval & SHA-256 chain",
        href: "/admin",
        icon: ShieldCheck,
      },
    ],
  },
];

export function StickyEditorialNavbar({ forceDark = false }: { forceDark?: boolean }) {
  const { locale, setLocale, t } = useLocale();
  const [scrolled, setScrolled] = useState(forceDark);
  const [activeSection, setActiveSection] = useState<"overview" | "sandbox" | "ecosystem">("overview");
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (forceDark) {
      setScrolled(true);
      return;
    }
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 90);
      const sandboxEl = document.getElementById("interactive-sandbox");
      const ecoEl = document.getElementById("ecosystem");
      if (ecoEl && y >= ecoEl.offsetTop - 240) {
        setActiveSection("ecosystem");
      } else if (sandboxEl && y >= sandboxEl.offsetTop - 260) {
        setActiveSection("sandbox");
      } else {
        setActiveSection("overview");
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [forceDark]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuHostRef.current && !menuHostRef.current.contains(e.target as Node)) {
        setFeaturesOpen(false);
        setLangOpen(false);
        setMobileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFeaturesOpen(false);
        setLangOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const isDark = forceDark || scrolled;

  return (
    <header ref={menuHostRef} className="fixed inset-x-0 top-0 z-50 w-full">
      {/* Full-Width End-to-End Architectural Header Bar */}
      <div
        className={`relative w-full border-b transition-all duration-300 ${
          isDark
            ? "border-white/12 bg-[#141911]/95 text-white shadow-[0_14px_40px_-12px_rgba(0,0,0,0.48)] backdrop-blur-2xl"
            : "border-black/[0.08] bg-white/92 text-[#1e1e1c] shadow-[0_8px_28px_-10px_rgba(20,28,16,0.1)] backdrop-blur-2xl"
        }`}
      >
        {/* Edge-to-Edge Top Scroll Progress Track */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden">
          <div className="ss-scroll-progress-bar h-full w-full bg-gradient-to-r from-[#8fa653] via-[#c7dc82] to-[#485735]" />
        </div>

        <div className="flex h-[68px] w-full items-center justify-between gap-4 px-4 sm:px-7 lg:px-10 xl:px-14">
          {/* Left Edge Brand Anchor + Architecture Status Pill */}
          <div className="flex min-w-0 items-center gap-3.5">
            <BrandLogo
              href="/"
              brandName={t.brand}
              tagline={t.tagline}
              variant={isDark ? "dark" : "light"}
              size="navbar"
              priority
            />

            <span
              aria-hidden="true"
              className={`hidden h-5 w-px xl:block ${isDark ? "bg-white/15" : "bg-black/10"}`}
            />

            <span
              className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-medium uppercase tracking-[0.12em] xl:inline-flex ${
                isDark
                  ? "border-white/15 bg-white/[0.07] text-[#dce8b8]"
                  : "border-[#485735]/20 bg-[#f4fdf6] text-[#485735]"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#6d8a3a]" />
              Model A · Ledger
            </span>
          </div>

          {/* Center Structured Pill Navigation Track */}
          <nav
            aria-label="Primary"
            className={`hidden items-center gap-1 rounded-full border p-1 lg:flex ${
              isDark
                ? "border-white/12 bg-white/[0.06]"
                : "border-black/[0.06] bg-[#f4f6f2]"
            }`}
          >
            <a
              href="/#overview"
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                activeSection === "overview"
                  ? isDark
                    ? "bg-[#a9b77f] text-[#141a0d] font-semibold shadow-sm"
                    : "bg-white text-[#1e1e1c] font-semibold shadow-sm"
                  : isDark
                    ? "text-white/80 hover:text-white"
                    : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              {t.nav.overview}
            </a>

            <button
              type="button"
              onClick={() => {
                setFeaturesOpen((v) => !v);
                setLangOpen(false);
              }}
              aria-expanded={featuresOpen}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                featuresOpen
                  ? isDark
                    ? "bg-white/18 text-white"
                    : "bg-white text-[#1e1e1c] shadow-sm"
                  : isDark
                    ? "text-white/80 hover:text-white"
                    : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              <span>Features</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  featuresOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            <a
              href="/#interactive-sandbox"
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                activeSection === "sandbox"
                  ? isDark
                    ? "bg-[#a9b77f] text-[#141a0d] font-semibold shadow-sm"
                    : "bg-white text-[#1e1e1c] font-semibold shadow-sm"
                  : isDark
                    ? "text-white/80 hover:text-white"
                    : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              70% Rule
            </a>

            <a
              href="/#ecosystem"
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                activeSection === "ecosystem"
                  ? isDark
                    ? "bg-[#a9b77f] text-[#141a0d] font-semibold shadow-sm"
                    : "bg-white text-[#1e1e1c] font-semibold shadow-sm"
                  : isDark
                    ? "text-white/80 hover:text-white"
                    : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              {t.nav.ecosystem}
            </a>

            <Link
              href="/admin"
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                isDark ? "text-white/80 hover:text-white" : "text-[#585c58] hover:text-[#1e1e1c]"
              }`}
            >
              {t.nav.admin}
            </Link>
          </nav>

          {/* Compact Nav for medium tablets (`md`..`lg`) */}
          <nav
            aria-label="Tablet navigation"
            className="hidden items-center gap-4 text-xs font-medium tracking-[0.04em] md:flex lg:hidden"
          >
            <a href="/#overview" className="opacity-85 hover:opacity-100">
              {t.nav.overview}
            </a>
            <a href="/#ecosystem" className="opacity-85 hover:opacity-100">
              {t.nav.ecosystem}
            </a>
            <Link href="/admin" className="opacity-85 hover:opacity-100">
              {t.nav.admin}
            </Link>
          </nav>

          {/* Right Edge Utility Controls & Action Buttons */}
          <div className="hidden shrink-0 items-center gap-2.5 md:flex">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-[10.5px] font-mono tracking-[0.04em] 2xl:inline-flex ${
                isDark
                  ? "border-white/12 bg-white/[0.05] text-[#cbd3c5]"
                  : "border-black/[0.07] bg-[#f8f9f6] text-[#585c58]"
              }`}
            >
              SHA-256 Audited
            </span>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLangOpen((v) => !v);
                  setFeaturesOpen(false);
                }}
                aria-expanded={langOpen}
                aria-label="Select language"
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-medium transition ${
                  isDark
                    ? "border-white/15 bg-white/[0.06] text-white/90 hover:bg-white/14"
                    : "border-black/[0.08] bg-[#f4f6f2] text-[#1e1e1c] hover:bg-[#eaeee6]"
                }`}
              >
                <Globe className="h-3.5 w-3.5 text-[#5c7834]" aria-hidden="true" />
                <span>{LOCALE_LABELS[locale]}</span>
              </button>
              {langOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2.5 w-40 rounded-2xl border border-black/10 bg-white p-1.5 text-[#1e1e1c] shadow-2xl"
                >
                  {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLocale(code);
                        setLangOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                        locale === code ? "bg-[#ededd2] text-[#292f21]" : "hover:bg-[#f7f7f5]"
                      }`}
                    >
                      <span>{LOCALE_LABELS[code]}</span>
                      {locale === code && <span className="h-1.5 w-1.5 rounded-full bg-[#485735]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Link
              href="/auth/login"
              className={`inline-flex min-h-[38px] items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-all duration-200 ${
                isDark
                  ? "border-white/20 bg-white/[0.08] text-white hover:bg-white/18"
                  : "border-black/15 bg-white text-[#1e1e1c] shadow-xs hover:bg-[#f2f5ee]"
              }`}
            >
              {t.nav.signIn}
            </Link>

            <Link
              href="/auth/register"
              className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-full pl-1.5 pr-4 text-xs font-semibold shadow-sm transition-all duration-200 ${
                isDark
                  ? "bg-[#ededd2] text-[#182112] hover:bg-white"
                  : "bg-gradient-to-r from-[#1e2419] to-[#344424] text-white hover:from-[#293322] hover:to-[#485735]"
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${
                  isDark ? "bg-[#1e2419] text-white" : "bg-white text-[#1e1e1c]"
                }`}
              >
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>{t.nav.signUp}</span>
            </Link>
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-full border border-current/15 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Full-Width End-to-End Desktop Features Mega-Menu Panel */}
      {featuresOpen && (
        <div
          className={`hidden w-full border-b backdrop-blur-2xl transition-all lg:block ${
            isDark
              ? "border-white/12 bg-[#141911]/[0.98] text-white shadow-[0_28px_68px_-14px_rgba(0,0,0,0.65)]"
              : "border-black/[0.08] bg-white/[0.98] text-[#1e1e1c] shadow-[0_24px_60px_-16px_rgba(20,28,16,0.2)]"
          }`}
        >
          <div className="mx-auto max-w-[1440px] px-10 pb-6 pt-6 xl:px-14">
            <div className="grid grid-cols-12 gap-6">
              {FEATURE_GROUPS.map((group) => (
                <div key={group.title} className="col-span-4">
                  <p
                    className={`mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                      isDark ? "text-[#b6ce6c]" : "text-[#485735]"
                    }`}
                  >
                    {group.title}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.label}
                          href={item.href}
                          onClick={() => setFeaturesOpen(false)}
                          className={`group flex items-start gap-3 rounded-2xl p-2.5 transition ${
                            isDark ? "hover:bg-white/10" : "hover:bg-[#f4f7f2]"
                          }`}
                        >
                          <span
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition ${
                              isDark
                                ? "bg-white/10 text-[#c7dc82] group-hover:bg-[#a9b77f] group-hover:text-[#141a0d]"
                                : "bg-[#f2f5ee] text-[#485735] group-hover:bg-[#292f21] group-hover:text-white"
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold">{item.label}</p>
                            <p
                              className={`text-[11px] ${
                                isDark ? "text-white/70" : "text-[#585c58]"
                              }`}
                            >
                              {item.desc}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Right Architectural Spotlight Column */}
              <div className="col-span-4 flex flex-col justify-between rounded-2xl border border-[#485735]/20 bg-gradient-to-br from-[#232b1c] to-[#394b28] p-5 text-white shadow-inner">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-[#dce8b8]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#a9b77f]" />
                    Model A · Financial Core
                  </span>
                  <h3 className="mt-3 text-base font-semibold tracking-tight">
                    Strict 6-Balance Segregation
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/75">
                    Every rupee sits in integer-paise PostgreSQL double-entry journals. Self-reported savings never inflate custody balances.
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center font-mono text-[10px]">
                    <div className="rounded-xl border border-white/12 bg-white/[0.06] p-2">
                      <p className="text-sm font-semibold text-[#dce8b8]">70%</p>
                      <p className="mt-0.5 text-white/65">Surplus Cap</p>
                    </div>
                    <div className="rounded-xl border border-white/12 bg-white/[0.06] p-2">
                      <p className="text-sm font-semibold text-[#dce8b8]">24h</p>
                      <p className="mt-0.5 text-white/65">Lock Cool-off</p>
                    </div>
                    <div className="rounded-xl border border-white/12 bg-white/[0.06] p-2">
                      <p className="text-sm font-semibold text-[#dce8b8]">7 Max</p>
                      <p className="mt-0.5 text-white/65">Admin Seats</p>
                    </div>
                  </div>
                </div>

                <Link
                  href="/auth/register"
                  onClick={() => setFeaturesOpen(false)}
                  className="mt-4 inline-flex items-center justify-between rounded-xl bg-white/12 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <span>Sign up for New Account</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Width Mobile Structured Navigation Drawer */}
      {mobileOpen && (
        <div
          className={`w-full border-b px-4 pb-5 pt-4 backdrop-blur-2xl md:hidden ${
            isDark
              ? "border-white/15 bg-[#141911]/[0.98] text-white shadow-[0_24px_56px_-12px_rgba(0,0,0,0.6)]"
              : "border-black/10 bg-white/[0.98] text-[#1e1e1c] shadow-[0_22px_52px_-12px_rgba(16,24,14,0.24)]"
          }`}
        >
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <a
              href="/#overview"
              onClick={() => setMobileOpen(false)}
              className={`rounded-xl px-3 py-2 transition ${isDark ? "hover:bg-white/10" : "hover:bg-[#f4f6f2]"}`}
            >
              {t.nav.overview}
            </a>
            <a
              href="/#interactive-sandbox"
              onClick={() => setMobileOpen(false)}
              className={`rounded-xl px-3 py-2 transition ${isDark ? "hover:bg-white/10" : "hover:bg-[#f4f6f2]"}`}
            >
              70% Rule Simulator
            </a>
            <a
              href="/#ecosystem"
              onClick={() => setMobileOpen(false)}
              className={`rounded-xl px-3 py-2 transition ${isDark ? "hover:bg-white/10" : "hover:bg-[#f4f6f2]"}`}
            >
              {t.nav.ecosystem}
            </a>
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className={`rounded-xl px-3 py-2 transition ${isDark ? "hover:bg-white/10" : "hover:bg-[#f4f6f2]"}`}
            >
              {t.nav.admin}
            </Link>
            <div className="flex gap-2 pt-2">
              {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLocale(code)}
                  className={`min-h-[40px] flex-1 rounded-xl border text-xs font-medium ${
                    locale === code
                      ? "border-[#485735] bg-[#ededd2] text-[#292f21]"
                      : isDark
                        ? "border-white/15 bg-white/[0.06] text-white"
                        : "border-black/10 bg-[#f7f7f5] text-[#1e1e1c]"
                  }`}
                >
                  {LOCALE_LABELS[code]}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Link
                href="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-current/20 text-xs font-semibold"
              >
                {t.nav.signIn}
              </Link>
              <Link
                href="/auth/register"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[#292f21] text-xs font-semibold text-white"
              >
                {t.nav.signUp}
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
