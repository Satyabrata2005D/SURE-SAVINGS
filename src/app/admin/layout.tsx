import React from "react";
import { AdminPortalShell } from "@/components/portals/AdminPortalShell";

export default function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  return <AdminPortalShell>{children}</AdminPortalShell>;
}
