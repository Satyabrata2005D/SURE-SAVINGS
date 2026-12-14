"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function LiquidBotanicalCapsule({
  variant,
  reducedMotion,
}: {
  variant: "moss" | "stone";
  reducedMotion: boolean;
}) {
  const plateMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: variant === "moss" ? "#dce8c7" : "#ece2cf",
        roughness: 0.24,
        metalness: 0.08,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
      }),
    [variant],
  );
  const orbRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const waveGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(5.6, 2.6, 44, 20);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setXYZ(i, x, y, Math.sin(x * 1.15) * 0.22 + Math.cos(y * 1.3) * 0.1);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load("/textures/studio/moss-capsule.jpg", (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      plateMat.map = tex;
      plateMat.needsUpdate = true;
    });
    return () => {
      active = false;
      plateMat.map?.dispose();
    };
  }, [plateMat]);

  useEffect(() => {
    return () => {
      waveGeo.dispose();
      plateMat.dispose();
    };
  }, [waveGeo, plateMat]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    if (!reducedMotion) {
      if (orbRef.current) {
        orbRef.current.position.y = Math.sin(t * 1.3) * 0.08;
        orbRef.current.position.x = 0.52 + pointer.x * 0.12;
      }
      if (ringRef.current) {
        ringRef.current.rotation.z = t * 0.45;
        ringRef.current.rotation.y = Math.sin(t * 0.4) * 0.2;
      }
    }
  });

  return (
    <group>
      <mesh geometry={waveGeo} material={plateMat} position={[0, -0.04, -0.48]} rotation={[0.14, 0, 0]} />
      <mesh ref={orbRef} position={[0.52, 0.02, 0.34]}>
        <sphereGeometry args={[0.28, 32, 32]} />
        <meshPhysicalMaterial
          color={variant === "moss" ? "#cde09a" : "#ece0c9"}
          roughness={0.08}
          metalness={0.12}
          clearcoat={1}
          transmission={0.68}
          thickness={0.7}
          ior={1.5}
          transparent
          opacity={0.94}
        />
      </mesh>
      <mesh ref={ringRef} position={[0, 0, 0.08]} rotation={[0.52, 0.24, 0]}>
        <torusGeometry args={[0.88, 0.028, 16, 72]} />
        <meshPhysicalMaterial color="#ededd2" roughness={0.18} metalness={0.68} clearcoat={1} />
      </mesh>
    </group>
  );
}

export function NatureCapsule3D({
  label,
  variant = "moss",
  className = "",
}: {
  label?: string;
  variant?: "moss" | "stone";
  className?: string;
}) {
  const profile = useGraphicsProfile();

  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden rounded-full border border-white/45 shadow-[0_14px_32px_-8px_rgba(29,37,20,0.35)] ${className}`}
      style={{
        backgroundImage:
          variant === "moss"
            ? "linear-gradient(125deg, rgba(31,43,21,0.45), rgba(72,87,53,0.35)), url('/textures/studio/moss-capsule.jpg')"
            : "linear-gradient(125deg, rgba(110,95,75,0.48), rgba(164,145,120,0.38)), url('/textures/studio/moss-capsule.jpg')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {profile.ready && profile.tier === "high" && (
        <WebGLErrorBoundary fallback={null}>
          <span aria-hidden="true" className="pointer-events-none absolute inset-0">
            <Canvas
              dpr={1}
              camera={{ position: [0, 0.04, 2.15], fov: 38 }}
              gl={{ alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
            >
              <ambientLight intensity={0.9} />
              <directionalLight position={[-2, 4, 3]} intensity={1.7} color="#fff7e2" />
              <Environment resolution={64}>
                <Lightformer intensity={1.2} position={[0, 3, 2]} scale={[6, 2, 1]} color="#ffffff" />
              </Environment>
              <LiquidBotanicalCapsule variant={variant} reducedMotion={profile.reducedMotion} />
            </Canvas>
          </span>
        </WebGLErrorBoundary>
      )}
      {label && (
        <span className="relative z-10 px-5 text-sm font-medium tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
          {label}
        </span>
      )}
    </span>
  );
}
