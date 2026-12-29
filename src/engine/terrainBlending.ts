import type { AlpineSubtype, ProvinceBiome, TerrainType, TileData } from '../game/types';

export interface TerrainGridBuffers {
  gridSize: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  elev: Float32Array;
  water: Float32Array;
  fertile: Float32Array;
  forest: Float32Array;
  rock: Float32Array;
  coast: Float32Array;
  cliff: Float32Array;
  ramp: Float32Array;
  glacier: Float32Array;
  dune: Float32Array;
  maquis: Float32Array;
  pavedPad: Float32Array;
}

export const WATER_BED_ELEVATION = -0.23;

export function smoothstep01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/** Fast deterministic 2D integer hash in [0, 1). */
export function hash2D(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth cubic-interpolated 2D value noise in [0, 1). */
export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);

  const n00 = hash2D(ix, iz);
  const n10 = hash2D(ix + 1, iz);
  const n01 = hash2D(ix, iz + 1);
  const n11 = hash2D(ix + 1, iz + 1);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

/** Biome-authentic base RGB (0..255) for each terrain type, with unmistakable golden Caesar 3 farmland & cliff stone. */
export function getBiomeTerrainRgb(
  terrain: TerrainType,
  biome: ProvinceBiome,
  alpineSubtype: AlpineSubtype = 'temperate',
): [number, number, number] {
  if (biome === 'arid') {
    switch (terrain) {
      case 'fertile':
        return [108, 146, 52]; // Lush Nile floodplain farmland
      case 'coast':
        return [220, 188, 126];
      case 'water':
        return [20, 102, 122];
      case 'cliff':
        return [134, 90, 56];
      case 'ramp':
        return [196, 166, 114];
      case 'rock':
        return [154, 112, 74];
      case 'forest':
        return [122, 134, 68];
      case 'dune':
        return [222, 182, 116];
      case 'glacier':
        return [192, 224, 240];
      case 'maquis':
        return [132, 138, 72];
      default:
        return [204, 166, 106];
    }
  }
  if (biome === 'northern') {
    if (alpineSubtype === 'icy') {
      switch (terrain) {
        case 'fertile':
          return [136, 146, 98]; // Frosted hardy barley field
        case 'coast':
          return [168, 178, 186]; // Frosty shingle shore
        case 'water':
          return [22, 74, 112]; // Deep arctic fjord water
        case 'cliff':
          return [92, 104, 118]; // Glacial slate cliff
        case 'ramp':
          return [162, 174, 184];
        case 'rock':
          return [118, 130, 142];
        case 'forest':
          return [66, 94, 78]; // Snow-dusted conifer floor
        case 'glacier':
          return [184, 220, 238]; // Translucent blue-white glacier ice
        case 'dune':
          return [206, 198, 174];
        case 'maquis':
          return [94, 112, 92];
        default:
          return [168, 186, 188]; // Pale frosted tundra / snow-dusted meadow
      }
    }
    switch (terrain) {
      case 'fertile':
        return [144, 138, 56]; // Golden barley farmland meadow
      case 'coast':
        return [148, 143, 128];
      case 'water':
        return [24, 72, 98];
      case 'cliff':
        return [86, 92, 100];
      case 'ramp':
        return [156, 150, 136];
      case 'rock':
        return [108, 115, 122];
      case 'forest':
        return [58, 86, 52];
      case 'glacier':
        return [188, 222, 238];
      case 'dune':
        return [196, 178, 132];
      case 'maquis':
        return [84, 106, 68];
      default:
        return [84, 112, 66];
    }
  }
  // Mediterranean (classic Caesar 3 Tuscan/Italian palette with sunlit golden wheat farmland!)
  switch (terrain) {
    case 'fertile':
      return [164, 150, 60]; // Warm golden-ochre farmland meadow (unmistakable from green grass!)
    case 'coast':
      return [198, 174, 126];
    case 'water':
      return [24, 78, 102];
    case 'cliff':
      return [98, 90, 78];
    case 'ramp':
      return [184, 168, 136];
    case 'rock':
      return [116, 107, 94];
    case 'forest':
      return [72, 98, 48];
    case 'maquis':
      return [114, 126, 68]; // Sage-olive Mediterranean scrubland
    case 'glacier':
      return [192, 224, 240];
    case 'dune':
      return [216, 184, 122];
    default:
      return [102, 130, 66];
  }
}

function getShoreBankRgb(biome: ProvinceBiome, alpineSubtype: AlpineSubtype = 'temperate'): [number, number, number] {
  if (biome === 'arid') return [214, 180, 116];
  if (biome === 'northern') return alpineSubtype === 'icy' ? [164, 176, 186] : [136, 130, 114];
  return [184, 162, 118];
}

/** Update a single tile slot inside pre-packed terrain buffers after an edit or demolition. */
export function updateTerrainGridBufferTile(
  buffers: TerrainGridBuffers,
  tile: Pick<TileData, 'terrain' | 'elevation' | 'buildingId'>,
  index: number,
  biome: ProvinceBiome,
  alpineSubtype: AlpineSubtype = 'temperate',
  isPavedPad = false,
): void {
  // Cleared forest or maquis tiles under buildings/roads render as natural grass ground
  const visualTerrain: TerrainType =
    tile.buildingId && (tile.terrain === 'forest' || tile.terrain === 'maquis') ? 'grass' : tile.terrain;
  const [cr, cg, cb] = getBiomeTerrainRgb(visualTerrain, biome, alpineSubtype);
  buffers.r[index] = cr;
  buffers.g[index] = cg;
  buffers.b[index] = cb;

  const isWater = tile.terrain === 'water';
  buffers.elev[index] = isWater ? WATER_BED_ELEVATION : Math.max(0.02, tile.elevation);
  buffers.water[index] = isWater ? 1 : 0;
  buffers.fertile[index] = visualTerrain === 'fertile' ? 1 : 0;
  buffers.forest[index] = visualTerrain === 'forest' ? 1 : 0;
  buffers.rock[index] = visualTerrain === 'rock' && !tile.buildingId ? 1 : 0;
  buffers.coast[index] = visualTerrain === 'coast' ? 1 : 0;
  buffers.cliff[index] = visualTerrain === 'cliff' ? 1 : 0;
  buffers.ramp[index] = visualTerrain === 'ramp' ? 1 : 0;
  buffers.glacier[index] = visualTerrain === 'glacier' ? 1 : 0;
  buffers.dune[index] = visualTerrain === 'dune' ? 1 : 0;
  buffers.maquis[index] = visualTerrain === 'maquis' ? 1 : 0;
  buffers.pavedPad[index] = isPavedPad && !isWater && tile.terrain !== 'ramp' ? 1 : 0;
}

/** Pre-pack tile terrain attributes into flat typed arrays for fast bilinear sampling. */
export function prepareTerrainGridBuffers(
  tiles: readonly Pick<TileData, 'terrain' | 'elevation' | 'buildingId'>[],
  gridSize: number,
  biome: ProvinceBiome,
  alpineSubtype: AlpineSubtype = 'temperate',
  pavedPadMask?: Readonly<Uint8Array | Float32Array>,
): TerrainGridBuffers {
  const count = gridSize * gridSize;
  const buffers: TerrainGridBuffers = {
    gridSize,
    r: new Float32Array(count),
    g: new Float32Array(count),
    b: new Float32Array(count),
    elev: new Float32Array(count),
    water: new Float32Array(count),
    fertile: new Float32Array(count),
    forest: new Float32Array(count),
    rock: new Float32Array(count),
    coast: new Float32Array(count),
    cliff: new Float32Array(count),
    ramp: new Float32Array(count),
    glacier: new Float32Array(count),
    dune: new Float32Array(count),
    maquis: new Float32Array(count),
    pavedPad: new Float32Array(count),
  };

  for (let i = 0; i < count; i++) {
    updateTerrainGridBufferTile(
      buffers,
      tiles[i],
      i,
      biome,
      alpineSubtype,
      Boolean(pavedPadMask && pavedPadMask[i] > 0),
    );
  }

  return buffers;
}

/** Shared gentle shoreline domain warp so 3D water edge and painted sandy riverbank match 1:1. */
export function computeShoreWarp(fx: number, fz: number): [number, number] {
  const wx = (valueNoise2D(fx * 0.58 + 11.3, fz * 0.58 + 3.7) - 0.5) * 0.42;
  const wz = (valueNoise2D(fx * 0.58 + 47.1, fz * 0.58 + 29.4) - 0.5) * 0.42;
  return [wx, wz];
}

/**
 * Sample smoothly blended terrain height at continuous grid coordinates (fx, fz) in [0, gridSize].
 * Keeps lowlands & plateau hilltops level for buildings, curves riverbanks smoothly, and slopes natural ramps cleanly.
 */
export function sampleBlendedElevation(
  buffers: TerrainGridBuffers,
  fx: number,
  fz: number,
): number {
  const gs = buffers.gridSize;
  const maxIdx = gs - 1;

  // Check nearby cliff/ramp/plateau and paved-pad presence so hill escarpments, staircases & road cuts stay crisp
  const gxNear = Math.max(0, Math.min(maxIdx, Math.floor(fx)));
  const gzNear = Math.max(0, Math.min(maxIdx, Math.floor(fz)));
  const nearIdx = gzNear * gs + gxNear;

  // 1. Inside a paved road/plaza/roadblock tile: level terrain cleanly flush beneath the pavement (100% reversible!)
  if (buffers.pavedPad[nearIdx] > 0) {
    return Math.max(0.02, buffers.elev[nearIdx]) - 0.014;
  }

  // 2. Inspect immediate 3×3 neighborhood for adjacent paved pads so cliffs cut back inside retaining walls
  //    and river/sea beds drop cleanly behind waterfront stone quays
  const lx = fx - gxNear;
  const lz = fz - gzNear;
  const isWaterTile = buffers.water[nearIdx] > 0.5;
  const isRampTile = buffers.ramp[nearIdx] > 0.5;
  const thisLandElev = Math.max(0.02, buffers.elev[nearIdx]);

  let nearPavedPad = false;
  let minRetainingDist = 99;
  let retainingPadElev = thisLandElev;
  let minDropoffDist = 99;
  let minWaterPadDist = 99;

  for (let dz = -1; dz <= 1; dz++) {
    const nz = gzNear + dz;
    if (nz < 0 || nz > maxIdx) continue;
    const ez = dz < 0 ? lz : dz > 0 ? 1 - lz : 0;
    const rowOff = nz * gs;
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = gxNear + dx;
      if (nx < 0 || nx > maxIdx) continue;
      const nIdx = rowOff + nx;
      if (buffers.pavedPad[nIdx] <= 0) continue;

      nearPavedPad = true;
      const ex = dx < 0 ? lx : dx > 0 ? 1 - lx : 0;
      const d = Math.hypot(ex, ez);

      if (isWaterTile) {
        if (d < minWaterPadDist) minWaterPadDist = d;
      } else if (!isRampTile) {
        const padElev = Math.max(0.02, buffers.elev[nIdx]);
        const drop = padElev - thisLandElev;
        if (drop > 0.25 || (buffers.cliff[nearIdx] > 0 && drop > 0.12)) {
          if (d < minDropoffDist) {
            minDropoffDist = d;
          }
        } else if (
          (buffers.cliff[nearIdx] > 0 && drop <= 0.12) ||
          (buffers.rock[nearIdx] <= 0 && thisLandElev > padElev + 0.48)
        ) {
          if (d < minRetainingDist) {
            minRetainingDist = d;
            retainingPadElev = padElev;
          }
        }
      }
    }
  }

  // Water bordering a stone quay drops cleanly into the riverbed behind the quay face
  if (isWaterTile && minWaterPadDist <= 0.62) {
    return WATER_BED_ELEVATION;
  }

  // Cut back the front lip of elevated cliffs/rocks right inside the retaining wall stone footprint
  if (minRetainingDist <= 0.06) {
    return retainingPadElev - 0.014;
  }

  const isHillZone =
    nearPavedPad ||
    buffers.cliff[nearIdx] > 0 ||
    buffers.ramp[nearIdx] > 0 ||
    buffers.elev[nearIdx] > 0.35;

  const [swx, swz] = isHillZone ? [0, 0] : computeShoreWarp(fx, fz);
  const cx = fx + swx - 0.5;
  const cz = fz + swz - 0.5;

  const ix0 = Math.floor(cx);
  const iz0 = Math.floor(cz);
  const tx = smoothstep01(cx - ix0);
  const tz = smoothstep01(cz - iz0);

  const x0 = ix0 < 0 ? 0 : ix0 > maxIdx ? maxIdx : ix0;
  const x1 = ix0 + 1 < 0 ? 0 : ix0 + 1 > maxIdx ? maxIdx : ix0 + 1;
  const z0 = iz0 < 0 ? 0 : iz0 > maxIdx ? maxIdx : iz0;
  const z1 = iz0 + 1 < 0 ? 0 : iz0 + 1 > maxIdx ? maxIdx : iz0 + 1;

  const i00 = z0 * gs + x0;
  const i10 = z0 * gs + x1;
  const i01 = z1 * gs + x0;
  const i11 = z1 * gs + x1;

  const w00 = (1 - tx) * (1 - tz);
  const w10 = tx * (1 - tz);
  const w01 = (1 - tx) * tz;
  const w11 = tx * tz;

  const waterW =
    buffers.water[i00] * w00 +
    buffers.water[i10] * w10 +
    buffers.water[i01] * w01 +
    buffers.water[i11] * w11;

  const landElev =
    Math.max(0.02, buffers.elev[i00]) * w00 +
    Math.max(0.02, buffers.elev[i10]) * w10 +
    Math.max(0.02, buffers.elev[i01]) * w01 +
    Math.max(0.02, buffers.elev[i11]) * w11;

  let blended: number;
  if (waterW <= 0.08) {
    blended = landElev;
  } else if (waterW >= 0.88) {
    blended = WATER_BED_ELEVATION;
  } else {
    const bankT = smoothstep01((waterW - 0.08) / 0.8);
    blended = landElev + (WATER_BED_ELEVATION - landElev) * bankT;
  }

  // Smoothly ramp cliff/rock cutback inside the wall's rear earth-seal backing [0.06 .. 0.28]
  if (minRetainingDist < 0.28) {
    const cutFloor = retainingPadElev - 0.014;
    const cutT = smoothstep01((minRetainingDist - 0.06) / 0.22);
    return cutFloor + (blended - cutFloor) * cutT;
  }

  // Drop lower slope cleanly below cliff-top drop-off substructions so earth doesn't jut past the wall face
  if (minDropoffDist < 0.36 && blended > thisLandElev) {
    const dropT = smoothstep01((minDropoffDist - 0.08) / 0.28);
    return thisLandElev + (blended - thisLandElev) * dropT;
  }

  return blended;
}

/**
 * Synthesize a seamless, domain-warped, painterly blended RGBA terrain texture
 * where pixel (px, py) maps 1:1 to grid (fx, fz) in [0, gridSize] (py=0 -> north fz=0).
 */
export function paintBlendedTerrainPixels(
  buffers: TerrainGridBuffers,
  biome: ProvinceBiome,
  texSize: number,
  outPixels: Uint8ClampedArray,
  alpineSubtype: AlpineSubtype = 'temperate',
): void {
  paintBlendedTerrainRegion(buffers, biome, texSize, outPixels, 0, 0, texSize - 1, texSize - 1, alpineSubtype);
}

/**
 * Repaint only the pixel sub-rectangle [minPx..maxPx] x [minPy..maxPy] of the blended terrain texture.
 * With a +-2.2-tile margin around changed tiles, output matches full repaint byte-for-byte.
 */
export function paintBlendedTerrainRegion(
  buffers: TerrainGridBuffers,
  biome: ProvinceBiome,
  texSize: number,
  outPixels: Uint8ClampedArray,
  minPx: number,
  minPy: number,
  maxPx: number,
  maxPy: number,
  alpineSubtype: AlpineSubtype = 'temperate',
): void {
  const gs = buffers.gridSize;
  const maxIdx = gs - 1;
  const invTex = gs / texSize;
  const xStart = Math.max(0, Math.min(texSize - 1, minPx));
  const xEnd = Math.max(xStart, Math.min(texSize - 1, maxPx));
  const yStart = Math.max(0, Math.min(texSize - 1, minPy));
  const yEnd = Math.max(yStart, Math.min(texSize - 1, maxPy));

  const rBuf = buffers.r;
  const gBuf = buffers.g;
  const bBuf = buffers.b;
  const waterBuf = buffers.water;
  const fertileBuf = buffers.fertile;
  const forestBuf = buffers.forest;
  const rockBuf = buffers.rock;
  const coastBuf = buffers.coast;
  const cliffBuf = buffers.cliff;
  const rampBuf = buffers.ramp;
  const glacierBuf = buffers.glacier;
  const duneBuf = buffers.dune;
  const maquisBuf = buffers.maquis;
  const isIcyAlpine = biome === 'northern' && alpineSubtype === 'icy';

  const [bankR, bankG, bankB] = getShoreBankRgb(biome, alpineSubtype);
  const [bedR, bedG, bedB] = getBiomeTerrainRgb('water', biome, alpineSubtype);

  for (let py = yStart; py <= yEnd; py++) {
    const fz = (py + 0.5) * invTex;
    let ptr = (py * texSize + xStart) * 4;
    for (let px = xStart; px <= xEnd; px++) {
      const fx = (px + 0.5) * invTex;

      // 1. Shoreline-locked water weight (matches 3D sloped riverbanks 1:1)
      const [swx, swz] = computeShoreWarp(fx, fz);
      const wcx = fx + swx - 0.5;
      const wcz = fz + swz - 0.5;
      const wix0 = Math.floor(wcx);
      const wiz0 = Math.floor(wcz);
      const wtx = smoothstep01(wcx - wix0);
      const wtz = smoothstep01(wcz - wiz0);

      const wx0 = wix0 < 0 ? 0 : wix0 > maxIdx ? maxIdx : wix0;
      const wx1 = wix0 + 1 < 0 ? 0 : wix0 + 1 > maxIdx ? maxIdx : wix0 + 1;
      const wz0 = wiz0 < 0 ? 0 : wiz0 > maxIdx ? maxIdx : wiz0;
      const wz1 = wiz0 + 1 < 0 ? 0 : wiz0 + 1 > maxIdx ? maxIdx : wiz0 + 1;

      const wi00 = wz0 * gs + wx0;
      const wi10 = wz0 * gs + wx1;
      const wi01 = wz1 * gs + wx0;
      const wi11 = wz1 * gs + wx1;

      const ww00 = (1 - wtx) * (1 - wtz);
      const ww10 = wtx * (1 - wtz);
      const ww01 = (1 - wtx) * wtz;
      const ww11 = wtx * wtz;

      const shoreWaterW =
        waterBuf[wi00] * ww00 +
        waterBuf[wi10] * ww10 +
        waterBuf[wi01] * ww01 +
        waterBuf[wi11] * ww11;

      const nearCliffOrRamp =
        cliffBuf[wi00] * ww00 +
        cliffBuf[wi10] * ww10 +
        cliffBuf[wi01] * ww01 +
        cliffBuf[wi11] * ww11 +
        rampBuf[wi00] * ww00 +
        rampBuf[wi10] * ww10 +
        rampBuf[wi01] * ww01 +
        rampBuf[wi11] * ww11;

      // 2. Rich 2-octave domain warp for organic inland biome transitions (grass/fertile/forest/rock)
      // Damped smoothly near water, cliff walls, and stone stairs so structural geometry stays aligned
      const damp = Math.min(1, shoreWaterW * 1.4 + nearCliffOrRamp * 1.1);
      const inlandFactor = 1 - smoothstep01(damp);
      const macroX = (valueNoise2D(fx * 0.52 + 7.2, fz * 0.52 + 19.8) - 0.5) * 0.88;
      const macroZ = (valueNoise2D(fx * 0.52 + 63.4, fz * 0.52 + 41.1) - 0.5) * 0.88;
      const mesoX = (valueNoise2D(fx * 1.55 + 101.7, fz * 1.55 + 13.5) - 0.5) * 0.34;
      const mesoZ = (valueNoise2D(fx * 1.55 + 27.9, fz * 1.55 + 88.2) - 0.5) * 0.34;

      const sx = fx + swx * (1 - inlandFactor) * (1 - Math.min(1, nearCliffOrRamp)) + (macroX + mesoX) * inlandFactor;
      const sz = fz + swz * (1 - inlandFactor) * (1 - Math.min(1, nearCliffOrRamp)) + (macroZ + mesoZ) * inlandFactor;

      const cx = sx - 0.5;
      const cz = sz - 0.5;
      const ix0 = Math.floor(cx);
      const iz0 = Math.floor(cz);
      const tx = smoothstep01(cx - ix0);
      const tz = smoothstep01(cz - iz0);

      const x0 = ix0 < 0 ? 0 : ix0 > maxIdx ? maxIdx : ix0;
      const x1 = ix0 + 1 < 0 ? 0 : ix0 + 1 > maxIdx ? maxIdx : ix0 + 1;
      const z0 = iz0 < 0 ? 0 : iz0 > maxIdx ? maxIdx : iz0;
      const z1 = iz0 + 1 < 0 ? 0 : iz0 + 1 > maxIdx ? maxIdx : iz0 + 1;

      const i00 = z0 * gs + x0;
      const i10 = z0 * gs + x1;
      const i01 = z1 * gs + x0;
      const i11 = z1 * gs + x1;

      const w00 = (1 - tx) * (1 - tz);
      const w10 = tx * (1 - tz);
      const w01 = (1 - tx) * tz;
      const w11 = tx * tz;

      const lw00 = w00 * (1 - waterBuf[i00]);
      const lw10 = w10 * (1 - waterBuf[i10]);
      const lw01 = w01 * (1 - waterBuf[i01]);
      const lw11 = w11 * (1 - waterBuf[i11]);
      const landSum = lw00 + lw10 + lw01 + lw11;

      let cr: number;
      let cg: number;
      let cb: number;
      let fertileW = 0;
      let forestW = 0;
      let rockW = 0;
      let coastW = 0;
      let cliffW = 0;
      let glacierW = 0;
      let duneW = 0;
      let maquisW = 0;

      if (landSum > 0.001) {
        const invLand = 1 / landSum;
        cr = (rBuf[i00] * lw00 + rBuf[i10] * lw10 + rBuf[i01] * lw01 + rBuf[i11] * lw11) * invLand;
        cg = (gBuf[i00] * lw00 + gBuf[i10] * lw10 + gBuf[i01] * lw01 + gBuf[i11] * lw11) * invLand;
        cb = (bBuf[i00] * lw00 + bBuf[i10] * lw10 + bBuf[i01] * lw01 + bBuf[i11] * lw11) * invLand;

        fertileW =
          (fertileBuf[i00] * lw00 + fertileBuf[i10] * lw10 + fertileBuf[i01] * lw01 + fertileBuf[i11] * lw11) *
          invLand;
        forestW =
          (forestBuf[i00] * lw00 + forestBuf[i10] * lw10 + forestBuf[i01] * lw01 + forestBuf[i11] * lw11) *
          invLand;
        rockW =
          (rockBuf[i00] * lw00 + rockBuf[i10] * lw10 + rockBuf[i01] * lw01 + rockBuf[i11] * lw11) * invLand;
        coastW =
          (coastBuf[i00] * lw00 + coastBuf[i10] * lw10 + coastBuf[i01] * lw01 + coastBuf[i11] * lw11) * invLand;
        cliffW =
          (cliffBuf[i00] * lw00 + cliffBuf[i10] * lw10 + cliffBuf[i01] * lw01 + cliffBuf[i11] * lw11) * invLand;
        glacierW =
          (glacierBuf[i00] * lw00 + glacierBuf[i10] * lw10 + glacierBuf[i01] * lw01 + glacierBuf[i11] * lw11) *
          invLand;
        duneW =
          (duneBuf[i00] * lw00 + duneBuf[i10] * lw10 + duneBuf[i01] * lw01 + duneBuf[i11] * lw11) * invLand;
        maquisW =
          (maquisBuf[i00] * lw00 + maquisBuf[i10] * lw10 + maquisBuf[i01] * lw01 + maquisBuf[i11] * lw11) *
          invLand;
      } else {
        cr = bedR;
        cg = bedG;
        cb = bedB;
      }

      // 3. Natural painterly macro rolling meadow variation (crisp micro-grain added in GPU detail shader)
      const macroRoll = (valueNoise2D(fx * 0.22 + 5.1, fz * 0.22 + 8.3) - 0.5) * 16;
      const midRoll = (valueNoise2D(fx * 0.85 + 17.4, fz * 0.85 + 31.2) - 0.5) * 10;

      cr += macroRoll * 0.9 + midRoll * 0.8;
      cg += macroRoll * 1.05 + midRoll * 0.95;
      cb += macroRoll * 0.58 + midRoll * 0.52;

      // Icy Alpine snowdrift frosting patches across open tundra
      if (isIcyAlpine && glacierW < 0.45 && rockW < 0.3 && cliffW < 0.3 && shoreWaterW < 0.15) {
        const drift = valueNoise2D(fx * 0.44 + 19.3, fz * 0.44 + 41.7);
        if (drift > 0.56) {
          const dMix = smoothstep01((drift - 0.56) / 0.26) * 0.62 * (1 - forestW * 0.55);
          cr += (234 - cr) * dMix;
          cg += (242 - cg) * dMix;
          cb += (248 - cb) * dMix;
        }
      }

      // Golden wild-grain farmland sunlit rolling warmth
      if (fertileW > 0.02) {
        const meadowWave = (valueNoise2D(fx * 1.55 + 13.7, fz * 1.55 + 77.3) - 0.42) * fertileW;
        cr += 16 * meadowWave;
        cg += 12 * meadowWave;
        cb -= 8 * meadowWave;
      }

      // Woodland floor subtle dappled canopy moss shade
      if (forestW > 0.02) {
        const canopy = (valueNoise2D(fx * 1.8 + 52.3, fz * 1.8 + 18.9) - 0.55) * 14 * forestW;
        cr += canopy * 0.9;
        cg += canopy * 0.85;
        cb += canopy * 0.55;
      }

      // Rocky scree & cliff limestone strata shading
      if (rockW > 0.02 || cliffW > 0.02) {
        const w = Math.min(1, rockW + cliffW);
        const strata = (valueNoise2D(fx * 3.1 + 33.1, fz * 3.1 + 61.9) - 0.5) * 24 * w;
        cr += strata;
        cg += strata * 0.95;
        cb += strata * 0.9;
      }

      // Glacial ice ridges & crystalline blue crevasse streaks
      if (glacierW > 0.02) {
        const crevasse = valueNoise2D(fx * 1.65 + fz * 0.55 + 9.2, fz * 2.8 - fx * 0.4 + 27.1);
        const highlight = (crevasse - 0.48) * 44 * glacierW;
        cr += highlight * 0.85;
        cg += highlight * 0.95;
        cb += highlight * 1.1;
        if (crevasse < 0.34) {
          const blueDeep = smoothstep01((0.34 - crevasse) / 0.24) * glacierW;
          cr -= 36 * blueDeep;
          cg -= 14 * blueDeep;
          cb += 12 * blueDeep;
        }
      }

      // Wind-swept sand dune ripples
      if (duneW > 0.02) {
        const wave = Math.sin(fx * 2.6 + fz * 1.9 + valueNoise2D(fx * 0.45, fz * 0.45) * 4.2);
        const ripple = wave * 18 * duneW;
        cr += ripple;
        cg += ripple * 0.84;
        cb += ripple * 0.54;
      }

      // Mediterranean maquis garrigue & pale limestone flecks
      if (maquisW > 0.02) {
        const fleck = valueNoise2D(fx * 2.9 + 73.1, fz * 2.9 + 11.4);
        const tone = (fleck - 0.5) * 18 * maquisW;
        cr += tone * 0.95;
        cg += tone * 0.9;
        cb += tone * 0.72;
        if (fleck > 0.74) {
          const limestone = smoothstep01((fleck - 0.74) / 0.18) * 0.35 * maquisW;
          cr += (196 - cr) * limestone;
          cg += (186 - cg) * limestone;
          cb += (164 - cb) * limestone;
        }
      }

      // Soft warm coastal sand ripples
      if (coastW > 0.02) {
        const ripple = (valueNoise2D(fx * 2.4 + 4.4, fz * 1.1 + 22.1) - 0.5) * 10 * coastW;
        cr += ripple;
        cg += ripple * 0.9;
        cb += ripple * 0.7;
      }

      // 4. Visible sandy/silty riverbank & wet shoreline transition hugging the 3D water edge
      if (shoreWaterW > 0.015) {
        const bankNoise = (valueNoise2D(fx * 2.8 + 14.2, fz * 2.8 + 9.7) - 0.5) * 0.06;
        const sw = shoreWaterW + bankNoise;
        if (sw > 0.02) {
          const sandMix = smoothstep01((sw - 0.02) / 0.24) * 0.82;
          cr = cr + (bankR - cr) * sandMix;
          cg = cg + (bankG - cg) * sandMix;
          cb = cb + (bankB - cb) * sandMix;
        }
        if (sw > 0.24) {
          const wetMix = smoothstep01((sw - 0.24) / 0.44);
          cr = cr + (bedR - cr) * wetMix;
          cg = cg + (bedG - cg) * wetMix;
          cb = cb + (bedB - cb) * wetMix;
        }
      }

      outPixels[ptr++] = cr < 0 ? 0 : cr > 255 ? 255 : cr;
      outPixels[ptr++] = cg < 0 ? 0 : cg > 255 ? 255 : cg;
      outPixels[ptr++] = cb < 0 ? 0 : cb > 255 ? 255 : cb;
      outPixels[ptr++] = 255;
    }
  }
}
