"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles } from "@react-three/drei";
import { getProject } from "@theatre/core";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import {
  createBotanicalLeafShaderMaterial,
  createLagoonWaterShaderMaterial,
  createSatinRibbonShaderMaterial,
  createVolumetricSunbeamMaterial,
} from "./shaders/organicShaders";
import {
  getDriftwoodPbrMaps,
  getMossPbrMaps,
  getRockPbrMaps,
} from "./textures/proceduralPbr";
import { buildSculptedRockFormation } from "./textures/sculptedRockGeometry";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

const MASTER_THEATRE_STATE = {
  sheetsById: {
    MasterCamera: {
      staticOverrides: {
        byObject: {
          Rig: {
            baseY: 0.25,
            baseZ: 8.15,
            flightDepth: 24.5,
          },
        },
      },
    },
  },
  definitionVersion: "0.4.0",
  revisionHistory: [],
};

function MasterCameraFlight({
  scrollProgress,
  reducedMotion,
}: {
  scrollProgress: number;
  reducedMotion: boolean;
}) {
  const { camera, pointer, scene } = useThree();
  const smoothScroll = useRef(0);

  const sheetObj = useMemo(() => {
    try {
      const proj = getProject("SureSavingsMasterWorld", { state: MASTER_THEATRE_STATE });
      return proj.sheet("MasterCamera").object("Rig", {
        baseY: 0.25,
        baseZ: 8.15,
        flightDepth: 24.5,
      });
    } catch {
      return null;
    }
  }, []);

  const heroFog = useMemo(() => new THREE.Color("#eff4ee"), []);
  const midFog = useMemo(() => new THREE.Color("#eaece7"), []);
  const lagoonFog = useMemo(() => new THREE.Color("#cfd6d2"), []);
  const fogWork = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const s = reducedMotion
      ? scrollProgress
      : (smoothScroll.current = THREE.MathUtils.lerp(smoothScroll.current, scrollProgress, 0.14));

    const cfg = sheetObj?.value ?? { baseY: 0.25, baseZ: 8.15, flightDepth: 24.5 };
    const camY = cfg.baseY - s * cfg.flightDepth + (reducedMotion ? 0 : pointer.y * 0.22);
    const camX = reducedMotion
      ? 0
      : pointer.x * 0.42 + Math.sin(s * Math.PI * 2.0) * 0.35 + Math.sin(t * 0.18) * 0.08;
    const camZ =
      cfg.baseZ +
      Math.sin(s * Math.PI * 1.5) * 0.55 -
      (reducedMotion ? 0 : Math.abs(pointer.x) * 0.12);

    camera.position.set(camX, camY, camZ);
    camera.lookAt(camX * 0.3, camY - 0.55, -1.2);

    if (scene.fog && scene.fog instanceof THREE.Fog) {
      if (s < 0.65) {
        fogWork.copy(heroFog).lerp(midFog, s / 0.65);
      } else {
        fogWork.copy(midFog).lerp(lagoonFog, (s - 0.65) / 0.35);
      }
      scene.fog.color.copy(fogWork);
    }
  });

  return null;
}

function buildWaveRibbon(yBase: number, phase: number, amp: number, width = 34): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, 4.4, 120, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const elevation =
      Math.sin(x * 0.32 + phase) * amp + Math.cos(x * 0.18 - phase * 0.6) * (amp * 0.55);
    const fold = Math.sin(x * 0.24 + y * 0.45) * 0.48;
    pos.setXYZ(i, x, y + yBase + elevation, Math.sin(x * 0.25 + phase) * 1.15 + fold);
  }
  geo.computeVertexNormals();
  return geo;
}

const HERO_CLIFF_LAYOUT = [
  { seed: 1.8, sx: 2.35, sy: 1.85, sz: 1.65, moss: 0.36, pos: [-6.1, -0.65, -1.2] as [number, number, number], rot: [0.06, 0.46, -0.1] as [number, number, number] },
  { seed: 4.3, sx: 2.5, sy: 2.4, sz: 1.75, moss: 0.3, pos: [-7.4, 0.72, -3.5] as [number, number, number], rot: [-0.08, 0.72, 0.08] as [number, number, number] },
  { seed: 2.7, sx: 2.45, sy: 1.9, sz: 1.65, moss: 0.34, pos: [6.15, -0.55, -1.15] as [number, number, number], rot: [0.08, -0.5, 0.12] as [number, number, number] },
  { seed: 6.1, sx: 2.55, sy: 2.25, sz: 1.8, moss: 0.32, pos: [7.45, 0.68, -3.3] as [number, number, number], rot: [0.14, -0.35, -0.08] as [number, number, number] },
];

const LAGOON_BOULDERS = [
  { seed: 1.3, pos: [-5.8, -0.55, -0.6] as [number, number, number], s: [1.85, 1.35, 1.15] as [number, number, number], r: 0.35 },
  { seed: 3.1, pos: [-3.9, -0.88, 0.05] as [number, number, number], s: [1.35, 0.85, 0.9] as [number, number, number], r: -0.22 },
  { seed: 5.4, pos: [-1.45, -1.12, -0.75] as [number, number, number], s: [1.18, 0.48, 0.82] as [number, number, number], r: 0.45 },
  { seed: 7.2, pos: [1.55, -1.1, -0.82] as [number, number, number], s: [1.22, 0.5, 0.85] as [number, number, number], r: -0.34 },
  { seed: 9.1, pos: [4.2, -0.78, 0.02] as [number, number, number], s: [1.5, 0.9, 0.95] as [number, number, number], r: 0.25 },
  { seed: 11.6, pos: [6.0, -0.45, -0.48] as [number, number, number], s: [1.85, 1.4, 1.15] as [number, number, number], r: -0.42 },
];

function UnifiedEnvironmentWorld({
  scrollProgress,
  tier,
  reducedMotion,
}: {
  scrollProgress: number;
  tier: "high" | "mobile" | "fallback";
  reducedMotion: boolean;
}) {
  const rockPbr = useMemo(() => getRockPbrMaps(), []);
  const mossPbr = useMemo(() => getMossPbrMaps(), []);
  const woodPbr = useMemo(() => getDriftwoodPbrMaps(), []);

  // Custom GLSL Materials
  const beamMat = useMemo(() => createVolumetricSunbeamMaterial(), []);
  const leafSlabMat = useMemo(() => createBotanicalLeafShaderMaterial(), []);
  const waterMat = useMemo(() => createLagoonWaterShaderMaterial(), []);
  const slateWaveMat = useMemo(() => createSatinRibbonShaderMaterial("#546a8a", "#a2b7d4", "#eff5fc"), []);
  const sandWaveMat = useMemo(() => createSatinRibbonShaderMaterial("#a18663", "#e8d7bd", "#ffffff"), []);
  const mossWaveMat = useMemo(() => createSatinRibbonShaderMaterial("#2c3a1f", "#7f964e", "#ededd2"), []);

  const cliffMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        map: rockPbr?.map ?? null,
        normalMap: rockPbr?.normalMap ?? null,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: rockPbr?.roughnessMap ?? null,
        roughness: 0.86,
        metalness: 0.05,
        clearcoat: 0.08,
        clearcoatRoughness: 0.55,
        sheen: 0.45,
        sheenColor: new THREE.Color("#a9be6b"),
        envMapIntensity: 1.15,
      }),
    [rockPbr],
  );

  const mossPadMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#98b153",
        map: mossPbr?.map ?? null,
        normalMap: mossPbr?.normalMap ?? null,
        roughnessMap: mossPbr?.roughnessMap ?? null,
        roughness: 0.96,
        metalness: 0.01,
        sheen: 0.65,
        sheenColor: new THREE.Color("#dce6a8"),
      }),
    [mossPbr],
  );

  const barkMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#ac9986",
        map: woodPbr?.map ?? null,
        normalMap: woodPbr?.normalMap ?? null,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughnessMap: woodPbr?.roughnessMap ?? null,
        roughness: 0.88,
        metalness: 0.04,
      }),
    [woodPbr],
  );

  const frostedGlassRingMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#dce8c9",
        emissive: "#3b4c27",
        emissiveIntensity: 0.14,
        roughness: 0.12,
        metalness: 0.1,
        transmission: 0.72,
        thickness: 0.85,
        ior: 1.48,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  );

  // Zone 1 Hero Cliffs + Architectural Rings
  const subdiv = tier === "high" ? 76 : 44;
  const heroCliffs = useMemo(
    () =>
      HERO_CLIFF_LAYOUT.map((cfg) => ({
        cfg,
        ...buildSculptedRockFormation({
          seed: cfg.seed,
          sx: cfg.sx,
          sy: cfg.sy,
          sz: cfg.sz,
          mossThreshold: cfg.moss,
          subdivisions: subdiv,
        }),
      })),
    [subdiv],
  );

  // Zone 2 Satin Silk Waves
  const geoSlateWave = useMemo(() => buildWaveRibbon(0.9, 2.8, 0.72), []);
  const geoSandWave = useMemo(() => buildWaveRibbon(-0.3, 1.5, 0.62), []);
  const geoMossWave = useMemo(() => buildWaveRibbon(-1.6, 0.3, 0.68), []);

  // Zone 3 Driftwood + Fork + Moss
  const driftCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-6.8, -2.0, -0.6),
        new THREE.Vector3(-3.0, -0.35, -0.35),
        new THREE.Vector3(0.05, -0.05, -0.45),
        new THREE.Vector3(3.25, 0.34, -0.3),
        new THREE.Vector3(6.8, 2.2, -0.15),
      ]),
    [],
  );
  const spurCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.4, -0.25, -0.34),
        new THREE.Vector3(-3.3, 0.42, -0.18),
        new THREE.Vector3(-4.5, 1.0, 0.05),
      ]),
    [],
  );
  const driftTubeGeo = useMemo(() => {
    const geo = new THREE.TubeGeometry(driftCurve, 100, 0.44, 24, false);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const taper = 1.0 - Math.min(0.42, Math.abs(x) * 0.04);
      const bark = Math.sin(x * 8.2 + y * 15.0) * 0.02 + Math.cos(z * 12.0 + x * 4.5) * 0.016;
      pos.setXYZ(i, x, y * taper + bark, z * taper + bark * 0.6);
    }
    geo.computeVertexNormals();
    return geo;
  }, [driftCurve]);
  const spurTubeGeo = useMemo(() => {
    const geo = new THREE.TubeGeometry(spurCurve, 36, 0.2, 16, false);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const taper = Math.max(0.32, 1.0 - Math.max(0, -x - 2.4) * 0.28);
      pos.setXYZ(i, x, y * taper, z * taper);
    }
    geo.computeVertexNormals();
    return geo;
  }, [spurCurve]);

  // Zone 5 Lagoon Boulders
  const lagoonRocks = useMemo(
    () =>
      LAGOON_BOULDERS.map((cfg) => ({
        cfg,
        ...buildSculptedRockFormation({
          seed: cfg.seed,
          sx: cfg.s[0],
          sy: cfg.s[1],
          sz: cfg.s[2],
          mossThreshold: 0.34,
          wetShoreline: true,
          subdivisions: tier === "high" ? 68 : 42,
        }),
      })),
    [tier],
  );

  // Refs for animated meshes
  const heroRingOuterRef = useRef<THREE.Mesh>(null);
  const heroRingInnerRef = useRef<THREE.Mesh>(null);
  const ecoRingARef = useRef<THREE.Mesh>(null);
  const ecoRingBRef = useRef<THREE.Mesh>(null);
  const driftGroupRef = useRef<THREE.Group>(null);
  const mossHeroRef = useRef<THREE.InstancedMesh>(null);
  const mossDriftRef = useRef<THREE.InstancedMesh>(null);

  const heroMossMatrices = useMemo(() => {
    const mats: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];
    const dummy = new THREE.Object3D();
    const quat = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const euler = new THREE.Euler();
    const rQuat = new THREE.Quaternion();
    const wp = new THREE.Vector3();
    const wn = new THREE.Vector3();
    const c1 = new THREE.Color("#738b3c");
    const c2 = new THREE.Color("#93ab50");
    const c3 = new THREE.Color("#b4c971");

    heroCliffs.forEach(({ cfg, mossAnchors }) => {
      euler.set(...cfg.rot);
      rQuat.setFromEuler(euler);
      const step = tier === "high" ? 3 : 6;
      for (let i = 0; i < mossAnchors.length; i += step) {
        if (mats.length >= 160) break;
        const a = mossAnchors[i];
        wp.copy(a.pos).applyQuaternion(rQuat).add(new THREE.Vector3(...cfg.pos));
        wn.copy(a.normal).applyQuaternion(rQuat).normalize();
        quat.setFromUnitVectors(up, wn);
        dummy.position.copy(wp).addScaledVector(wn, -0.04);
        dummy.quaternion.copy(quat);
        const s = a.scale * 1.35;
        dummy.scale.set(s * 1.8, s * 0.44, s * 1.7);
        dummy.updateMatrix();
        mats.push({ matrix: dummy.matrix.clone(), color: (i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3).clone() });
      }
    });
    return mats;
  }, [heroCliffs, tier]);

  useEffect(() => {
    if (!mossHeroRef.current) return;
    heroMossMatrices.forEach((m, i) => {
      mossHeroRef.current!.setMatrixAt(i, m.matrix);
      mossHeroRef.current!.setColorAt(i, m.color);
    });
    mossHeroRef.current.instanceMatrix.needsUpdate = true;
    if (mossHeroRef.current.instanceColor) mossHeroRef.current.instanceColor.needsUpdate = true;
  }, [heroMossMatrices]);

  const driftMossCount = 240;
  const driftDummy = useMemo(() => new THREE.Object3D(), []);
  const driftPoints = useMemo(() => {
    const pts: Array<{ t: number; ox: number; oy: number; oz: number; s: number }> = [];
    for (let i = 0; i < driftMossCount; i++) {
      const t = 0.08 + (i / driftMossCount) * 0.84;
      const angle = ((i * 137.5) % 360) * (Math.PI / 180);
      pts.push({
        t,
        ox: Math.cos(angle) * 0.18,
        oy: 0.25 + Math.abs(Math.sin(angle)) * 0.18,
        oz: Math.sin(angle) * 0.18,
        s: 0.065 + ((i * 17) % 10) * 0.01,
      });
    }
    return pts;
  }, []);

  useEffect(() => {
    if (!mossDriftRef.current) return;
    const c1 = new THREE.Color("#688032");
    const c2 = new THREE.Color("#8da548");
    const c3 = new THREE.Color("#b5c96e");
    for (let i = 0; i < driftMossCount; i++) {
      mossDriftRef.current.setColorAt(i, i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3);
    }
    if (mossDriftRef.current.instanceColor) mossDriftRef.current.instanceColor.needsUpdate = true;
  }, []);

  useEffect(() => {
    return () => {
      heroCliffs.forEach((c) => c.geometry.dispose());
      lagoonRocks.forEach((l) => l.geometry.dispose());
      geoSlateWave.dispose();
      geoSandWave.dispose();
      geoMossWave.dispose();
      driftTubeGeo.dispose();
      spurTubeGeo.dispose();
      cliffMat.dispose();
      mossPadMat.dispose();
      barkMat.dispose();
      frostedGlassRingMat.dispose();
      beamMat.dispose();
      leafSlabMat.dispose();
      waterMat.dispose();
      slateWaveMat.dispose();
      sandWaveMat.dispose();
      mossWaveMat.dispose();
    };
  }, [
    heroCliffs,
    lagoonRocks,
    geoSlateWave,
    geoSandWave,
    geoMossWave,
    driftTubeGeo,
    spurTubeGeo,
    cliffMat,
    mossPadMat,
    barkMat,
    frostedGlassRingMat,
    beamMat,
    leafSlabMat,
    waterMat,
    slateWaveMat,
    sandWaveMat,
    mossWaveMat,
  ]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    beamMat.uniforms.uTime.value = t;
    leafSlabMat.uniforms.uTime.value = t;
    leafSlabMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    slateWaveMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    sandWaveMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    mossWaveMat.uniforms.uPointer.value.set(pointer.x, pointer.y);

    if (!reducedMotion) {
      waterMat.uniforms.uTime.value = t;
      slateWaveMat.uniforms.uTime.value = t;
      sandWaveMat.uniforms.uTime.value = t * 0.85;
      mossWaveMat.uniforms.uTime.value = t * 0.72;

      if (heroRingOuterRef.current) {
        heroRingOuterRef.current.rotation.z = t * 0.08;
        heroRingOuterRef.current.rotation.y = Math.sin(t * 0.16) * 0.2;
      }
      if (heroRingInnerRef.current) {
        heroRingInnerRef.current.rotation.z = -t * 0.11;
        heroRingInnerRef.current.rotation.x = Math.PI / 2.9 + Math.cos(t * 0.2) * 0.12;
      }
      if (ecoRingARef.current) {
        ecoRingARef.current.rotation.y = t * 0.12;
        ecoRingARef.current.rotation.z = Math.sin(t * 0.2) * 0.15;
      }
      if (ecoRingBRef.current) {
        ecoRingBRef.current.rotation.x = Math.PI / 2.5 + t * 0.09;
      }
      if (driftGroupRef.current) {
        driftGroupRef.current.rotation.y = THREE.MathUtils.lerp(
          driftGroupRef.current.rotation.y,
          pointer.x * 0.05,
          0.04,
        );
      }
    }

    if (mossDriftRef.current) {
      const localDrift = THREE.MathUtils.clamp((scrollProgress - 0.3) / 0.28, 0, 1);
      const sweepCenter = 0.2 + localDrift * 0.6;
      for (let i = 0; i < driftMossCount; i++) {
        const mp = driftPoints[i];
        const pt = driftCurve.getPointAt(mp.t);
        const dist = Math.abs(mp.t - sweepCenter);
        const growth = reducedMotion ? 0.75 : Math.max(0.05, 1.0 - dist * 2.6);
        driftDummy.position.set(
          pt.x + mp.ox,
          pt.y + mp.oy + (reducedMotion ? 0 : Math.sin(t * 0.7 + i) * 0.008),
          pt.z + mp.oz,
        );
        const s = mp.s * (0.4 + growth * 1.15);
        driftDummy.scale.set(s * 1.45, s * 0.78, s * 1.45);
        driftDummy.updateMatrix();
        mossDriftRef.current.setMatrixAt(i, driftDummy.matrix);
      }
      mossDriftRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* ZONE 1 (y = 0): HERO SUNLIT CANYON CLIFFS + ARCHITECTURAL PAVILION RINGS */}
      <group position={[0, -1.25, -1.0]}>
        {heroCliffs.map(({ cfg, geometry }, i) => (
          <mesh
            key={i}
            geometry={geometry}
            material={cliffMat}
            position={cfg.pos}
            rotation={cfg.rot}
            castShadow
            receiveShadow
          />
        ))}
        {heroMossMatrices.length > 0 && (
          <instancedMesh
            ref={mossHeroRef}
            args={[undefined, undefined, heroMossMatrices.length]}
            material={mossPadMat}
            receiveShadow
          >
            <sphereGeometry args={[1, 10, 8]} />
          </instancedMesh>
        )}

        {/* Monumental Translucent Pavilion Gimbal Rings behind the Hero Showcase */}
        <group position={[0, 1.4, -3.2]}>
          <mesh ref={heroRingOuterRef} material={frostedGlassRingMat} rotation={[0.45, 0.15, 0]}>
            <torusGeometry args={[3.75, 0.14, 24, 120]} />
          </mesh>
          <mesh ref={heroRingInnerRef} material={frostedGlassRingMat} rotation={[1.1, -0.2, 0.25]}>
            <torusGeometry args={[2.95, 0.09, 20, 100]} />
          </mesh>
        </group>

        {tier === "high" && (
          <>
            <mesh material={beamMat} position={[-2.6, 3.0, -1.5]} rotation={[0, 0, -0.34]}>
              <planeGeometry args={[3.6, 10.5]} />
            </mesh>
            <mesh material={beamMat} position={[2.8, 3.1, -2.0]} rotation={[0, 0, -0.26]}>
              <planeGeometry args={[3.0, 9.8]} />
            </mesh>
            <Sparkles count={32} scale={[14, 6, 5]} size={2.0} speed={0.16} opacity={0.4} color="#a9b77f" />
          </>
        )}
      </group>

      {/* ZONE 2 (y = -4.3): SILK WAVE HORIZON BEHIND BENTO FEATURE CARDS */}
      <group position={[0, -4.3, -2.0]}>
        <mesh geometry={geoSlateWave} material={slateWaveMat} position={[0, 0.85, -2.2]} rotation={[0.22, 0.03, -0.02]} />
        <mesh geometry={geoSandWave} material={sandWaveMat} position={[0, -0.1, -1.1]} rotation={[0.25, -0.02, 0.02]} />
        <mesh geometry={geoMossWave} material={mossWaveMat} position={[0, -1.0, 0.05]} rotation={[0.28, 0.01, -0.01]} />
      </group>

      {/* ZONE 3 (y = -8.6): TWISTED DRIFTWOOD BRANCH + MOSS CARPET */}
      <group ref={driftGroupRef} position={[0, -8.6, -0.6]}>
        <mesh geometry={driftTubeGeo} material={barkMat} castShadow receiveShadow />
        <mesh geometry={spurTubeGeo} material={barkMat} castShadow receiveShadow />
        <mesh material={leafSlabMat} position={[0, 0, -0.9]}>
          <boxGeometry args={[2.2, 2.8, 0.06]} />
        </mesh>
        <instancedMesh ref={mossDriftRef} args={[undefined, undefined, driftMossCount]} material={mossPadMat}>
          <sphereGeometry args={[1, 10, 8]} />
        </instancedMesh>
      </group>

      {/* ZONE 4 (y = -15.0): FLOATING BOTANICAL ARCHITECTURE CONSTELLATION */}
      <group position={[0, -15.0, -2.2]}>
        <Float speed={1.2} rotationIntensity={0.2} floatIntensity={0.4}>
          <mesh ref={ecoRingARef} material={frostedGlassRingMat} position={[-3.4, 0.6, -0.5]} rotation={[0.5, 0.2, 0]}>
            <torusGeometry args={[2.45, 0.11, 20, 96]} />
          </mesh>
        </Float>
        <Float speed={1.0} rotationIntensity={0.25} floatIntensity={0.35}>
          <mesh ref={ecoRingBRef} material={frostedGlassRingMat} position={[3.6, -0.4, -0.8]} rotation={[1.0, -0.3, 0.2]}>
            <torusGeometry args={[2.1, 0.09, 20, 84]} />
          </mesh>
        </Float>
        {tier === "high" && (
          <Sparkles count={28} scale={[14, 6, 4]} size={2.2} speed={0.14} opacity={0.45} color="#8c9cb7" />
        )}
      </group>

      {/* ZONE 5 (y = -18.2): SILVER MIRROR LAGOON + SHORELINE BOULDERS */}
      <group position={[0, -18.2, -1.2]}>
        <mesh material={waterMat} position={[0, -1.45, -0.2]} rotation={[-Math.PI / 2.2, 0, 0]}>
          <planeGeometry args={[28, 10]} />
        </mesh>
        {lagoonRocks.map((b, i) => (
          <mesh
            key={i}
            geometry={b.geometry}
            material={cliffMat}
            position={b.cfg.pos}
            rotation={[0.08, b.cfg.r, 0.06]}
            castShadow
            receiveShadow
          />
        ))}
      </group>

      {/* ZONE 6 (y = -24.5): SUNSET DAWN ARCHITECTURAL RING & FOOTER WATER HORIZON */}
      <group position={[0, -24.5, -2.0]}>
        <mesh material={waterMat} position={[0, -1.85, -0.3]} rotation={[-Math.PI / 2.2, 0, 0]}>
          <planeGeometry args={[28, 9]} />
        </mesh>
        <Float speed={0.9} rotationIntensity={0.1} floatIntensity={0.25}>
          <mesh material={frostedGlassRingMat} position={[0, 0.65, -2.6]} rotation={[0.38, 0.1, 0]}>
            <torusGeometry args={[3.35, 0.11, 20, 100]} />
          </mesh>
        </Float>
      </group>
    </group>
  );
}

export function MasterWorld3DFallback() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
      style={{
        background:
          "radial-gradient(circle at 20% 18%, #f3fbf4 0%, #f6f7f5 48%, #e5ebe4 100%)",
      }}
    />
  );
}

export function MasterWorld3DCanvas({ scrollProgress = 0 }: { scrollProgress?: number }) {
  const profile = useGraphicsProfile();

  if (!profile.ready || profile.tier === "fallback") {
    return <MasterWorld3DFallback />;
  }

  return (
    <WebGLErrorBoundary fallback={<MasterWorld3DFallback />}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <Canvas
          shadows
          dpr={Math.min(profile.dpr, 1.75)}
          camera={{ position: [0, 0.25, 8.15], fov: 40, near: 0.1, far: 80 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
        >
          <fog attach="fog" args={["#eff4ee", 11, 26]} />
          <ambientLight intensity={0.68} color="#f7f7f5" />
          <hemisphereLight args={["#fcfdfd", "#556139", 0.78]} />
          <directionalLight
            castShadow
            position={[-6, 9, 6]}
            intensity={2.1}
            color="#fff6e0"
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0005}
          />
          <directionalLight position={[7, 3, -1]} intensity={0.85} color="#a9b77f" />
          <Environment resolution={128}>
            <Lightformer intensity={1.6} position={[0, 7, 4]} scale={[14, 5, 1]} color="#fcfdfd" />
            <Lightformer intensity={0.9} position={[-6, 2, 2]} scale={[7, 6, 1]} color="#b4c579" />
            <Lightformer intensity={0.7} position={[6, 2, 2]} scale={[7, 6, 1]} color="#dce4ef" />
          </Environment>
          <MasterCameraFlight scrollProgress={scrollProgress} reducedMotion={profile.reducedMotion} />
          <UnifiedEnvironmentWorld
            scrollProgress={scrollProgress}
            tier={profile.tier}
            reducedMotion={profile.reducedMotion}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
