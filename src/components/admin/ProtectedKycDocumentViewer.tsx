"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, EyeOff, Lock, ShieldCheck, X } from "lucide-react";

export interface KycDocSlotOption {
  slot: "PAN_CARD" | "IDENTITY_CARD";
  label: string;
  docType: string;
  maskedNumber: string;
}

interface ProtectedKycDocumentViewerProps {
  caseId: string;
  customerCode: string;
  customerName: string;
  availableSlots: KycDocSlotOption[];
  initialSlot: "PAN_CARD" | "IDENTITY_CARD";
  adminCode: string;
  adminEmail: string;
  onClose: () => void;
  onApprove: () => Promise<void>;
  onRequestCorrection: () => Promise<void>;
}

export function ProtectedKycDocumentViewer({
  caseId,
  customerCode,
  customerName,
  availableSlots,
  initialSlot,
  adminCode,
  adminEmail,
  onClose,
  onApprove,
  onRequestCorrection,
}: ProtectedKycDocumentViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeSlot, setActiveSlot] = useState<"PAN_CARD" | "IDENTITY_CARD">(initialSlot);
  const [inspectedSlots, setInspectedSlots] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [watermarkText, setWatermarkText] = useState(
    `${adminCode} (${adminEmail}) | ${customerCode} | CONFIDENTIAL`,
  );
  const [shielded, setShielded] = useState(false);
  const [pointerOutside, setPointerOutside] = useState(false);
  const [captureWarning, setCaptureWarning] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const imageDataRef = useRef<{ url: string; mime: string; watermark: string } | null>(null);

  const activeMeta =
    availableSlots.find((s) => s.slot === activeSlot) ?? availableSlots[0];

  const drawWatermarkedCanvas = (img: HTMLImageElement, wm: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maxW = 920;
    const maxH = 540;
    const scale = Math.min(maxW / img.width, maxH / img.height, 1.5);
    const drawW = Math.max(240, Math.round(img.width * scale));
    const drawH = Math.max(180, Math.round(img.height * scale));
    canvas.width = drawW;
    canvas.height = drawH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, drawW, drawH);
    ctx.drawImage(img, 0, 0, drawW, drawH);

    // Subtle forensic grid
    ctx.save();
    ctx.strokeStyle = "rgba(41, 47, 33, 0.10)";
    ctx.lineWidth = 1;
    for (let x = 0; x < drawW; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, drawH);
      ctx.stroke();
    }
    for (let y = 0; y < drawH; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(drawW, y);
      ctx.stroke();
    }

    // Diagonal repeating anti-screenshot watermark baked onto canvas pixels
    ctx.translate(drawW / 2, drawH / 2);
    ctx.rotate((-24 * Math.PI) / 180);
    ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    const lineA = `DO NOT SCREENSHOT · ADMIN KYC ONLY`;
    for (let y = -drawH; y <= drawH; y += 74) {
      for (let x = -drawW; x <= drawW; x += 380) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 2.5;
        ctx.strokeText(lineA, x, y);
        ctx.fillStyle = "rgba(30, 34, 24, 0.36)";
        ctx.fillText(lineA, x, y);

        ctx.strokeText(wm, x, y + 18);
        ctx.fillStyle = "rgba(30, 34, 24, 0.30)";
        ctx.fillText(wm, x, y + 18);
      }
    }
    ctx.restore();

    // Bottom corner attribution bar
    ctx.fillStyle = "rgba(24, 28, 20, 0.80)";
    ctx.fillRect(0, drawH - 28, drawW, 28);
    ctx.fillStyle = "#ededd2";
    ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`AUDIT-LOGGED VIEW: ${wm}`, 12, drawH - 10);
  };

  useEffect(() => {
    let cancelled = false;
    let activePdfUrl: string | null = null;
    const savedImageRef = imageDataRef;

    async function fetchProtectedDoc() {
      setLoading(true);
      setError(null);
      setPdfBlobUrl(null);
      try {
        const res = await fetch(
          `/api/v1/admin/kyc/document/${caseId}?slot=${encodeURIComponent(activeSlot)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          const json = await res.json().catch(() => null);
          if (!cancelled) {
            setError(json?.error?.message || "Unable to load protected document.");
            setLoading(false);
          }
          return;
        }
        const ct = res.headers.get("Content-Type") || "application/octet-stream";
        const wm =
          res.headers.get("X-KYC-Watermark") ||
          `${adminCode} (${adminEmail}) | ${customerCode} | ${activeSlot} | ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`;

        const blob = await res.blob();
        if (cancelled) return;

        setMimeType(ct);
        setWatermarkText(wm);
        setInspectedSlots((prev) => new Set([...prev, activeSlot]));

        if (ct === "application/pdf") {
          activePdfUrl = URL.createObjectURL(blob);
          setPdfBlobUrl(activePdfUrl);
          setLoading(false);
          return;
        }

        const tmpUrl = URL.createObjectURL(blob);
        savedImageRef.current = { url: tmpUrl, mime: ct, watermark: wm };
        setLoading(false);

        const img = new Image();
        img.onload = () => {
          if (!cancelled) {
            drawWatermarkedCanvas(img, wm);
          }
          URL.revokeObjectURL(tmpUrl);
          savedImageRef.current = null;
        };
        img.onerror = () => {
          URL.revokeObjectURL(tmpUrl);
          savedImageRef.current = null;
          if (!cancelled) {
            setError("Uploaded image could not be decoded for protected display.");
          }
        };
        img.src = tmpUrl;
      } catch {
        if (!cancelled) {
          setError("Network error while fetching protected KYC document.");
          setLoading(false);
        }
      }
    }

    void fetchProtectedDoc();

    return () => {
      cancelled = true;
      if (activePdfUrl) URL.revokeObjectURL(activePdfUrl);
      if (savedImageRef.current?.url) {
        URL.revokeObjectURL(savedImageRef.current.url);
        savedImageRef.current = null;
      }
    };
  }, [caseId, activeSlot, adminCode, adminEmail, customerCode]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const triggerShield = (reason: string, durationMs = 4000) => {
      setShielded(true);
      setCaptureWarning(reason);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setShielded(false);
      }, durationMs);
    };

    const onBlur = () => {
      setShielded(true);
      setCaptureWarning("Window lost focus — document shielded to discourage screen capture.");
    };
    const onFocus = () => {
      setShielded(false);
    };
    const onVisibility = () => {
      if (document.hidden) {
        setShielded(true);
        setCaptureWarning("Tab hidden — protected document obscured.");
      } else {
        setShielded(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const isPrintScreen = e.key === "PrintScreen";
      const isSaveOrPrintOrCopy = (e.metaKey || e.ctrlKey) && (k === "p" || k === "s" || k === "c");
      const isMacShot = e.metaKey && e.shiftKey && (k === "3" || k === "4" || k === "5" || k === "s");
      const isWinSnip = e.ctrlKey && e.shiftKey && k === "s";

      if (isPrintScreen || isSaveOrPrintOrCopy || isMacShot || isWinSnip) {
        e.preventDefault();
        e.stopPropagation();
        if (isPrintScreen && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText("").catch(() => undefined);
        }
        triggerShield("Screenshot, copy, save, and print shortcuts are blocked inside the KYC viewer.");
      }
    };

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const isObscured = shielded || pointerOutside;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Protected Admin KYC Document Viewer"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="ss-no-print-kyc fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md select-none"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/20 bg-[#171b14] text-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#485735] text-[#ededd2]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white">
                {activeMeta?.label ?? "Protected Document"} — {customerName} ({customerCode})
              </h3>
              <p className="font-mono text-[11px] text-[#a9b77f]">
                {activeMeta?.docType} · {activeMeta?.maskedNumber} · Admin-Only SHA-256 Audited Session
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close protected viewer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dual Card Tabs (PAN Card | Identity Card) */}
        {availableSlots.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#1c2218] px-6 py-2.5">
            {availableSlots.map((slotOpt) => {
              const isActive = activeSlot === slotOpt.slot;
              const isViewed = inspectedSlots.has(slotOpt.slot);
              return (
                <button
                  key={slotOpt.slot}
                  type="button"
                  onClick={() => setActiveSlot(slotOpt.slot)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#99ad6a] text-[#11150f]"
                      : "border border-white/20 bg-white/5 text-white/85 hover:bg-white/15"
                  }`}
                >
                  <span>{slotOpt.label}</span>
                  <span className="font-mono text-[10px] opacity-80">({slotOpt.maskedNumber})</span>
                  {isViewed && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                        isActive ? "bg-[#11150f]/15 text-[#11150f]" : "bg-[#1f7a38]/80 text-white"
                      }`}
                    >
                      ✓ Viewed
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Warning strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-950/60 px-6 py-2 text-[11px] text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {captureWarning ||
              "View-only watermarked stream. Right-click, download, print, and capture shortcuts are disabled."}
          </span>
          <span className="font-mono text-[10px] text-amber-100/80">
            Inspected: {inspectedSlots.size} / {availableSlots.length} card(s) · {adminCode}
          </span>
        </div>

        {/* Protected Viewport */}
        <div
          className="relative flex min-h-[360px] flex-1 items-center justify-center overflow-auto bg-[#0f120d] p-4"
          onMouseEnter={() => setPointerOutside(false)}
          onMouseLeave={() => setPointerOutside(true)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {loading && (
            <p className="text-xs text-[#a9b77f]">
              Decrypting AES-256-GCM {activeMeta?.label ?? "document"} for view-only audit…
            </p>
          )}
          {!loading && error && (
            <div className="max-w-md rounded-2xl border border-red-400/40 bg-red-950/50 p-4 text-center text-xs text-red-200">
              {error}
            </div>
          )}

          {!loading && !error && mimeType === "application/pdf" && pdfBlobUrl && (
            <div className="relative h-[520px] w-full overflow-hidden rounded-xl border border-white/15 bg-white">
              <iframe
                title={`Protected KYC ${activeMeta?.label ?? "PDF"}`}
                src={`${pdfBlobUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                className={`h-full w-full transition duration-150 ${isObscured ? "blur-2xl opacity-15" : ""}`}
                sandbox="allow-same-origin"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <div className="grid h-[180%] w-[180%] -translate-x-[20%] -translate-y-[20%] -rotate-24 grid-cols-3 place-items-center gap-6 opacity-30">
                  {Array.from({ length: 18 }).map((_, i) => (
                    <span
                      key={i}
                      className="whitespace-nowrap font-mono text-[11px] font-bold tracking-wider text-black"
                      style={{ textShadow: "0 0 3px rgba(255,255,255,0.9)" }}
                    >
                      DO NOT SCREENSHOT · {watermarkText}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!loading && !error && mimeType !== "application/pdf" && (
            <div className="relative flex items-center justify-center rounded-xl border border-white/15 bg-[#1b2017] p-2">
              <canvas
                ref={canvasRef}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                className={`pointer-events-none max-h-[540px] max-w-full rounded-lg transition duration-150 ${
                  isObscured ? "blur-2xl opacity-15" : ""
                }`}
              />
            </div>
          )}

          {/* Privacy Curtain Overlay */}
          {!loading && !error && isObscured && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/55 text-center backdrop-blur-sm">
              <EyeOff className="h-10 w-10 text-[#a9b77f]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-white">Document Shielded</p>
              <p className="mt-1 max-w-sm text-xs text-white/75">
                {shielded
                  ? captureWarning || "Focus this window to continue inspecting the document."
                  : "Keep your cursor inside this protected panel to inspect the document."}
              </p>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#1c2118] px-6 py-4">
          <p className="max-w-md text-[10.5px] leading-relaxed text-white/65">
            Note: No browser can physically prevent external cameras or OS-level hardware screenshots.
            Viewing each card is watermarked and recorded permanently in the SHA-256 Audit Chain.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                try {
                  await onRequestCorrection();
                  onClose();
                } finally {
                  setBusyAction(false);
                }
              }}
              className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
            >
              Correction Needed
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                try {
                  await onApprove();
                  onClose();
                } finally {
                  setBusyAction(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#99ad6a] px-5 py-2 text-xs font-semibold text-[#11150f] hover:bg-[#b2c683] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Approve &amp; Grant ✓ Verified Badge</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable green verified tick badge shown beside authenticated KYC-approved users.
 */
export function KycVerifiedTick({ label = "Verified" }: { label?: string }) {
  return (
    <span
      title="KYC Verified — PAN Card & Identity Card approved by Admin"
      className="inline-flex items-center gap-1 rounded-full border border-[#485735]/30 bg-[#e6f6e9] px-2 py-0.5 text-[10px] font-semibold text-[#1f5c2d]"
    >
      <ShieldCheck className="h-3 w-3 text-[#1f7a38]" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
