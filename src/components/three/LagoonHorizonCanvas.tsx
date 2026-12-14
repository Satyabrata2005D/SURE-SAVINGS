"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, RoundedBox, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import {
  createFeatheredHorizonPlateMaterial,
  createLagoonWaterShaderMaterial,
} from "./shaders/organicShaders";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function SereneLagoonDuneScene({
  mode,
  reducedMotion,
}: {
  mode: "comparison" | "footer";
  reducedMotion: boolean;
}) {
  const mistHex = mode === "footer" ? "#f4f4f4" : "#cbd0cd";
  const backdropMat = useMemo(
    () => createFeatheredHorizonPlateMaterial(mistHex, 0.48, 0.0),
    [mistHex],
  );
  const waterMat = useMemo(() => createLagoonWaterShaderMaterial(), []);
  const archGlassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#dce8c6",
        emissive: "#485735",
        emissiveIntensity: 0.16,
        roughness: 0.06,
        metalness: 0.06,
        transmission: 0.86,
        thickness: 1.05,
        ior: 1.54,
        iridescence: 0.5,
        clearcoat: 1,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  );

  const champagneRingMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d4c196",
        emissive: "#485735",
        emissiveIntensity: 0.2,
        roughness: 0.14,
        metalness: 0.82,
        clearcoat: 1,
      }),
    [],
  );

  const emeraldPearlMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#98b15d",
        emissive: "#32441c",
        emissiveIntensity: 0.34,
        roughness: 0.09,
        metalness: 0.16,
        clearcoat: 1,
        sheen: 0.8,
        sheenColor: new THREE.Color("#ededd2"),
      }),
    [],
  );

  const obsidianStoneMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#22291c",
        roughness: 0.42,
        metalness: 0.12,
        clearcoat: 0.35,
      }),
    [],
  );

  const stageGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(54, 11.5, 80, 28);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, x * x * 0.0045);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const arcRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const pearlRef = useRef<THREE.Mesh>(null);
  const crystalLRef = useRef<THREE.Mesh>(null);
  const crystalRRef = useRef<THREE.Mesh>(null);
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load("/textures/studio/lagoon-horizon.jpg", (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      backdropMat.uniforms.uMap.value = tex;
      backdropMat.uniforms.uHasMap.value = 1;
    });
    return () => {
      active = false;
      const oldTex = backdropMat.uniforms.uMap.value as THREE.Texture | null;
      oldTex?.dispose();
    };
  }, [backdropMat]);

  useEffect(() => {
    return () => {
      stageGeo.dispose();
      backdropMat.dispose();
      waterMat.dispose();
      archGlassMat.dispose();
      champagneRingMat.dispose();
      emeraldPearlMat.dispose();
      obsidianStoneMat.dispose();
    };
  }, [
    stageGeo,
    backdropMat,
    waterMat,
    archGlassMat,
    champagneRingMat,
    emeraldPearlMat,
    obsidianStoneMat,
  ]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    backdropMat.uniforms.uTime.value = t;
    backdropMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    if (!reducedMotion) {
      waterMat.uniforms.uTime.value = t;
      if (arcRef.current) {
        arcRef.current.rotation.z = t * 0.14;
        arcRef.current.rotation.y = Math.sin(t * 0.28) * 0.18;
      }
      if (innerRingRef.current) {
        innerRingRef.current.rotation.z = -t * 0.19;
        innerRingRef.current.rotation.x = Math.PI / 3.2 + Math.cos(t * 0.22) * 0.15;
      }
      if (pearlRef.current) {
        pearlRef.current.position.y = (mode === "footer" ? 0.15 : -0.1) + Math.sin(t * 1.1) * 0.08;
      }
      if (crystalLRef.current) {
        crystalLRef.current.rotation.y = t * 0.16;
      }
      if (crystalRRef.current) {
        crystalRRef.current.rotation.y = -t * 0.14;
      }
      if (groupRef.current) {
        groupRef.current.rotation.y = THREE.MathUtils.lerp(
          groupRef.current.rotation.y,
          pointer.x * 0.055,
          0.035,
        );
      }
    }
  });

  const centerY = mode === "footer" ? 0.15 : -0.1;

  return (
    <group ref={groupRef}>
      {/* Photorealistic 3D Fjord Lagoon Horizon Backdrop Plane */}
      <mesh
        geometry={stageGeo}
        material={backdropMat}
        position={[0, mode === "footer" ? 1.15 : 0.6, -4.4]}
      />

      {/* Live Shimmering GLSL Mirror Water Ripples at foreground edge */}
      <mesh material={waterMat} position={[0, -1.35, -0.35]} rotation={[-Math.PI / 2.2, 0, 0]}>
        <planeGeometry args={[58, 9.5]} />
      </mesh>

      {/* Center Luminous Pearl + Twin Orbital Champagne Gyroscope Over Lagoon */}
      <Float speed={1.2} rotationIntensity={0.14} floatIntensity={0.22}>
        <group position={[0, centerY, -1.8]}>
          <mesh ref={pearlRef} material={emeraldPearlMat}>
            <sphereGeometry args={[0.28, 36, 36]} />
          </mesh>
          <mesh ref={arcRef} material={archGlassMat} rotation={[0.42, 0.1, 0]}>
            <torusGeometry args={[1.45, 0.048, 20, 108]} />
          </mesh>
          <mesh ref={innerRingRef} material={champagneRingMat} rotation={[0.9, -0.35, 0]}>
            <torusGeometry args={[1.02, 0.018, 18, 96]} />
            <mesh position={[1.02, 0, 0]} material={emeraldPearlMat}>
              <sphereGeometry args={[0.055, 16, 16]} />
            </mesh>
          </mesh>
        </group>
      </Float>

      {/* Sculpted River Stones & Frosted Emerald Monolith Flanks Along Lagoon Shore */}
      <Float speed={1.0} floatIntensity={0.2}>
        <group position={[-3.95, -0.55, -1.25]}>
          <RoundedBox
            ref={crystalLRef}
            args={[0.72, 1.05, 0.24]}
            radius={0.1}
            smoothness={4}
            rotation={[0.08, 0.42, -0.1]}
            material={archGlassMat}
          />
          <mesh position={[0.48, -0.45, 0.15]} scale={[1.35, 0.58, 0.95]} material={obsidianStoneMat}>
            <sphereGeometry args={[0.42, 24, 24]} />
          </mesh>
        </group>
      </Float>

      <Float speed={1.1} floatIntensity={0.22}>
        <group position={[3.95, -0.52, -1.25]}>
          <RoundedBox
            ref={crystalRRef}
            args={[0.7, 1.0, 0.24]}
            radius={0.1}
            smoothness={4}
            rotation={[-0.06, -0.45, 0.12]}
            material={archGlassMat}
          />
          <mesh position={[-0.45, -0.46, 0.18]} scale={[1.25, 0.55, 0.9]} material={obsidianStoneMat}>
            <sphereGeometry args={[0.4, 24, 24]} />
          </mesh>
        </group>
      </Float>

      <Sparkles count={28} scale={[12, 3.2, 4]} size={2.2} speed={0.16} opacity={0.45} color="#dce8a8" />
    </group>
  );
}

export function LagoonHorizonFallback() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 240"
      preserveAspectRatio="none"
      className="pointer-events-none h-full w-full"
    >
      <defs>
        <linearGradient id="ssLagoonSilk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4f4f4" stopOpacity="0" />
          <stop offset="48%" stopColor="#8fa278" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#292f21" stopOpacity="0.82" />
        </linearGradient>
      </defs>
      <rect x="0" y="90" width="1440" height="150" fill="url(#ssLagoonSilk)" />
      <path d="M0 165 C 400 105, 960 205, 1440 135 L 1440 240 L 0 240 Z" fill="#485735" opacity="0.36" />
    </svg>
  );
}

export function LagoonHorizonCanvas({
  className = "",
  mode = "footer",
}: {
  className?: string;
  mode?: "comparison" | "footer";
}) {
  const profile = useGraphicsProfile();
  if (!profile.ready || profile.tier === "fallback") {
    return (
      <div className={className}>
        <LagoonHorizonFallback />
      </div>
    );
  }

  return (
    <WebGLErrorBoundary
      fallback={
        <div className={className}>
          <LagoonHorizonFallback />
        </div>
      }
    >
      <div aria-hidden="true" className={`pointer-events-none ${className}`}>
        <Canvas
          dpr={profile.dpr}
          camera={{ position: [0, 0.25, 5.2], fov: 38 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.07,
          }}
        >
          <ambientLight intensity={0.85} />
          <directionalLight position={[-5, 8, 5]} intensity={1.9} color="#fff7e2" />
          <directionalLight position={[4, 2, 3]} intensity={0.8} color="#9bb863" />
          <Environment resolution={128}>
            <Lightformer intensity={1.4} position={[0, 5, 3]} scale={[12, 4, 1]} color="#ffffff" />
            <Lightformer intensity={0.8} position={[-5, 1, 2]} scale={[5, 4, 1]} color="#cce09c" />
          </Environment>
          <SereneLagoonDuneScene mode={mode} reducedMotion={profile.reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
