import * as THREE from "three";

export interface PbrTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  return fract(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123);
}

function periodicNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicNoise(u, v, f, seed + o * 17.3);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

function voronoiCrack2D(u: number, v: number, cells: number, seed: number): { distEdge: number; shade: number } {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 999;
  let f2 = 999;
  let cellId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const rx = hash2(cx, cy, cells, seed);
      const ry = hash2(cx, cy, cells, seed + 13.7);
      const px = cx + 0.15 + rx * 0.7;
      const py = cy + 0.15 + ry * 0.7;
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellId = hash2(cx, cy, cells, seed + 41.9);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { distEdge: Math.max(0, Math.min(1, (f2 - f1) * 1.4)), shade: cellId };
}

function buildTexturesFromHeightfield(
  size: number,
  height: Float32Array,
  rgbaAlbedo: Uint8ClampedArray,
  roughData: Uint8ClampedArray,
  normalStrength: number,
  repeatX: number,
  repeatY: number,
): PbrTextureBundle {
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  albedoCanvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgbaAlbedo), size, size), 0, 0);

  const normalData = new Uint8ClampedArray(size * size * 4);
  const roughRgba = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const rv = roughData[y * size + x];
      roughRgba[idx] = rv;
      roughRgba[idx + 1] = rv;
      roughRgba[idx + 2] = rv;
      roughRgba[idx + 3] = 255;
    }
  }

  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = size;
  normalCanvas.height = size;
  normalCanvas.getContext("2d")!.putImageData(new ImageData(normalData, size, size), 0, 0);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  roughCanvas.getContext("2d")!.putImageData(new ImageData(roughRgba, size, size), 0, 0);

  const configure = (tex: THREE.CanvasTexture, isColor: boolean) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(new THREE.CanvasTexture(albedoCanvas), true),
    normalMap: configure(new THREE.CanvasTexture(normalCanvas), false),
    roughnessMap: configure(new THREE.CanvasTexture(roughCanvas), false),
  };
}

let cachedRockMaps: PbrTextureBundle | null = null;
let cachedMossMaps: PbrTextureBundle | null = null;
let cachedDriftwoodMaps: PbrTextureBundle | null = null;

/**
 * High-contrast cracked granite & sandstone PBR textures matching reference video cliff tone
 * (#201c16 dark fissures + #9c8e78 warm granite facets + mineral grain).
 */
export function getRockPbrMaps(): PbrTextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedRockMaps) return cachedRockMaps;

  const size = 512;
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warpU = u + (fbmTileable(u, v, 5, 3, 2.4) - 0.5) * 0.08;
      const warpV = v + (fbmTileable(u, v, 5, 3, 8.9) - 0.5) * 0.08;

      const vor1 = voronoiCrack2D(warpU, warpV, 6, 3.1);
      const vor2 = voronoiCrack2D(warpU, warpV, 14, 11.7);
      const grit = fbmTileable(u, v, 28, 3, 21.5);

      const crackAO = Math.min(1, vor1.distEdge * 3.2) * Math.min(1, 0.35 + vor2.distEdge * 2.2);
      const h = (vor1.distEdge * 0.5 + vor2.distEdge * 0.25 + grit * 0.25) * crackAO;

      const i = y * size + x;
      height[i] = h;

      // Natural grey-tan granite contrast without artificial green tint on rock faces
      const facetTint = 0.78 + vor1.shade * 0.28 + grit * 0.14;
      const crevice = 0.22 + 0.78 * Math.pow(crackAO, 1.35);

      const r = Math.min(255, Math.round(168 * facetTint * crevice));
      const g = Math.min(255, Math.round(156 * facetTint * crevice));
      const b = Math.min(255, Math.round(136 * facetTint * crevice));

      const p = i * 4;
      albedo[p] = r;
      albedo[p + 1] = g;
      albedo[p + 2] = b;
      albedo[p + 3] = 255;

      rough[i] = Math.max(115, Math.min(248, Math.round(225 - vor1.shade * 48 - grit * 30)));
    }
  }

  cachedRockMaps = buildTexturesFromHeightfield(size, height, albedo, rough, 4.2, 2.2, 2.2);
  return cachedRockMaps;
}

/**
 * Lush sunlit forest moss textures (#4a581c -> #94a83e -> #c2d45a) matching Scene 1 & Scene 3 moss beds.
 */
export function getMossPbrMaps(): PbrTextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedMossMaps) return cachedMossMaps;

  const size = 256;
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tuft = fbmTileable(u, v, 10, 4, 33.7);
      const bristle = fbmTileable(u, v, 34, 2, 51.3);
      const h = tuft * 0.55 + bristle * 0.45;
      const i = y * size + x;
      height[i] = h;

      const tip = Math.max(0, bristle - 0.35) * 1.45;
      const p = i * 4;
      albedo[p] = Math.min(255, Math.round(92 + tuft * 54 + tip * 56));
      albedo[p + 1] = Math.min(255, Math.round(115 + tuft * 62 + tip * 58));
      albedo[p + 2] = Math.min(255, Math.round(34 + tuft * 26 + tip * 22));
      albedo[p + 3] = 255;

      rough[i] = Math.round(226 + (1 - h) * 28);
    }
  }

  cachedMossMaps = buildTexturesFromHeightfield(size, height, albedo, rough, 3.6, 2, 2);
  return cachedMossMaps;
}

/**
 * Bleached silver-oak weathered driftwood textures matching Scene 3 reference video branch.
 */
export function getDriftwoodPbrMaps(): PbrTextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedDriftwoodMaps) return cachedDriftwoodMaps;

  const size = 512;
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const twist = fbmTileable(u, v, 4, 3, 9.1) * 0.14;
      const fiber = Math.sin(((v + twist) * 28) * Math.PI * 2) * 0.5 + 0.5;
      const slit = voronoiCrack2D(u * 0.6, (v + twist) * 4.0, 8, 41.2).distEdge;
      const detail = fbmTileable(u * 2.0, v * 12.0, 8, 2, 62.0);
      const h = Math.min(1, slit * 1.4) * 0.62 + fiber * 0.24 + detail * 0.14;

      const i = y * size + x;
      height[i] = h;

      const grooveAO = 0.34 + 0.66 * Math.min(1, slit * 2.1);
      const p = i * 4;
      albedo[p] = Math.round((176 + fiber * 36) * grooveAO);
      albedo[p + 1] = Math.round((161 + fiber * 34) * grooveAO);
      albedo[p + 2] = Math.round((143 + fiber * 30) * grooveAO);
      albedo[p + 3] = 255;

      rough[i] = Math.round(196 + (1 - h) * 52);
    }
  }

  cachedDriftwoodMaps = buildTexturesFromHeightfield(size, height, albedo, rough, 4.0, 3.5, 1.8);
  return cachedDriftwoodMaps;
}
