"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

interface BlurRevealTextProps {
  phrases: Array<{ text: string; muted?: boolean }>;
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
  staggerSec?: number;
  immediate?: boolean;
}

/**
 * Replicates the reference video's signature word/phrase directional Blur-to-Focus reveal
 * (`filter: blur(18px) -> blur(0px)`), degrading cleanly to instant crisp visibility
 * under `prefers-reduced-motion: reduce`.
 */
export function BlurRevealText({
  phrases,
  as: Tag = "h2",
  className = "",
  staggerSec = 0.14,
  immediate = false,
}: BlurRevealTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const spans = el.querySelectorAll<HTMLElement>("[data-blur-word]");

    if (prefersReduced) {
      spans.forEach((s) => {
        s.style.opacity = "1";
        s.style.filter = "blur(0px)";
        s.style.transform = "translateY(0px)";
      });
      return;
    }

    const ctx = gsap.context(() => {
      const animVars: gsap.TweenVars = {
        opacity: 1,
        filter: "blur(0px)",
        y: 0,
        duration: 0.85,
        stagger: staggerSec,
        ease: "power3.out",
      };

      if (!immediate) {
        animVars.scrollTrigger = {
          trigger: el,
          start: "top 86%",
          once: true,
        };
      }

      gsap.fromTo(
        spans,
        { opacity: 0.08, filter: "blur(16px)", y: 10 },
        animVars,
      );
    }, containerRef);

    return () => ctx.revert();
  }, [immediate, staggerSec]);

  return (
    <div ref={containerRef}>
      <Tag className={className}>
        {phrases.map((p, idx) => (
          <span
            key={idx}
            data-blur-word
            className={`inline-block transition-none ${
              p.muted ? "text-[#9ca09d]" : "text-[#1e1e1c]"
            }`}
          >
            {p.text}
            {idx < phrases.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </Tag>
    </div>
  );
}
