# SURE SAVINGS — Video Visual Analysis

> Derived from frame-by-frame analysis of the uploaded visual reference video (`37.14s`, `1600×1200`, `29.97 fps`, 76 extracted frames from `00:00.00` to `00:37.12`) and the 14 visual reference attachments. See also [VISUAL_REFERENCE_ANALYSIS.md](./VISUAL_REFERENCE_ANALYSIS.md).

## 1. Visual Identity Summary
- **Editorial Organic Fintech Aesthetic**: Combines calm Swiss-editorial off-white typography canvases (`#F7F7F5`, `#FCFDFD`, `#F4F5F5`) with natural 3D environments (moss-capped coastal limestone cliffs, striated driftwood with volumetric moss tufts, calm lagoon reflections) and pure `#FFFFFF` precision financial surfaces.
- **Material Restraint**: Frosted glassmorphism (`ss-glass-light`, `ss-glass-dark`, `ss-glass-table`) is used strictly for visual depth panels and overlays, whereas active financial balance cards, goal ledgers, withdrawal simulators, and admin tables use solid `#FFFFFF` surfaces for crisp numerical clarity.

## 2. Scene-by-Scene Visual Mapping to SURE SAVINGS
| Scene | Timecode | Reference Scene | SURE SAVINGS Component |
| :--- | :--- | :--- | :--- |
| Scene 1 | `00:00 – 00:04.5` | Hero light sky, two-tone editorial H1, rising dashboard framed by mossy cliffs | [CinematicHomepage.tsx](../src/components/landing/CinematicHomepage.tsx), [HeroMossCliffsCanvas.tsx](../src/components/three/HeroMossCliffsCanvas.tsx) |
| Scene 2 | `00:04.5 – 00:10.5` | Frosted dark scrolled navbar (`#282828` translucent), 3-pillar backplate/frosted cards | [StickyEditorialNavbar.tsx](../src/components/motion/StickyEditorialNavbar.tsx) |
| Scene 3 | `00:10.5 – 00:16.5` | Diagonal driftwood & moss behind vertical green sunlight card + hatched area chart + floating badges | [DriftwoodSignalCanvas.tsx](../src/components/three/DriftwoodSignalCanvas.tsx), [SignalBandChart.tsx](../src/components/charts/SignalBandChart.tsx) |
| Scene 4 | `00:16.5 – 00:21.5` | Clean white + mint radial wash hub-and-spoke ecosystem node diagram | [EcosystemNetworkDiagram.tsx](../src/components/charts/EcosystemNetworkDiagram.tsx) |
| Scene 5 | `00:21.5 – 00:25.5` | Integrations arc flanking centered 3D mossy-stone diorama capsule | [NatureCapsule3D.tsx](../src/components/three/NatureCapsule3D.tsx) |
| Scene 6 | `00:25.5 – 00:30.5` | Misty sky (`#CECFCE`) to river boulders + translucent comparison matrix & `#EDEDD2` cream-sage highlight column | [CinematicHomepage.tsx](../src/components/landing/CinematicHomepage.tsx) |
| Scene 7 | `00:30.5 – 00:34.5` | Inline kinetic diorama capsules inside display typography + live system ticker | [NatureCapsule3D.tsx](../src/components/three/NatureCapsule3D.tsx), [CinematicHomepage.tsx](../src/components/landing/CinematicHomepage.tsx) |
| Scene 8 | `00:34.5 – 00:37.14` | Editorial 2-column footer above calm reflective coastal rocks | [LagoonHorizonCanvas.tsx](../src/components/three/LagoonHorizonCanvas.tsx) |
