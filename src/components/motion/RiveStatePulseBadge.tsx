"use client";

import React from "react";

export type StatePulseMode =
  | "ACTIVE"
  | "SIMULATED"
  | "SELF_REPORTED"
  | "PROTECTED"
  | "VERIFIED"
  | "ESCALATED";

const MODE_STYLE: Record<StatePulseMode, { dot: string; ring: string; bg: string; text: string }> = {
  ACTIVE: {
    dot: "#75864d",
    ring: "rgba(117, 134, 77, 0.35)",
    bg: "#f4fdf6",
    text: "#292f21",
  },
  SIMULATED: {
    dot: "#8f7c60",
    ring: "rgba(143, 124, 96, 0.3)",
    bg: "#f7f4ee",
    text: "#4e4332",
  },
  SELF_REPORTED: {
    dot: "#6d82a1",
    ring: "rgba(109, 130, 161, 0.3)",
    bg: "#f2f5f9",
    text: "#2c3d55",
  },
  PROTECTED: {
    dot: "#485735",
    ring: "rgba(72, 87, 53, 0.35)",
    bg: "#ededd2",
    text: "#292f21",
  },
  VERIFIED: {
    dot: "#2f5d24",
    ring: "rgba(47, 93, 36, 0.35)",
    bg: "#edf7ec",
    text: "#1d3d16",
  },
  ESCALATED: {
    dot: "#9e4a2b",
    ring: "rgba(158, 74, 43, 0.35)",
    bg: "#fbf1ed",
    text: "#6f2e17",
  },
};

/**
 * State-machine animated status indicator (uses lightweight animated SVG state transitions;
 * designed around Rive state-machine semantics while keeping 0 network .riv failures).
 */
export function RiveStatePulseBadge({
  mode,
  label,
}: {
  mode: StatePulseMode;
  label: string;
}) {
  const s = MODE_STYLE[mode];

  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border border-black/10 px-2.5 py-1 text-[11px] font-medium tracking-wide"
      style={{ backgroundColor: s.bg, color: s.text }}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <circle cx="6" cy="6" r="5" fill={s.ring}>
          <animate
            attributeName="r"
            values="3.5;5.5;3.5"
            dur="2.4s"
            repeatCount="indefinite"
          />
          <animate
            attributeName="opacity"
            values="0.9;0.25;0.9"
            dur="2.4s"
            repeatCount="indefinite"
          />
        </circle>
        <circle cx="6" cy="6" r="3" fill={s.dot} />
      </svg>
      <span>{label}</span>
    </span>
  );
}
