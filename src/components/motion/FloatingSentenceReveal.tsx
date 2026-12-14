"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export interface FloatingClause {
  text: string;
  muted?: boolean;
  accent?: boolean;
}

interface FloatingSentenceRevealProps {
  clauses: FloatingClause[];
  as?: "h1" | "h2" | "h3" | "p" | "div";
  className?: string;
  immediate?: boolean;
  staggerSec?: number;
  floatLoop?: boolean;
}

/**
 * Cinema-grade 3D perspective sentence & clause reveal:
 * Outer span runs the GSAP blur-to-focus entrance and clears its transform on completion,
 * leaving the inner span's GPU-composited sinusoidal float keyframes completely unblocked.
 */
export function FloatingSentenceReveal({
  clauses,
  as: Tag = "p",
  className = "",
  immediate = false,
  staggerSec = 0.065,
  floatLoop = true,
}: FloatingSentenceRevealProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const nodes = el.querySelectorAll<HTMLElement>("[data-float-clause]");

    if (prefersReduced) {
      nodes.forEach((n) => {
        n.style.opacity = "1";
        n.style.filter = "blur(0px)";
        n.style.transform = "none";
      });
      return;
    }

    const ctx = gsap.context(() => {
      const targetVars: gsap.TweenVars = {
        opacity: 1,
        filter: "blur(0px)",
        y: 0,
        z: 0,
        rotateX: 0,
        scale: 1,
        duration: 0.56,
        stagger: staggerSec,
        ease: "power3.out",
        clearProps: "transform,filter",
      };

      if (!immediate) {
        targetVars.scrollTrigger = {
          trigger: el,
          start: "top 96%",
          once: true,
        };
      }

      gsap.fromTo(
        nodes,
        {
          opacity: 0.08,
          filter: "blur(8px)",
          y: 20,
          z: -36,
          rotateX: 14,
          scale: 0.97,
          transformPerspective: 1200,
          transformOrigin: "center bottom",
        },
        targetVars,
      );
    }, hostRef);

    return () => ctx.revert();
  }, [immediate, staggerSec]);

  return (
    <div ref={hostRef} style={{ perspective: "1200px" }}>
      <Tag className={className}>
        {clauses.map((clause, idx) => (
          <span
            key={idx}
            data-float-clause
            className={`inline-block will-change-transform ${
              clause.accent
                ? "font-medium text-[#485735]"
                : clause.muted
                  ? "text-[#8e928f]"
                  : "text-inherit"
            }`}
          >
            <span
              className={`inline-block ${
                floatLoop ? (idx % 2 === 0 ? "ss-float-clause-a" : "ss-float-clause-b") : ""
              }`}
              style={{ animationDelay: `${(idx * 0.45).toFixed(2)}s` }}
            >
              {clause.text}
            </span>
            {idx < clauses.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </Tag>
    </div>
  );
}
