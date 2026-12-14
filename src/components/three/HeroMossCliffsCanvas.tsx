"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles } from "@react-three/drei";
import { getProject } from "@theatre/core";
import * as THREE from "three";
import { useGraphicsProfile } from "@/lib/graphicsCapabilities";
import {
  createFeatheredHorizonPlateMaterial,
  createSatinRibbonShaderMaterial,
  createVolumetricSunbeamMaterial,
} from "./shaders/organicShaders";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";

const HERO_THEATRE_STATE = {
  sheetsById: {
    HeroCamera: {
      staticOverrides: {
        byObject: {
          CameraRig: {
            driftX: 0,
            driftY: 0.08,
            zoomZ: 7.55,
          },
        },
      },
    },
  },
  definitionVersion: "0.4.0",
  revisionHistory: [],
};

function TheatreCameraRig({
  scrollProgress,
  reducedMotion,
}: {
  scrollProgress: number;
  reducedMotion: boolean;
}) {
  const { camera, pointer } = useThree();

  const sheetObj = useMemo(() => {
    try {
      const proj = getProject("SureSavingsHero", { state: HERO_THEATRE_STATE });
      return proj.sheet("HeroCamera").object("CameraRig", {
        driftX: 0,
        driftY: 0.08,
        zoomZ: 7.55,
      });
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void sheetObj;
  }, [sheetObj]);

  useFrame(({ clock }) => {
    if (reducedMotion) {
      camera.position.set(0, 0.08, 7.55);
      camera.lookAt(0, -0.34, -0.85);
      return;
    }
    const t = clock.getElapsedTime();
    const theatreVal = sheetObj?.value ?? { driftX: 0, driftY: 0.08, zoomZ: 7.55 };
    const targetX = theatreVal.driftX + pointer.x * 0.42 + Math.sin(t * 0.22) * 0.1;
    const targetY = theatreVal.driftY + pointer.y * 0.2 - scrollProgress * 0.5;
    const targetZ = theatreVal.zoomZ + scrollProgress * 0.65;

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, 0.048);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.048);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetZ, 0.048);
    camera.lookAt(pointer.x * 0.15, -0.32 - scrollProgress * 0.18, -0.9);
  });

  return null;
}

function buildCurvedStageGeo(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(17.6, 10.0, 72, 36);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const depthBend = x * x * 0.018 - Math.max(0, y) * 0.08;
    pos.setZ(i, depthBend);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildSilkHorizonWave(yBase: number, phase: number, amp: number, twist: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(26, 3.6, 112, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const wave = Math.sin(x * 0.34 + phase) * amp + Math.cos(x * 0.18 - phase * 0.6) * (amp * 0.55);
    const fold = Math.sin(x * 0.26 + y * 0.45) * twist;
    pos.setXYZ(i, x, y + yBase + wave, Math.sin(x * 0.2 + phase) * 0.9 + fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function ArchitecturalSanctuaryScene({
  scrollProgress,
  tier,
  reducedMotion,
}: {
  scrollProgress: number;
  tier: "high" | "mobile" | "fallback";
  reducedMotion: boolean;
}) {
  const sanctuaryStageMat = useMemo(
    () => createFeatheredHorizonPlateMaterial("#fcfdfd", 0.66, 0.0),
    [],
  );
  const slateWaveMat = useMemo(
    () => createSatinRibbonShaderMaterial("#6d84a6", "#d3e0ee", "#ffffff"),
    [],
  );
  const mossWaveMat = useMemo(
    () => createSatinRibbonShaderMaterial("#394b24", "#a5ba71", "#ededd2"),
    [],
  );
  const beamMat = useMemo(() => createVolumetricSunbeamMaterial(), []);

  const stageGeo = useMemo(() => buildCurvedStageGeo(), []);
  const geoSlate = useMemo(() => buildSilkHorizonWave(-1.45, 3.1, 0.42, 0.24), []);
  const geoMoss = useMemo(() => buildSilkHorizonWave(-2.35, 0.5, 0.48, 0.3), []);

  const ribbonCurveL = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-5.05, -2.35, -1.55),
        new THREE.Vector3(-3.88, -0.45, -0.8),
        new THREE.Vector3(-3.68, 1.15, -1.45),
        new THREE.Vector3(-4.45, 2.45, -2.1),
      ]),
    [],
  );
  const ribbonCurveR = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(5.05, -2.35, -1.55),
        new THREE.Vector3(3.88, -0.4, -0.8),
        new THREE.Vector3(3.68, 1.18, -1.42),
        new THREE.Vector3(4.45, 2.48, -2.05),
      ]),
    [],
  );
  const ribbonGeoL = useMemo(() => new THREE.TubeGeometry(ribbonCurveL, 76, 0.13, 24, false), [ribbonCurveL]);
  const ribbonGeoR = useMemo(() => new THREE.TubeGeometry(ribbonCurveR, 76, 0.13, 24, false), [ribbonCurveR]);

  const crystalGlassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#e6f0d8",
        emissive: "#485735",
        emissiveIntensity: 0.12,
        roughness: 0.04,
        metalness: 0.04,
        transmission: 0.9,
        thickness: 1.15,
        ior: 1.54,
        iridescence: 0.5,
        iridescenceIOR: 1.32,
        clearcoat: 1,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  );

  const champagneBrassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d2be96",
        emissive: "#4d5d2d",
        emissiveIntensity: 0.2,
        roughness: 0.15,
        metalness: 0.8,
        clearcoat: 1,
      }),
    [],
  );

  const emeraldOrbMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#a7c16d",
        emissive: "#3c5220",
        emissiveIntensity: 0.26,
        roughness: 0.08,
        metalness: 0.14,
        clearcoat: 1,
        sheen: 0.72,
        sheenColor: new THREE.Color("#ededd2"),
      }),
    [],
  );

  const slateOrbMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#9db4d2",
        emissive: "#2f435d",
        emissiveIntensity: 0.22,
        roughness: 0.08,
        metalness: 0.16,
        clearcoat: 1,
        sheen: 0.65,
        sheenColor: new THREE.Color("#ffffff"),
      }),
    [],
  );

  const gyroLRef = useRef<THREE.Mesh>(null);
  const gyroLInnerRef = useRef<THREE.Mesh>(null);
  const gyroRRef = useRef<THREE.Mesh>(null);
  const gyroRInnerRef = useRef<THREE.Mesh>(null);
  const leftFlankGroupRef = useRef<THREE.Group>(null);
  const rightFlankGroupRef = useRef<THREE.Group>(null);
  const crystalsRef = useRef<THREE.Group>(null);
  const pearlsRef = useRef<THREE.InstancedMesh>(null);
  const pearlCount = 14;
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load("/textures/studio/hero-sanctuary.jpg", (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      sanctuaryStageMat.uniforms.uMap.value = tex;
      sanctuaryStageMat.uniforms.uHasMap.value = 1;
    });
    return () => {
      active = false;
      const oldTex = sanctuaryStageMat.uniforms.uMap.value as THREE.Texture | null;
      oldTex?.dispose();
    };
  }, [sanctuaryStageMat]);

  useEffect(() => {
    return () => {
      stageGeo.dispose();
      geoSlate.dispose();
      geoMoss.dispose();
      ribbonGeoL.dispose();
      ribbonGeoR.dispose();
      sanctuaryStageMat.dispose();
      slateWaveMat.dispose();
      mossWaveMat.dispose();
      beamMat.dispose();
      crystalGlassMat.dispose();
      champagneBrassMat.dispose();
      emeraldOrbMat.dispose();
      slateOrbMat.dispose();
    };
  }, [
    stageGeo,
    geoSlate,
    geoMoss,
    ribbonGeoL,
    ribbonGeoR,
    sanctuaryStageMat,
    slateWaveMat,
    mossWaveMat,
    beamMat,
    crystalGlassMat,
    champagneBrassMat,
    emeraldOrbMat,
    slateOrbMat,
  ]);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    sanctuaryStageMat.uniforms.uTime.value = t;
    sanctuaryStageMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    slateWaveMat.uniforms.uTime.value = t * 0.55;
    mossWaveMat.uniforms.uTime.value = t * 0.65;
    slateWaveMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    mossWaveMat.uniforms.uPointer.value.set(pointer.x, pointer.y);
    beamMat.uniforms.uTime.value = t;

    if (!reducedMotion) {
      if (leftFlankGroupRef.current) {
        leftFlankGroupRef.current.position.x = THREE.MathUtils.lerp(
          leftFlankGroupRef.current.position.x,
          -scrollProgress * 0.85,
          0.06,
        );
      }
      if (rightFlankGroupRef.current) {
        rightFlankGroupRef.current.position.x = THREE.MathUtils.lerp(
          rightFlankGroupRef.current.position.x,
          scrollProgress * 0.85,
          0.06,
        );
      }
      if (gyroLRef.current) {
        gyroLRef.current.rotation.z = t * 0.22;
        gyroLRef.current.rotation.y = Math.sin(t * 0.28) * 0.25 + pointer.x * 0.25;
      }
      if (gyroLInnerRef.current) {
        gyroLInnerRef.current.rotation.x = t * 0.28;
      }
      if (gyroRRef.current) {
        gyroRRef.current.rotation.z = -t * 0.19;
        gyroRRef.current.rotation.x = Math.cos(t * 0.24) * 0.22 - pointer.y * 0.22;
      }
      if (gyroRInnerRef.current) {
        gyroRInnerRef.current.rotation.y = -t * 0.26;
      }
      if (crystalsRef.current) {
        crystalsRef.current.children.forEach((child, idx) => {
          child.rotation.y = t * (0.18 + idx * 0.04);
          child.rotation.x = Math.sin(t * 0.4 + idx) * 0.25;
        });
      }
      if (pearlsRef.current) {
        const flow = (t * 0.06 + scrollProgress * 0.25) % 1;
        for (let i = 0; i < pearlCount; i++) {
          const isLeft = i % 2 === 0;
          const u = ((i / pearlCount) + flow) % 1;
          const pt = (isLeft ? ribbonCurveL : ribbonCurveR).getPointAt(u);
          dummy.position.set(
            pt.x + (isLeft ? -scrollProgress * 0.85 : scrollProgress * 0.85),
            pt.y,
            pt.z,
          );
          const s = 0.055 + Math.sin(u * Math.PI) * 0.035;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          pearlsRef.current.setMatrixAt(i, dummy.matrix);
        }
        pearlsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* Photorealistic 3D Parallax Sanctuary Horizon Plate (travertine shelves + sunlit moss in morning mist) */}
      <mesh geometry={stageGeo} material={sanctuaryStageMat} position={[0.05, -0.16, -4.45]} />

      {/* Atmospheric silk horizon glaze cleanly tying lower foreground waves into the stage */}
      <group position={[0, -0.9, -3.1]}>
        <mesh geometry={geoSlate} material={slateWaveMat} position={[0, 0.28, -1.1]} rotation={[0.16, 0.02, -0.02]} />
        <mesh geometry={geoMoss} material={mossWaveMat} position={[0, -0.32, -0.2]} rotation={[0.24, -0.01, 0.01]} />
      </group>

      {/* Symmetrical Scroll-Reactive Optical Crystal Flank Ribbons & Gyroscopes */}
      <group ref={leftFlankGroupRef}>
        <mesh geometry={ribbonGeoL} material={crystalGlassMat} />
        <Float speed={1.4} rotationIntensity={0.2} floatIntensity={0.42}>
          <group position={[-3.72, 0.42, -0.92]}>
            <mesh material={emeraldOrbMat}>
              <sphereGeometry args={[0.36, 48, 48]} />
            </mesh>
            <mesh ref={gyroLRef} material={champagneBrassMat} rotation={[0.85, 0.4, 0]}>
              <torusGeometry args={[0.74, 0.022, 24, 96]} />
              <mesh position={[0.74, 0, 0]} material={emeraldOrbMat}>
                <sphereGeometry args={[0.07, 16, 16]} />
              </mesh>
            </mesh>
            <mesh ref={gyroLInnerRef} material={crystalGlassMat} rotation={[0.3, 1.1, 0.2]}>
              <torusGeometry args={[0.56, 0.016, 18, 72]} />
            </mesh>
          </group>
        </Float>
      </group>

      <group ref={rightFlankGroupRef}>
        <mesh geometry={ribbonGeoR} material={crystalGlassMat} />
        <Float speed={1.3} rotationIntensity={0.2} floatIntensity={0.44}>
          <group position={[3.72, 0.5, -0.88]}>
            <mesh material={slateOrbMat}>
              <sphereGeometry args={[0.35, 48, 48]} />
            </mesh>
            <mesh ref={gyroRRef} material={champagneBrassMat} rotation={[1.05, -0.45, 0.2]}>
              <torusGeometry args={[0.72, 0.022, 24, 96]} />
              <mesh position={[-0.72, 0, 0]} material={slateOrbMat}>
                <sphereGeometry args={[0.068, 16, 16]} />
              </mesh>
            </mesh>
            <mesh ref={gyroRInnerRef} material={crystalGlassMat} rotation={[0.45, -0.8, 0.1]}>
              <torusGeometry args={[0.54, 0.016, 18, 72]} />
            </mesh>
          </group>
        </Float>
      </group>

      {/* Racing Telemetry Pearls Gliding Upward Along Glass Curves */}
      <instancedMesh ref={pearlsRef} args={[undefined, undefined, pearlCount]} material={champagneBrassMat}>
        <sphereGeometry args={[1, 16, 16]} />
      </instancedMesh>

      {/* Suspended Refractive Crystal Facets Hovering in Outer Peripheral Depth */}
      <group ref={crystalsRef}>
        <Float speed={1.2} floatIntensity={0.35}>
          <mesh position={[-4.55, 1.75, -2.0]} material={crystalGlassMat}>
            <octahedronGeometry args={[0.25, 0]} />
          </mesh>
        </Float>
        <Float speed={1.35} floatIntensity={0.38}>
          <mesh position={[4.55, 1.8, -2.0]} material={crystalGlassMat}>
            <octahedronGeometry args={[0.24, 0]} />
          </mesh>
        </Float>
        <Float speed={1.15} floatIntensity={0.3}>
          <mesh position={[-4.45, -1.55, -1.55]} material={crystalGlassMat}>
            <octahedronGeometry args={[0.2, 0]} />
          </mesh>
        </Float>
        <Float speed={1.25} floatIntensity={0.32}>
          <mesh position={[4.48, -1.5, -1.6]} material={crystalGlassMat}>
            <octahedronGeometry args={[0.22, 0]} />
          </mesh>
        </Float>
      </group>

      {/* Volumetric Sunbeams & Dual-Depth Luminous Spores framing left/right flanks */}
      {tier === "high" && (
        <>
          <mesh material={beamMat} position={[-3.0, 2.5, -2.2]} rotation={[0, 0, -0.36]}>
            <planeGeometry args={[4.2, 11]} />
          </mesh>
          <mesh material={beamMat} position={[2.8, 2.7, -2.5]} rotation={[0, 0, -0.29]}>
            <planeGeometry args={[3.4, 10]} />
          </mesh>
          <Sparkles count={38} scale={[14, 7, 5]} size={2.2} speed={0.18} opacity={0.42} color="#98b05c" />
          <Sparkles count={20} scale={[11, 5, 3]} size={3.0} speed={0.14} opacity={0.3} color="#e5deb8" />
        </>
      )}
    </group>
  );
}

export function HeroMossCliffsFallback() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background: "linear-gradient(180deg, #fcfdfd 0%, #f5f7f3 66%, #e7ece4 100%)",
      }}
    >
      <svg viewBox="0 0 1440 520" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[55%] w-full opacity-75">
        <defs>
          <linearGradient id="ssHeroWaveS" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8fa2be" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#d0dce9" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="ssHeroWaveM" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#485735" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#a9b77f" stopOpacity="0.38" />
          </linearGradient>
        </defs>
        <path d="M0 320 C 420 220, 980 390, 1440 270 L 1440 520 L 0 520 Z" fill="url(#ssHeroWaveS)" />
        <path d="M0 385 C 460 440, 1020 300, 1440 390 L 1440 520 L 0 520 Z" fill="url(#ssHeroWaveM)" />
      </svg>
    </div>
  );
}

export function HeroMossCliffsCanvas({ scrollProgress = 0 }: { scrollProgress?: number }) {
  const profile = useGraphicsProfile();

  if (!profile.ready || profile.tier === "fallback") {
    return <HeroMossCliffsFallback />;
  }

  return (
    <WebGLErrorBoundary fallback={<HeroMossCliffsFallback />}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <Canvas
          dpr={profile.dpr}
          camera={{ position: [0, 0.08, 7.55], fov: 42, near: 0.1, far: 60 }}
          gl={{
            alpha: true,
            antialias: profile.tier === "high",
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
        >
          <ambientLight intensity={0.85} color="#fcfdfd" />
          <hemisphereLight args={["#ffffff", "#75864d", 0.8]} />
          <directionalLight position={[-6, 9, 5]} intensity={2.05} color="#fff7e4" />
          <directionalLight position={[6, 3, 2]} intensity={0.9} color="#b7ca7c" />
          <Environment resolution={128}>
            <Lightformer intensity={1.55} position={[0, 6, 4]} scale={[12, 4, 1]} color="#ffffff" />
            <Lightformer intensity={0.9} position={[-6, 2, 1]} scale={[6, 4, 1]} color="#dce8c4" />
            <Lightformer intensity={0.8} position={[6, 1, 2]} scale={[6, 4, 1]} color="#c4d3e3" />
          </Environment>
          <TheatreCameraRig scrollProgress={scrollProgress} reducedMotion={profile.reducedMotion} />
          <ArchitecturalSanctuaryScene
            scrollProgress={scrollProgress}
            tier={profile.tier}
            reducedMotion={profile.reducedMotion}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
