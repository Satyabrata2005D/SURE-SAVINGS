"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function LedgerVaultSculpture({
  activeMode,
  reducedMotion,
}: {
  activeMode: "deposit" | "self" | "unlock";
  reducedMotion: boolean;
}) {
  const coreRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const satGroupRef = useRef<THREE.Group>(null);

  const coreColor =
    activeMode === "deposit" ? "#7ea04a" : activeMode === "self" ? "#8c9cb7" : "#c5ac87";
  const emissiveColor =
    activeMode === "deposit" ? "#2e3d19" : activeMode === "self" ? "#344663" : "#5e4c34";

  const crystalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: coreColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.36,
        roughness: 0.06,
        metalness: 0.14,
        transmission: 0.72,
        thickness: 1.2,
        ior: 1.56,
        iridescence: 0.55,
        clearcoat: 1,
      }),
    [coreColor, emissiveColor],
  );

  const brassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d4c39f",
        roughness: 0.16,
        metalness: 0.78,
        clearcoat: 1,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      crystalMat.dispose();
      brassMat.dispose();
    };
  }, [crystalMat, brassMat]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    if (reducedMotion) return;

    if (coreRef.current) {
      coreRef.current.rotation.y = THREE.MathUtils.lerp(
        coreRef.current.rotation.y,
        t * 0.42 + pointer.x * 0.6,
        0.05,
      );
      coreRef.current.rotation.x = THREE.MathUtils.lerp(
        coreRef.current.rotation.x,
        Math.sin(t * 0.5) * 0.2 - pointer.y * 0.35,
        0.05,
      );
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * 0.35;
      ring1Ref.current.rotation.x = Math.PI / 2.8 + Math.sin(t * 0.45) * 0.2;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z = -t * 0.28;
      ring2Ref.current.rotation.y = Math.PI / 3.4 + Math.cos(t * 0.38) * 0.18;
    }
    if (satGroupRef.current) {
      satGroupRef.current.rotation.y = t * 0.24;
    }
  });

  const buckets = useMemo(() => {
    return Array.from({ length: 6 }).map((_, idx) => {
      const angle = (idx / 6) * Math.PI * 2;
      return [Math.cos(angle) * 1.48, Math.sin(angle * 2) * 0.22, Math.sin(angle) * 1.48] as [
        number,
        number,
        number,
      ];
    });
  }, []);

  return (
    <group>
      <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.35}>
        <mesh ref={coreRef} material={crystalMat}>
          <octahedronGeometry args={[0.72, 1]} />
        </mesh>
      </Float>

      <mesh ref={ring1Ref} material={brassMat}>
        <torusGeometry args={[1.08, 0.024, 20, 96]} />
      </mesh>
      <mesh ref={ring2Ref} material={brassMat}>
        <torusGeometry args={[1.34, 0.018, 18, 96]} />
      </mesh>

      <group ref={satGroupRef}>
        {buckets.map((pos, i) => (
          <mesh key={i} position={pos} material={brassMat}>
            <sphereGeometry args={[0.072, 16, 16]} />
          </mesh>
        ))}
      </group>

      <Sparkles count={22} scale={[4, 3, 3]} size={2} speed={0.2} opacity={0.45} color="#ededd2" />
    </group>
  );
}

export function EcosystemVault3DCanvas({
  activeMode = "deposit",
  className = "",
}: {
  activeMode?: "deposit" | "self" | "unlock";
  className?: string;
}) {
  const profile = useGraphicsProfile();
  if (!profile.ready || profile.tier === "fallback") {
    return (
      <div
        className={`flex items-center justify-center rounded-2xl border border-white/20 bg-black/25 ${className}`}
      >
        <div className="h-16 w-16 rounded-full border-2 border-[#a9b77f]/65 bg-[#485735]/40 shadow-inner" />
      </div>
    );
  }

  return (
    <WebGLErrorBoundary fallback={null}>
      <div aria-hidden="true" className={className}>
        <Canvas
          dpr={Math.min(profile.dpr, 1.5)}
          camera={{ position: [0, 0.2, 4.1], fov: 38 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
        >
          <ambientLight intensity={0.85} />
          <directionalLight position={[-4, 5, 4]} intensity={1.9} color="#fff7e2" />
          <directionalLight position={[4, -2, 3]} intensity={0.8} color="#99ad6a" />
          <Environment resolution={128}>
            <Lightformer intensity={1.5} position={[0, 5, 3]} scale={[8, 4, 1]} color="#ffffff" />
            <Lightformer intensity={0.8} position={[-4, 1, 2]} scale={[5, 4, 1]} color="#a9b77f" />
          </Environment>
          <LedgerVaultSculpture activeMode={activeMode} reducedMotion={profile.reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
