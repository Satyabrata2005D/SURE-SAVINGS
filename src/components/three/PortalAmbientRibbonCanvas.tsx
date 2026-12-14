"use client";

import React, { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import {
  createSatinRibbonShaderMaterial,
  createVolumetricSunbeamMaterial,
} from "./shaders/organicShaders";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function buildRibbonMeshGeometry(
  yOffset: number,
  phase: number,
  amp: number,
  twist: number,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(18, 2.5, 96, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const wave =
      Math.sin(x * 0.42 + phase) * amp + Math.cos(x * 0.24 - phase * 0.7) * (amp * 0.55);
    const fold = Math.sin(x * 0.35 + y * 0.5) * twist;
    pos.setXYZ(i, x, y + yOffset + wave, Math.sin(x * 0.3 + phase) * 0.85 + y * fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function SatinRibbonsCluster({
  variant,
  reducedMotion,
}: {
  variant: "customer" | "auth" | "admin";
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);

  const greenMat = useMemo(
    () =>
      createSatinRibbonShaderMaterial(
        variant === "admin" ? "#26301b" : "#97ab6e",
        variant === "admin" ? "#6d7f48" : "#dce5c3",
        "#ffffff",
      ),
    [variant],
  );
  const sandMat = useMemo(
    () =>
      createSatinRibbonShaderMaterial(
        variant === "admin" ? "#7e6b52" : "#dfd3bf",
        variant === "admin" ? "#cbb89c" : "#f7f3ec",
        "#ffffff",
      ),
    [variant],
  );
  const slateMat = useMemo(
    () =>
      createSatinRibbonShaderMaterial(
        variant === "admin" ? "#43536b" : "#bdc9db",
        variant === "admin" ? "#8498b5" : "#eef3f9",
        "#ffffff",
      ),
    [variant],
  );
  const beamMat = useMemo(() => createVolumetricSunbeamMaterial(), []);

  const geoGreen = useMemo(() => buildRibbonMeshGeometry(-1.75, 0.4, 0.56, 0.3), []);
  const geoSand = useMemo(() => buildRibbonMeshGeometry(-0.4, 1.9, 0.48, 0.24), []);
  const geoSlate = useMemo(() => buildRibbonMeshGeometry(0.95, 3.1, 0.58, 0.28), []);
  const arcRef = useRef<THREE.Mesh>(null);
  const ringMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: variant === "admin" ? "#8fa164" : "#dce6c9",
        roughness: 0.14,
        metalness: 0.08,
        transmission: 0.65,
        thickness: 0.7,
        ior: 1.46,
        clearcoat: 1,
        transparent: true,
        opacity: 0.55,
      }),
    [variant],
  );

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    greenMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    sandMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    slateMat.uniforms.uPointer.value.set(pointer.x, pointer.y);

    if (!reducedMotion) {
      greenMat.uniforms.uTime.value = t;
      sandMat.uniforms.uTime.value = t * 0.85;
      slateMat.uniforms.uTime.value = t * 0.7;
      beamMat.uniforms.uTime.value = t;

      if (arcRef.current) {
        arcRef.current.rotation.z = t * 0.06;
        arcRef.current.rotation.y = Math.sin(t * 0.12) * 0.18;
      }

      if (groupRef.current) {
        const targetRotY = pointer.x * 0.06 + Math.sin(t * 0.14) * 0.04;
        const targetRotX = -pointer.y * 0.04 + (variant === "admin" ? 0.08 : 0);
        groupRef.current.rotation.y = THREE.MathUtils.lerp(
          groupRef.current.rotation.y,
          targetRotY,
          0.035,
        );
        groupRef.current.rotation.x = THREE.MathUtils.lerp(
          groupRef.current.rotation.x,
          targetRotX,
          0.035,
        );
        groupRef.current.position.y = Math.sin(t * 0.28) * 0.09;
      }
    }
  });

  return (
    <group ref={groupRef} position={[0, -0.25, -1.8]}>
      {/* Slate-blue upper ridge ribbon */}
      <mesh geometry={geoSlate} material={slateMat} position={[0, 0.65, -2.1]} rotation={[0.18, 0.05, -0.05]} />
      {/* Warm sand midground wave */}
      <mesh geometry={geoSand} material={sandMat} position={[0, -0.05, -1.1]} rotation={[0.24, -0.04, 0.04]} />
      {/* Foreground moss-olive foreground wave */}
      <mesh geometry={geoGreen} material={greenMat} position={[0, -0.65, -0.15]} rotation={[0.26, 0.02, -0.02]} />

      {/* Translucent Architectural Botanical Ring anchoring 3D depth */}
      <mesh ref={arcRef} material={ringMat} position={[2.8, 1.25, -2.6]} rotation={[0.45, -0.3, 0.15]}>
        <torusGeometry args={[2.35, 0.08, 18, 96]} />
      </mesh>

      {/* Subtle sunlit volumetric forest canopy shafts & particles */}
      {variant !== "admin" && (
        <>
          <mesh material={beamMat} position={[-2.6, 2.2, -1.4]} rotation={[0, 0, -0.42]}>
            <planeGeometry args={[3.4, 9.0]} />
          </mesh>
          <mesh material={beamMat} position={[2.8, 2.6, -2.0]} rotation={[0, 0, -0.35]}>
            <planeGeometry args={[2.8, 9.0]} />
          </mesh>
          <Sparkles count={24} scale={[14, 7, 5]} size={1.8} speed={0.14} opacity={0.35} color="#a9b77f" />
        </>
      )}
    </group>
  );
}

export function PortalAmbientRibbonFallback({
  variant = "customer",
}: {
  variant?: "customer" | "auth" | "admin";
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        background:
          variant === "admin"
            ? "radial-gradient(circle at 18% 12%, #292f21 0%, #1b1d19 52%, #141512 100%)"
            : "radial-gradient(circle at 16% 12%, #edf8ef 0%, #f5f6f2 46%, #e7ebe5 100%)",
      }}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="h-full w-full opacity-55"
      >
        <defs>
          <linearGradient id="ssOrbSlate" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#657c9c" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#a7b7ce" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="ssOrbSand" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#b29978" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#e5d5bc" stopOpacity="0.28" />
          </linearGradient>
          <linearGradient id="ssOrbMoss" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#3c4c27" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#8ba05c" stopOpacity="0.38" />
          </linearGradient>
        </defs>
        <path d="M0 560 C 420 470, 960 660, 1440 520 L 1440 900 L 0 900 Z" fill="url(#ssOrbSlate)" />
        <path d="M0 640 C 360 720, 980 540, 1440 670 L 1440 900 L 0 900 Z" fill="url(#ssOrbSand)" />
        <path d="M0 735 C 460 660, 1020 820, 1440 720 L 1440 900 L 0 900 Z" fill="url(#ssOrbMoss)" />
      </svg>
    </div>
  );
}

export function PortalAmbientRibbonCanvas({
  variant = "customer",
}: {
  variant?: "customer" | "auth" | "admin";
}) {
  const profile = useGraphicsProfile();

  if (!profile.ready || profile.tier === "fallback") {
    return <PortalAmbientRibbonFallback variant={variant} />;
  }

  return (
    <WebGLErrorBoundary fallback={<PortalAmbientRibbonFallback variant={variant} />}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background:
            variant === "admin"
              ? "radial-gradient(circle at 20% 10%, #262b21 0%, #171815 68%, #10110e 100%)"
              : "radial-gradient(circle at 18% 12%, #f4fdf6 0%, #f8faf8 52%, #eff2ef 100%)",
        }}
      >
        <Canvas
          dpr={Math.min(profile.dpr, 1.5)}
          camera={{ position: [0, 0.4, 6.2], fov: 44 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
          }}
        >
          <ambientLight intensity={0.78} color="#fcfdfd" />
          <directionalLight position={[-4, 6, 4]} intensity={1.2} color="#fff9eb" />
          <Environment resolution={128}>
            <Lightformer intensity={1.2} position={[0, 6, 3]} scale={[12, 4, 1]} color="#fcfdfd" />
            <Lightformer intensity={0.75} position={[-5, 2, 2]} scale={[6, 4, 1]} color="#a9b77f" />
          </Environment>
          <SatinRibbonsCluster variant={variant} reducedMotion={profile.reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
