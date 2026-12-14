"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import { createFeatheredHorizonPlateMaterial } from "./shaders/organicShaders";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

function KineticGlassSculpture({
  scrollProgress,
  reducedMotion,
}: {
  scrollProgress: number;
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const nodesRef = useRef<THREE.InstancedMesh>(null);

  const curveMain = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-7.2, -2.0, -1.2),
        new THREE.Vector3(-3.3, -0.5, -0.7),
        new THREE.Vector3(0.0, 0.05, -0.8),
        new THREE.Vector3(3.4, 0.55, -0.6),
        new THREE.Vector3(7.2, 2.0, -1.0),
      ]),
    [],
  );

  const curveAccent = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-6.8, -1.2, -1.9),
        new THREE.Vector3(-2.6, 0.35, -1.2),
        new THREE.Vector3(0.4, -0.35, -1.4),
        new THREE.Vector3(3.8, 0.1, -1.1),
        new THREE.Vector3(6.9, 1.3, -1.5),
      ]),
    [],
  );

  const curveChampagne = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-7.0, 0.9, -1.6),
        new THREE.Vector3(-3.0, -0.8, -1.0),
        new THREE.Vector3(0.2, 0.5, -1.2),
        new THREE.Vector3(3.5, -0.4, -0.9),
        new THREE.Vector3(7.1, 0.4, -1.4),
      ]),
    [],
  );

  const ribbonGeoMain = useMemo(() => new THREE.TubeGeometry(curveMain, 128, 0.22, 24, false), [curveMain]);
  const ribbonGeoAccent = useMemo(() => new THREE.TubeGeometry(curveAccent, 110, 0.11, 20, false), [curveAccent]);
  const ribbonGeoChampagne = useMemo(() => new THREE.TubeGeometry(curveChampagne, 110, 0.055, 16, false), [curveChampagne]);

  const emeraldSatinMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#5f7634",
        emissive: "#222e14",
        emissiveIntensity: 0.22,
        roughness: 0.24,
        metalness: 0.16,
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
        sheen: 0.74,
        sheenRoughness: 0.26,
        sheenColor: new THREE.Color("#ededd2"),
      }),
    [],
  );

  const frostedGlassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#e6efe0",
        emissive: "#485735",
        emissiveIntensity: 0.14,
        roughness: 0.06,
        metalness: 0.05,
        transmission: 0.82,
        thickness: 0.95,
        ior: 1.52,
        iridescence: 0.42,
        clearcoat: 1,
        transparent: true,
        opacity: 0.86,
      }),
    [],
  );

  const goldBeadMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#c8d892",
        emissive: "#586d31",
        emissiveIntensity: 0.36,
        roughness: 0.14,
        metalness: 0.6,
        clearcoat: 1,
      }),
    [],
  );

  const backdropBokehMat = useMemo(
    () => createFeatheredHorizonPlateMaterial("#f2f4f1", 0.35, 0.18),
    [],
  );

  const nodeCount = 24;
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
      backdropBokehMat.uniforms.uMap.value = tex;
      backdropBokehMat.uniforms.uHasMap.value = 1;
    });
    return () => {
      active = false;
      const oldTex = backdropBokehMat.uniforms.uMap.value as THREE.Texture | null;
      oldTex?.dispose();
    };
  }, [backdropBokehMat]);

  useEffect(() => {
    return () => {
      ribbonGeoMain.dispose();
      ribbonGeoAccent.dispose();
      ribbonGeoChampagne.dispose();
      emeraldSatinMat.dispose();
      frostedGlassMat.dispose();
      goldBeadMat.dispose();
      backdropBokehMat.dispose();
    };
  }, [ribbonGeoMain, ribbonGeoAccent, ribbonGeoChampagne, emeraldSatinMat, frostedGlassMat, goldBeadMat, backdropBokehMat]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    backdropBokehMat.uniforms.uTime.value = t * 0.5;
    backdropBokehMat.uniforms.uPointer.value.set(pointer.x, pointer.y);

    if (groupRef.current && !reducedMotion) {
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        pointer.x * 0.08,
        0.04,
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        -pointer.y * 0.045,
        0.04,
      );
    }

    if (ringARef.current && !reducedMotion) {
      ringARef.current.rotation.z = t * 0.16;
      ringARef.current.rotation.y = Math.sin(t * 0.32) * 0.25;
    }
    if (ringBRef.current && !reducedMotion) {
      ringBRef.current.rotation.z = -t * 0.19;
      ringBRef.current.rotation.x = Math.PI / 2.6 + Math.cos(t * 0.25) * 0.18;
    }

    if (nodesRef.current) {
      const flowShift = reducedMotion ? 0.5 : (t * 0.045 + scrollProgress * 0.35) % 1;
      for (let i = 0; i < nodeCount; i++) {
        const u = ((i / nodeCount) + flowShift) % 1;
        const pt = curveMain.getPointAt(u);
        dummy.position.set(pt.x, pt.y, pt.z);
        const pulse = 0.068 + Math.sin(u * Math.PI) * 0.048;
        dummy.scale.set(pulse, pulse, pulse);
        dummy.updateMatrix();
        nodesRef.current.setMatrixAt(i, dummy.matrix);
      }
      nodesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Diffused Photorealistic Botanical Macro Depth */}
      <mesh material={backdropBokehMat} position={[0, -0.35, -4.8]}>
        <planeGeometry args={[20, 11]} />
      </mesh>
      <mesh position={[0, 0, -4.1]}>
        <planeGeometry args={[22, 13]} />
        <meshBasicMaterial color="#f4f6f3" transparent opacity={0.76} depthWrite={false} />
      </mesh>

      {/* Triple Flowing Botanical Satin, Frosted Crystal & Champagne Silk Ribbons */}
      <mesh geometry={ribbonGeoMain} material={emeraldSatinMat} />
      <mesh geometry={ribbonGeoAccent} material={frostedGlassMat} />
      <mesh geometry={ribbonGeoChampagne} material={goldBeadMat} />

      {/* Hovering Refractive Crystal Octahedra in Spatial Depth */}
      <Float speed={1.3} rotationIntensity={0.3} floatIntensity={0.42}>
        <mesh position={[-3.3, 1.35, -1.4]} material={frostedGlassMat}>
          <octahedronGeometry args={[0.32, 0]} />
        </mesh>
      </Float>
      <Float speed={1.15} rotationIntensity={0.25} floatIntensity={0.36}>
        <mesh position={[3.45, -1.05, -1.25]} material={frostedGlassMat}>
          <octahedronGeometry args={[0.28, 0]} />
        </mesh>
      </Float>
      <Float speed={1.45} rotationIntensity={0.35} floatIntensity={0.38}>
        <mesh position={[2.8, 1.45, -1.8]} material={emeraldSatinMat}>
          <sphereGeometry args={[0.19, 32, 32]} />
        </mesh>
      </Float>

      {/* Orbiting Architectural Glass Halo Rings framing center card depth cleanly */}
      <Float speed={1.2} rotationIntensity={0.18} floatIntensity={0.3}>
        <mesh ref={ringARef} material={frostedGlassMat} position={[0, 0, -2.0]} rotation={[0.4, 0.2, 0]}>
          <torusGeometry args={[2.55, 0.055, 22, 110]} />
        </mesh>
      </Float>
      <Float speed={1.0} rotationIntensity={0.22} floatIntensity={0.3}>
        <mesh ref={ringBRef} material={frostedGlassMat} position={[0, 0, -2.2]} rotation={[1.1, -0.3, 0]}>
          <torusGeometry args={[3.15, 0.042, 20, 120]} />
        </mesh>
      </Float>

      {/* Luminous Data Telemetry Orbs gliding continuously along spline */}
      <instancedMesh ref={nodesRef} args={[undefined, undefined, nodeCount]} material={goldBeadMat}>
        <sphereGeometry args={[1, 16, 16]} />
      </instancedMesh>

      <Sparkles count={28} scale={[12, 5, 4]} size={2.0} speed={0.18} opacity={0.38} color="#8fa556" />
    </group>
  );
}

export function DriftwoodSignalFallback() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 420"
      preserveAspectRatio="none"
      className="pointer-events-none h-full w-full opacity-55"
    >
      <defs>
        <linearGradient id="ssSignalWave" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8fa278" stopOpacity="0.2" />
          <stop offset="50%" stopColor="#485735" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#8fa278" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <path d="M0 320 C 380 280, 960 150, 1440 90 L 1440 165 C 960 230, 380 350, 0 385 Z" fill="url(#ssSignalWave)" />
    </svg>
  );
}

export function DriftwoodSignalCanvas({ scrollProgress = 0 }: { scrollProgress?: number }) {
  const profile = useGraphicsProfile();
  if (!profile.ready || profile.tier === "fallback") {
    return <DriftwoodSignalFallback />;
  }

  return (
    <WebGLErrorBoundary fallback={<DriftwoodSignalFallback />}>
      <div aria-hidden="true" className="pointer-events-none h-full w-full overflow-hidden">
        <Canvas
          dpr={profile.dpr}
          camera={{ position: [0, 0.08, 7.3], fov: 39 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.07,
          }}
        >
          <ambientLight intensity={0.85} />
          <directionalLight position={[-5, 6, 5]} intensity={1.9} color="#fff7e2" />
          <directionalLight position={[5, -2, 3]} intensity={0.75} color="#9bb262" />
          <Environment resolution={128}>
            <Lightformer intensity={1.3} position={[0, 5, 4]} scale={[10, 4, 1]} color="#ffffff" />
            <Lightformer intensity={0.75} position={[-5, 1, 2]} scale={[5, 4, 1]} color="#dce8c4" />
          </Environment>
          <KineticGlassSculpture scrollProgress={scrollProgress} reducedMotion={profile.reducedMotion} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
