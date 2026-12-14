"use client";

import React, { useState } from "react";

interface EcosystemNode {
  id: string;
  label: string;
  x: number;
  y: number;
  moduleRef: string;
  summary: string;
  tone: "olive" | "slate" | "sand";
}

const NODES: EcosystemNode[] = [
  {
    id: "customer",
    label: "CUSTOMER",
    x: 110,
    y: 120,
    moduleRef: "M-01 – M-04",
    summary: "Unique SS-{ID}, Argon2id auth, tokenized KYC (zero raw Aadhaar storage), English/বাংলা/हिन्दी.",
    tone: "olive",
  },
  {
    id: "income",
    label: "VARIABLE INCOME",
    x: 245,
    y: 72,
    moduleRef: "M-05 & CUR-01",
    summary: "Multiple irregular income sources, essential expenses, protected cash floor & 70% surplus rule.",
    tone: "slate",
  },
  {
    id: "goals",
    label: "DYNAMIC GOALS",
    x: 245,
    y: 235,
    moduleRef: "M-06 – M-08",
    summary: "Customer-defined names, recursive category trees, leaf-sum validation & cycle triggers.",
    tone: "sand",
  },
  {
    id: "core",
    label: "SURE SAVINGS ENGINE",
    x: 500,
    y: 155,
    moduleRef: "M-09 / Engine 1–3",
    summary: "Deterministic integer-paise calculation core: dynamic daily target T_new = R ÷ D with Banker's rounding.",
    tone: "olive",
  },
  {
    id: "calendar",
    label: "DAILY CALENDAR",
    x: 745,
    y: 72,
    moduleRef: "M-10 & IST Rollover",
    summary: "Separates SELF_REPORTED activity entries from PARTNER_VERIFIED custody records in Asia/Kolkata.",
    tone: "olive",
  },
  {
    id: "reserves",
    label: "EMERGENCY & LOCKS",
    x: 745,
    y: 235,
    moduleRef: "M-11, M-12 & ADV-05",
    summary: "Instant emergency reserve kept independent from protected commitments with 24h cooling-off & dual approval.",
    tone: "sand",
  },
  {
    id: "ledger",
    label: "IMMUTABLE LEDGER",
    x: 895,
    y: 155,
    moduleRef: "M-17, M-15 & M-26",
    summary: "Balanced DEBIT = CREDIT PostgreSQL journals, 6 isolated balance buckets & SHA-256 hash-chained audit logs.",
    tone: "slate",
  },
];

const EDGES: Array<[string, string]> = [
  ["customer", "income"],
  ["customer", "goals"],
  ["income", "core"],
  ["goals", "core"],
  ["core", "calendar"],
  ["core", "reserves"],
  ["calendar", "ledger"],
  ["reserves", "ledger"],
];

/**
 * Scene 4 Reference Replication: Interactive Hub-and-Spoke Ecosystem Architecture Diagram
 * showing the actual SURE SAVINGS data & custody boundaries.
 */
export function EcosystemNetworkDiagram() {
  const [selectedId, setSelectedId] = useState<string>("core");
  const selectedNode = NODES.find((n) => n.id === selectedId) ?? NODES[3];

  const byId = new Map(NODES.map((n) => [n.id, n]));

  return (
    <div className="relative overflow-hidden rounded-3xl border border-black/10 bg-white p-5 sm:p-8 shadow-[0_12px_40px_rgba(18,22,16,0.06)]">
      {/* Subtle architectural grid & top-left mint wash (matches video frame 19.50) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 10%, #f4fdf6 0%, transparent 45%), linear-gradient(to right, rgba(30,30,28,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,30,28,0.035) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 42px 42px, 42px 42px",
        }}
      />

      <div className="relative z-10">
        <svg
          viewBox="0 0 1000 310"
          className="h-auto w-full select-none"
          role="img"
          aria-label="SURE SAVINGS End-to-End Financial Ecosystem Architecture"
        >
          {/* Connection hairlines */}
          {EDGES.map(([fromId, toId], i) => {
            const a = byId.get(fromId)!;
            const b = byId.get(toId)!;
            const isHighlighted = fromId === selectedId || toId === selectedId;
            return (
              <g key={`${fromId}-${toId}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={isHighlighted ? "#485735" : "#c8ccc8"}
                  strokeWidth={isHighlighted ? 1.8 : 1.1}
                  strokeDasharray={i % 3 === 1 ? "4 4" : undefined}
                />
                {/* Gentle animated data packet dot */}
                <circle r="3.2" fill="#75864d" opacity={isHighlighted ? 0.95 : 0.45}>
                  <animateMotion
                    dur={`${3.6 + (i % 3) * 0.8}s`}
                    repeatCount="indefinite"
                    path={`M ${a.x} ${a.y} L ${b.x} ${b.y}`}
                  />
                </circle>
              </g>
            );
          })}

          {/* 4-Corner Bracket Targeting Reticle around Core Hub (matches Scene 4 frame 19.50!) */}
          <g stroke="#9ca09d" strokeWidth="1.4" fill="none">
            <path d="M 442 120 L 442 104 L 460 104" />
            <path d="M 558 120 L 558 104 L 540 104" />
            <path d="M 442 190 L 442 206 L 460 206" />
            <path d="M 558 190 L 558 206 L 540 206" />
          </g>

          {/* Interactive Nodes */}
          {NODES.map((node) => {
            const isCore = node.id === "core";
            const isSelected = node.id === selectedId;
            const fill =
              node.tone === "olive"
                ? "#75864d"
                : node.tone === "slate"
                ? "#8c9cb7"
                : "#b7b1a7";

            return (
              <g
                key={node.id}
                onClick={() => setSelectedId(node.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedId(node.id);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                className="cursor-pointer outline-none"
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isCore ? 26 : 16}
                  fill={fill}
                  opacity={isSelected ? 0.22 : 0.12}
                />
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isCore ? 15 : 8.5}
                  fill={fill}
                  stroke={isSelected ? "#1e1e1c" : "#ffffff"}
                  strokeWidth={isSelected ? 2 : 1.5}
                />
                {isCore && (
                  <text
                    x={node.x}
                    y={node.y + 3.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="9"
                    fontWeight="700"
                  >
                    SS
                  </text>
                )}
                <text
                  x={node.x}
                  y={node.y + (isCore ? -62 : 28)}
                  textAnchor="middle"
                  fill={isSelected ? "#1e1e1c" : "#585c58"}
                  fontSize="10"
                  fontWeight={isSelected ? "600" : "500"}
                  letterSpacing="0.08em"
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Inspector Pill Bar below diagram explaining selected real architectural layer */}
        <div className="mt-4 flex flex-col justify-between gap-3 rounded-2xl border border-black/10 bg-[#f7f7f5] px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#485735]">
                {selectedNode.moduleRef}
              </span>
              <span className="text-sm font-semibold text-[#1e1e1c]">{selectedNode.label}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#585c58]">{selectedNode.summary}</p>
          </div>
          <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-[#686c68]">
            Click any node to inspect
          </span>
        </div>
      </div>
    </div>
  );
}
