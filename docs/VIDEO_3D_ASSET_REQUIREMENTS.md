# SURE SAVINGS — 3D Asset & Shader Architecture Requirements

## 1. Real-Time 3D Scenes & Procedural Assets
All 3D scenes are lazily loaded via `next/dynamic({ ssr: false })` and wrapped in [WebGLErrorBoundary.tsx](../src/components/three/WebGLErrorBoundary.tsx) with deterministic SVG fallbacks:

1. **Hero Cliffs & Atmosphere** ([HeroMossCliffsCanvas.tsx](../src/components/three/HeroMossCliffsCanvas.tsx)):
   - Procedurally displaced icosahedron cliff meshes (strata horizontal ridges + asymmetrical moss coverage `uMossCoverage: 0.42 / 0.76`) and subtle olive ambient dust motes (`Sparkles` enabled only on `tier === "high"`).
   - Fallback: `HeroMossCliffsFallback` layered vector cliff silhouettes.
2. **Sculpted Driftwood & Instanced Moss** ([DriftwoodSignalCanvas.tsx](../src/components/three/DriftwoodSignalCanvas.tsx)):
   - `CatmullRomCurve3` + `TubeGeometry` sculpted trunk with bark striation displacement and `InstancedMesh` (180 foliage tufts) animating with scroll progress.
   - Fallback: `DriftwoodSignalFallback` vector branch overlay.
3. **Inline & Integration Diorama Capsules** ([NatureCapsule3D.tsx](../src/components/three/NatureCapsule3D.tsx)):
   - Pill-viewport encapsulated stone/moss sculpture embedded inline within Scene 5 and Scene 7 editorial typography.
4. **Lagoon Footer Horizon** ([LagoonHorizonCanvas.tsx](../src/components/three/LagoonHorizonCanvas.tsx)):
   - Reflective plane using `createLagoonWaterShaderMaterial()` flanked by 6 mossy coastal dodecahedron rock formations.
5. **All-Site Ambient Satin Ribbon Sanctuary** ([PortalAmbientRibbonCanvas.tsx](../src/components/three/PortalAmbientRibbonCanvas.tsx)):
   - Real-time procedural 3-ribbon flowing landscape (`#485735`, `#c5ac87`, `#8c9cb7`) using custom GLSL `createSatinRibbonShaderMaterial()` + volumetric sunbeams cleanly framing `/auth/*`, `/app/*`, and `/admin/*`.
6. **Interactive Portal Vault & Governance Core** ([PortalHeroHabitat3D.tsx](../src/components/three/PortalHeroHabitat3D.tsx)):
   - Compact WebGL rotating crystal-stone core & dual torus rings bound to real PostgreSQL goal completion / admin seat occupancy on `/app/dashboard`, `/app/goals`, `/auth/login`, `/admin`, and `/admin/dashboard`.

## 2. Capability Detection & Progressive Fallback
- [graphicsCapabilities.ts](../src/lib/graphicsCapabilities.ts) probes WebGL2/WebGL context creation, WebGPU `navigator.gpu.requestAdapter()`, device width (`< 768px`), hardware concurrency (`<= 4`), and `prefers-reduced-motion`.
- Assigns `tier`: `"high"` (`dpr <= 2`, ambient sparkles enabled), `"mobile"` (`dpr = 1`, simplified effects), or `"fallback"` (pure SVG fallback artwork with zero GPU dependency).
