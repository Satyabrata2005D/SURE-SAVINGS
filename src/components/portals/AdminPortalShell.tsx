"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { PortalAmbientRibbonFallback } from "@/components/three/PortalAmbientRibbonCanvas";
import { BrandLogo } from "@/components/brand/BrandLogo";

const PortalAmbientRibbonCanvas = dynamic(
  () =>
    import("@/components/three/PortalAmbientRibbonCanvas").then(
      (m) => m.PortalAmbientRibbonCanvas,
    ),
  { ssr: false, loading: () => <PortalAmbientRibbonFallback variant="admin" /> },
);

interface AdminSessionInfo {
  adminId: string;
  adminCode: string;
  displayName: string;
  email: string;
  seatNumber: number | null;
  roles: string[];
  permissions: string[];
  mfaVerified: boolean;
}

export function AdminPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [admin, setAdmin] = useState<AdminSessionInfo | null>(null);
  const [checked, setChecked] = useState(false);

  const isLoginRoute = pathname === "/admin";

  useEffect(() => {
    let active = true;
    async function checkAuth() {
      if (isLoginRoute) {
        if (active) setChecked(true);
        return;
      }
      try {
        const res = await fetch("/api/v1/admin/auth", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/admin");
          return;
        }
        const json = await res.json();
        if (active && json.success) {
          setAdmin(json.data.admin);
        } else if (active) {
          router.replace("/admin");
        }
      } finally {
        if (active) setChecked(true);
      }
    }
    void checkAuth();
    return () => {
      active = false;
    };
  }, [isLoginRoute, router]);

  async function handleLogout() {
    await fetch("/api/v1/admin/auth", { method: "DELETE" });
    router.push("/admin");
  }

  if (isLoginRoute) {
    return <>{children}</>;
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden text-[#1e1e1c]">
      {/* Fixed Obsidian + Deep Moss + Warm Sand 3D Ribbon Canvas */}
      <PortalAmbientRibbonCanvas variant="admin" />

      <div className="relative z-10 mx-auto max-w-[1440px] p-2.5 sm:p-4 lg:p-6">
        <div className="min-h-[calc(100vh-3rem)] rounded-[32px] border border-white/30 bg-[#f7f7f5]/94 p-3 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.45)] backdrop-blur-2xl sm:p-5">
          <header className="sticky top-3 z-30 rounded-[22px] border border-white/15 bg-[#191f16]/94 px-5 py-3 text-white shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3.5">
                <BrandLogo
                  href="/admin/dashboard"
                  brandName="SURE SAVINGS"
                  tagline="GOVERNANCE DESK"
                  variant="dark"
                  size="portal"
                />
                <div className="hidden flex-col gap-0.5 sm:flex">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#a9b77f]/40 bg-[#292f21] px-2.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-[#ededd2]">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Isolated Session
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#c2c7bf]">
                    Max 7 Active Seats · Dual Approval · Hash-Chained Audit Log
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {admin && (
                  <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-md">
                    <Users className="h-3.5 w-3.5 text-[#b6ce6c]" aria-hidden="true" />
                    <span className="whitespace-nowrap">
                      <strong className="font-mono">{admin.adminCode}</strong> · {admin.displayName}{" "}
                      (Seat #{admin.seatNumber ?? "—"})
                    </span>
                    <span className="hidden rounded-full bg-[#485735] px-2 py-0.5 text-[9px] sm:inline-block">
                      {admin.roles.join(", ")}
                    </span>
                  </div>
                )}

                <Link
                  href="/admin"
                  className="rounded-full border border-white/20 px-3 py-1.5 text-xs text-white/90 transition hover:bg-white/10"
                >
                  Switch Operator
                </Link>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1e1e1c] transition hover:bg-[#ededd2]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          </header>

          <main className="pt-6">
            {!checked ? (
              <div className="rounded-[24px] border border-black/[0.08] bg-white p-8 text-sm text-[#585c58] shadow-sm">
                Verifying institutional admin session &amp; MFA assertion...
              </div>
            ) : !admin ? (
              <div className="flex items-center gap-3 rounded-[24px] border border-black/[0.08] bg-white p-8 text-sm text-[#8b2828] shadow-sm">
                <ShieldAlert className="h-5 w-5" />
                Admin authentication required. Redirecting to isolated admin sign-in...
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
