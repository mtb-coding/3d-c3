import type { ProvinceBiome } from '../game/types';
import { hash2D } from './terrainBlending';

export interface TreeVariant {
  isCypress: boolean;
  rotY: number;
  leanX: number;
  leanZ: number;
  hueShift: number;
  lightShift: number;
}

export interface RockVariant {
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleJitter: number;
  shoulderTallJitter: number;
  colorShift: number;
  shoulderColorShift: number;
}

/** Deterministic spatial seeding for interior trees so removing one tree never morphs neighbors. */
export function computeTreeVariant(
  tx: number,
  tz: number,
  subSlot: number,
  biome: ProvinceBiome,
): TreeVariant {
  const sx = tx * 3 + subSlot * 17;
  const sz = tz * 5 + subSlot * 31;
  const h0 = hash2D(sx + 11, sz + 7);
  const h1 = hash2D(sx + 43, sz + 19);
  const h2 = hash2D(sx + 79, sz + 53);
  const h3 = hash2D(sx + 107, sz + 89);

  return {
    isCypress: biome === 'mediterranean' && h0 < 0.34,
    rotY: h1 * Math.PI * 2,
    leanX: (Math.floor(h2 * 5) - 2) * 0.025,
    leanZ: (Math.floor(h3 * 5) - 2) * 0.025,
    hueShift: (Math.floor(h2 * 5) - 2) * 0.014,
    lightShift: (Math.floor(h3 * 3) - 1) * 0.035,
  };
}

/** Deterministic spatial seeding for interior rock outcrops keyed by tile coordinates (tx, tz). */
export function computeRockVariant(tx: number, tz: number): RockVariant {
  const h0 = hash2D(tx * 7 + 13, tz * 11 + 29);
  const h1 = hash2D(tx * 17 + 41, tz * 5 + 67);
  const h2 = hash2D(tx * 23 + 97, tz * 19 + 5);
  const h3 = hash2D(tx * 31 + 3, tz * 13 + 83);

  return {
    rotX: 0.04,
    rotY: h0 * Math.PI * 2,
    rotZ: -0.04,
    scaleJitter: 0.94 + h1 * 0.14,
    shoulderTallJitter: 0.72 + Math.floor(h2 * 3) * 0.12,
    colorShift: (Math.floor(h2 * 5) - 2) * 0.032,
    shoulderColorShift: (Math.floor(h3 * 4) - 1.5) * 0.028,
  };
}

/** Deterministic seeding for static off-map border trees keyed by sample index i. */
export function computeBorderTreeVariant(sampleIdx: number, biome: ProvinceBiome): TreeVariant {
  return {
    isCypress: biome === 'mediterranean' && sampleIdx % 3 === 0,
    rotY: sampleIdx * 1.37,
    leanX: ((sampleIdx % 5) - 2) * 0.025,
    leanZ: (((sampleIdx * 3) % 5) - 2) * 0.025,
    hueShift: ((sampleIdx % 5) - 2) * 0.014,
    lightShift: ((sampleIdx % 3) - 1) * 0.035,
  };
}

/** Deterministic seeding for static off-map border rocks keyed by sample index i. */
export function computeBorderRockVariant(sampleIdx: number): RockVariant {
  return {
    rotX: 0.04,
    rotY: sampleIdx * 1.31,
    rotZ: -0.04,
    scaleJitter: 1.0,
    shoulderTallJitter: 0.72 + (sampleIdx % 3) * 0.12,
    colorShift: ((sampleIdx % 5) - 2) * 0.032,
    shoulderColorShift: ((sampleIdx % 4) - 1.5) * 0.028,
  };
}
