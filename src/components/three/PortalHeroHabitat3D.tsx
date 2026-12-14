"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import { Spatial3DCard } from "@/components/motion/Spatial3DCard";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function BotanicalVaultCore({
  progressRatio,
  accentMode,
  reducedMotion,
}: {
  progressRatio: number;
  accentMode: "emerald" | "obsidian";
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const satRef = useRef<THREE.Mesh>(null);

  const discMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: accentMode === "obsidian" ? "#262b21" : "#3a4b26",
        roughness: 0.24,
        metalness: 0.45,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
      }),
    [accentMode],
  );

  useEffect(() => {
    return () => {
      discMat.dispose();
    };
  }, [discMat]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    if (reducedMotion) return;

    if (groupRef.current) {
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        t * 0.24 + pointer.x * 0.45,
        0.04,
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        0.16 - pointer.y * 0.25,
        0.04,
      );
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.35;
      outerRingRef.current.rotation.x = Math.PI / 2.6 + Math.sin(t * 0.5) * 0.12;
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.z = -t * 0.48;
      innerRingRef.current.rotation.y = Math.PI / 3.2;
    }
    if (satRef.current) {
      satRef.current.position.y = 0.55 + Math.sin(t * 1.4) * 0.08;
    }
  });

  const ringColor = accentMode === "obsidian" ? "#a9b77f" : "#99ad6a";
  const sweepAngle = Math.max(0.35, Math.min(1, progressRatio)) * Math.PI * 2;

  return (
    <group ref={groupRef} position={[0, 0.28, 0]} scale={0.86}>
      {/* Illuminated Botanical Emerald Crystal Vault Sphere */}
      <mesh>
        <sphereGeometry args={[0.7, 64, 64]} />
        <meshPhysicalMaterial
          color={accentMode === "obsidian" ? "#8ca258" : "#75864d"}
          emissive="#2d3e1c"
          emissiveIntensity={0.48}
          roughness={0.12}
          metalness={0.14}
          clearcoat={1}
          clearcoatRoughness={0.08}
          iridescence={0.45}
          iridescenceIOR={1.32}
          sheen={0.78}
          sheenColor="#ededd2"
        />
      </mesh>
      {/* Frosted Atmospheric Glass Halo Shell */}
      <mesh scale={1.15}>
        <sphereGeometry args={[0.7, 48, 48]} />
        <meshPhysicalMaterial
          color="#dce6ca"
          transparent
          opacity={0.26}
          roughness={0.07}
          transmission={0.72}
          thickness={0.55}
          ior={1.5}
          depthWrite={false}
        />
      </mesh>
      {/* Fine Meridian Geodesic Lattice */}
      <mesh scale={0.86}>
        <icosahedronGeometry args={[0.7, 1]} />
        <meshStandardMaterial color="#ededd2" wireframe transparent opacity={0.3} />
      </mesh>

      {/* Precision Architectural Vault Plinth Disc with Sage Hairline Rim (No lumpy cobblestone rock) */}
      <group position={[0, -0.96, 0]}>
        <mesh material={discMat}>
          <cylinderGeometry args={[0.88, 0.96, 0.09, 64]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <torusGeometry args={[0.87, 0.015, 12, 64]} />
          <meshStandardMaterial color="#ededd2" emissive="#a9b77f" emissiveIntensity={0.45} />
        </mesh>
      </group>

      {/* Outer Luminous Glass Progress Orbital Ring */}
      <mesh ref={outerRingRef}>
        <torusGeometry args={[1.28, 0.042, 16, 72, sweepAngle]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={0.4}
          roughness={0.2}
          metalness={0.55}
        />
      </mesh>

      {/* Inner Stabilizing Halo */}
      <mesh ref={innerRingRef}>
        <torusGeometry args={[1.04, 0.022, 12, 64]} />
        <meshStandardMaterial
          color="#ededd2"
          roughness={0.3}
          metalness={0.45}
          transparent
          opacity={0.75}
        />
      </mesh>

      {/* Orbiting Floating Glass Sphere Node */}
      <mesh ref={satRef} position={[1.18, 0.55, 0.25]}>
        <sphereGeometry args={[0.14, 24, 24]} />
        <meshPhysicalMaterial
          color="#d4e4af"
          emissive="#6f8746"
          emissiveIntensity={0.35}
          roughness={0.1}
          clearcoat={1}
        />
      </mesh>
    </group>
  );
}

export function PortalHeroHabitat3D({
  progressRatio = 0.68,
  accentMode = "emerald",
  label = "3D Reserve Vault",
  sublabel = "Live Postgres Telemetry",
  className = "",
}: {
  progressRatio?: number;
  accentMode?: "emerald" | "obsidian";
  label?: string;
  sublabel?: string;
  className?: string;
}) {
  const profile = useGraphicsProfile();
  const pct = Math.round(Math.max(0, Math.min(1, progressRatio)) * 100);

  return (
    <Spatial3DCard
      maxTiltDeg={3.8}
      glowColor="rgba(169, 183, 127, 0.28)"
      className={`rounded-[26px] ${className}`}
    >
      <div
        className={`relative flex h-full flex-col overflow-hidden rounded-[26px] border border-white/25 text-white ${
          accentMode === "obsidian"
            ? "bg-gradient-to-br from-[#23271f] via-[#1c1f19] to-[#121410]"
            : "ss-botanical-card"
        }`}
      >
        <div className="relative h-full min-h-[192px] w-full flex-1">
          {profile.ready && profile.tier !== "fallback" ? (
            <WebGLErrorBoundary fallback={null}>
              <Canvas
                dpr={Math.min(profile.dpr, 1.5)}
                camera={{ position: [0, 0.15, 3.6], fov: 40 }}
                gl={{
                  alpha: true,
                  antialias: profile.tier === "high",
                  toneMapping: THREE.ACESFilmicToneMapping,
                  toneMappingExposure: 1.08,
                }}
              >
                <Environment resolution={128}>
                  <Lightformer intensity={1.5} position={[0, 5, 3]} scale={[8, 4, 1]} color="#fcfdfd" />
                  <Lightformer intensity={0.9} position={[-4, 1, 2]} scale={[5, 4, 1]} color="#a9b77f" />
                </Environment>
                <ambientLight intensity={0.95} />
                <hemisphereLight args={["#fcfdfd", "#75864d", 0.78]} />
                <directionalLight position={[-3, 4, 4]} intensity={1.7} color="#fff9eb" />
                <directionalLight position={[3, 1, 3]} intensity={0.9} color="#c2d198" />
                <BotanicalVaultCore
                  progressRatio={progressRatio}
                  accentMode={accentMode}
                  reducedMotion={profile.reducedMotion}
                />
              </Canvas>
            </WebGLErrorBoundary>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <div className="h-24 w-24 rounded-full border-4 border-[#a9b77f]/60 bg-[#485735]/40 shadow-inner" />
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-[#13180e]/90 via-[#13180e]/50 to-transparent px-4 pb-3 pt-7">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#ededd2]/85">
                {sublabel}
              </p>
              <p className="text-sm font-medium tracking-tight text-white">{label}</p>
            </div>
            <span className="rounded-full border border-white/25 bg-black/45 px-2.5 py-0.5 font-mono text-xs font-medium text-[#ededd2] backdrop-blur-md">
              {pct}%
            </span>
          </div>
        </div>
      </div>
    </Spatial3DCard>
  );
}
