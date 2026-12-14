"use client";

import React from "react";
import { CustomerPortalShell } from "@/components/portals/CustomerPortalShell";

export default function AppPortalLayout({ children }: { children: React.ReactNode }) {
  return <CustomerPortalShell>{children}</CustomerPortalShell>;
}
