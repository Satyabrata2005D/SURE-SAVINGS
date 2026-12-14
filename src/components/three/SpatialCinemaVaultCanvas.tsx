"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, RoundedBox, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import {
  createFeatheredHorizonPlateMaterial,
  createSatinRibbonShaderMaterial,
  createVolumetricSunbeamMaterial,
} from "./shaders/organicShaders";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

const CHAPTER_PALETTES = [
  { crystal: "#b7cf7a", orb: "#8da64c", emissive: "#324818", camX: -0.5, camY: 0.24, camZ: 6.4 },
  { crystal: "#97b2d4", orb: "#6889b2", emissive: "#263c59", camX: 0.5, camY: 0.36, camZ: 6.15 },
  { crystal: "#d4c198", orb: "#b79e72", emissive: "#4f3e24", camX: 0.16, camY: -0.14, camZ: 6.45 },
  { crystal: "#c3d896", orb: "#7e9948", emissive: "#32491d", camX: -0.38, camY: 0.32, camZ: 6.2 },
];

function CinemaSanctuaryCamera({
  activeChapter,
  reducedMotion,
}: {
  activeChapter: number;
  reducedMotion: boolean;
}) {
  const { camera, pointer } = useThree();
  const preset = CHAPTER_PALETTES[activeChapter] ?? CHAPTER_PALETTES[0];

  useFrame(({ clock }) => {
    if (reducedMotion) {
      camera.position.set(0, 0.2, 6.4);
      camera.lookAt(0, 0, 0);
      return;
    }
    const t = clock.getElapsedTime();
    const tx = preset.camX + pointer.x * 0.42 + Math.sin(t * 0.24) * 0.12;
    const ty = preset.camY + pointer.y * 0.2 + Math.cos(t * 0.2) * 0.08;
    const tz = preset.camZ;

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, tx, 0.045);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, ty, 0.045);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, tz, 0.045);
    camera.lookAt(pointer.x * 0.1, 0, -0.35);
  });

  return null;
}

function buildFlowingWaveGeo(yBase: number, phase: number, amp: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(24, 3.2, 96, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const wave = Math.sin(x * 0.32 + phase) * amp + Math.cos(x * 0.19 - phase) * (amp * 0.5);
    pos.setXYZ(i, x, y + yBase + wave, Math.sin(x * 0.25 + phase) * 0.8);
  }
  geo.computeVertexNormals();
  return geo;
}

function CinemaCrystalVaultCore({
  activeChapter,
  reducedMotion,
}: {
  activeChapter: number;
  reducedMotion: boolean;
}) {
  const preset = CHAPTER_PALETTES[activeChapter] ?? CHAPTER_PALETTES[0];
  const monolithRef = useRef<THREE.Mesh>(null);
  const orbRef = useRef<THREE.Mesh>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const ringCRef = useRef<THREE.Mesh>(null);
  const orbsRef = useRef<THREE.InstancedMesh>(null);

  const stageMat = useMemo(
    () => createFeatheredHorizonPlateMaterial("#12190e", 0.32, 0.22),
    [],
  );
  const silkEmeraldMat = useMemo(
    () => createSatinRibbonShaderMaterial("#192312", "#889f4e", "#ededd2"),
    [],
  );
  const silkSandMat = useMemo(
    () => createSatinRibbonShaderMaterial("#4d4232", "#c8b48e", "#ffffff"),
    [],
  );
  const beamMat = useMemo(() => createVolumetricSunbeamMaterial(), []);

  // Crystal Frosted Architectural Slab (ultra-clean refractive optical glass)
  const slabMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#eef4e6",
        emissive: preset.emissive,
        emissiveIntensity: 0.16,
        roughness: 0.04,
        metalness: 0.05,
        transmission: 0.92,
        thickness: 1.35,
        ior: 1.54,
        iridescence: 0.45,
        iridescenceIOR: 1.32,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.86,
      }),
    [preset.emissive],
  );

  // Smooth Polished Satin Core Pearl suspended cleanly inside glass monolith (no pointy diamond polygon)
  const innerPearlMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: preset.orb,
        emissive: preset.emissive,
        emissiveIntensity: 0.42,
        roughness: 0.12,
        metalness: 0.22,
        clearcoat: 1,
        sheen: 0.8,
        sheenColor: new THREE.Color("#ededd2"),
      }),
    [preset.orb, preset.emissive],
  );

  const jewelBeadMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d4e3a2",
        emissive: "#4f6828",
        emissiveIntensity: 0.38,
        roughness: 0.1,
        metalness: 0.25,
        clearcoat: 1,
      }),
    [],
  );

  const champagneRingMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d4c196",
        emissive: "#485735",
        emissiveIntensity: 0.18,
        roughness: 0.14,
        metalness: 0.84,
        clearcoat: 1,
      }),
    [],
  );

  const outerGlassRingMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: preset.crystal,
        emissive: preset.emissive,
        emissiveIntensity: 0.22,
        roughness: 0.06,
        metalness: 0.1,
        transmission: 0.78,
        thickness: 0.7,
        ior: 1.5,
        clearcoat: 1,
        transparent: true,
        opacity: 0.88,
      }),
    [preset.crystal, preset.emissive],
  );

  const waveGeo1 = useMemo(() => buildFlowingWaveGeo(-1.55, 0.6, 0.45), []);
  const waveGeo2 = useMemo(() => buildFlowingWaveGeo(-1.95, 2.2, 0.38), []);
  const orbCount = 12;
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load("/textures/studio/moss-capsule.jpg", (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      stageMat.uniforms.uMap.value = tex;
      stageMat.uniforms.uHasMap.value = 1;
    });
    return () => {
      active = false;
      const oldTex = stageMat.uniforms.uMap.value as THREE.Texture | null;
      oldTex?.dispose();
    };
  }, [stageMat]);

  useEffect(() => {
    return () => {
      waveGeo1.dispose();
      waveGeo2.dispose();
      stageMat.dispose();
      silkEmeraldMat.dispose();
      silkSandMat.dispose();
      beamMat.dispose();
      slabMat.dispose();
      innerPearlMat.dispose();
      jewelBeadMat.dispose();
      champagneRingMat.dispose();
      outerGlassRingMat.dispose();
    };
  }, [
    waveGeo1,
    waveGeo2,
    stageMat,
    silkEmeraldMat,
    silkSandMat,
    beamMat,
    slabMat,
    innerPearlMat,
    jewelBeadMat,
    champagneRingMat,
    outerGlassRingMat,
  ]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    stageMat.uniforms.uTime.value = t * 0.45;
    stageMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    silkEmeraldMat.uniforms.uTime.value = t * 0.6;
    silkSandMat.uniforms.uTime.value = t * 0.72;
    beamMat.uniforms.uTime.value = t;

    if (!reducedMotion) {
      if (monolithRef.current) {
        monolithRef.current.rotation.y = THREE.MathUtils.lerp(
          monolithRef.current.rotation.y,
          Math.sin(t * 0.32) * 0.24 + pointer.x * 0.4,
          0.04,
        );
        monolithRef.current.rotation.x = THREE.MathUtils.lerp(
          monolithRef.current.rotation.x,
          Math.sin(t * 0.4) * 0.08 - pointer.y * 0.2,
          0.04,
        );
      }
      if (orbRef.current) {
        orbRef.current.position.y = Math.sin(t * 1.1) * 0.08;
      }
      if (ringARef.current) {
        ringARef.current.rotation.z = t * 0.18;
        ringARef.current.rotation.x = Math.PI / 2.9 + Math.sin(t * 0.34) * 0.14;
      }
      if (ringBRef.current) {
        ringBRef.current.rotation.z = -t * 0.22;
        ringBRef.current.rotation.y = Math.PI / 3.2 + Math.cos(t * 0.28) * 0.18;
      }
      if (ringCRef.current) {
        ringCRef.current.rotation.y = t * 0.14;
        ringCRef.current.rotation.x = Math.PI / 4 + Math.sin(t * 0.22) * 0.12;
      }
      if (orbsRef.current) {
        for (let i = 0; i < orbCount; i++) {
          const angle = (i / orbCount) * Math.PI * 2 + t * 0.18;
          const r = 2.25 + Math.sin(t * 0.8 + i) * 0.14;
          dummy.position.set(
            Math.cos(angle) * r,
            Math.sin(angle * 2 + t * 0.38) * 0.42,
            Math.sin(angle) * r * 0.78,
          );
          const s = 0.052 + Math.sin(t * 1.6 + i) * 0.014;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          orbsRef.current.setMatrixAt(i, dummy.matrix);
        }
        orbsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* Backlit Atmospheric Stone & Moss Sanctuary Plane */}
      <mesh material={stageMat} position={[0, -0.35, -4.4]}>
        <planeGeometry args={[26, 13]} />
      </mesh>
      <mesh position={[0, 0, -3.7]}>
        <planeGeometry args={[28, 15]} />
        <meshBasicMaterial color="#0e140b" transparent opacity={0.62} depthWrite={false} />
      </mesh>

      {/* Flowing Satin Emerald & Warm Champagne Wave Ribbons */}
      <mesh geometry={waveGeo2} material={silkSandMat} position={[0, 0.2, -2.1]} rotation={[0.2, 0, 0]} />
      <mesh geometry={waveGeo1} material={silkEmeraldMat} position={[0, -0.1, -1.2]} rotation={[0.25, 0, 0]} />

      {/* Centerpiece Sleek Frosted Crystal Monolith + Smooth Satin Pearl Core */}
      <Float speed={1.25} rotationIntensity={0.14} floatIntensity={0.3}>
        <group>
          <mesh ref={orbRef} material={innerPearlMat} position={[0, 0, 0]}>
            <sphereGeometry args={[0.48, 48, 48]} />
          </mesh>
          <RoundedBox
            ref={monolithRef}
            args={[1.55, 2.08, 0.28]}
            radius={0.16}
            smoothness={6}
            material={slabMat}
          />
        </group>
      </Float>

      {/* Graceful Orbital Champagne Brass & Refractive Crystal Gyroscope Rings */}
      <mesh ref={ringARef} material={champagneRingMat}>
        <torusGeometry args={[1.65, 0.022, 24, 108]} />
      </mesh>
      <mesh ref={ringBRef} material={champagneRingMat}>
        <torusGeometry args={[2.02, 0.017, 20, 112]} />
      </mesh>
      <mesh ref={ringCRef} material={outerGlassRingMat}>
        <torusGeometry args={[2.42, 0.026, 20, 120]} />
      </mesh>

      {/* 12 Luminous Ledger Telemetry Pearls */}
      <instancedMesh ref={orbsRef} args={[undefined, undefined, orbCount]} material={jewelBeadMat}>
        <sphereGeometry args={[1, 16, 16]} />
      </instancedMesh>

      {/* Volumetric Sunbeams & Spores */}
      <mesh material={beamMat} position={[-3.2, 2.4, -2.0]} rotation={[0, 0, -0.35]}>
        <planeGeometry args={[4.4, 11]} />
      </mesh>
      <mesh material={beamMat} position={[3.0, 2.5, -2.2]} rotation={[0, 0, -0.28]}>
        <planeGeometry args={[3.6, 10]} />
      </mesh>
      <Sparkles count={44} scale={[12, 6, 5]} size={2.4} speed={0.18} opacity={0.46} color="#b7ce75" />
    </group>
  );
}

export function SpatialCinemaVaultCanvas({
  activeChapter = 0,
  className = "",
}: {
  activeChapter?: number;
  className?: string;
}) {
  const profile = useGraphicsProfile();
  if (!profile.ready || profile.tier === "fallback") {
    return (
      <div
        aria-hidden="true"
        className={`h-full w-full ${className}`}
        style={{
          background:
            "radial-gradient(circle at 50% 45%, #27381b 0%, #141d0f 55%, #0c1108 100%)",
        }}
      />
    );
  }

  return (
    <WebGLErrorBoundary fallback={null}>
      <div aria-hidden="true" className={`pointer-events-none h-full w-full ${className}`}>
        <Canvas
          dpr={profile.dpr}
          camera={{ position: [0, 0.2, 6.4], fov: 40 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.12,
          }}
        >
          <ambientLight intensity={0.78} />
          <directionalLight position={[-5, 6, 5]} intensity={2.2} color="#fff7df" />
          <directionalLight position={[5, -2, 3]} intensity={1.15} color="#9bb863" />
          <Environment resolution={128}>
            <Lightformer intensity={1.7} position={[0, 5, 4]} scale={[10, 4, 1]} color="#ffffff" />
            <Lightformer intensity={1.1} position={[-5, 1, 2]} scale={[6, 4, 1]} color="#cce09c" />
            <Lightformer intensity={0.9} position={[5, -1, 2]} scale={[6, 4, 1]} color="#b4cae2" />
          </Environment>
          <CinemaSanctuaryCamera activeChapter={activeChapter} reducedMotion={profile.reducedMotion} />
          <CinemaCrystalVaultCore activeChapter={activeChapter} reducedMotion={profile.reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
