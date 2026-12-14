# SURE SAVINGS — Animation & Interaction System

## 1. Boundary Separation
To uphold both visual cinema on the public entry experience and crisp performance inside high-frequency financial workflows:
1. **3D Environments**: Three.js + React Three Fiber (`HeroMossCliffsCanvas`, `DriftwoodSignalCanvas`, `NatureCapsule3D`, `LagoonHorizonCanvas`, `PortalAmbientRibbonCanvas`, `PortalHeroHabitat3D`) run via `next/dynamic({ ssr: false })` across the homepage, Auth sanctuary, Customer Portal, and Admin Portal while keeping ledger forms & tables distraction-free and high contrast.
2. **Scroll Choreography**: GSAP ScrollTrigger (`scrub`, `fromTo`, stagger reveals) drives depth layers along native scroll without blocking or hijacking scroll input.
3. **Timeline Camera Control**: `@theatre/core` drives camera keyframes cleanly alongside desktop pointer parallax (`useFrame`).
4. **State & Micro-Interactions**: Lightweight GPU-composited CSS transforms, specular sheen keyframes, CSS `@supports (animation-timeline: scroll())` top progress indicator, and `RiveStatePulseBadge`.
5. **Reduced Motion & Fallback**: `useGraphicsProfile()` checks `(prefers-reduced-motion: reduce)` and WebGL availability; SVG fallbacks (`HeroMossCliffsFallback`, `DriftwoodSignalFallback`, `LagoonHorizonFallback`) render immediately on software/non-WebGL environments.
