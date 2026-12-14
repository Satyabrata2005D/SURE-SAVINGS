import * as THREE from "three";

export interface SculptedRockResult {
  geometry: THREE.BufferGeometry;
  mossAnchors: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; scale: number }>;
}

/**
 * Evaluates 3D angular geological planar cleavage (natural shattered basalt / limestone planes)
 * instead of wavy rubber sinusoids.
 */
function fracturedRockField(x: number, y: number, z: number, seed: number): number {
  const n1 = Math.sin(x * 1.7 + seed) * Math.cos(z * 1.9 - seed * 0.7);
  const n2 = Math.cos(y * 2.3 + x * 1.4 - z * 1.3 + seed * 1.1);
  // Crisp angular rock block ridge lines
  const planeA = Math.abs(Math.sin(x * 2.1 + y * 1.2 + z * 0.9 + seed) + n1 * 0.35);
  const planeB = Math.abs(Math.cos(z * 2.4 - y * 1.8 + x * 0.7 - seed * 0.8) + n2 * 0.3);
  const crag = 1.0 - Math.min(planeA, planeB);
  const fine = Math.sin(x * 6.5 + seed) * Math.cos(y * 7.2) * Math.sin(z * 6.8) * 0.06;
  return crag * 0.34 + n1 * 0.1 + fine;
}

/**
 * Generates sharp natural stone cliff & boulder geometry:
 * - Dark cracked basalt shadows (#16130e) and sunlit warm granite stone faces (#9b8d77)
 * - Golden-chartreuse sunlit velvet moss ONLY on upward crown ledges (normal.y > mossThreshold)
 * - Optional subtle lavender alpine moss wildflowers (matches Hero Scene 1 right cliff detail)
 */
export function buildSculptedRockFormation({
  seed = 1.4,
  sx = 1.8,
  sy = 1.2,
  sz = 1.3,
  mossThreshold = 0.52,
  wetShoreline = false,
  wildflowers = false,
  subdivisions = 76,
}: {
  seed?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  mossThreshold?: number;
  wetShoreline?: boolean;
  wildflowers?: boolean;
  subdivisions?: number;
}): SculptedRockResult {
  const segs = Math.max(48, Math.min(96, subdivisions));
  const geo = new THREE.SphereGeometry(1, segs, segs);
  const pos = geo.attributes.position;
  const field = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    const f = fracturedRockField(vx * 1.35, vy * 1.35, vz * 1.35, seed);
    field[i] = f;

    // Flat planted base widening, rugged shoulder silhouette
    const widenBase = vy < 0 ? 1 + Math.abs(vy) * 0.28 : 1;
    const scale = 0.88 + f * 0.85;
    pos.setXYZ(i, vx * sx * scale * widenBase, vy * sy * scale, vz * sz * scale * widenBase);
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const mossAnchors: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; scale: number }> = [];

  const deepShadowStone = new THREE.Color("#221e18");
  const litGranite = new THREE.Color("#cbc0ac");
  const mossBase = new THREE.Color("#4a581c");
  const mossGoldTip = new THREE.Color("#b4c94b");
  const blossomLavender = new THREE.Color("#9b8bc4");
  const wetBaseTone = new THREE.Color("#262420");
  const work = new THREE.Color();
  const mossCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);
    const crNorm = Math.max(0, Math.min(1, (field[i] + 0.1) * 2.2));

    // Strong dark rock crevice shading contrasted against warm granite faces
    work.copy(deepShadowStone).lerp(litGranite, Math.pow(crNorm, 0.9) * 0.92);

    // Moss grows selectively on top ledges only—preserving exposed vertical rock cliffs!
    const breakup = Math.sin(px * 4.2 + pz * 4.7 + seed) * 0.16;
    const mMask = THREE.MathUtils.smoothstep(ny + breakup, mossThreshold - 0.08, mossThreshold + 0.16);
    mossCol.copy(mossBase).lerp(mossGoldTip, Math.max(0, Math.min(1, ny * 0.85 + crNorm * 0.35)));

    if (wildflowers && mMask > 0.6) {
      const speck = Math.sin(px * 19.0 + seed) * Math.cos(pz * 21.0 - seed);
      if (speck > 0.84) {
        mossCol.lerp(blossomLavender, 0.72);
      }
    }

    work.lerp(mossCol, mMask * 0.95);

    if (wetShoreline && py < -0.05) {
      const wet = THREE.MathUtils.smoothstep(-py, 0.05, 0.55);
      work.lerp(wetBaseTone, wet * 0.85);
    }

    const cavityAO = 0.45 + 0.55 * crNorm;
    colors[i * 3] = work.r * cavityAO;
    colors[i * 3 + 1] = work.g * cavityAO;
    colors[i * 3 + 2] = work.b * cavityAO;

    if (ny > mossThreshold + 0.2 && py > 0 && i % 19 === 0) {
      mossAnchors.push({
        pos: new THREE.Vector3(px, py, pz),
        normal: new THREE.Vector3(norm.getX(i), ny, norm.getZ(i)).normalize(),
        scale: 0.032 + crNorm * 0.028,
      });
    }
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return { geometry: geo, mossAnchors };
}
