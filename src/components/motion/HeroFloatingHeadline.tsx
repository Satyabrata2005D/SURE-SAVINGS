"use client";

import React, { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { RiveStatePulseBadge } from "@/components/motion/RiveStatePulseBadge";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

interface HeroFloatingHeadlineProps {
  eyebrow: string;
  headlineLine1: string;
  headlineLine2: string;
  subtitle: string;
  demoBadge: string;
}

const PHRASE_REGEX =
  /(70% surplus daily targets|isolated emergency reserves|structured receivables tracking|customer-defined savings goals)/gi;

function splitWordGlyphs(word: string): string[] {
  // Split Latin script characters one-by-one for cinema letter cascade; preserve Indic conjunct clusters cleanly
  if (/^[\x00-\xFF]+$/.test(word)) {
    return Array.from(word);
  }
  return [word];
}

/**
 * 4-Plane Sculptural Floating Hero Typographic Centerpiece:
 * - Plane 1 (Eyebrow): Frosted prism capsule with pulsing emerald core & sweeping glint beam.
 * - Plane 2 (Letter-by-Letter Floating Display H1): Sequential grapheme Z-depth cinema cascade
 *   (first letter -> second letter -> ... with blur-to-focus rise) followed by an uninterrupted
 *   per-character harmonic floating wave across the hairline masthead & carved jade capsule.
 * - Plane 3 (Sentence Lens): Frosted optical glass ribbon framing key surplus & reserve guarantees.
 * - Plane 4 (Command Dock): Elevated Model-A telemetry badge paired with tactile obsidian CTA.
 */
export function HeroFloatingHeadline({
  eyebrow,
  headlineLine1,
  headlineLine2,
  subtitle,
  demoBadge,
}: HeroFloatingHeadlineProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const planeRefs = useRef<Array<HTMLDivElement | null>>([]);

  const wordsLine1 = useMemo(() => headlineLine1.trim().split(/\s+/), [headlineLine1]);
  const wordsLine2 = useMemo(() => headlineLine2.trim().split(/\s+/), [headlineLine2]);
  const subtitleClauses = useMemo(
    () => subtitle.split(/(,\s+|।\s+)/).filter((part) => part.length > 0),
    [subtitle],
  );

  // Compute monotonically increasing character offsets so every letter sequences cleanly from 0..N
  const letterSchedule = useMemo(() => {
    let idx = 0;
    const line1Glyphs = wordsLine1.map((word) =>
      splitWordGlyphs(word).map((ch) => ({ ch, seq: idx++ })),
    );
    const line2Glyphs = wordsLine2.map((word) =>
      splitWordGlyphs(word).map((ch) => ({ ch, seq: idx++ })),
    );
    return { line1Glyphs, line2Glyphs };
  }, [wordsLine1, wordsLine2]);

  // Choreographed Cinema Opening: Eyebrow -> sequential letter cascade -> jade capsule & curve -> Dock
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const letterNodes = stage.querySelectorAll<HTMLElement>("[data-hero-letter]");
    const enterNodes = stage.querySelectorAll<HTMLElement>("[data-hero-enter]");
    const pillShell = stage.querySelector<HTMLElement>("[data-hero-pill]");
    const hairlines = stage.querySelectorAll<HTMLElement>("[data-hero-hairline]");
    const savingsCurve = stage.querySelector<SVGPathElement>("[data-hero-curve]");

    if (prefersReduced) {
      [...letterNodes, ...enterNodes].forEach((n) => {
        n.style.opacity = "1";
        n.style.filter = "blur(0px)";
        n.style.transform = "none";
      });
      if (savingsCurve) savingsCurve.style.strokeDashoffset = "0";
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline();

      // 1. Hairlines & Eyebrow capsule glide in
      if (enterNodes.length) {
        tl.fromTo(
          enterNodes[0],
          { opacity: 0, y: -14, filter: "blur(8px)", scale: 0.94 },
          {
            opacity: 1,
            y: 0,
            filter: "blur(0px)",
            scale: 1,
            duration: 0.45,
            ease: "power3.out",
            clearProps: "transform,filter",
          },
          0,
        );
      }

      if (hairlines.length) {
        tl.fromTo(
          hairlines,
          { scaleX: 0, opacity: 0 },
          {
            scaleX: 1,
            opacity: 1,
            duration: 0.55,
            ease: "power2.out",
            clearProps: "transform",
          },
          0.12,
        );
      }

      // 2. Jade-crystal capsule shell expands gently as "goal-protected" letters enter
      if (pillShell) {
        tl.fromTo(
          pillShell,
          { opacity: 0, scale: 0.9, y: 14, filter: "blur(8px)" },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            filter: "blur(0px)",
            duration: 0.55,
            ease: "power3.out",
            clearProps: "transform,filter",
          },
          0.38,
        );
      }

      // 3. True Letter-by-Letter Floating Cascade (first letter -> second letter -> ...)
      if (letterNodes.length) {
        tl.fromTo(
          letterNodes,
          {
            opacity: 0,
            y: 26,
            z: -48,
            rotateX: 28,
            rotateZ: -4,
            scale: 0.84,
            filter: "blur(10px)",
            transformPerspective: 1200,
            transformOrigin: "center bottom",
          },
          {
            opacity: 1,
            y: 0,
            z: 0,
            rotateX: 0,
            rotateZ: 0,
            scale: 1,
            filter: "blur(0px)",
            duration: 0.5,
            stagger: 0.026,
            ease: "power3.out",
            clearProps: "transform,filter",
          },
          0.08,
        );
      }

      // 4. Calligraphic SVG sweep draws under "savings" right as final letters land
      if (savingsCurve) {
        const len = savingsCurve.getTotalLength?.() || 190;
        tl.fromTo(
          savingsCurve,
          { strokeDasharray: len, strokeDashoffset: len, opacity: 0.2 },
          {
            strokeDashoffset: 0,
            opacity: 0.72,
            duration: 0.6,
            ease: "power2.out",
          },
          0.88,
        );
      }

      // 5. Subtitle glass lens + CTA dock float into focus smoothly
      const trailingEnters = Array.from(enterNodes).slice(1);
      if (trailingEnters.length) {
        tl.fromTo(
          trailingEnters,
          {
            opacity: 0,
            y: 22,
            z: -36,
            rotateX: 14,
            filter: "blur(8px)",
            transformPerspective: 1200,
          },
          {
            opacity: 1,
            y: 0,
            z: 0,
            rotateX: 0,
            filter: "blur(0px)",
            duration: 0.62,
            stagger: 0.14,
            ease: "power3.out",
            clearProps: "transform,filter",
          },
          0.62,
        );
      }

      gsap.to(stage, {
        y: -26,
        ease: "none",
        scrollTrigger: {
          trigger: stage,
          start: "top 16%",
          end: "bottom top",
          scrub: 0.65,
        },
      });
    }, stageRef);

    return () => ctx.revert();
  }, [headlineLine1, headlineLine2, subtitle]);

  // Smooth RAF pointer parallax separating the 4 floating planes in 3D space
  useEffect(() => {
    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const coarsePointer =
      window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
    if (prefersReduced || coarsePointer) return;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;

    const onPointerMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      targetX = (e.clientX / vw - 0.5) * 2;
      targetY = (e.clientY / vh - 0.5) * 2;
    };

    const tick = () => {
      curX += (targetX - curX) * 0.075;
      curY += (targetY - curY) * 0.075;

      const depths = [7, 13, 9, 15];
      planeRefs.current.forEach((node, idx) => {
        if (!node) return;
        const d = depths[idx] ?? 8;
        const tx = curX * d;
        const ty = curY * (d * 0.55);
        const ry = curX * 1.4;
        const rx = -curY * 1.1;
        node.style.transform = `perspective(1200px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const renderStyledClause = (clause: string) => {
    const parts = clause.split(PHRASE_REGEX);
    return parts.map((part, i) => {
      if (i % 2 === 1) {
        return (
          <span
            key={i}
            className="font-semibold text-[#233118] underline decoration-[#7f9648]/55 decoration-[1.5px] underline-offset-[4px]"
          >
            {part}
          </span>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div
      ref={stageRef}
      className="relative z-20 mx-auto max-w-[820px] px-4 text-center sm:px-8"
      style={{ perspective: "1300px" }}
    >
      {/* Ambient Volumetric Moss & Slate Light Wash Behind Headline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[42%] -z-10 h-[300px] w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-85 blur-3xl"
        style={{
          background:
            "radial-gradient(ellipse at 32% 45%, rgba(169,183,127,0.28) 0%, rgba(165,188,214,0.16) 46%, transparent 74%)",
        }}
      />

      {/* PLANE 1 — Floating Optical Eyebrow Capsule */}
      <div
        ref={(el) => {
          planeRefs.current[0] = el;
        }}
        className="will-change-transform"
      >
        <div data-hero-enter className="inline-block will-change-transform">
          <div
            className="ss-hero-word-float relative inline-flex items-center gap-2.5 overflow-hidden rounded-full border border-[#485735]/18 bg-white/86 px-4 py-1.5 shadow-[0_12px_30px_-10px_rgba(32,42,24,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl"
            style={
              {
                "--ss-float-amp": "-4px",
                "--ss-float-dur": "5.2s",
                "--ss-float-rot": "-0.28deg",
              } as React.CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="ss-hero-glint pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-0"
            />
            <span className="relative flex h-2 w-2 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#7d9247] opacity-65" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#485735]" />
            </span>
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#292f21]">
              {eyebrow}
            </span>
          </div>
        </div>
      </div>

      {/* PLANE 2 — Sculptural Precision Reticle + Sequential Letter-by-Letter Display Heading */}
      <div
        ref={(el) => {
          planeRefs.current[1] = el;
        }}
        className="relative mt-3.5 will-change-transform"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-4 -inset-y-2.5 -z-10 hidden sm:block"
        >
          <svg viewBox="0 0 820 190" fill="none" className="h-full w-full overflow-visible opacity-75">
            <defs>
              <linearGradient id="ssHeadlineArc" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#8fa653" stopOpacity="0.04" />
                <stop offset="50%" stopColor="#485735" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#8fa653" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            <ellipse
              cx="410"
              cy="96"
              rx="392"
              ry="72"
              stroke="url(#ssHeadlineArc)"
              strokeWidth="1.15"
              strokeDasharray="6 9"
              className="ss-orbit-pulse"
            />
            <ellipse
              cx="410"
              cy="96"
              rx="344"
              ry="56"
              stroke="rgba(109, 132, 166, 0.16)"
              strokeWidth="1"
              strokeDasharray="3 11"
              className="ss-orbit-pulse"
              style={{ animationDirection: "reverse", animationDuration: "9s" }}
            />
            <path d="M 32 24 L 18 24 L 18 38" stroke="rgba(72,87,53,0.28)" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M 788 24 L 802 24 L 802 38" stroke="rgba(72,87,53,0.28)" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M 32 168 L 18 168 L 18 154" stroke="rgba(72,87,53,0.28)" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M 788 168 L 802 168 L 802 154" stroke="rgba(72,87,53,0.28)" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span className="absolute left-7 top-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#5e6b54]/80">
            CUR-01 · 70% SURPLUS
          </span>
          <span className="absolute bottom-1.5 right-7 font-mono text-[9px] uppercase tracking-[0.16em] text-[#5e6b54]/80">
            INV-04 · PAISE SAFE
          </span>
        </div>

        <h1 className="px-2 py-2 text-[32px] font-normal leading-[1.14] tracking-[-0.032em] sm:px-6 sm:text-[44px] lg:text-[50px]">
          {/* Line 1 — Letter-by-Letter Floating Cascade ("A calmer standard") */}
          <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span
              data-hero-hairline
              aria-hidden="true"
              className="hidden h-px w-10 origin-right bg-gradient-to-r from-transparent to-[#485735]/40 sm:inline-block"
            />
            <span aria-hidden="true" className="hidden text-[9px] text-[#6d8442]/70 sm:inline-block">
              ◆
            </span>

            {wordsLine1.map((word, wIdx) => {
              const isCalmer = word.toLowerCase() === "calmer" || (wordsLine1.length === 3 && wIdx === 1);
              const glyphs = letterSchedule.line1Glyphs[wIdx] ?? [];
              return (
                <React.Fragment key={`l1-w-${wIdx}`}>
                  <span className="inline-block whitespace-nowrap">
                    {glyphs.map(({ ch, seq }) => (
                      <span
                        key={`l1-${seq}`}
                        data-hero-letter
                        className="inline-block will-change-transform"
                      >
                        <span
                          className={`ss-hero-word-float inline-block ${
                            isCalmer
                              ? "font-medium italic text-[#4c6131] drop-shadow-[0_6px_14px_rgba(72,87,53,0.16)]"
                              : "font-light text-[#6e766e]"
                          }`}
                          style={
                            {
                              animationDelay: `${(seq * 0.085).toFixed(2)}s`,
                              "--ss-float-amp": seq % 2 === 0 ? "-3.4px" : "-2.2px",
                              "--ss-float-dur": "3.9s",
                              "--ss-float-rot": seq % 2 === 0 ? "0.4deg" : "-0.35deg",
                            } as React.CSSProperties
                          }
                        >
                          {ch}
                        </span>
                      </span>
                    ))}
                  </span>
                  {wIdx < wordsLine1.length - 1 ? " " : ""}
                </React.Fragment>
              );
            })}

            <span aria-hidden="true" className="hidden text-[9px] text-[#6d8442]/70 sm:inline-block">
              ◆
            </span>
            <span
              data-hero-hairline
              aria-hidden="true"
              className="hidden h-px w-10 origin-left bg-gradient-to-l from-transparent to-[#485735]/40 sm:inline-block"
            />
          </span>

          {/* Line 2 — Carved Jade-Crystal Capsule & Calligraphic Undersweep Letter Wave */}
          <span className="mt-2 block">
            {wordsLine2.map((word, wIdx) => {
              const isHighlighted =
                word.toLowerCase().includes("goal-protected") ||
                word.toLowerCase().includes("surakshit") ||
                (wordsLine2.length >= 3 && wIdx === 1 && !/^[a-zA-Z-]+$/.test(word));
              const isSavings =
                word.toLowerCase() === "savings" || wIdx === wordsLine2.length - 1;
              const glyphs = letterSchedule.line2Glyphs[wIdx] ?? [];

              return (
                <React.Fragment key={`l2-w-${wIdx}`}>
                  {isHighlighted ? (
                    <span
                      data-hero-pill
                      className="group relative mx-1 inline-flex items-center gap-2 overflow-hidden whitespace-nowrap rounded-full border border-[#485735]/28 bg-gradient-to-br from-white/95 via-[#edf5e0]/90 to-[#d9e7c3]/85 px-4 pb-2 pt-0.5 align-[-0.04em] shadow-[0_14px_34px_-10px_rgba(68,86,44,0.24),inset_0_1px_0_rgba(255,255,255,1)] backdrop-blur-xl transition-transform duration-300 hover:scale-[1.03] sm:px-5 sm:pb-2.5 sm:pt-1"
                    >
                      <span
                        aria-hidden="true"
                        className="ss-hero-glint pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/90 to-transparent opacity-0"
                        style={{ animationDelay: "1.1s" }}
                      />
                      <ShieldCheck
                        className="hidden h-5 w-5 shrink-0 text-[#485735] sm:inline-block lg:h-6 lg:w-6"
                        aria-hidden="true"
                      />
                      <span className="relative inline-block whitespace-nowrap">
                        {glyphs.map(({ ch, seq }) => (
                          <span
                            key={`l2p-${seq}`}
                            data-hero-letter
                            className="inline-block will-change-transform"
                          >
                            <span
                              className="ss-hero-word-float inline-block font-semibold text-[#1b2912]"
                              style={
                                {
                                  animationDelay: `${(seq * 0.085).toFixed(2)}s`,
                                  "--ss-float-amp": seq % 2 === 0 ? "-3.2px" : "-1.8px",
                                  "--ss-float-dur": "4.0s",
                                  "--ss-float-rot": seq % 2 === 0 ? "-0.3deg" : "0.3deg",
                                } as React.CSSProperties
                              }
                            >
                              {ch}
                            </span>
                          </span>
                        ))}
                      </span>
                    </span>
                  ) : isSavings ? (
                    <span className="relative inline-block whitespace-nowrap font-semibold tracking-[-0.035em] text-[#171c13] drop-shadow-[0_4px_12px_rgba(24,29,20,0.06)]">
                      {glyphs.map(({ ch, seq }) => (
                        <span
                          key={`l2s-${seq}`}
                          data-hero-letter
                          className="inline-block will-change-transform"
                        >
                          <span
                            className="ss-hero-word-float inline-block"
                            style={
                              {
                                animationDelay: `${(seq * 0.085).toFixed(2)}s`,
                                "--ss-float-amp": seq % 2 === 0 ? "-3.6px" : "-2.0px",
                                "--ss-float-dur": "4.1s",
                                "--ss-float-rot": seq % 2 === 0 ? "0.35deg" : "-0.25deg",
                              } as React.CSSProperties
                            }
                          >
                            {ch}
                          </span>
                        </span>
                      ))}
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 180 14"
                        fill="none"
                        className="pointer-events-none absolute -bottom-1.5 inset-x-0 h-[9px] w-full overflow-visible"
                      >
                        <path
                          data-hero-curve
                          d="M 3 10 Q 90 1 174 7"
                          stroke="#6d8442"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          opacity="0.72"
                        />
                        <circle cx="176" cy="7" r="2.8" fill="#485735" />
                      </svg>
                    </span>
                  ) : (
                    <span className="inline-block whitespace-nowrap font-light text-[#6b726b]">
                      {glyphs.map(({ ch, seq }) => (
                        <span
                          key={`l2f-${seq}`}
                          data-hero-letter
                          className="inline-block will-change-transform"
                        >
                          <span
                            className="ss-hero-word-float inline-block"
                            style={
                              {
                                animationDelay: `${(seq * 0.085).toFixed(2)}s`,
                                "--ss-float-amp": "-2.8px",
                                "--ss-float-dur": "4.0s",
                                "--ss-float-rot": "-0.2deg",
                              } as React.CSSProperties
                            }
                          >
                            {ch}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                  {wIdx < wordsLine2.length - 1 ? " " : ""}
                </React.Fragment>
              );
            })}
          </span>
        </h1>
      </div>

      {/* PLANE 3 — Floating Optical Glass Sentence Lens */}
      <div
        ref={(el) => {
          planeRefs.current[2] = el;
        }}
        className="mt-2.5 will-change-transform"
      >
        <div data-hero-enter className="mx-auto max-w-[640px] will-change-transform">
          <div
            className="ss-hero-word-float relative overflow-hidden rounded-[20px] border border-white/85 bg-white/64 px-5 py-2.5 shadow-[0_18px_46px_-18px_rgba(32,42,24,0.16),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-xl sm:px-6"
            style={
              {
                animationDelay: "0.65s",
                "--ss-float-amp": "-4px",
                "--ss-float-dur": "6.0s",
                "--ss-float-rot": "0.18deg",
              } as React.CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="ss-hero-glint pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/75 to-transparent opacity-0"
              style={{ animationDelay: "1.8s" }}
            />
            <p className="relative text-[13.5px] leading-relaxed text-[#4f544f] sm:text-[14.5px]">
              {subtitleClauses.map((clause, idx) => (
                <span key={idx}>{renderStyledClause(clause)}</span>
              ))}
            </p>
          </div>
        </div>
      </div>

      {/* PLANE 4 — Elevated Floating Command Dock */}
      <div
        ref={(el) => {
          planeRefs.current[3] = el;
        }}
        className="mt-3.5 will-change-transform"
      >
        <div
          data-hero-enter
          className="flex flex-wrap items-center justify-center gap-3 will-change-transform"
        >
          <div className="rounded-full shadow-[0_12px_28px_-10px_rgba(30,36,24,0.14)] backdrop-blur-md">
            <RiveStatePulseBadge mode="SIMULATED" label={demoBadge} />
          </div>

          <Link
            href="/auth/register"
            className="group relative inline-flex min-h-[42px] items-center gap-2.5 overflow-hidden rounded-full border border-white/20 bg-gradient-to-r from-[#171d13] via-[#28351d] to-[#3a4e26] pl-5 pr-1.5 text-xs font-semibold text-white shadow-[0_16px_34px_-10px_rgba(24,33,18,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_42px_-10px_rgba(40,56,28,0.55)]"
          >
            <span
              aria-hidden="true"
              className="ss-hero-glint pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0"
              style={{ animationDelay: "3.1s" }}
            />
            <span className="relative">Create Customer Account</span>
            <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#ededd2] text-[#171d13] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:bg-white">
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
