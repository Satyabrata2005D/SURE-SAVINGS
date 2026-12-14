# SURE SAVINGS — Video Animation & Motion Breakdown

## 1. Coordinated Motion Stack
- **GSAP + ScrollTrigger**: Scroll-scrubbed camera progress (`HeroMossCliffsCanvas`, `DriftwoodSignalCanvas`), staggered Scene 2 card elevation, Scene 6 `#ededd2` comparison card pop-up, and chart path entrance — with zero scroll-hijacking.
- **Theatre.js (`@theatre/core`)**: `SureSavingsHero` / `HeroCamera` sheet coordinates idle orbital drift + scroll dolly (`driftX`, `driftY`, `zoomZ`) inside [HeroMossCliffsCanvas.tsx](../src/components/three/HeroMossCliffsCanvas.tsx).
- **GLSL Fragment Shaders**: Real-time procedural sunlight streaks (`createBotanicalLeafShaderMaterial`), rock/moss/wildflower blending (`createMossyRockShaderMaterial`), and serene horizon water ripple reflections (`createLagoonWaterShaderMaterial`).
- **GPU State Micro-Badges**: [RiveStatePulseBadge.tsx](../src/components/motion/RiveStatePulseBadge.tsx) distinguishes `ACTIVE`, `SIMULATED`, `SELF_REPORTED`, `PROTECTED`, `VERIFIED`, and `ESCALATED` states calmly.

## 2. Key Sequence Timings
| Sequence | Implementation | Easing / Behavior | Reduced Motion (`prefers-reduced-motion: reduce`) |
| :--- | :--- | :--- | :--- |
| Headline Blur Reveal | [BlurRevealText.tsx](../src/components/motion/BlurRevealText.tsx) | Blur `14px → 0px`, `y: 10px → 0`, `power3.out` | Instant full-clarity render (`blur(0)`) |
| Scrolled Navbar Transition | [StickyEditorialNavbar.tsx](../src/components/motion/StickyEditorialNavbar.tsx) | Morphs light transparent bar into dark `#222222/90` frosted capsule | Instant color flip without scale bounce |
| Driftwood Moss Growth | [DriftwoodSignalCanvas.tsx](../src/components/three/DriftwoodSignalCanvas.tsx) | 180 instanced moss tufts scale sequentially with `driftScroll` | Fixed static full bloom (`scale = s`) |
| Specular Card Sweep | [globals.css](../src/app/globals.css) (`.ss-specular-sheen`) | 0.9s diagonal reflection pass on hover/enter | Disabled via `@media (prefers-reduced-motion: reduce)` |
| Financial Tables & Forms | [dashboard/page.tsx](../src/app/app/dashboard/page.tsx), [receivables/page.tsx](../src/app/app/receivables/page.tsx) | Heavy 3D canvases excluded; solid white clarity first | Standard accessible form controls |
