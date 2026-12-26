import * as THREE from 'three';

export interface MaterialPalette {
  travertine: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  stuccoWarm: THREE.MeshStandardMaterial;
  stuccoCream: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  terracottaDark: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  timberDark: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  roadStone: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  crimson: THREE.MeshStandardMaterial;
  clothCream: THREE.MeshStandardMaterial;
  waterPool: THREE.MeshStandardMaterial;
  wheatGold: THREE.MeshStandardMaterial;
  foliageOlive: THREE.MeshStandardMaterial;
  foliageCypress: THREE.MeshStandardMaterial;
  vinePurple: THREE.MeshStandardMaterial;
  ironMetal: THREE.MeshStandardMaterial;
  clayEarth: THREE.MeshStandardMaterial;
  sandArena: THREE.MeshStandardMaterial;
  fireGlow: THREE.MeshStandardMaterial;
  windowDark: THREE.MeshStandardMaterial;
  brickRed: THREE.MeshStandardMaterial;
  plasterOchre: THREE.MeshStandardMaterial;
  copperPatina: THREE.MeshStandardMaterial;
  timberPlank: THREE.MeshStandardMaterial;
  coalDark: THREE.MeshStandardMaterial;
  canvasBlue: THREE.MeshStandardMaterial;
  canvasGold: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  buildingShadow: THREE.MeshBasicMaterial;
  grassTex: THREE.CanvasTexture;
  fertileTex: THREE.CanvasTexture;
  sandTex: THREE.CanvasTexture;
  roadTex: THREE.CanvasTexture;
  terrainGrainTex: THREE.CanvasTexture;
  dispose: () => void;
}

// Fast deterministic 2D hash for seamless organic procedural PBR textures
function hash2(ix: number, iz: number, seed = 0): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Periodic seamless 2D value noise in [0, 1) with integer period P */
function periodicNoise(u: number, v: number, period: number, seed = 0): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x1, y0, seed);
  const n01 = hash2(x0, y1, seed);
  const n11 = hash2(x1, y1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/** 3-octave seamless periodic fBM in [0, 1] */
function periodicFbm(u: number, v: number, basePeriod: number, seed = 0): number {
  return (
    periodicNoise(u, v, basePeriod, seed) * 0.56 +
    periodicNoise(u, v, basePeriod * 2, seed + 17) * 0.29 +
    periodicNoise(u, v, basePeriod * 4, seed + 53) * 0.15
  );
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

interface PbrTexSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

/**
 * Generates a matched trio of seamless PBR textures (sRGB Albedo, Linear Tangent-Space Normal Map via 3x3 Sobel,
 * and Linear Roughness Map) from a per-pixel surface evaluator.
 */
function buildPbrTextureSet(
  size: number,
  maxAniso: number,
  repeat: number,
  normalStrength: number,
  sample: (
    u: number,
    v: number,
    out: { r: number; g: number; b: number; h: number; rough: number },
  ) => void,
  texturesOut: THREE.Texture[],
): PbrTexSet {
  const albedoData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const out = { r: 128, g: 128, b: 128, h: 0.5, rough: 0.8 };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      sample(u, v, out);
      const idx = y * size + x;
      const p = idx * 4;
      albedoData[p] = clampByte(out.r);
      albedoData[p + 1] = clampByte(out.g);
      albedoData[p + 2] = clampByte(out.b);
      albedoData[p + 3] = 255;

      heights[idx] = out.h;
      const rv = clampByte(out.rough * 255);
      roughData[p] = rv;
      roughData[p + 1] = rv;
      roughData[p + 2] = rv;
      roughData[p + 3] = 255;
    }
  }

  // 3x3 Sobel tangent-space normal map from wrapped heightfield
  const normalData = new Uint8Array(size * size * 4);
  const mask = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      const tl = heights[ym * size + xm];
      const t = heights[ym * size + x];
      const tr = heights[ym * size + xp];
      const l = heights[y * size + xm];
      const r = heights[y * size + xp];
      const bl = heights[yp * size + xm];
      const b = heights[yp * size + x];
      const br = heights[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const p = (y * size + x) * 4;
      normalData[p] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      normalData[p + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
      normalData[p + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  const configTex = (data: Uint8Array, isColor: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = Math.min(8, maxAniso);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    texturesOut.push(tex);
    return tex;
  };

  return {
    map: configTex(albedoData, true),
    normalMap: configTex(normalData, false),
    roughnessMap: configTex(roughData, false),
  };
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  isColor: boolean,
  maxAniso: number,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.min(8, maxAniso);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects subtle architectural grounding AO, upward sunlit dust catch, downward soffit/eave shading,
 * and gentle world-space organic weathering into standard Roman masonry/roof/wood materials.
 * Works identically on both GPU and software WebGL with zero extra textures or passes!
 */
function enhanceArchitecturalMaterial(
  mat: THREE.MeshStandardMaterial,
  opts: { aoHeight?: number; aoStrength?: number; variation?: number; warmDust?: number } = {},
): THREE.MeshStandardMaterial {
  const aoHeight = opts.aoHeight ?? 0.55;
  const aoStrength = opts.aoStrength ?? 0.22;
  const variation = opts.variation ?? 0.065;
  const warmDust = opts.warmDust ?? 0.045;
  const cacheKey = `aurelia_arch_pbr_v1_${aoHeight}_${aoStrength}_${variation}_${warmDust}`;

  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vArchWorldPos;
        varying vec3 vArchWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 archWp = modelMatrix * vec4(transformed, 1.0);
        vArchWorldPos = archWp.xyz;
        vArchWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vArchWorldPos;
        varying vec3 vArchWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // World-space organic masonry weathering variation so repeated parts never look stamped/plastic
        float wPatch = sin(vArchWorldPos.x * 0.57 + vArchWorldPos.z * 0.43) * 0.5
                     + cos(vArchWorldPos.x * 1.19 - vArchWorldPos.z * 0.87 + vArchWorldPos.y * 0.7) * 0.5;
        diffuseColor.rgb *= (1.0 + wPatch * ${variation.toFixed(4)});

        // Ground contact ambient occlusion darkening near base of walls/plinths
        float baseAo = mix(${(1.0 - aoStrength).toFixed(3)}, 1.0, smoothstep(0.02, ${aoHeight.toFixed(3)}, vArchWorldPos.y));
        // Downward-facing eaves & soffits receive deep cool shadow; upward bevels catch subtle warm sun dust
        float ny = vArchWorldNormal.y;
        float soffitShade = mix(0.76, 1.0, smoothstep(-0.65, 0.1, ny));
        float topWarmth = smoothstep(0.45, 0.98, ny) * ${warmDust.toFixed(4)};
        diffuseColor.rgb *= (baseAo * soffitShade);
        diffuseColor.rgb += vec3(0.95, 0.86, 0.70) * topWarmth;`,
      );
  };
  return mat;
}

export function createMaterialPalette(renderer: THREE.WebGLRenderer): MaterialPalette {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];

  // 1. Roman Imbrex & Tegula Scalloped Terracotta Roof Tiles (Albedo + Normal + Roughness)
  const roofSet = buildPbrTextureSet(
    256,
    maxAniso,
    2,
    2.6,
    (u, v, out) => {
      const cols = 10;
      const rows = 7;
      const cx = u * cols;
      const ry = v * rows;
      const ci = Math.floor(cx);
      const ri = Math.floor(ry);
      const fx = cx - ci;
      const fy = ry - ri;

      // Semicircular ridge (imbrex) + slightly recessed flat pan (tegula)
      const arch = Math.sin(fx * Math.PI);
      const ridgeProfile = Math.pow(arch, 0.62);
      // Tile course overlap shadow & step at bottom of each row
      const lapDrop = fy < 0.14 ? fy / 0.14 : 1.0 - (fy - 0.14) * 0.18;
      const nFine = periodicFbm(u, v, 16, 11);
      const tileSeed = hash2(ci % cols, ri % rows, 31);
      const tileWarmth = (tileSeed - 0.5) * 34;
      const weatheredDust = Math.max(0, nFine - 0.58) * 32;

      const crevice = (0.64 + 0.36 * ridgeProfile) * (fy < 0.15 ? 0.58 + fy * 2.8 : 0.98 - fy * 0.08);
      // Rich authentic Tuscan sun-baked terracotta (earthen clay, not toy crimson!)
      out.r = (176 + tileWarmth + weatheredDust * 0.8) * crevice;
      out.g = (92 + tileWarmth * 0.62 + weatheredDust * 0.72) * crevice;
      out.b = (64 + tileWarmth * 0.45 + weatheredDust * 0.58) * crevice;
      out.h = ridgeProfile * 0.62 + lapDrop * 0.3 + nFine * 0.08;
      out.rough = 0.72 + (1 - ridgeProfile) * 0.16 + (nFine - 0.5) * 0.1;
    },
    textures,
  );

  // 2. Carved Italian Travertine Limestone Ashlar (warm beige/ivory blocks with beveled mortar & porous pitting)
  const travertineSet = buildPbrTextureSet(
    256,
    maxAniso,
    1.5,
    2.2,
    (u, v, out) => {
      const rows = 6;
      const cols = 4;
      const ry = v * rows;
      const ri = Math.floor(ry);
      const fy = ry - ri;
      const shift = (ri % 2) * 0.5;
      const cx = (u * cols + shift) % cols;
      const ci = Math.floor(cx);
      const fx = cx - ci;

      const mortarY = Math.min(fy, 1 - fy);
      const mortarX = Math.min(fx, 1 - fx);
      const edgeDist = Math.min(mortarY * 2.1, mortarX * 3.0);
      const bevel = Math.min(1, edgeDist / 0.12);
      const isMortar = edgeDist < 0.045;

      const stoneVar = (hash2(ci % cols, ri % rows, 71) - 0.5) * 20;
      const grain = periodicFbm(u, v, 12, 19);
      const pores = periodicNoise(u, v, 48, 83);
      const pit = pores < 0.16 ? 0.86 : 1.0;

      if (isMortar) {
        out.r = 148 + grain * 18;
        out.g = 136 + grain * 16;
        out.b = 116 + grain * 14;
        out.h = 0.14 + grain * 0.06;
        out.rough = 0.95;
      } else {
        const shade = (0.86 + 0.14 * bevel) * (0.92 + grain * 0.15) * pit;
        out.r = (218 + stoneVar) * shade;
        out.g = (203 + stoneVar * 0.92) * shade;
        out.b = (176 + stoneVar * 0.82) * shade;
        out.h = 0.35 + bevel * 0.45 + grain * 0.14 - (1 - pit) * 0.2;
        out.rough = 0.76 + (1 - bevel) * 0.14 + (1 - grain) * 0.1;
      }
    },
    textures,
  );

  // 3. Honed Carrara Marble (warm museum-grade ivory with delicate mineral veins & crisp hairline joints)
  const marbleSet = buildPbrTextureSet(
    256,
    maxAniso,
    1.25,
    1.1,
    (u, v, out) => {
      const rows = 5;
      const cols = 3;
      const ry = v * rows;
      const ri = Math.floor(ry);
      const fy = ry - ri;
      const cx = (u * cols + (ri % 2) * 0.5) % cols;
      const ci = Math.floor(cx);
      const fx = cx - ci;

      const edgeDist = Math.min(Math.min(fy, 1 - fy) * 2.2, Math.min(fx, 1 - fx) * 3.4);
      const seam = Math.min(1, edgeDist / 0.07);
      const blockTint = (hash2(ci % cols, ri % rows, 97) - 0.5) * 10;

      const warp = periodicFbm(u, v, 6, 41) * 0.25;
      const veinWave = Math.abs(Math.sin((u * 2.0 + v * 1.0 + warp) * Math.PI * 2.0));
      const vein = Math.pow(1.0 - veinWave, 7.0);
      const cloud = periodicFbm(u, v, 10, 61);

      const s = 0.9 + 0.1 * seam;
      // Warm sun-honed ivory marble (never glaring #ffffff!)
      out.r = (232 + blockTint - vein * 30 - (1 - cloud) * 10) * s;
      out.g = (224 + blockTint - vein * 28 - (1 - cloud) * 11) * s;
      out.b = (209 + blockTint - vein * 22 - (1 - cloud) * 12) * s;
      out.h = 0.45 + seam * 0.42 + cloud * 0.08 - vein * 0.04;
      out.rough = 0.42 + (1 - seam) * 0.28 + vein * 0.14;
    },
    textures,
  );

  // 4. Tuscan Lime Plaster Stucco (warm troweled fresco texture with subtle weathering)
  const plasterSet = buildPbrTextureSet(
    256,
    maxAniso,
    1.25,
    1.2,
    (u, v, out) => {
      const macro = periodicFbm(u, v, 6, 23);
      const mid = periodicFbm(u, v, 14, 59);
      const grit = periodicNoise(u, v, 48, 107);
      // Gentle lower masonry moisture darkening at bottom of UV tile
      const damp = v > 0.78 ? 1.0 - ((v - 0.78) / 0.22) * 0.15 : 1.0;
      const tone = (0.87 + macro * 0.16 + (mid - 0.5) * 0.08 + (grit - 0.5) * 0.05) * damp;
      out.r = 228 * tone;
      out.g = 213 * tone;
      out.b = 187 * tone;
      out.h = 0.45 + macro * 0.28 + mid * 0.18 + grit * 0.09;
      out.rough = 0.82 + (1 - mid) * 0.12;
    },
    textures,
  );

  // 5. Roman Opus Latericium Brick Masonry (long slender terracotta Roman bricks + warm lime mortar)
  const brickSet = buildPbrTextureSet(
    256,
    maxAniso,
    2,
    2.5,
    (u, v, out) => {
      const rows = 12;
      const cols = 4;
      const ry = v * rows;
      const ri = Math.floor(ry);
      const fy = ry - ri;
      const cx = (u * cols + (ri % 2) * 0.5) % cols;
      const ci = Math.floor(cx);
      const fx = cx - ci;

      const mortarY = Math.min(fy, 1 - fy);
      const mortarX = Math.min(fx, 1 - fx) * 3.0;
      const edge = Math.min(mortarY, mortarX);
      const isMortar = edge < 0.12;
      const bevel = Math.min(1, Math.max(0, (edge - 0.1) / 0.1));
      const grain = periodicFbm(u, v, 16, 131);
      const bVar = (hash2(ci % cols, ri % rows, 137) - 0.5) * 34;

      if (isMortar) {
        out.r = 178 + grain * 18;
        out.g = 165 + grain * 16;
        out.b = 144 + grain * 14;
        out.h = 0.18 + grain * 0.06;
        out.rough = 0.94;
      } else {
        const s = (0.84 + bevel * 0.16) * (0.9 + grain * 0.18);
        out.r = (166 + bVar) * s;
        out.g = (88 + bVar * 0.58) * s;
        out.b = (64 + bVar * 0.44) * s;
        out.h = 0.45 + bevel * 0.4 + grain * 0.12;
        out.rough = 0.8 + (1 - grain) * 0.12;
      }
    },
    textures,
  );

  // 6. Weathered Roman Basalt & Volcanic Tuff Fortification Masonry (NEVER pitch-black!)
  const darkStoneSet = buildPbrTextureSet(
    256,
    maxAniso,
    1.5,
    2.6,
    (u, v, out) => {
      const rows = 7;
      const cols = 4;
      const ry = v * rows;
      const ri = Math.floor(ry);
      const fy = ry - ri;
      const cx = (u * cols + (ri % 2) * 0.5) % cols;
      const ci = Math.floor(cx);
      const fx = cx - ci;

      const edge = Math.min(Math.min(fy, 1 - fy) * 2.0, Math.min(fx, 1 - fx) * 3.0);
      const bevel = Math.min(1, edge / 0.15);
      const isMortar = edge < 0.055;
      const grain = periodicFbm(u, v, 14, 151);
      const sVar = (hash2(ci % cols, ri % rows, 163) - 0.5) * 26;

      if (isMortar) {
        out.r = 98 + grain * 16;
        out.g = 94 + grain * 15;
        out.b = 84 + grain * 14;
        out.h = 0.12 + grain * 0.05;
        out.rough = 0.95;
      } else {
        const s = (0.8 + bevel * 0.2) * (0.9 + grain * 0.18);
        out.r = (146 + sVar) * s;
        out.g = (139 + sVar * 0.94) * s;
        out.b = (128 + sVar * 0.88) * s;
        out.h = 0.32 + bevel * 0.5 + grain * 0.16;
        out.rough = 0.82 + (1 - bevel) * 0.12;
      }
    },
    textures,
  );

  // 7. Sun-Weathered Cedar & Oak Timber Planks (warm organic grain + beveled seams)
  const woodSet = buildPbrTextureSet(
    256,
    maxAniso,
    1.25,
    2.0,
    (u, v, out) => {
      const planks = 7;
      const py = v * planks;
      const pi = Math.floor(py);
      const fy = py - pi;
      const seamDist = Math.min(fy, 1 - fy);
      const seam = Math.min(1, seamDist / 0.08);
      const pVar = (hash2(pi % planks, 3, 191) - 0.5) * 26;

      // Elongated wood-grain fibers along U
      const fiber = periodicFbm(u * 0.5, (v * 3.5 + pi * 0.37) % 1, 8, 197);
      const fineRing = Math.sin((v * 28 + fiber * 4.5) * Math.PI) * 0.5 + 0.5;
      const s = (0.72 + seam * 0.28) * (0.84 + fiber * 0.22 + fineRing * 0.08);

      out.r = (164 + pVar) * s;
      out.g = (123 + pVar * 0.78) * s;
      out.b = (82 + pVar * 0.55) * s;
      out.h = 0.2 + seam * 0.58 + fiber * 0.14 + fineRing * 0.08;
      out.rough = 0.76 + (1 - seam) * 0.18 + (1 - fineRing) * 0.08;
    },
    textures,
  );

  // 8. Roman Via Appia Polygonal Basalt Flagstone Road (rounded cobblestone crowns + warm curb edges)
  const roadSet = buildPbrTextureSet(
    256,
    maxAniso,
    1,
    2.8,
    (u, v, out) => {
      // Warm travertine curb border along top/bottom edges
      if (v < 0.085 || v > 0.915) {
        const g = periodicFbm(u, v, 16, 211);
        const joint = Math.abs(((u * 8) % 1) - 0.5) > 0.45 ? 0.76 : 1.0;
        out.r = (196 + g * 20) * joint;
        out.g = (184 + g * 18) * joint;
        out.b = (162 + g * 16) * joint;
        out.h = 0.76 * joint + g * 0.1;
        out.rough = 0.84;
        return;
      }
      // Voronoi-inspired staggered rounded polygonal Roman basalt stones (selci)
      const grid = 6;
      const gx = u * grid;
      const gy = v * grid;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      let d1 = 9;
      let d2 = 9;
      let bestSeed = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = ((ix + ox) % grid + grid) % grid;
          const cy = ((iy + oy) % grid + grid) % grid;
          const jx = ix + ox + 0.18 + hash2(cx, cy, 223) * 0.64;
          const jy = iy + oy + 0.18 + hash2(cx, cy, 227) * 0.64;
          const dist = Math.hypot(gx - jx, gy - jy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestSeed = hash2(cx, cy, 229);
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }
      const edgeGap = d2 - d1;
      const stoneMask = Math.min(1, Math.max(0, (edgeGap - 0.04) / 0.11));
      const crown = Math.max(0, 1 - d1 * 1.15);
      const grain = periodicFbm(u, v, 20, 233);
      const vTint = (bestSeed - 0.5) * 32;

      if (stoneMask < 0.15) {
        // Sandy earth joint between flagstones
        out.r = 122 + grain * 18;
        out.g = 112 + grain * 16;
        out.b = 94 + grain * 14;
        out.h = 0.15 + grain * 0.08;
        out.rough = 0.96;
      } else {
        const s = (0.84 + stoneMask * 0.16) * (0.9 + grain * 0.14 + crown * 0.08);
        out.r = (144 + vTint) * s;
        out.g = (136 + vTint * 0.94) * s;
        out.b = (124 + vTint * 0.88) * s;
        out.h = 0.3 + stoneMask * 0.45 + crown * 0.18 + grain * 0.07;
        out.rough = 0.72 + (1 - crown) * 0.16;
      }
    },
    textures,
  );

  // 9. Standing-Seam Oxidized Verdigris Bronze/Copper Dome (rich satin patina + physical standing seams)
  const copperSet = buildPbrTextureSet(
    256,
    maxAniso,
    1,
    2.4,
    (u, v, out) => {
      const ribs = 16;
      const rx = u * ribs;
      const fx = rx - Math.floor(rx);
      const seamDist = Math.min(fx, 1 - fx);
      const ribRaise = seamDist < 0.09 ? 1.0 - seamDist / 0.09 : 0.0;
      const band = Math.abs(((v * 5) % 1) - 0.5) > 0.46 ? 0.15 : 0.0;
      const patina = periodicFbm(u, v, 10, 241);
      const streak = periodicFbm(u * 2.0, v * 0.5, 8, 251);

      const mixP = Math.min(1, Math.max(0, patina * 0.65 + streak * 0.35));
      // Blend deep antique bronze-teal to soft sage verdigris patina
      const r = 74 + mixP * 48 - ribRaise * 18;
      const g = 126 + mixP * 54 - ribRaise * 22;
      const b = 112 + mixP * 46 - ribRaise * 16;
      out.r = r;
      out.g = g;
      out.b = b;
      out.h = 0.42 + ribRaise * 0.46 + band * 0.12 + patina * 0.08;
      // Satin oxidized patina (much less plastic-glossy than raw chrome)
      out.rough = 0.44 + mixP * 0.26 + ribRaise * 0.08;
    },
    textures,
  );

  // 10. Hammered Antique Gilded Bronze (for Oracle dome, finials, capitals — warm luxury, NOT chrome mirror!)
  const goldSet = buildPbrTextureSet(
    128,
    maxAniso,
    2,
    1.5,
    (u, v, out) => {
      const ribs = 12;
      const fx = (u * ribs) % 1;
      const seam = Math.min(fx, 1 - fx) < 0.07 ? 1 : 0;
      const hammer = periodicFbm(u, v, 16, 263);
      const tarnish = periodicFbm(u, v, 6, 271);
      const s = 0.86 + hammer * 0.16 - seam * 0.12 - (1 - tarnish) * 0.08;
      out.r = 216 * s;
      out.g = 172 * s;
      out.b = 88 * s;
      out.h = 0.45 + hammer * 0.24 + seam * 0.28;
      out.rough = 0.32 + (1 - hammer) * 0.16 + seam * 0.12;
    },
    textures,
  );

  // 11. Woven Roman Linen / Wool Cloth (for awnings, banners, tents, velarium)
  const clothSet = buildPbrTextureSet(
    128,
    maxAniso,
    3,
    1.3,
    (u, v, out) => {
      const warp = Math.sin(u * Math.PI * 32) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 32) * 0.5 + 0.5;
      const weave = (warp + weft) * 0.5;
      const soft = periodicFbm(u, v, 8, 281);
      const s = 0.9 + weave * 0.08 + (soft - 0.5) * 0.08;
      out.r = 238 * s;
      out.g = 232 * s;
      out.b = 222 * s;
      out.h = 0.4 + weave * 0.35 + soft * 0.15;
      out.rough = 0.86 + (1 - weave) * 0.1;
    },
    textures,
  );

  // 12. Warm sunlit Roman mullioned window with deep shadowed arched recess
  const windowTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s * 0.5, s * 0.62, 6, s * 0.5, s * 0.5, s * 0.72);
      grad.addColorStop(0, '#5a3f22');
      grad.addColorStop(0.52, '#2d2118');
      grad.addColorStop(1, '#17120e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      // Warm carved cedar/bronze Roman casement mullions
      ctx.fillStyle = '#735a3e';
      ctx.fillRect(s * 0.46, 0, s * 0.08, s);
      ctx.fillRect(0, s * 0.46, s, s * 0.08);
      ctx.strokeStyle = '#8b7152';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, s - 8, s - 8);
    },
    true,
    maxAniso,
    1,
  );
  textures.push(windowTex);

  // 13. Landscape textures (Mediterranean grass, fertile farmland, sandy coast, painterly terrain detail)
  const grassTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#60763d';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 720; i++) {
        const x = (i * 53) % s;
        const y = (i * 97) % s;
        const r = 4 + (i % 10);
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(128,144,72,0.28)'
            : i % 3 === 1
              ? 'rgba(64,84,40,0.28)'
              : 'rgba(162,142,88,0.2)';
        ctx.fillRect(x, y, r, r);
      }
    },
    true,
    maxAniso,
    6,
  );
  textures.push(grassTex);

  const fertileTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#53682e';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 500; i++) {
        const x = (i * 41) % s;
        const y = (i * 73) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(116,134,54,0.3)' : 'rgba(62,78,30,0.28)';
        ctx.fillRect(x, y, 8, 6);
      }
    },
    true,
    maxAniso,
    4,
  );
  textures.push(fertileTex);

  const sandTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#cbb283';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 520; i++) {
        const x = (i * 37) % s;
        const y = (i * 89) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(232,212,174,0.28)' : 'rgba(166,138,94,0.24)';
        ctx.fillRect(x, y, 6, 4);
      }
    },
    true,
    maxAniso,
    4,
  );
  textures.push(sandTex);

  // Seamless rich painterly Mediterranean turf, meadow clover & organic soil detail texture
  const terrainGrainTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#e4e3d8';
      ctx.fillRect(0, 0, s, s);
      const drawWrapCircle = (x: number, y: number, rad: number, color: string) => {
        ctx.fillStyle = color;
        for (let ox = -s; ox <= s; ox += s) {
          for (let oy = -s; oy <= s; oy += s) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + rad < 0 || cx - rad > s || cy + rad < 0 || cy - rad > s) continue;
            ctx.beginPath();
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      };
      // Broad painterly grass tufts & sunlit meadow patches
      for (let i = 0; i < 480; i++) {
        const x = (i * 73 + (i % 7) * 19) % s;
        const y = (i * 119 + (i % 11) * 13) % s;
        const rad = 3 + (i % 9);
        const col =
          i % 4 === 0
            ? 'rgba(255,248,218,0.26)'
            : i % 4 === 1
              ? 'rgba(92,108,74,0.28)'
              : i % 4 === 2
                ? 'rgba(168,152,110,0.22)'
                : 'rgba(116,132,82,0.2)';
        drawWrapCircle(x, y, rad, col);
      }
      // Fine organic grass strokes & subtle sunlit wildflower/pebble flecks
      for (let i = 0; i < 950; i++) {
        const x = (i * 47 + (i % 13) * 7) % s;
        const y = (i * 83 + (i % 17) * 5) % s;
        const w = i % 5 === 0 ? 2 : 1.4;
        const h = 3 + (i % 5);
        ctx.fillStyle =
          i % 9 === 0
            ? 'rgba(255,246,204,0.42)'
            : i % 2 === 0
              ? 'rgba(72,88,56,0.3)'
              : 'rgba(154,142,106,0.24)';
        ctx.fillRect(x, y, w, h);
      }
    },
    false,
    maxAniso,
    1,
  );
  textures.push(terrainGrainTex);

  // 14. Soft radial contact shadow (for trees, statues, walkers)
  const shadowTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(18, 16, 12, 0.56)');
      grad.addColorStop(0.58, 'rgba(18, 16, 12, 0.28)');
      grad.addColorStop(1, 'rgba(18, 16, 12, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    true,
    maxAniso,
    1,
  );
  textures.push(shadowTex);

  // 15. Soft feathered rounded-rectangle architectural drop shadow + contact AO skirt for buildings!
  // Grounds every building seamlessly on the earth (both GPU + software WebGL!)
  const buildingShadowTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      // Multi-layer soft feathered drop shadow (mimics genuine sun-cast directional shadow + perimeter AO)
      const layers: [number, number, number, string][] = [
        [8, 18, 16, 'rgba(16, 20, 26, 0.18)'],
        [14, 15, 13, 'rgba(16, 20, 26, 0.24)'],
        [20, 12, 10, 'rgba(14, 18, 24, 0.30)'],
        [26, 8, 7, 'rgba(12, 16, 22, 0.36)'],
      ];
      for (const [pad, blurR, radius, col] of layers) {
        ctx.save();
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = blurR;
        ctx.beginPath();
        ctx.roundRect(pad, pad, s - pad * 2, s - pad * 2, radius);
        ctx.fill();
        ctx.restore();
      }
    },
    true,
    maxAniso,
    1,
  );
  buildingShadowTex.wrapS = THREE.ClampToEdgeWrapping;
  buildingShadowTex.wrapT = THREE.ClampToEdgeWrapping;
  textures.push(buildingShadowTex);

  // Road texture copy kept for backward compatibility in MaterialPalette interface
  const roadTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#8b8378';
      ctx.fillRect(0, 0, s, s);
    },
    true,
    maxAniso,
    1,
  );
  textures.push(roadTex);

  const materials: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const palette: MaterialPalette = {
    travertine: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: travertineSet.map,
          normalMap: travertineSet.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: travertineSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.02,
        }),
        { aoHeight: 0.52, aoStrength: 0.22, variation: 0.06, warmDust: 0.04 },
      ),
    ),
    marble: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xfbf7f0,
          map: marbleSet.map,
          normalMap: marbleSet.normalMap,
          normalScale: new THREE.Vector2(0.52, 0.52),
          roughnessMap: marbleSet.roughnessMap,
          roughness: 0.92,
          metalness: 0.05,
        }),
        { aoHeight: 0.48, aoStrength: 0.18, variation: 0.04, warmDust: 0.035 },
      ),
    ),
    stuccoWarm: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xdfb98e,
          map: plasterSet.map,
          normalMap: plasterSet.normalMap,
          normalScale: new THREE.Vector2(0.62, 0.62),
          roughnessMap: plasterSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.01,
        }),
        { aoHeight: 0.56, aoStrength: 0.22, variation: 0.07, warmDust: 0.04 },
      ),
    ),
    stuccoCream: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xefe3ce,
          map: plasterSet.map,
          normalMap: plasterSet.normalMap,
          normalScale: new THREE.Vector2(0.58, 0.58),
          roughnessMap: plasterSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.01,
        }),
        { aoHeight: 0.52, aoStrength: 0.2, variation: 0.06, warmDust: 0.035 },
      ),
    ),
    terracotta: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: roofSet.map,
          normalMap: roofSet.normalMap,
          normalScale: new THREE.Vector2(1.35, 1.35),
          roughnessMap: roofSet.roughnessMap,
          roughness: 0.96,
          metalness: 0.03,
        }),
        { aoHeight: 0.3, aoStrength: 0.12, variation: 0.08, warmDust: 0.055 },
      ),
    ),
    terracottaDark: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xc98a74,
          map: roofSet.map,
          normalMap: roofSet.normalMap,
          normalScale: new THREE.Vector2(1.35, 1.35),
          roughnessMap: roofSet.roughnessMap,
          roughness: 0.98,
          metalness: 0.03,
        }),
        { aoHeight: 0.3, aoStrength: 0.14, variation: 0.08, warmDust: 0.04 },
      ),
    ),
    timber: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xd9be9c,
          map: woodSet.map,
          normalMap: woodSet.normalMap,
          normalScale: new THREE.Vector2(1.1, 1.1),
          roughnessMap: woodSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.02,
        }),
        { aoHeight: 0.45, aoStrength: 0.22, variation: 0.07, warmDust: 0.04 },
      ),
    ),
    timberDark: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x9b7c5c,
          map: woodSet.map,
          normalMap: woodSet.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: woodSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.03,
        }),
        { aoHeight: 0.45, aoStrength: 0.24, variation: 0.07, warmDust: 0.03 },
      ),
    ),
    stoneDark: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xdad4ca,
          map: darkStoneSet.map,
          normalMap: darkStoneSet.normalMap,
          normalScale: new THREE.Vector2(1.2, 1.2),
          roughnessMap: darkStoneSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.04,
        }),
        { aoHeight: 0.56, aoStrength: 0.24, variation: 0.07, warmDust: 0.04 },
      ),
    ),
    roadStone: reg(
      new THREE.MeshStandardMaterial({
        color: 0xf4eee4,
        map: roadSet.map,
        normalMap: roadSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: roadSet.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    gold: reg(
      new THREE.MeshStandardMaterial({
        color: 0xf0d696,
        map: goldSet.map,
        normalMap: goldSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: goldSet.roughnessMap,
        roughness: 0.95,
        metalness: 0.72,
      }),
    ),
    bronze: reg(
      new THREE.MeshStandardMaterial({
        color: 0xb08652,
        map: goldSet.map,
        normalMap: goldSet.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: goldSet.roughnessMap,
        roughness: 1.0,
        metalness: 0.68,
      }),
    ),
    crimson: reg(
      new THREE.MeshStandardMaterial({
        color: 0x993432,
        map: clothSet.map,
        normalMap: clothSet.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: clothSet.roughnessMap,
        roughness: 0.96,
        metalness: 0.02,
      }),
    ),
    clothCream: reg(
      new THREE.MeshStandardMaterial({
        color: 0xf0e6d4,
        map: clothSet.map,
        normalMap: clothSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: clothSet.roughnessMap,
        roughness: 0.98,
        metalness: 0.01,
      }),
    ),
    waterPool: reg(
      new THREE.MeshStandardMaterial({
        color: 0x2e8da8,
        roughness: 0.16,
        metalness: 0.14,
        envMapIntensity: 0.95,
      }),
    ),
    wheatGold: reg(new THREE.MeshStandardMaterial({ color: 0xcfa444, roughness: 0.86, metalness: 0.01 })),
    foliageOlive: reg(new THREE.MeshStandardMaterial({ color: 0x5c7540, roughness: 0.88, metalness: 0.01 })),
    foliageCypress: reg(new THREE.MeshStandardMaterial({ color: 0x355430, roughness: 0.9, metalness: 0.01 })),
    vinePurple: reg(new THREE.MeshStandardMaterial({ color: 0x6b355c, roughness: 0.78, metalness: 0.02 })),
    ironMetal: reg(new THREE.MeshStandardMaterial({ color: 0x626a73, roughness: 0.42, metalness: 0.76 })),
    clayEarth: reg(new THREE.MeshStandardMaterial({ color: 0x9c603e, roughness: 0.93, metalness: 0.01 })),
    sandArena: reg(
      new THREE.MeshStandardMaterial({
        color: 0xd6c096,
        map: sandTex,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    fireGlow: reg(
      new THREE.MeshStandardMaterial({
        color: 0xff8a3c,
        emissive: 0xff621c,
        emissiveIntensity: 1.35,
        roughness: 0.42,
      }),
    ),
    windowDark: reg(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: windowTex,
        emissive: 0x2d1e10,
        emissiveIntensity: 0.28,
        roughness: 0.56,
        metalness: 0.1,
      }),
    ),
    brickRed: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: brickSet.map,
          normalMap: brickSet.normalMap,
          normalScale: new THREE.Vector2(1.2, 1.2),
          roughnessMap: brickSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.02,
        }),
        { aoHeight: 0.52, aoStrength: 0.22, variation: 0.07, warmDust: 0.04 },
      ),
    ),
    plasterOchre: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xd8a363,
          map: plasterSet.map,
          normalMap: plasterSet.normalMap,
          normalScale: new THREE.Vector2(0.62, 0.62),
          roughnessMap: plasterSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.01,
        }),
        { aoHeight: 0.54, aoStrength: 0.22, variation: 0.07, warmDust: 0.04 },
      ),
    ),
    copperPatina: reg(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: copperSet.map,
        normalMap: copperSet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: copperSet.roughnessMap,
        roughness: 1.0,
        metalness: 0.46,
      }),
    ),
    timberPlank: reg(
      enhanceArchitecturalMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xebd3b4,
          map: woodSet.map,
          normalMap: woodSet.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: woodSet.roughnessMap,
          roughness: 1.0,
          metalness: 0.02,
        }),
        { aoHeight: 0.42, aoStrength: 0.18, variation: 0.06, warmDust: 0.035 },
      ),
    ),
    coalDark: reg(new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.92, metalness: 0.08 })),
    canvasBlue: reg(
      new THREE.MeshStandardMaterial({
        color: 0x3b6c94,
        map: clothSet.map,
        normalMap: clothSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: clothSet.roughnessMap,
        roughness: 0.96,
        metalness: 0.02,
      }),
    ),
    canvasGold: reg(
      new THREE.MeshStandardMaterial({
        color: 0xd6a446,
        map: clothSet.map,
        normalMap: clothSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: clothSet.roughnessMap,
        roughness: 0.96,
        metalness: 0.04,
      }),
    ),
    contactShadow: reg(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      }),
    ),
    buildingShadow: reg(
      new THREE.MeshBasicMaterial({
        map: buildingShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    grassTex,
    fertileTex,
    sandTex,
    roadTex,
    terrainGrainTex,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };

  return palette;
}
