"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

interface Spatial3DCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  maxTiltDeg?: number;
  glowColor?: string;
  elevationPx?: number;
}

/**
 * Interactive 3D Perspective Card Wrapper:
 * Adds calm pointer-tracked tilt (rotateX/rotateY), Z-elevation, and dynamic optical
 * specular glare without blocking clicks or form inputs. Automatically disables when
 * `prefers-reduced-motion: reduce` is active.
 */
export function Spatial3DCard({
  children,
  className = "",
  maxTiltDeg = 4.2,
  glowColor = "rgba(169, 183, 127, 0.22)",
  elevationPx = 6,
  style: externalStyle,
  ...rest
}: Spatial3DCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia?.("(pointer: coarse)");
    const update = () => setReducedMotion(Boolean(mq?.matches || coarse?.matches));
    update();
    mq?.addEventListener?.("change", update);
    return () => mq?.removeEventListener?.("change", update);
  }, []);

  const handleMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reducedMotion || !cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const ry = (nx - 0.5) * (maxTiltDeg * 2);
      const rx = -(ny - 0.5) * (maxTiltDeg * 2);
      setTilt({
        rx,
        ry,
        gx: Math.round(nx * 100),
        gy: Math.round(ny * 100),
        active: true,
      });
    },
    [maxTiltDeg, reducedMotion],
  );

  const handleLeave = useCallback(() => {
    if (reducedMotion) return;
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  }, [reducedMotion]);

  return (
    <div
      {...rest}
      ref={cardRef}
      onPointerMove={(e) => {
        handleMove(e);
        rest.onPointerMove?.(e);
      }}
      onPointerLeave={(e) => {
        handleLeave();
        rest.onPointerLeave?.(e);
      }}
      className={`relative transition-transform duration-300 ease-out will-change-transform ${className}`}
      style={
        reducedMotion
          ? externalStyle
          : {
              ...externalStyle,
              transform: tilt.active
                ? `perspective(1200px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translate3d(0, -${elevationPx}px, 8px)`
                : "perspective(1200px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)",
              transformStyle: "preserve-3d",
            }
      }
    >
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: tilt.active ? 1 : 0,
            background: `radial-gradient(460px circle at ${tilt.gx}% ${tilt.gy}%, ${glowColor}, transparent 65%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}
