"use client";

import { useEffect, useState } from "react";

export interface GraphicsProfile {
  ready: boolean;
  webglAvailable: boolean;
  webgpuAvailable: boolean;
  reducedMotion: boolean;
  tier: "high" | "mobile" | "fallback";
  dpr: number;
}

export function useGraphicsProfile(): GraphicsProfile {
  const [profile, setProfile] = useState<GraphicsProfile>({
    ready: false,
    webglAvailable: false,
    webgpuAvailable: false,
    reducedMotion: false,
    tier: "fallback",
    dpr: 1,
  });

  useEffect(() => {
    let cancelled = false;

    async function detect() {
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
      const isMobile = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;

      let webglAvailable = false;
      try {
        const canvas = document.createElement("canvas");
        const gl =
          canvas.getContext("webgl2", { powerPreference: "high-performance" }) ||
          canvas.getContext("webgl");
        webglAvailable = Boolean(gl);
      } catch {
        webglAvailable = false;
      }

      let webgpuAvailable = false;
      try {
        const navGpu = (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu;
        if (navGpu?.requestAdapter) {
          const adapter = await navGpu.requestAdapter();
          webgpuAvailable = Boolean(adapter);
        }
      } catch {
        webgpuAvailable = false;
      }

      if (cancelled) return;

      const tier: GraphicsProfile["tier"] = !webglAvailable
        ? "fallback"
        : isMobile || reducedMotion
        ? "mobile"
        : "high";

      setProfile({
        ready: true,
        webglAvailable,
        webgpuAvailable,
        reducedMotion,
        tier,
        dpr: tier === "high" ? Math.min(window.devicePixelRatio || 1, 2) : 1,
      });
    }

    detect();
    return () => {
      cancelled = true;
    };
  }, []);

  return profile;
}
