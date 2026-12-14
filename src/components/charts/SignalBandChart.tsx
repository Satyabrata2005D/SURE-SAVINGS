"use client";

import React, { useId } from "react";

interface SignalPoint {
  label: string;
  value: number;
}

/**
 * Scene 3 Reference Chart: Diagonal-hatched area polyline with glowing marker dots
 * and floating pill callout badge.
 */
export function SignalBandChart({
  points,
  calloutLabel,
  height = 128,
}: {
  points: SignalPoint[];
  calloutLabel: string;
  height?: number;
}) {
  const uid = useId().replace(/:/g, "");
  const width = 400;
  const padX = 16;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const vals = points.map((p) => p.value);
  const minVal = Math.min(...vals, 0);
  const maxVal = Math.max(...vals, 100);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((pt, i) => {
    const x = padX + (i / Math.max(1, points.length - 1)) * innerW;
    const y = padY + innerH - ((pt.value - minVal) / span) * innerH;
    return { x, y, ...pt };
  });

  const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const bandD =
    coords.length > 0
      ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${height - 10} L ${coords[0].x.toFixed(1)} ${height - 10} Z`
      : "";
  const focusIdx = Math.floor(coords.length * 0.58);
  const focusPt = coords[focusIdx] ?? coords[0];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Buffer signal readiness chart: ${calloutLabel}`}
    >
      <defs>
        <pattern
          id={`hatch-${uid}`}
          width="7"
          height="7"
          patternTransform="rotate(35)"
          patternUnits="userSpaceOnUse"
        >
          <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,0.24)" strokeWidth="1.5" />
        </pattern>
      </defs>

      {bandD && <path d={bandD} fill={`url(#hatch-${uid})`} />}
      {lineD && (
        <path
          d={lineD}
          fill="none"
          stroke="rgba(255,255,255,0.9)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="640"
          strokeDashoffset="0"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="640"
            to="0"
            dur="1.4s"
            fill="freeze"
          />
        </path>
      )}

      {coords.map((c, i) => (
        <g key={i}>
          {i === focusIdx && (
            <circle cx={c.x} cy={c.y} r="8" fill="#a9b77f" opacity="0.28">
              <animate attributeName="r" values="5;10;5" dur="2.6s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.35;0.08;0.35" dur="2.6s" repeatCount="indefinite" />
            </circle>
          )}
          <circle
            cx={c.x}
            cy={c.y}
            r={i === focusIdx ? 4.5 : 2.5}
            fill={i === focusIdx ? "#ffffff" : "#a9b77f"}
          />
        </g>
      ))}

      {focusPt && (() => {
        const pillW = Math.max(56, Math.round(calloutLabel.length * 6.8 + 20));
        const cx = Math.min(width - pillW / 2 - 6, Math.max(pillW / 2 + 6, focusPt.x));
        const cy = Math.max(18, focusPt.y - 18);
        return (
          <g transform={`translate(${cx}, ${cy})`}>
            <rect x={-pillW / 2} y="-12" width={pillW} height="22" rx="11" fill="#ffffff" />
            <text
              x="0"
              y="2.5"
              textAnchor="middle"
              fill="#1e1e1c"
              fontSize="10.5"
              fontWeight="700"
            >
              {calloutLabel}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}
