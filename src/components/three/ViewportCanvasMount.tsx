"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Lazy-mounts section-scoped WebGL scenes only while near the active scroll viewport,
 * keeping GPU contexts minimal (1–2 active at once) and preventing cross-section visual bleed.
 */
export function ViewportCanvasMount({
  children,
  fallback = null,
  rootMargin = "420px 0px",
  className = "",
  eager = false,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  rootMargin?: string;
  className?: string;
  eager?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [inRange, setInRange] = useState(eager);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInRange(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInRange(entry.isIntersecting);
        }
      },
      { rootMargin },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin]);

  return (
    <div ref={hostRef} className={className}>
      {inRange ? children : fallback}
    </div>
  );
}
