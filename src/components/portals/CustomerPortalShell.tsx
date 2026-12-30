"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bell,
  CalendarClock,
  Clock,
  FileText,
  Flame,
  Globe,
  HeartPulse,
  Hourglass,
  LayoutDashboard,
  LifeBuoy,
  ListOrdered,
  LogOut,
  Menu,
  ReceiptText,
  Repeat,
  Settings,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { OfflineBanner } from "@/components/common/StateViews";
import { LOCALE_LABELS, type SupportedLocale } from "@/i18n/messages";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";

const PortalAmbientRibbonCanvas = dynamic(
  () =>
    import("@/components/three/PortalAmbientRibbonCanvas").then(
      (m) => m.PortalAmbientRibbonCanvas,
    ),
  { ssr: false, loading: () => <PortalAmbientRibbonFallback variant="customer" /> },
);

interface CustomerSessionInfo {
  userId: string;
  customerCode: string;
  fullLegalName: string;
  preferredLanguage: SupportedLocale;
  profilePhotoObjectKey?: string | null;
  professionGroupLabel?: string | null;
  incomeRangeLabel?: string | null;
  onboardingStep?: number;
  onboardingCompleted?: boolean;
  kycVerified?: boolean;
  kycStatus?: string;
}

export function CustomerPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useLocale();
  const [customer, setCustomer] = useState<CustomerSessionInfo | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch("/api/v1/profile/me", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/auth/login");
          return;
        }
        const json = await res.json();
        if (active && json.success) {
          setCustomer({
            userId: json.data.customer_code,
            customerCode: json.data.customer_code,
            fullLegalName: json.data.full_legal_name,
            preferredLanguage: (json.data.preferred_language || "en") as SupportedLocale,
            profilePhotoObjectKey: json.data.profile_photo_object_key ?? null,
            professionGroupLabel: json.data.profession_group_label ?? null,
            incomeRangeLabel: json.data.income_range_label ?? null,
            onboardingStep: json.data.onboarding_step ?? 1,
            onboardingCompleted: Boolean(json.data.onboarding_completed_at),
            kycVerified: Boolean(json.data.kycVerified ?? json.data.legal_name_verified),
            kycStatus: String(json.data.latestKyc?.status ?? "NOT_SUBMITTED"),
          });
        }
      } catch {
        // Defer auth check error until page action
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    await fetch("/api/v1/auth/login", { method: "DELETE" });
    router.push("/auth/login");
  }

  async function switchLanguage(next: SupportedLocale) {
    setLocale(next);
    await fetch("/api/v1/profile/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferredLanguage: next }),
    }).catch(() => undefined);
  }

  const coreNavItems = [
    { href: "/app/dashboard", label: t.portalNav.dashboard, icon: LayoutDashboard },
    { href: "/app/earnings", label: t.portalNav.earnings, icon: Wallet },
    { href: "/app/transactions", label: t.portalNav.transactions, icon: ListOrdered },
    { href: "/app/receivables", label: t.portalNav.receivables, icon: ReceiptText },
    { href: "/app/bills", label: t.portalNav.bills, icon: CalendarClock },
    { href: "/app/emergency", label: t.portalNav.emergency, icon: HeartPulse },
    { href: "/app/goals", label: t.portalNav.goals, icon: Target },
  ];

  const utilityNavItems = [
    { href: "/app/spending", label: t.portalNav.spending, icon: Flame },
    { href: "/app/income-gap", label: t.portalNav.incomeGap, icon: Hourglass },
    { href: "/app/subscriptions", label: t.portalNav.subscriptions, icon: Repeat },
    { href: "/app/analytics", label: t.portalNav.analytics, icon: TrendingUp },
    { href: "/app/reports", label: t.portalNav.reports, icon: FileText },
    { href: "/app/ai", label: t.portalNav.ai, icon: Sparkles },
    { href: "/app/notifications", label: t.portalNav.notifications, icon: Bell },
    { href: "/app/support", label: t.portalNav.support, icon: LifeBuoy },
    { href: "/app/settings", label: t.portalNav.settings, icon: Settings },
  ];

  const initials = (customer?.fullLegalName || "SS")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const renderNavLink = (item: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileMenuOpen(false)}
        className={`flex min-h-[38px] items-center gap-2.5 rounded-full px-3.5 text-xs font-medium transition ${
          active
            ? "bg-[#99ad6a] text-[#11150f] shadow-[0_8px_20px_-8px_rgba(72,87,53,0.55)]"
            : "text-[#424640] hover:bg-[#e6ece0]/80 hover:text-[#1e1e1c]"
        }`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden text-[#1e1e1c]">
      <PortalAmbientRibbonCanvas variant="customer" />

      <div className="relative z-10 mx-auto max-w-[1440px] p-2.5 sm:p-4 lg:p-6">
        <div className="flex min-h-[calc(100vh-3rem)] flex-col overflow-hidden rounded-[32px] border border-white/75 bg-white/82 shadow-[0_28px_80px_-20px_rgba(24,31,18,0.22)] backdrop-blur-2xl lg:flex-row">
          {/* Desktop Left Sidebar */}
          <aside className="hidden w-[258px] shrink-0 flex-col justify-between border-r border-black/[0.06] bg-[#f8faf6]/90 p-5 lg:flex">
            <div>
              <BrandLogo href="/" size="portal" />

              {/* Customer Vault Card with Profile Photo (REG-01 / REG-09) */}
              <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#292f21] via-[#344028] to-[#1e2418] p-4 text-white shadow-[0_14px_30px_-10px_rgba(41,47,33,0.5)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {customer?.profilePhotoObjectKey && customer.profilePhotoObjectKey.startsWith("data:image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={customer.profilePhotoObjectKey}
                        alt={customer.fullLegalName}
                        className="h-10 w-10 shrink-0 rounded-xl border border-white/25 object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-xs font-semibold text-[#ededd2]">
                        {initials}
                      </span>
                    )}
                    <div className="min-w-0">
                      <span className="block text-[9.5px] uppercase tracking-[0.14em] text-[#a9b77f]">
                        Customer Vault
                      </span>
                      <p className="flex items-center gap-1 truncate text-sm font-medium text-white">
                        <span className="truncate">{customer?.fullLegalName ?? "Loading…"}</span>
                        {customer?.kycVerified && (
                          <BadgeCheck
                            className="h-4 w-4 shrink-0 text-[#6ee78f]"
                            aria-label="KYC Verified"
                          />
                        )}
                      </p>
                      <p className="font-mono text-[10.5px] text-white/75">
                        {customer?.customerCode ?? "SS-…"}
                      </p>
                    </div>
                  </div>
                  {customer?.kycVerified ? (
                    <span
                      title="KYC Verified — Authenticated & Real"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1f7a38]/90 px-2 py-0.5 text-[9.5px] font-semibold text-[#e6f9eb]"
                    >
                      ✓ Verified
                    </span>
                  ) : customer?.kycStatus === "UNDER_REVIEW" || customer?.kycStatus === "SUBMITTED" ? (
                    <Clock className="h-4 w-4 shrink-0 text-amber-300" aria-label="KYC Under Review" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-200" aria-label="KYC Pending" />
                  )}
                </div>
                {(customer?.professionGroupLabel || customer?.incomeRangeLabel) && (
                  <p className="mt-2 truncate border-t border-white/10 pt-2 text-[10px] text-white/75">
                    {customer?.professionGroupLabel || "Member"}
                    {customer?.incomeRangeLabel ? ` · ${customer.incomeRangeLabel}` : ""}
                  </p>
                )}
              </div>

              <div className="mt-4">
                <p className="px-3 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6d736c]">
                  Savings &amp; Collections
                </p>
                <nav aria-label="Customer primary workflow" className="space-y-0.5">
                  {coreNavItems.map(renderNavLink)}
                </nav>
              </div>

              <div className="mt-3.5 border-t border-black/[0.06] pt-3">
                <p className="px-3 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6d736c]">
                  Insights, Governance &amp; Profile
                </p>
                <nav aria-label="Customer tools and profile" className="space-y-0.5">
                  {utilityNavItems.map(renderNavLink)}
                </nav>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 flex min-h-[38px] items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-4 text-xs font-medium text-[#1e1e1c] transition hover:bg-[#1e1e1c] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.portalNav.logout}</span>
            </button>
          </aside>

          {/* Main Workspace Area */}
          <div className="flex min-w-0 flex-1 flex-col bg-[#f7f7f5]/68">
            <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-white/85 px-4 py-3 backdrop-blur-xl sm:px-6">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-black/15 bg-white text-[#1e1e1c] lg:hidden"
                >
                  {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </button>
                <p className="rounded-full border border-[#485735]/20 bg-[#f4fdf6] px-3 py-1 text-[11px] font-medium text-[#292f21]">
                  {t.common.modelABanner}
                </p>
              </div>

              <div className="flex items-center gap-1.5" role="group" aria-label="Language switcher">
                <Globe className="mr-1 h-4 w-4 text-[#585c58]" aria-hidden="true" />
                {(["en", "bn", "hi"] as SupportedLocale[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => void switchLanguage(code)}
                    className={`min-h-[30px] rounded-full px-3 text-xs font-medium transition ${
                      locale === code
                        ? "bg-[#292f21] text-white"
                        : "border border-black/10 bg-white text-[#585c58] hover:bg-[#ededd2]"
                    }`}
                  >
                    {LOCALE_LABELS[code]}
                  </button>
                ))}
              </div>
            </header>

            {/* Mobile Drawer */}
            {mobileMenuOpen && (
              <div className="border-b border-black/10 bg-white p-4 lg:hidden">
                <div className="mb-3 rounded-xl bg-[#292f21] px-3 py-2 text-xs text-white">
                  {customer?.fullLegalName} ({customer?.customerCode})
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {[...coreNavItems, ...utilityNavItems].map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                          active ? "bg-[#99ad6a] text-[#11150f]" : "bg-[#f4f6f1] text-[#1e1e1c]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-3 w-full rounded-xl border border-black/15 py-2 text-xs font-medium text-[#1e1e1c]"
                >
                  {t.portalNav.logout}
                </button>
              </div>
            )}

            <main id="main-content" className="min-w-0 flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-7 lg:pb-24">
              <OfflineBanner />
              {customer && !customer.kycVerified && pathname !== "/app/settings" && (
                <div
                  className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                    customer.kycStatus === "UNDER_REVIEW" || customer.kycStatus === "SUBMITTED"
                      ? "border-amber-300/60 bg-amber-50/90 text-amber-900"
                      : "border-[#b45309]/30 bg-[#fff8ee] text-[#5c3610]"
                  }`}
                >
                  <span>
                    {customer.kycStatus === "UNDER_REVIEW" || customer.kycStatus === "SUBMITTED" ? (
                      <>
                        <strong>KYC Under Admin Review:</strong> Your supporting government ID is being checked by our Admin KYC Verification Queue. Once approved, your green <strong>✓ Verified</strong> tick mark will appear.
                      </>
                    ) : (
                      <>
                        <strong>Action Required — Complete KYC Verification:</strong> Upload your <strong>PAN Card &amp; Identity Card</strong> so our Admin KYC team can verify your account with a green <strong>✓ Verified</strong> tick mark.
                      </>
                    )}
                  </span>
                  <Link
                    href="/app/settings#kyc-upload"
                    className="rounded-full bg-[#292f21] px-4 py-1.5 font-semibold text-white hover:bg-black"
                  >
                    {customer.kycStatus === "UNDER_REVIEW" || customer.kycStatus === "SUBMITTED"
                      ? "View KYC Status →"
                      : "Upload PAN & ID →"}
                  </Link>
                </div>
              )}
              {customer && !customer.onboardingCompleted && pathname !== "/app/onboarding" && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#485735]/30 bg-[#f4fdf6] px-4 py-3 text-xs text-[#292f21]">
                  <span>
                    <strong>Guided Setup in Progress (Step {customer.onboardingStep ?? 1} of 11):</strong> Complete your income sources, cash floor, or first goal to personalize calculations.
                  </span>
                  <Link
                    href="/app/onboarding"
                    className="rounded-full bg-[#292f21] px-4 py-1.5 font-semibold text-white hover:bg-black"
                  >
                    Resume Guided Setup →
                  </Link>
                </div>
              )}
              {children}
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
