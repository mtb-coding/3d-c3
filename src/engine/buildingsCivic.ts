import * as THREE from 'three';
import { PATRICIAN_MIN_TIER } from '../game/catalog';
import type { BuildingType } from '../game/types';
import type { MaterialPalette } from './materials';
import { createSculptedLionMesh, type LionMaterialSet } from './animalMeshes';
import {
  addAmphora,
  addBanner,
  addBrazier,
  addChimneyStack,
  addColumns,
  addCorniceBand,
  addCypress,
  addDoorway,
  addPedimentFront,
  addPottedPlanter,
  addRibbedDome,
  addRomanStatue,
  addSmokePuff,
  addStripedAwning,
  addTimberCrane,
  addWindowRow,
  box,
  cone,
  cyl,
  dome,
  hipRoof,
  pitchedRoof,
  romanArchWall,
  S,
} from './archHelpers';

import {
  RAMP_HUB_BACK_Z,
  RAMP_HUB_FRONT_Z,
  RAMP_HUB_HALF_X,
  RAMP_JUNCTION_HUB_RATIO,
  resolveRampSideConnections,
  type BridgeRampInfo,
  type PairedRampApronInfo,
} from './bridgeElevation';
import {
  buildCoveredBridge2x1Mesh,
  buildCoveredBridge2x2Mesh,
  buildGarden2x1Mesh,
  buildGarden3x3Mesh,
  buildLowBridge2x1Mesh,
  buildLowBridge2x2Mesh,
  buildStoneBridge2x1Mesh,
  buildStoneBridge2x2Mesh,
} from './proposedModels';
import { addRoadEdgeWalls, type RoadEdgeWallsInfo } from './roadEdgeWalls';

export interface CivicMeshExtra {
  watered?: boolean;
  hasAqueduct?: boolean;
  aqueductConnMask?: number;
  bridgeRamp?: BridgeRampInfo | null;
  pairedRampApron?: PairedRampApronInfo | null;
  edgeWalls?: RoadEdgeWallsInfo | null;
  onPlaza?: boolean;
  sizeX?: number;
  sizeZ?: number;
}

/** Shared vertical alignment constants so Aqueducts, Road Arches & Reservoirs join seamlessly */
const AQ_CORNICE_Y = 1.94;
const AQ_WATER_Y = 2.05;
const AQ_WALL_Y = 2.08;
const AQ_WALL_H = 0.2;

/** Builds a compact, lively Roman performer figure (actor or gladiator) for animated venue interiors */
function buildVenuePerformer(
  mat: MaterialPalette,
  tunicMat: THREE.Material,
  kind: 'actor' | 'gladiator',
): THREE.Group {
  const fig = new THREE.Group();
  fig.add(cyl(0.08, 0.105, 0.34, 7, tunicMat, 0, 0.2, 0));
  fig.add(cyl(0.06, 0.06, 0.12, 7, mat.clothCream, 0, 0.44, 0));
  // Left & right arms
  const armL = box(0.045, 0.22, 0.045, tunicMat, -0.12, 0.3, 0.02, false);
  armL.name = 'armL';
  const armR = box(0.045, 0.22, 0.045, tunicMat, 0.12, 0.3, 0.02, false);
  armR.name = 'armR';
  fig.add(armL, armR);
  if (kind === 'gladiator') {
    // Bronze crested helmet, round shield & gladius blade
    fig.add(cyl(0.068, 0.064, 0.08, 7, mat.bronze, 0, 0.49, 0));
    fig.add(box(0.03, 0.08, 0.12, mat.crimson, 0, 0.56, 0, false));
    const shield = cyl(0.11, 0.11, 0.03, 8, mat.bronze, -0.16, 0.28, 0.07);
    shield.rotation.x = Math.PI / 2;
    fig.add(shield);
    const blade = box(0.028, 0.03, 0.24, mat.marble, 0.15, 0.29, 0.14, false);
    blade.name = 'weapon';
    fig.add(blade);
  } else {
    // Theatrical dramatic mask & draped crimson/gold sash
    fig.add(box(0.14, 0.09, 0.14, mat.gold, 0, 0.33, 0, false));
  }
  return fig;
}

function getPaletteLionMats(mat: MaterialPalette): LionMaterialSet {
  return {
    coat: mat.wheatGold,
    belly: mat.clothCream,
    mane: mat.clayEarth,
    maneDark: mat.timberDark,
    nose: mat.coalDark,
    eye: mat.gold,
    paw: mat.timberDark,
  };
}

/** Builds a sculpted prowling Roman arena lion for the Colosseum show */
function buildArenaLion(mat: MaterialPalette): THREE.Group {
  return createSculptedLionMesh({
    scale: 0.88,
    sharedGeos: false,
    materials: getPaletteLionMats(mat),
  });
}

/**
 * Shared 2×2 Thick Roman Fortress Wall Bastion (4×4 world units, rampart deck flush at y = 1.88).
 * Uses an 8-bit perimeter mask (bits 0..1 N, 2..3 E, 4..5 S, 6..7 W) so connected edges stay open
 * for patrolling sentinels while exposed outer edges get stone parapets, merlons, and crimson legion shields.
 */
function addThickBastionBase(g: THREE.Group, mat: MaterialPalette, connMask: number): void {
  const n0 = (connMask & 1) !== 0; // NW half-edge
  const n1 = (connMask & 2) !== 0; // NE half-edge
  const e0 = (connMask & 4) !== 0; // EN half-edge
  const e1 = (connMask & 8) !== 0; // ES half-edge
  const s0 = (connMask & 16) !== 0; // SW half-edge
  const s1 = (connMask & 32) !== 0; // SE half-edge
  const w0 = (connMask & 64) !== 0; // WN half-edge
  const w1 = (connMask & 128) !== 0; // WS half-edge
  const sub = S * 0.5; // 1.2 world units (half-edge center on a 2*S = 4.8 bastion)

  // Battered dark stone plinth, thick travertine ashlar fortress core & flush rampart promenade deck (top = 1.88)
  g.add(box(4.74, 0.24, 4.74, mat.stoneDark, 0, 0.12, 0));
  g.add(box(4.66, 1.56, 4.66, mat.travertine, 0, 1.02, 0));
  g.add(box(4.72, 0.08, 4.72, mat.stoneDark, 0, 1.84, 0));
  g.add(box(4.22, 0.016, 4.22, mat.timberPlank, 0, 1.874, 0, false));

  // Corner buttress pilasters only when at least one adjacent half-edge is exposed (keeps welded corners flush)
  const pilasterSpecs: [boolean, number, number][] = [
    [!n0 || !w0, -2.24, -2.24],
    [!n1 || !e0, 2.24, -2.24],
    [!s0 || !w1, -2.24, 2.24],
    [!s1 || !e1, 2.24, 2.24],
  ];
  for (const [show, cx, cz] of pilasterSpecs) {
    if (show) {
      g.add(box(0.28, 1.82, 0.28, mat.stoneDark, cx, 0.91, cz));
    }
  }

  const addHalfEdge = (connected: boolean, isNS: boolean, outerSign: -1 | 1, shift: number) => {
    if (connected) {
      // Seamless flush bridge lip right up to tile edge ±2.40 (zero gap, zero coplanar overlap)
      g.add(
        box(
          isNS ? S - 0.02 : 0.14,
          1.56,
          isNS ? 0.14 : S - 0.02,
          mat.travertine,
          isNS ? shift : outerSign * 2.33,
          1.02,
          isNS ? outerSign * 2.33 : shift,
        ),
      );
      g.add(
        box(
          isNS ? S - 0.02 : 0.12,
          0.24,
          isNS ? 0.12 : S - 0.02,
          mat.stoneDark,
          isNS ? shift : outerSign * 2.34,
          0.12,
          isNS ? outerSign * 2.34 : shift,
        ),
      );
      g.add(
        box(
          isNS ? S - 0.02 : 0.12,
          0.08,
          isNS ? 0.12 : S - 0.02,
          mat.stoneDark,
          isNS ? shift : outerSign * 2.34,
          1.84,
          isNS ? outerSign * 2.34 : shift,
        ),
      );
      g.add(
        box(
          isNS ? S - 0.06 : 0.3,
          0.016,
          isNS ? 0.3 : S - 0.06,
          mat.timberPlank,
          isNS ? shift : outerSign * 2.25,
          1.874,
          isNS ? outerSign * 2.25 : shift,
          false,
        ),
      );
      return;
    }

    // Exposed outer parapet curb + 2 bold merlons + mounted Roman legion shield
    const px = isNS ? shift : outerSign * 2.24;
    const pz = isNS ? outerSign * 2.24 : shift;
    g.add(box(isNS ? S - 0.06 : 0.2, 0.22, isNS ? 0.2 : S - 0.06, mat.travertine, px, 1.99, pz));
    for (const mShift of [-0.56, 0.56]) {
      const mx = isNS ? shift + mShift : outerSign * 2.24;
      const mz = isNS ? outerSign * 2.24 : shift + mShift;
      g.add(box(isNS ? 0.48 : 0.24, 0.28, isNS ? 0.24 : 0.48, mat.travertine, mx, 2.24, mz));
    }

    const sx = isNS ? shift : outerSign * 2.36;
    const sz = isNS ? outerSign * 2.36 : shift;
    const sh = cyl(0.32, 0.32, 0.06, 8, mat.crimson, sx, 1.24, sz);
    sh.rotation.set(isNS ? Math.PI / 2 : 0, 0, isNS ? 0 : Math.PI / 2);
    g.add(sh);
    const boss = box(
      isNS ? 0.1 : 0.08,
      0.1,
      isNS ? 0.08 : 0.1,
      mat.gold,
      isNS ? shift : outerSign * 2.4,
      1.24,
      isNS ? outerSign * 2.4 : shift,
      false,
    );
    g.add(boss);
  };

  addHalfEdge(n0, true, -1, -sub);
  addHalfEdge(n1, true, -1, sub);
  addHalfEdge(s0, true, 1, -sub);
  addHalfEdge(s1, true, 1, sub);
  addHalfEdge(w0, false, -1, -sub);
  addHalfEdge(w1, false, -1, sub);
  addHalfEdge(e0, false, 1, -sub);
  addHalfEdge(e1, false, 1, sub);

  // Corner merlon capstones on exposed outer corners
  const corners: [boolean, number, number][] = [
    [!n0 && !w0, -2.24, -2.24],
    [!n1 && !e0, 2.24, -2.24],
    [!s0 && !w1, -2.24, 2.24],
    [!s1 && !e1, 2.24, 2.24],
  ];
  for (const [open, cx, cz] of corners) {
    if (open) {
      g.add(box(0.32, 0.3, 0.32, mat.stoneDark, cx, 2.25, cz));
    }
  }
}

/** Builds a racing faction chariot + twin horses facing +Z for the animated Hippodrome track */
function buildRacingChariot(mat: MaterialPalette, factionMat: THREE.Material): THREE.Group {
  const ch = new THREE.Group();
  // Chariot cab + charioteer
  ch.add(box(0.38, 0.34, 0.46, factionMat, 0, 0.24, -0.34));
  ch.add(cyl(0.06, 0.07, 0.24, 6, factionMat, 0, 0.46, -0.36));
  ch.add(cyl(0.048, 0.048, 0.09, 6, mat.gold, 0, 0.62, -0.36));
  // Spoked bronze wheels
  for (const wx of [-0.23, 0.23]) {
    const wh = cyl(0.18, 0.18, 0.05, 8, mat.bronze, wx, 0.18, -0.34);
    wh.rotation.z = Math.PI / 2;
    ch.add(wh);
  }
  // Yoke pole & twin galloping horses
  ch.add(box(0.06, 0.05, 0.68, mat.timberDark, 0, 0.22, 0.08, false));
  for (const [hx, horseMat] of [[-0.14, mat.clothCream], [0.14, mat.timber]] as [number, THREE.Material][]) {
    ch.add(box(0.18, 0.24, 0.56, horseMat, hx, 0.26, 0.42));
    ch.add(box(0.12, 0.2, 0.16, horseMat, hx, 0.42, 0.66));
  }
  return ch;
}

/**
 * Watertight trapezoidal ramp prism spanning Z in [-depth/2, +depth/2] and X in [-width/2, +width/2].
 * Bottom rests flat at `baseY`; top slopes smoothly from `startY` at +depth/2 up to `endY` at -depth/2.
 * Includes world-scaled UVs and crisp outward face normals with zero coplanar overlap.
 */
function buildSlopedRampPrism(
  width: number,
  depth: number,
  baseY: number,
  startY: number,
  endY: number,
  mat: THREE.Material,
  x = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const hw = width / 2;
  const hd = depth / 2;
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    uLen: number,
    vLen: number,
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    const us = uLen / 2.2;
    const vs = vLen / 2.2;
    uvs.push(0, 0, us, 0, us, vs, 0, 0, us, vs, 0, vs);
  };

  const p000: [number, number, number] = [-hw, baseY, hd];
  const p100: [number, number, number] = [hw, baseY, hd];
  const p101: [number, number, number] = [hw, baseY, -hd];
  const p001: [number, number, number] = [-hw, baseY, -hd];

  const p010: [number, number, number] = [-hw, startY, hd];
  const p110: [number, number, number] = [hw, startY, hd];
  const p111: [number, number, number] = [hw, endY, -hd];
  const p011: [number, number, number] = [-hw, endY, -hd];

  const slopeLen = Math.hypot(depth, endY - startY);
  // Top sloped surface (CCW looking from +Y)
  pushQuad(p010, p110, p111, p011, width, slopeLen);
  // Left side wall (-X)
  pushQuad(p001, p000, p010, p011, depth, Math.max(startY, endY) - baseY);
  // Right side wall (+X)
  pushQuad(p100, p101, p111, p110, depth, Math.max(startY, endY) - baseY);
  // High end wall (-Z, facing bridge)
  pushQuad(p101, p001, p011, p111, width, endY - baseY);
  // Low end wall (+Z, facing flat road)
  pushQuad(p000, p100, p110, p010, width, startY - baseY);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, 0, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

type Vec3 = [number, number, number];

function mirrorQuadX(a: Vec3, b: Vec3, c: Vec3, d: Vec3): [Vec3, Vec3, Vec3, Vec3] {
  return [
    [-d[0], d[1], d[2]],
    [-c[0], c[1], c[2]],
    [-b[0], b[1], b[2]],
    [-a[0], a[1], a[2]],
  ];
}

/**
 * Builds a watertight convex quadrilateral prism from four top corners ordered CCW
 * when viewed from +Y, extruded vertically down to baseY.
 */
function buildQuadPrism(
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
  baseY: number,
  mat: THREE.Material,
  castShadow: boolean,
  tileUv = false,
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushQuad = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, uv0: [number, number], uv1: [number, number], uv2: [number, number], uv3: [number, number]) => {
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    uvs.push(...uv0, ...uv1, ...uv2, ...uv0, ...uv2, ...uv3);
  };
  const edgeLen = (p0: Vec3, p1: Vec3) =>
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const pushSide = (bot0: Vec3, bot1: Vec3, top1: Vec3, top0: Vec3) => {
    const u = edgeLen(bot0, bot1) / 2.2;
    const v = Math.max(edgeLen(bot0, top0), edgeLen(bot1, top1)) / 2.2;
    pushQuad(bot0, bot1, top1, top0, [0, 0], [u, 0], [u, v], [0, v]);
  };

  if (tileUv) {
    const uv = (p: Vec3): [number, number] => [(p[0] + S / 2) / S, (p[2] + S / 2) / S];
    pushQuad(a, b, c, d, uv(a), uv(b), uv(c), uv(d));
  } else {
    const u = edgeLen(a, b) / 2.2;
    const v = Math.max(edgeLen(a, d), edgeLen(b, c)) / 2.2;
    pushQuad(a, b, c, d, [0, 0], [u, 0], [u, v], [0, v]);
  }

  const botA: Vec3 = [a[0], baseY, a[2]];
  const botB: Vec3 = [b[0], baseY, b[2]];
  const botC: Vec3 = [c[0], baseY, c[2]];
  const botD: Vec3 = [d[0], baseY, d[2]];
  pushSide(botA, botB, b, a);
  pushSide(botB, botC, c, b);
  pushSide(botC, botD, d, c);
  pushSide(botD, botA, a, d);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** Builds a smooth 6-segment curved 90° L-turn bridge approach ramp (side road -> bridge end) */
function buildCurvedTurnRamp(
  rg: THREE.Group,
  mat: MaterialPalette,
  hasLeft: boolean,
  isPlaza: boolean,
  isWood: boolean,
  startY: number,
  endY: number,
  roadW: number,
  baseThick: number,
  wallMat: THREE.Material,
  roadMat: THREE.Material,
  curbMat: THREE.Material,
  skipBollards = false,
): void {
  const sx = hasLeft ? -1 : 1;
  const halfTile = S / 2;
  const cx = sx * halfTile;
  const cz = -halfTile;
  const rampHalf = roadW / 2;
  const rampCurbW = isWood ? 0.13 : 0.19;
  const curbStartH = isPlaza ? 0.18 : 0.15;
  const curbEndH = endY + 0.16;
  const SEGMENTS = 12;

  const pt = (r: number, theta: number, y: number): Vec3 => [
    cx - sx * r * Math.sin(theta),
    y,
    cz + r * Math.cos(theta),
  ];

  const buildRibbon = (
    r0Fn: (t: number) => number,
    r1Fn: (t: number) => number,
    topFn: (t: number) => number,
    botFn: (t: number) => number,
    ribbonMat: THREE.Material,
    castShadow: boolean,
    isDeck: boolean,
  ): THREE.Mesh => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const pushTri = (
      p0: Vec3,
      p1: Vec3,
      p2: Vec3,
      uv0: [number, number],
      uv1: [number, number],
      uv2: [number, number],
    ) => {
      positions.push(...p0, ...p1, ...p2);
      uvs.push(...uv0, ...uv1, ...uv2);
    };
    const pushQuad = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, uv0: [number, number], uv1: [number, number], uv2: [number, number], uv3: [number, number]) => {
      positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
      uvs.push(...uv0, ...uv1, ...uv2, ...uv0, ...uv2, ...uv3);
    };
    const edgeLen = (p0: Vec3, p1: Vec3) =>
      Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const pushSide = (bot0: Vec3, bot1: Vec3, top1: Vec3, top0: Vec3) => {
      const u = edgeLen(bot0, bot1) / 2.2;
      const v = Math.max(edgeLen(bot0, top0), edgeLen(bot1, top1)) / 2.2;
      pushQuad(bot0, bot1, top1, top0, [0, 0], [u, 0], [u, v], [0, v]);
    };

    for (let i = 0; i < SEGMENTS; i++) {
      const t0 = i / SEGMENTS;
      const t1 = (i + 1) / SEGMENTS;
      const tm = (t0 + t1) / 2;
      const th0 = t0 * (Math.PI / 2);
      const th1 = t1 * (Math.PI / 2);
      const thm = tm * (Math.PI / 2);

      const in0 = pt(r0Fn(t0), th0, topFn(t0));
      const out0 = pt(r1Fn(t0), th0, topFn(t0));
      const in1 = pt(r0Fn(t1), th1, topFn(t1));
      const out1 = pt(r1Fn(t1), th1, topFn(t1));
      const mid = pt((r0Fn(tm) + r1Fn(tm)) / 2, thm, topFn(tm));

      const bIn0: Vec3 = [in0[0], botFn(t0), in0[2]];
      const bOut0: Vec3 = [out0[0], botFn(t0), out0[2]];
      const bIn1: Vec3 = [in1[0], botFn(t1), in1[2]];
      const bOut1: Vec3 = [out1[0], botFn(t1), out1[2]];

      const v0 = isDeck ? t0 * 1.1 : t0 * 0.8;
      const v1 = isDeck ? t1 * 1.1 : t1 * 0.8;
      const vm = isDeck ? tm * 1.1 : tm * 0.8;
      const uMax = isDeck ? 0.65 : 0.25;
      const uMid = uMax * 0.5;
      const uvMid: [number, number] = [uMid, vm];

      if (sx === 1) {
        // Right turn: symmetric CCW 4-triangle fan around exact segment midpoint
        pushTri(out0, in0, mid, [0, v0], [uMax, v0], uvMid);
        pushTri(in0, in1, mid, [uMax, v0], [uMax, v1], uvMid);
        pushTri(in1, out1, mid, [uMax, v1], [0, v1], uvMid);
        pushTri(out1, out0, mid, [0, v1], [0, v0], uvMid);
        pushSide(bIn0, bIn1, in1, in0);
        pushSide(bOut1, bOut0, out0, out1);
        if (i === 0) pushSide(bOut0, bIn0, in0, out0);
        if (i === SEGMENTS - 1) pushSide(bIn1, bOut1, out1, in1);
      } else {
        // Left turn: symmetric CCW 4-triangle fan around exact segment midpoint
        pushTri(in0, out0, mid, [0, v0], [uMax, v0], uvMid);
        pushTri(out0, out1, mid, [uMax, v0], [uMax, v1], uvMid);
        pushTri(out1, in1, mid, [uMax, v1], [0, v1], uvMid);
        pushTri(in1, in0, mid, [0, v1], [0, v0], uvMid);
        pushSide(bOut0, bOut1, out1, out0);
        pushSide(bIn1, bIn0, in0, in1);
        if (i === 0) pushSide(bIn0, bOut0, out0, in0);
        if (i === SEGMENTS - 1) pushSide(bOut1, bIn1, in1, out1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, ribbonMat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  };

  const halfW = (t: number) => 0.59 + (rampHalf - 0.59) * t;
  const rIn = (t: number) => halfTile - halfW(t);
  const rOut = (t: number) => halfTile + halfW(t);
  const curbW = (t: number) => 0.13 + (rampCurbW - 0.13) * t;
  const deckY = (t: number) => startY + (endY - startY) * t;
  const curbY = (t: number) => curbStartH + (curbEndH - curbStartH) * t;

  rg.add(
    buildRibbon(
      (t) => rIn(t),
      (t) => rOut(t),
      (t) => Math.max(0.01, deckY(t) - baseThick),
      () => -0.12,
      wallMat,
      true,
      false,
    ),
  );
  rg.add(
    buildRibbon(
      (t) => rIn(t),
      (t) => rOut(t),
      (t) => deckY(t),
      (t) => Math.max(0.01, deckY(t) - baseThick),
      roadMat,
      false,
      true,
    ),
  );
  rg.add(
    buildRibbon(
      (t) => rOut(t) + 0.004,
      (t) => rOut(t) + 0.004 + curbW(t),
      (t) => curbY(t),
      () => -0.08,
      curbMat,
      true,
      false,
    ),
  );
  rg.add(
    buildRibbon(
      (t) => rIn(t) - 0.004 - curbW(t),
      (t) => rIn(t) - 0.004,
      (t) => curbY(t),
      () => -0.08,
      curbMat,
      true,
      false,
    ),
  );

  if (!skipBollards) {
    // Entry foot bollards flanking the side road mouth
    const bx = sx * (halfTile - 0.16);
    for (const bz of [-(0.59 + 0.09), 0.59 + 0.09]) {
      if (isWood) {
        rg.add(box(0.14, 0.36, 0.14, mat.timberDark, bx, 0.24, bz));
      } else {
        rg.add(box(0.24, 0.34, 0.24, mat.marble, bx, 0.24, bz));
        rg.add(box(0.28, 0.06, 0.28, mat.travertine, bx, 0.43, bz));
      }
    }
  }
}

/** Builds a T-junction or 4-way crossroads bridgehead ramp matching straight and side approaches */
function buildJunctionBridgeRamp(
  rg: THREE.Group,
  mat: MaterialPalette,
  hasBack: boolean,
  hasLeft: boolean,
  hasRight: boolean,
  isPlaza: boolean,
  isWood: boolean,
  startY: number,
  endY: number,
  roadW: number,
  baseThick: number,
  wallMat: THREE.Material,
  roadMat: THREE.Material,
  curbMat: THREE.Material,
  skipBollards = false,
): void {
  const halfTile = S / 2;
  const roadHalf = RAMP_HUB_HALF_X;
  const roadCurbOuter = 0.72;
  const hubFrontZ = RAMP_HUB_FRONT_Z;
  const hubBackZ = RAMP_HUB_BACK_Z;
  const rampHalf = roadW / 2;
  const rampCurbW = isWood ? 0.13 : 0.19;
  const rampOuter = rampHalf + 0.004 + rampCurbW;
  const hubY = startY + (endY - startY) * RAMP_JUNCTION_HUB_RATIO;
  const curbStartH = isPlaza ? 0.18 : 0.14;
  const hubCurbH = hubY + (isWood ? 0.08 : 0.09);
  const curbEndH = endY + 0.16;

  const addSubAndDeck = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const subA: Vec3 = [a[0], Math.max(0.01, a[1] - baseThick), a[2]];
    const subB: Vec3 = [b[0], Math.max(0.01, b[1] - baseThick), b[2]];
    const subC: Vec3 = [c[0], Math.max(0.01, c[1] - baseThick), c[2]];
    const subD: Vec3 = [d[0], Math.max(0.01, d[1] - baseThick), d[2]];
    rg.add(buildQuadPrism(subA, subB, subC, subD, -0.12, wallMat, true, false));
    rg.add(buildQuadPrism(a, b, c, d, Math.max(0.01, Math.min(a[1], b[1], c[1], d[1]) - baseThick), roadMat, false, true));
  };

  const addBollard = (bx: number, bz: number, yBase = 0) => {
    if (isWood) {
      rg.add(box(0.14, 0.36, 0.14, mat.timberDark, bx, yBase + 0.24, bz));
    } else {
      rg.add(box(0.24, 0.34, 0.24, mat.marble, bx, yBase + 0.24, bz));
      rg.add(box(0.28, 0.06, 0.28, mat.travertine, bx, yBase + 0.43, bz));
    }
  };

  // Central flat bridgehead landing
  addSubAndDeck(
    [-roadHalf, hubY, hubBackZ],
    [roadHalf, hubY, hubBackZ],
    [roadHalf, hubY, hubFrontZ],
    [-roadHalf, hubY, hubFrontZ],
  );
  rg.add(cyl(0.24, 0.26, 0.022, 8, mat.travertine, 0, hubY + 0.011, (hubFrontZ + hubBackZ) / 2, false));

  // Main angled bridge ramp (hubFrontZ -> -halfTile)
  addSubAndDeck(
    [-roadHalf, hubY, hubFrontZ],
    [roadHalf, hubY, hubFrontZ],
    [rampHalf, endY, -halfTile],
    [-rampHalf, endY, -halfTile],
  );
  const rightParapet: [Vec3, Vec3, Vec3, Vec3] = [
    [roadHalf + 0.004, hubCurbH, hubFrontZ],
    [roadCurbOuter, hubCurbH, hubFrontZ],
    [rampOuter, curbEndH, -halfTile],
    [rampHalf + 0.004, curbEndH, -halfTile],
  ];
  rg.add(buildQuadPrism(...rightParapet, -0.08, curbMat, true, false));
  rg.add(buildQuadPrism(...mirrorQuadX(...rightParapet), -0.08, curbMat, true, false));

  // Back approach ramp or closed shoreline parapet
  if (hasBack) {
    addSubAndDeck(
      [-roadHalf, startY, halfTile],
      [roadHalf, startY, halfTile],
      [roadHalf, hubY, hubBackZ],
      [-roadHalf, hubY, hubBackZ],
    );
    const backRightCurb: [Vec3, Vec3, Vec3, Vec3] = [
      [roadHalf + 0.004, curbStartH, halfTile],
      [roadCurbOuter, curbStartH, halfTile],
      [roadCurbOuter, hubCurbH, hubBackZ],
      [roadHalf + 0.004, hubCurbH, hubBackZ],
    ];
    rg.add(buildQuadPrism(...backRightCurb, -0.08, curbMat, true, false));
    rg.add(buildQuadPrism(...mirrorQuadX(...backRightCurb), -0.08, curbMat, true, false));

    const cornerCurbR: [Vec3, Vec3, Vec3, Vec3] = [
      [roadHalf + 0.004, hubCurbH, roadCurbOuter],
      [roadCurbOuter, hubCurbH, roadCurbOuter],
      [roadCurbOuter, hubCurbH, hubBackZ + 0.004],
      [roadHalf + 0.004, hubCurbH, hubBackZ + 0.004],
    ];
    if (hasRight) rg.add(buildQuadPrism(...cornerCurbR, -0.08, curbMat, true, false));
    if (hasLeft) rg.add(buildQuadPrism(...mirrorQuadX(...cornerCurbR), -0.08, curbMat, true, false));
  } else {
    rg.add(
      buildQuadPrism(
        [-roadCurbOuter, hubCurbH, roadCurbOuter],
        [roadCurbOuter, hubCurbH, roadCurbOuter],
        [roadCurbOuter, hubCurbH, hubBackZ + 0.004],
        [-roadCurbOuter, hubCurbH, hubBackZ + 0.004],
        -0.08,
        curbMat,
        true,
        false,
      ),
    );
    if (!skipBollards) {
      addBollard(-0.66, 0.66, Math.max(0, hubCurbH - 0.14));
      addBollard(0.66, 0.66, Math.max(0, hubCurbH - 0.14));
    }
  }

  // Open side ramp(s) and closed side wall(s)
  const tJoin = (hubFrontZ - -0.26) / (halfTile + hubFrontZ);
  const yJoin = hubCurbH + (curbEndH - hubCurbH) * tJoin;
  const xJoinOuter = roadCurbOuter + (rampOuter - roadCurbOuter) * tJoin;

  const rightSideDeck: [Vec3, Vec3, Vec3, Vec3] = [
    [roadHalf, hubY, hubBackZ],
    [halfTile, startY, roadHalf],
    [halfTile, startY, -roadHalf],
    [roadHalf, hubY, hubFrontZ],
  ];
  const rightFrontMiter: [Vec3, Vec3, Vec3, Vec3] = [
    [roadHalf + 0.004, hubCurbH, hubFrontZ],
    [halfTile, curbStartH, -(roadHalf + 0.004)],
    [halfTile, curbStartH, -roadCurbOuter],
    [xJoinOuter, yJoin, -0.26],
  ];
  const rightBackCurb: [Vec3, Vec3, Vec3, Vec3] = [
    [roadCurbOuter, hubCurbH, roadCurbOuter],
    [halfTile, curbStartH, roadCurbOuter],
    [halfTile, curbStartH, hubBackZ + 0.004],
    [roadCurbOuter, hubCurbH, hubBackZ + 0.004],
  ];
  const rightClosedWall: [Vec3, Vec3, Vec3, Vec3] = [
    [roadHalf + 0.004, hubCurbH, hubBackZ],
    [roadCurbOuter, hubCurbH, hubBackZ],
    [roadCurbOuter, hubCurbH, hubFrontZ],
    [roadHalf + 0.004, hubCurbH, hubFrontZ],
  ];

  if (hasRight) {
    addSubAndDeck(...rightSideDeck);
    rg.add(buildQuadPrism(...rightFrontMiter, -0.08, curbMat, true, false));
    rg.add(buildQuadPrism(...rightBackCurb, -0.08, curbMat, true, false));
  } else {
    rg.add(buildQuadPrism(...rightClosedWall, -0.08, curbMat, true, false));
    if (!skipBollards) addBollard(0.66, 1.05);
  }

  if (hasLeft) {
    addSubAndDeck(...mirrorQuadX(...rightSideDeck));
    rg.add(buildQuadPrism(...mirrorQuadX(...rightFrontMiter), -0.08, curbMat, true, false));
    rg.add(buildQuadPrism(...mirrorQuadX(...rightBackCurb), -0.08, curbMat, true, false));
  } else {
    rg.add(buildQuadPrism(...mirrorQuadX(...rightClosedWall), -0.08, curbMat, true, false));
    if (!skipBollards) addBollard(-0.66, 1.05);
  }
}

/**
 * Builds one seamless half of a merged 2×1 double-width bridge approach ramp.
 * Constructed in canonical LEFT-lane coordinates (inner seam flush at x = +S/2 = +1.20, outer parapet on -X)
 * and mirrored across X when pairedSide === 'left', guaranteeing zero middle parapet wall, zero chasm,
 * and millimeter-exact alignment with 2×2 / 2×1 double-width bridges and adjacent flat roads.
 */
function buildPairedBridgeApproachRamp(
  rg: THREE.Group,
  mat: MaterialPalette,
  ramp: BridgeRampInfo,
  hasBack: boolean,
  hasLeft: boolean,
  hasRight: boolean,
  isPlaza: boolean,
  isWood: boolean,
  startY: number,
  endY: number,
  baseThick: number,
  wallMat: THREE.Material,
  roadMat: THREE.Material,
  curbMat: THREE.Material,
  skipBollards: boolean,
): void {
  const halfTile = S / 2; // 1.20
  const mirror = ramp.pairedSide === 'left';
  const hasOuter = mirror ? hasRight : hasLeft;
  const anyOuter = hasOuter || Boolean(ramp.partnerHasOuter);
  const hasAnyBack = hasBack || Boolean(ramp.partnerHasBack);

  // Align outer roadway & parapet edge millimeter-for-millimeter with each double-width bridge model
  const outerTopX =
    ramp.bridgeType === 'low_bridge'
      ? -0.76
      : ramp.bridgeType === 'covered_bridge'
        ? -0.74
        : -0.68;
  const curbW = isWood ? 0.13 : ramp.bridgeType === 'covered_bridge' ? 0.24 : 0.22;
  const spineHalfW = isPlaza
    ? 0
    : ramp.bridgeType === 'low_bridge'
      ? 0.07
      : ramp.bridgeType === 'covered_bridge'
        ? 0.21
        : 0.17;
  const spineMat = isWood ? mat.timberDark : mat.travertine;
  const spineInnerX = halfTile - spineHalfW;

  const curbStartH = isPlaza ? 0.18 : 0.14;
  const curbEndH = endY + 0.16;
  const roadHalf = RAMP_HUB_HALF_X; // 0.59
  const roadCurbOuter = 0.72;

  const emitQuad = (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    d: Vec3,
    baseY: number,
    material: THREE.Material,
    castShadow: boolean,
    tileUv = false,
  ) => {
    const q: [Vec3, Vec3, Vec3, Vec3] = mirror ? mirrorQuadX(a, b, c, d) : [a, b, c, d];
    rg.add(buildQuadPrism(...q, baseY, material, castShadow, tileUv));
  };

  const addSubAndDeck = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, material: THREE.Material = roadMat) => {
    const subA: Vec3 = [a[0], Math.max(0.01, a[1] - baseThick), a[2]];
    const subB: Vec3 = [b[0], Math.max(0.01, b[1] - baseThick), b[2]];
    const subC: Vec3 = [c[0], Math.max(0.01, c[1] - baseThick), c[2]];
    const subD: Vec3 = [d[0], Math.max(0.01, d[1] - baseThick), d[2]];
    emitQuad(subA, subB, subC, subD, -0.12, wallMat, true, false);
    emitQuad(
      a,
      b,
      c,
      d,
      Math.max(0.01, Math.min(a[1], b[1], c[1], d[1]) - baseThick),
      material,
      false,
      material === roadMat,
    );
  };

  const addOuterBollard = (bx: number, bz: number, yBase = 0) => {
    const x = mirror ? -bx : bx;
    if (isWood) {
      rg.add(box(0.14, 0.36, 0.14, mat.timberDark, x, yBase + 0.24, bz));
    } else {
      rg.add(box(0.24, 0.34, 0.24, mat.marble, x, yBase + 0.24, bz));
      rg.add(box(0.28, 0.06, 0.28, mat.travertine, x, yBase + 0.43, bz));
    }
  };

  // Subcase A: Clean straight double-width ramp (no outer perpendicular side roads)
  if (!anyOuter) {
    const outerFootX = isPlaza ? -0.98 : hasBack ? -roadHalf : outerTopX;
    const outerCurbFootOuter = isPlaza ? -1.19 : hasBack ? -roadCurbOuter : outerTopX - curbW;
    const outerCurbTopOuter = outerTopX - curbW;

    // Continuous sloped carriageway up to the central spine (or full inner seam for plazas)
    addSubAndDeck(
      [outerFootX, startY, halfTile],
      [spineInnerX, startY, halfTile],
      [spineInnerX, endY, -halfTile],
      [outerTopX, endY, -halfTile],
      roadMat,
    );
    // Matching inlaid central bridge spine flowing seamlessly down the shared centerline x = +halfTile
    if (spineHalfW > 0) {
      const spineBoost = isWood ? 0.012 : 0;
      addSubAndDeck(
        [spineInnerX, startY + spineBoost, halfTile],
        [halfTile, startY + spineBoost, halfTile],
        [halfTile, endY + spineBoost, -halfTile],
        [spineInnerX, endY + spineBoost, -halfTile],
        spineMat,
      );
    }

    // Outer-only sloped marble/timber parapet (zero inner middle wall!)
    emitQuad(
      [outerCurbFootOuter, curbStartH, halfTile],
      [outerFootX - 0.004, curbStartH, halfTile],
      [outerTopX - 0.004, curbEndH, -halfTile],
      [outerCurbTopOuter, curbEndH, -halfTile],
      -0.08,
      curbMat,
      true,
      false,
    );

    if (!skipBollards) {
      const bollardX = (outerCurbFootOuter + outerFootX) * 0.5;
      addOuterBollard(bollardX, S * 0.43);
    }
    return;
  }

  // Subcase B: Paired double-width ramp with a perpendicular riverbank side road on one or both outer flanks
  const hubFrontZ = RAMP_HUB_FRONT_Z;
  const hubBackZ = RAMP_HUB_BACK_Z;
  const hubY = startY + (endY - startY) * RAMP_JUNCTION_HUB_RATIO;
  const hubCurbH = hubY + (isWood ? 0.08 : 0.09);
  const outerCurbTopOuter = outerTopX - curbW;

  // 1. Unified central bridgehead landing spanning cleanly to the shared inner seam x = +halfTile
  addSubAndDeck(
    [-roadHalf, hubY, hubBackZ],
    [spineInnerX, hubY, hubBackZ],
    [spineInnerX, hubY, hubFrontZ],
    [-roadHalf, hubY, hubFrontZ],
    roadMat,
  );
  if (spineHalfW > 0) {
    const spineBoost = isWood ? 0.012 : 0;
    addSubAndDeck(
      [spineInnerX, hubY + spineBoost, hubBackZ],
      [halfTile, hubY + spineBoost, hubBackZ],
      [halfTile, hubY + spineBoost, hubFrontZ],
      [spineInnerX, hubY + spineBoost, hubFrontZ],
      spineMat,
    );
  }

  // 2. Main sloped ramp climbing from the shared landing up to the double-width bridge mouth
  addSubAndDeck(
    [-roadHalf, hubY, hubFrontZ],
    [spineInnerX, hubY, hubFrontZ],
    [spineInnerX, endY, -halfTile],
    [outerTopX, endY, -halfTile],
    roadMat,
  );
  if (spineHalfW > 0) {
    const spineBoost = isWood ? 0.012 : 0;
    addSubAndDeck(
      [spineInnerX, hubY + spineBoost, hubFrontZ],
      [halfTile, hubY + spineBoost, hubFrontZ],
      [halfTile, endY + spineBoost, -halfTile],
      [spineInnerX, endY + spineBoost, -halfTile],
      spineMat,
    );
  }
  // Outer-only main sloped parapet
  emitQuad(
    [-roadCurbOuter, hubCurbH, hubFrontZ],
    [-roadHalf - 0.004, hubCurbH, hubFrontZ],
    [outerTopX - 0.004, curbEndH, -halfTile],
    [outerCurbTopOuter, curbEndH, -halfTile],
    -0.08,
    curbMat,
    true,
    false,
  );

  // 3. Back approach ramp or unified closed shoreline parapet (shared across both lanes!)
  if (hasAnyBack) {
    addSubAndDeck(
      [-roadHalf, startY, halfTile],
      [spineInnerX, startY, halfTile],
      [spineInnerX, hubY, hubBackZ],
      [-roadHalf, hubY, hubBackZ],
      roadMat,
    );
    if (spineHalfW > 0) {
      const spineBoost = isWood ? 0.012 : 0;
      addSubAndDeck(
        [spineInnerX, startY + spineBoost, halfTile],
        [halfTile, startY + spineBoost, halfTile],
        [halfTile, hubY + spineBoost, hubBackZ],
        [spineInnerX, hubY + spineBoost, hubBackZ],
        spineMat,
      );
    }
    emitQuad(
      [-roadCurbOuter, curbStartH, halfTile],
      [-roadHalf - 0.004, curbStartH, halfTile],
      [-roadHalf - 0.004, hubCurbH, hubBackZ],
      [-roadCurbOuter, hubCurbH, hubBackZ],
      -0.08,
      curbMat,
      true,
      false,
    );
    if (hasOuter) {
      emitQuad(
        [-roadCurbOuter, hubCurbH, roadCurbOuter],
        [-roadHalf - 0.004, hubCurbH, roadCurbOuter],
        [-roadHalf - 0.004, hubCurbH, hubBackZ + 0.004],
        [-roadCurbOuter, hubCurbH, hubBackZ + 0.004],
        -0.08,
        curbMat,
        true,
        false,
      );
    }
  } else {
    emitQuad(
      [-roadCurbOuter, hubCurbH, roadCurbOuter],
      [halfTile, hubCurbH, roadCurbOuter],
      [halfTile, hubCurbH, hubBackZ + 0.004],
      [-roadCurbOuter, hubCurbH, hubBackZ + 0.004],
      -0.08,
      curbMat,
      true,
      false,
    );
    if (!skipBollards) {
      addOuterBollard(-0.66, 0.66, Math.max(0, hubCurbH - 0.14));
    }
  }

  // 4. Outer side ramp (if perpendicular riverbank road enters this flank) or closed outer parapet wall
  if (hasOuter) {
    const tJoin = (hubFrontZ - -0.26) / (halfTile + hubFrontZ);
    const yJoin = hubCurbH + (curbEndH - hubCurbH) * tJoin;
    const xJoinOuter = -roadCurbOuter + (outerCurbTopOuter - -roadCurbOuter) * tJoin;
    addSubAndDeck(
      [-halfTile, startY, roadHalf],
      [-roadHalf, hubY, hubBackZ],
      [-roadHalf, hubY, hubFrontZ],
      [-halfTile, startY, -roadHalf],
      roadMat,
    );
    emitQuad(
      [-halfTile, curbStartH, -(roadHalf + 0.004)],
      [-roadHalf - 0.004, hubCurbH, hubFrontZ],
      [xJoinOuter, yJoin, -0.26],
      [-halfTile, curbStartH, -roadCurbOuter],
      -0.08,
      curbMat,
      true,
      false,
    );
    emitQuad(
      [-halfTile, curbStartH, roadCurbOuter],
      [-roadCurbOuter, hubCurbH, roadCurbOuter],
      [-roadCurbOuter, hubCurbH, hubBackZ + 0.004],
      [-halfTile, curbStartH, hubBackZ + 0.004],
      -0.08,
      curbMat,
      true,
      false,
    );
  } else {
    emitQuad(
      [-roadCurbOuter, hubCurbH, hubBackZ],
      [-roadHalf - 0.004, hubCurbH, hubBackZ],
      [-roadHalf - 0.004, hubCurbH, hubFrontZ],
      [-roadCurbOuter, hubCurbH, hubFrontZ],
      -0.08,
      curbMat,
      true,
      false,
    );
    if (!skipBollards && hasAnyBack) {
      addOuterBollard(-0.66, 1.05);
    }
  }
}

/** Builds a cohesive sloped Roman bridge approach ramp matching low timber, stone ship, or covered bridges */
function buildBridgeApproachRamp(
  g: THREE.Group,
  mat: MaterialPalette,
  ramp: BridgeRampInfo,
  isPlaza: boolean,
  connMask = 0,
  skipBollards = false,
): {
  rg: THREE.Group;
  hasBack: boolean;
  hasLeft: boolean;
  hasRight: boolean;
  startY: number;
  endY: number;
  isWood: boolean;
  roadW: number;
} {
  const rg = new THREE.Group();
  const rotY =
    ramp.dir === 'N'
      ? 0
      : ramp.dir === 'E'
        ? -Math.PI / 2
        : ramp.dir === 'S'
          ? Math.PI
          : Math.PI / 2;
  rg.rotation.y = rotY;

  const startY = isPlaza ? 0.135 : 0.09;
  const endY = Math.max(startY + 0.05, ramp.targetDeckY - ramp.baseGroundY);
  const isWood = ramp.bridgeType === 'low_bridge';
  const roadMat = isPlaza ? mat.travertine : mat.roadStone;
  const roadW = isWood ? 1.42 : 1.44;
  const wallMat = isWood ? mat.timberDark : mat.travertine;
  const curbMat = isWood ? mat.timber : mat.marble;
  const baseThick = isWood ? 0.06 : 0.10;

  const inferred = resolveRampSideConnections(ramp.dir, connMask);
  const hasBack = ramp.hasBack ?? inferred.hasBack;
  const hasLeft = ramp.hasLeft ?? inferred.hasLeft;
  const hasRight = ramp.hasRight ?? inferred.hasRight;

  // Merged 2×1 double-width ramp when paired with a sibling ramp abutting the same double-width bridge
  if (ramp.pairedSide) {
    buildPairedBridgeApproachRamp(
      rg,
      mat,
      ramp,
      hasBack,
      hasLeft,
      hasRight,
      isPlaza,
      isWood,
      startY,
      endY,
      baseThick,
      wallMat,
      roadMat,
      curbMat,
      skipBollards,
    );
    g.add(rg);
    return { rg, hasBack, hasLeft, hasRight, startY, endY, isWood, roadW };
  }

  if (!hasBack && hasLeft !== hasRight) {
    buildCurvedTurnRamp(
      rg,
      mat,
      hasLeft,
      isPlaza,
      isWood,
      startY,
      endY,
      roadW,
      baseThick,
      wallMat,
      roadMat,
      curbMat,
      skipBollards,
    );
    g.add(rg);
    return { rg, hasBack, hasLeft, hasRight, startY, endY, isWood, roadW };
  }
  if (hasLeft || hasRight) {
    buildJunctionBridgeRamp(
      rg,
      mat,
      hasBack,
      hasLeft,
      hasRight,
      isPlaza,
      isWood,
      startY,
      endY,
      roadW,
      baseThick,
      wallMat,
      roadMat,
      curbMat,
      skipBollards,
    );
    g.add(rg);
    return { rg, hasBack, hasLeft, hasRight, startY, endY, isWood, roadW };
  }

  // Solid retaining substructure seated cleanly into the riverbank (ends strictly below deck so zero Z-fighting)
  rg.add(
    buildSlopedRampPrism(
      roadW + 0.34,
      S,
      -0.12,
      Math.max(0.01, startY - baseThick),
      Math.max(0.04, endY - baseThick),
      wallMat,
      0,
      0,
      true,
    ),
  );

  // Sloped cobblestone / travertine roadway running smoothly from flat road edge (+S/2) up to bridge deck (-S/2)
  rg.add(
    buildSlopedRampPrism(
      roadW,
      S,
      Math.max(0.01, startY - baseThick),
      startY,
      endY,
      roadMat,
      0,
      0,
      false,
    ),
  );

  // Sloped side curbs / stone parapets flanking both sides of the ramp (zero overlap with roadway)
  const curbW = isWood ? 0.13 : 0.19;
  const curbStartH = isPlaza ? 0.18 : 0.15;
  const curbEndH = isWood ? endY + 0.16 : endY + 0.16;
  const sideX = roadW / 2 + curbW / 2 + 0.004;
  for (const sx of [-sideX, sideX]) {
    rg.add(
      buildSlopedRampPrism(
        curbW,
        S,
        -0.08,
        curbStartH,
        curbEndH,
        curbMat,
        sx,
        0,
        true,
      ),
    );
    if (!skipBollards) {
      // Low architectural stone/timber bollard at the foot of the ramp
      if (isWood) {
        rg.add(box(0.14, 0.36, 0.14, mat.timberDark, sx, 0.24, S * 0.44));
      } else {
        rg.add(box(0.24, 0.34, 0.24, mat.marble, sx, 0.24, S * 0.43));
        rg.add(box(0.28, 0.06, 0.28, mat.travertine, sx, 0.43, S * 0.43));
      }
    }
  }

  g.add(rg);
  return { rg, hasBack, hasLeft, hasRight, startY, endY, isWood, roadW };
}

/** Curved vaulted Roman aqueduct arch spanning over a road or plaza tile */
function addAqueductArchOverRoad(
  g: THREE.Group,
  mat: MaterialPalette,
  watered: boolean,
  connMask: number,
  aqueductConnMask?: number,
): void {
  let bridgeNS: boolean;
  if (aqueductConnMask !== undefined && aqueductConnMask > 0) {
    bridgeNS = (aqueductConnMask & 5) !== 0 && (aqueductConnMask & 10) === 0;
  } else {
    const roadNS = (connMask & 5) !== 0 && (connMask & 10) === 0;
    bridgeNS = !roadNS;
  }
  const rotY = bridgeNS ? Math.PI / 2 : 0;
  const grp = new THREE.Group();
  grp.rotation.y = rotY;
  // True semicircular stone arch framing the roadway (exact unified aqueduct channel height)
  grp.add(romanArchWall(S, 1.88, 0.44, 1.38, 1.34, mat.travertine, 0, 0.04, 0, 0));
  // Pier plinths & arch cornice
  grp.add(box(0.46, 0.16, 0.56, mat.stoneDark, -S * 0.42, 0.12, 0));
  grp.add(box(0.46, 0.16, 0.56, mat.stoneDark, S * 0.42, 0.12, 0));
  grp.add(box(S, 0.1, 0.52, mat.marble, 0, AQ_CORNICE_Y, 0));
  // Elevated stone water channel walls + water/dry bed flush with Aqueduct & Reservoir (top 2.10 / 2.18)
  grp.add(box(S, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, -0.2));
  grp.add(box(S, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, 0.2));
  grp.add(
    box(
      S,
      0.1,
      0.28,
      watered ? mat.waterPool : mat.sandArena,
      0,
      AQ_WATER_Y,
      0,
      false,
    ),
  );
  g.add(grp);
}

/** Renders seamless auto-tiled Roman cobblestone road paving, travertine curbs, footings, and crossroads medallion */
function addRoadPavingAndCurbs(
  g: THREE.Group,
  mat: MaterialPalette,
  connMask: number,
  pairedRampApron?: PairedRampApronInfo | null,
): void {
  // Strictly partitioned non-overlapping geometry: zero coplanar faces, zero Z-fighting across junctions or neighbor tiles!
  const roadW = 1.18;
  const roadHalf = roadW / 2; // 0.59
  const curbW = 0.13;
  const roadH = 0.09;
  const curbH = 0.14;
  const halfTile = S / 2; // 1.20
  const n = (connMask & 1) !== 0;
  const e = (connMask & 2) !== 0;
  const s = (connMask & 4) !== 0;
  const w = (connMask & 8) !== 0;

  // When sitting directly behind one lane of a merged 2×1 bridge ramp beside a sibling flat road,
  // fill the shared ramp-facing inner corner with seamless basalt paving instead of a protruding curb notch
  let fillNE = false;
  let fillNW = false;
  let fillSE = false;
  let fillSW = false;
  if (pairedRampApron) {
    const { dir, pairedSide } = pairedRampApron;
    if ((dir === 'N' && pairedSide === 'right') || (dir === 'E' && pairedSide === 'left')) fillNE = n && e;
    if ((dir === 'N' && pairedSide === 'left') || (dir === 'W' && pairedSide === 'right')) fillNW = n && w;
    if ((dir === 'S' && pairedSide === 'left') || (dir === 'E' && pairedSide === 'right')) fillSE = s && e;
    if ((dir === 'S' && pairedSide === 'right') || (dir === 'W' && pairedSide === 'left')) fillSW = s && w;
  }

  // Arm reaches strictly from roadHalf (0.59) to halfTile (1.20) — never overlaps center pad or neighbor tile
  const armLen = halfTile - roadHalf; // 0.61
  const armCenter = roadHalf + armLen / 2; // 0.895
  // Side curbs along an open arm reach strictly from (roadHalf + curbW = 0.72) to halfTile (1.20)
  const sideCurbLen = halfTile - (roadHalf + curbW); // 0.48
  const sideCurbCenter = roadHalf + curbW + sideCurbLen / 2; // 0.96
  const curbEdge = roadHalf + curbW / 2; // 0.655

  const roadSlabBox = (
    wSlab: number,
    hSlab: number,
    dSlab: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(wSlab, hSlab, dSlab);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = norm.getY(i);
      const nx = norm.getX(i);
      if (Math.abs(ny) > 0.5) {
        uv.setXY(i, (x + vx + halfTile) / S, (z + vz + halfTile) / S);
      } else if (Math.abs(nx) > 0.5) {
        uv.setXY(i, (z + vz + halfTile) / S, (y + vy) / S);
      } else {
        uv.setXY(i, (x + vx + halfTile) / S, (y + vy) / S);
      }
    }
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  };

  const footingW = 0.06;
  const footingH = 0.045;
  const footingEdge = curbEdge + curbW / 2 + footingW / 2;

  if (n && s && !e && !w) {
    // Straight N–S road: 1 continuous paving slab + 2 travertine curb rails + 2 low dark-stone curb footings
    g.add(roadSlabBox(roadW, roadH, S, mat.roadStone, 0, roadH / 2, 0));
    g.add(box(curbW, curbH, S, mat.travertine, -curbEdge, curbH / 2, 0, false));
    g.add(box(curbW, curbH, S, mat.travertine, curbEdge, curbH / 2, 0, false));
    g.add(box(footingW, footingH, S, mat.stoneDark, -footingEdge, footingH / 2, 0, false));
    g.add(box(footingW, footingH, S, mat.stoneDark, footingEdge, footingH / 2, 0, false));
  } else if (e && w && !n && !s) {
    // Straight E–W road: 1 continuous paving slab + 2 travertine curb rails + 2 low dark-stone curb footings
    g.add(roadSlabBox(S, roadH, roadW, mat.roadStone, 0, roadH / 2, 0));
    g.add(box(S, curbH, curbW, mat.travertine, 0, curbH / 2, -curbEdge, false));
    g.add(box(S, curbH, curbW, mat.travertine, 0, curbH / 2, curbEdge, false));
    g.add(box(S, footingH, footingW, mat.stoneDark, 0, footingH / 2, -footingEdge, false));
    g.add(box(S, footingH, footingW, mat.stoneDark, 0, footingH / 2, footingEdge, false));
  } else {
    // Central flagstone junction pad + arms with seamless tile-continuous UVs
    g.add(roadSlabBox(roadW, roadH, roadW, mat.roadStone, 0, roadH / 2, 0));
    const armsCount = (n ? 1 : 0) + (e ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0);
    if (armsCount >= 3 && !fillNE && !fillNW && !fillSE && !fillSW) {
      // Subtle Roman crossroads medallion stone raised cleanly above roadH
      g.add(cyl(0.28, 0.3, 0.025, 8, mat.travertine, 0, roadH + 0.014, 0, false));
    }

    // Merge uninterrupted full closed curbs clamped cleanly to the outer corner bounds (zero protrusion, zero overlap)
    const outerCurb = roadHalf + curbW; // 0.72
    if (!n) {
      const xMin = w ? -halfTile : -outerCurb;
      const xMax = e ? halfTile : outerCurb;
      g.add(box(xMax - xMin, curbH, curbW, mat.travertine, (xMin + xMax) / 2, curbH / 2, -curbEdge, false));
    }
    if (!s) {
      const xMin = w ? -halfTile : -outerCurb;
      const xMax = e ? halfTile : outerCurb;
      g.add(box(xMax - xMin, curbH, curbW, mat.travertine, (xMin + xMax) / 2, curbH / 2, curbEdge, false));
    }
    if (!e) {
      const zMin = n ? -halfTile : -roadHalf;
      const zMax = s ? halfTile : roadHalf;
      g.add(box(curbW, curbH, zMax - zMin, mat.travertine, curbEdge, curbH / 2, (zMin + zMax) / 2, false));
    }
    if (!w) {
      const zMin = n ? -halfTile : -roadHalf;
      const zMax = s ? halfTile : roadHalf;
      g.add(box(curbW, curbH, zMax - zMin, mat.travertine, -curbEdge, curbH / 2, (zMin + zMax) / 2, false));
    }

    if (n) {
      g.add(roadSlabBox(roadW, roadH, armLen, mat.roadStone, 0, roadH / 2, -armCenter));
      if (w && !fillNW) g.add(box(curbW, curbH, sideCurbLen, mat.travertine, -curbEdge, curbH / 2, -sideCurbCenter, false));
      if (e && !fillNE) g.add(box(curbW, curbH, sideCurbLen, mat.travertine, curbEdge, curbH / 2, -sideCurbCenter, false));
    }
    if (s) {
      g.add(roadSlabBox(roadW, roadH, armLen, mat.roadStone, 0, roadH / 2, armCenter));
      if (w && !fillSW) g.add(box(curbW, curbH, sideCurbLen, mat.travertine, -curbEdge, curbH / 2, sideCurbCenter, false));
      if (e && !fillSE) g.add(box(curbW, curbH, sideCurbLen, mat.travertine, curbEdge, curbH / 2, sideCurbCenter, false));
    }
    if (e) {
      g.add(roadSlabBox(armLen, roadH, roadW, mat.roadStone, armCenter, roadH / 2, 0));
      if (n && !fillNE) g.add(box(sideCurbLen, curbH, curbW, mat.travertine, sideCurbCenter, curbH / 2, -curbEdge, false));
      if (s && !fillSE) g.add(box(sideCurbLen, curbH, curbW, mat.travertine, sideCurbCenter, curbH / 2, curbEdge, false));
    }
    if (w) {
      g.add(roadSlabBox(armLen, roadH, roadW, mat.roadStone, -armCenter, roadH / 2, 0));
      if (n && !fillNW) g.add(box(sideCurbLen, curbH, curbW, mat.travertine, -sideCurbCenter, curbH / 2, -curbEdge, false));
      if (s && !fillSW) g.add(box(sideCurbLen, curbH, curbW, mat.travertine, -sideCurbCenter, curbH / 2, curbEdge, false));
    }

    // Corner curb stones only where both adjacent edges are open and not part of a paired bridge ramp apron
    if (n && w && !fillNW) g.add(box(curbW, curbH, curbW, mat.travertine, -curbEdge, curbH / 2, -curbEdge, false));
    if (n && e && !fillNE) g.add(box(curbW, curbH, curbW, mat.travertine, curbEdge, curbH / 2, -curbEdge, false));
    if (s && w && !fillSW) g.add(box(curbW, curbH, curbW, mat.travertine, -curbEdge, curbH / 2, curbEdge, false));
    if (s && e && !fillSE) g.add(box(curbW, curbH, curbW, mat.travertine, curbEdge, curbH / 2, curbEdge, false));

    // Seamless basalt paving corner fills meeting a merged 2×1 bridge ramp foot with zero grass cutout
    if (fillNE) g.add(roadSlabBox(armLen, roadH, armLen, mat.roadStone, armCenter, roadH / 2, -armCenter));
    if (fillNW) g.add(roadSlabBox(armLen, roadH, armLen, mat.roadStone, -armCenter, roadH / 2, -armCenter));
    if (fillSE) g.add(roadSlabBox(armLen, roadH, armLen, mat.roadStone, armCenter, roadH / 2, armCenter));
    if (fillSW) g.add(roadSlabBox(armLen, roadH, armLen, mat.roadStone, -armCenter, roadH / 2, armCenter));
  }
}

/** Places a static hinge bracket, catch rest, and hinged roadblockArm group oriented along yaw */
function addRoadblockBoomArm(
  g: THREE.Group,
  mat: MaterialPalette,
  hx: number,
  hz: number,
  yaw: number,
  spanLen: number,
  yBase = 0,
): void {
  const cx = hx + Math.cos(yaw) * spanLen;
  const cz = hz - Math.sin(yaw) * spanLen;
  const bracket = box(0.14, 0.22, 0.22, mat.bronze, hx, yBase + 0.58, hz);
  bracket.rotation.y = yaw;
  g.add(bracket);
  const catchRest = box(0.10, 0.14, 0.20, mat.ironMetal, cx, yBase + 0.52, cz);
  catchRest.rotation.y = yaw;
  g.add(catchRest);

  const arm = new THREE.Group();
  arm.name = 'roadblockArm';
  arm.position.set(hx, yBase + 0.58, hz);
  // YXZ ensures Three.js dynamicGroup.attach() keeps rx=0 across all |yaw| > PI/2 rotations
  arm.rotation.order = 'YXZ';
  arm.rotation.set(0, yaw, 0);
  const axle = cyl(0.055, 0.055, 0.24, 8, mat.ironMetal, 0, 0, 0);
  axle.rotation.x = Math.PI / 2;
  arm.add(axle);
  arm.add(box(0.22, 0.15, 0.13, mat.timberDark, -0.10, 0, 0));
  arm.add(box(spanLen + 0.04, 0.135, 0.105, mat.crimson, spanLen * 0.5, 0, 0));
  const stripeW = Math.min(0.24, spanLen * 0.2);
  arm.add(box(stripeW, 0.145, 0.12, mat.clothCream, spanLen * 0.26, 0, 0));
  arm.add(box(stripeW, 0.145, 0.12, mat.clothCream, spanLen * 0.74, 0, 0));
  arm.add(box(0.08, 0.145, 0.125, mat.ironMetal, spanLen, 0, 0));
  g.add(arm);
}

/** Grounded masonry toll pier whose plinth reaches y=-0.08 and capital tops at shaftTopRef+1.10 */
function addRampTollPier(
  parent: THREE.Group,
  mat: MaterialPalette,
  px: number,
  pz: number,
  plinthTopRef: number,
  shaftTopRef: number,
  shaftW: number,
  shaftD: number,
  yaw = 0,
): number {
  const plinthTop = plinthTopRef + 0.25;
  const plinthH = plinthTop + 0.08;
  const plinthCy = (-0.08 + plinthTop) / 2;
  const shaftBot = plinthTopRef + 0.24;
  const shaftTop = shaftTopRef + 1.0;
  const shaftH = shaftTop - shaftBot;
  const shaftCy = (shaftBot + shaftTop) / 2;
  const capCy = shaftTopRef + 1.045;

  const target = yaw !== 0 ? new THREE.Group() : parent;
  const ox = yaw !== 0 ? 0 : px;
  const oz = yaw !== 0 ? 0 : pz;
  if (yaw !== 0) {
    target.position.set(px, 0, pz);
    target.rotation.y = yaw;
  }
  target.add(box(shaftW + 0.06, plinthH, shaftD + 0.06, mat.stoneDark, ox, plinthCy, oz));
  target.add(box(shaftW, shaftH, shaftD, mat.travertine, ox, shaftCy, oz));
  target.add(box(shaftW + 0.06, 0.11, shaftD + 0.06, mat.marble, ox, capCy, oz));
  if (yaw !== 0) parent.add(target);
  return shaftTopRef + 1.1;
}

/** Builds a roadblock mounted cleanly onto any bridge approach ramp variant */
function buildBridgeRampRoadblock(
  g: THREE.Group,
  mat: MaterialPalette,
  ramp: BridgeRampInfo,
  onPlaza: boolean,
  connMask: number,
): void {
  const { rg, hasBack, hasLeft, hasRight, startY, endY, isWood, roadW } = buildBridgeApproachRamp(
    g,
    mat,
    ramp,
    onPlaza,
    connMask,
    true,
  );
  const rampHalf = roadW / 2;

  // Paired 2×1 bridge ramp roadblock: outer toll pier + slim centerline catch pier with hinged boom arm across the lane
  if (ramp.pairedSide) {
    const mirror = ramp.pairedSide === 'left';
    const hasOuter = mirror ? hasRight : hasLeft;
    const anyOuter = hasOuter || Boolean(ramp.partnerHasOuter);
    const pz = anyOuter ? -0.56 : 0.6;
    const deckY = anyOuter
      ? startY + (endY - startY) * (RAMP_JUNCTION_HUB_RATIO + (1 - RAMP_JUNCTION_HUB_RATIO) * 0.42)
      : startY + (endY - startY) * 0.25;
    const yRef = deckY - 0.09;
    const outerX = mirror ? 0.86 : -0.86;
    const innerX = mirror ? -1.04 : 1.04;
    const outerTopY = addRampTollPier(rg, mat, outerX, pz, yRef, yRef, 0.28, 0.30);
    const innerTopY = addRampTollPier(rg, mat, innerX, pz, yRef, yRef, 0.22, 0.24);
    const hx = mirror ? outerX - 0.14 : outerX + 0.14;
    const yaw = mirror ? Math.PI : 0;
    const spanLen = Math.abs(innerX - outerX) - 0.25;
    addRoadblockBoomArm(rg, mat, hx, pz, yaw, spanLen, yRef);
    addBanner(rg, mat, outerX, outerTopY, pz, 0.78, mat.crimson);
    addBrazier(rg, mat, innerX, innerTopY, pz, 0.56);
    return;
  }

  // Variant A: Straight approach ramp
  if (!hasLeft && !hasRight) {
    const pz = 0.6;
    const deckY = startY + (endY - startY) * 0.25;
    const yRef = deckY - 0.09;
    const pierX = rampHalf + 0.18;
    const topY = addRampTollPier(rg, mat, -pierX, pz, yRef, yRef, 0.28, 0.32);
    addRampTollPier(rg, mat, pierX, pz, yRef, yRef, 0.28, 0.32);
    addRoadblockBoomArm(rg, mat, -(pierX - 0.14), pz, 0, 2 * (pierX - 0.14), yRef);
    addBrazier(rg, mat, -pierX, topY, pz, 0.62);
    addBanner(rg, mat, pierX, topY, pz, 0.78, mat.crimson);
    return;
  }

  // Variant B: 90° L-turn curved approach ramp (radial gate at curve midpoint)
  if (!hasBack && hasLeft !== hasRight) {
    const deckY = (startY + endY) * 0.5;
    const yRef = deckY - 0.09;
    const sx = hasLeft ? -1 : 1;
    const halfTile = S / 2;
    const halfW = 0.59 + (rampHalf - 0.59) * 0.5;
    const rIn = halfTile - halfW;
    const rOut = halfTile + halfW;
    const rInPier = rIn - 0.145;
    const rOutPier = rOut + 0.21;
    const xIn = sx * (halfTile - rInPier * Math.SQRT1_2);
    const zIn = -halfTile + rInPier * Math.SQRT1_2;
    const xOut = sx * (halfTile - rOutPier * Math.SQRT1_2);
    const zOut = -halfTile + rOutPier * Math.SQRT1_2;
    const ux = sx * Math.SQRT1_2;
    const uz = -Math.SQRT1_2;
    const localYaw = Math.atan2(-uz, ux);

    const topY = addRampTollPier(rg, mat, xIn, zIn, yRef, yRef, 0.28, 0.28, localYaw);
    addRampTollPier(rg, mat, xOut, zOut, yRef, yRef, 0.28, 0.28, localYaw);
    const rHinge = rOutPier - 0.14;
    const hx = sx * (halfTile - rHinge * Math.SQRT1_2);
    const hz = -halfTile + rHinge * Math.SQRT1_2;
    const spanLen = rOutPier - rInPier - 0.28;
    addRoadblockBoomArm(rg, mat, hx, hz, localYaw, spanLen, yRef);
    addBrazier(rg, mat, xIn, topY, zIn, 0.58);
    addBanner(rg, mat, xOut, topY, zOut, 0.78, mat.crimson, localYaw);
    return;
  }

  // Variant C: T-junctions (Back+Left, Back+Right, Left+Right) & 4-way crossroads
  const halfTile = S / 2;
  const roadHalf = RAMP_HUB_HALF_X;
  const hubFrontZ = RAMP_HUB_FRONT_Z;
  const hubBackZ = RAMP_HUB_BACK_Z;
  const hubY = startY + (endY - startY) * RAMP_JUNCTION_HUB_RATIO;
  const hubCurbH = hubY + (isWood ? 0.08 : 0.09);

  const px = 0.86;
  const pzF = -0.6;
  const pzB = 0.76;
  const shaft = 0.25;
  const shaftHalf = 0.125;

  const tBridge = (hubFrontZ - pzF) / (halfTile + hubFrontZ);
  const yBridge = hubY + (endY - hubY) * tBridge;
  const yBridgeRef = yBridge - 0.09;
  const uSide = (halfTile - px) / (halfTile - roadHalf);
  const ySide = startY + (hubY - startY) * uSide;
  const ySideRef = ySide - 0.09;
  const uBack = (halfTile - pzB) / (halfTile - hubBackZ);
  const yBack = startY + (hubY - startY) * uBack;
  const yBackRef = yBack - 0.09;

  const frontTopY = addRampTollPier(rg, mat, -px, pzF, ySideRef, yBridgeRef, shaft, shaft);
  addRampTollPier(rg, mat, px, pzF, ySideRef, yBridgeRef, shaft, shaft);
  const backTopRef = hasBack ? Math.max(ySideRef, yBackRef) : ySideRef;
  const backTopY = addRampTollPier(rg, mat, -px, pzB, ySideRef, backTopRef, shaft, shaft);
  addRampTollPier(rg, mat, px, pzB, ySideRef, backTopRef, shaft, shaft);

  addBrazier(rg, mat, -px, frontTopY, pzF, 0.56);
  addBrazier(rg, mat, px, backTopY, pzB, 0.56);
  addBanner(rg, mat, px, frontTopY, pzF, 0.72, mat.crimson);
  addBanner(rg, mat, -px, backTopY, pzB, 0.72, mat.crimson);

  const wallTop = hubCurbH + 0.14;
  const wallH = wallTop + 0.08;
  const wallCy = (-0.08 + wallTop) / 2;
  const sideSpan = pzB - shaftHalf - (pzF + shaftHalf);
  const backSpan = 2 * (px - shaftHalf);

  // Bridge mouth (North, always open)
  addRoadblockBoomArm(rg, mat, -px + shaftHalf, pzF, 0, backSpan, yBridgeRef);

  // Right mouth (East, +X)
  if (hasRight) {
    addRoadblockBoomArm(rg, mat, px, pzF + shaftHalf, -Math.PI / 2, sideSpan, ySideRef);
  } else {
    rg.add(box(0.16, wallH, sideSpan, mat.travertine, px, wallCy, (pzF + pzB) / 2));
    rg.add(box(0.2, 0.07, sideSpan + 0.02, mat.marble, px, wallTop + 0.035, (pzF + pzB) / 2));
  }

  // Left mouth (West, -X)
  if (hasLeft) {
    addRoadblockBoomArm(rg, mat, -px, pzB - shaftHalf, Math.PI / 2, sideSpan, ySideRef);
  } else {
    rg.add(box(0.16, wallH, sideSpan, mat.travertine, -px, wallCy, (pzF + pzB) / 2));
    rg.add(box(0.2, 0.07, sideSpan + 0.02, mat.marble, -px, wallTop + 0.035, (pzF + pzB) / 2));
  }

  // Back mouth (South, +Z)
  if (hasBack) {
    addRoadblockBoomArm(rg, mat, px - shaftHalf, pzB, Math.PI, backSpan, yBackRef);
  } else {
    rg.add(box(backSpan, wallH, 0.16, mat.travertine, 0, wallCy, pzB));
    rg.add(box(backSpan + 0.02, 0.07, 0.2, mat.marble, 0, wallTop + 0.035, pzB));
  }
}

/**
 * Builds rich, role-authentic procedural 3D meshes for all Infrastructure, Housing,
 * Water, Civic Services, Health, Religion, Education, Entertainment, Monuments,
 * and Military buildings natively at their true catalog footprints.
 */
export function buildCivicBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  houseTier = 1,
  dedicatedGod?: string,
  connMask = 0,
  size = 1,
  governorRank = 0,
  extra?: CivicMeshExtra,
): THREE.Group {
  const g = new THREE.Group();
  const watered = extra?.watered !== false;
  const hasAqueduct = Boolean(extra?.hasAqueduct);

  switch (type) {
    // ═══════════════════════════════════════════════════════════════════════
    // INFRASTRUCTURE (1×1)
    // ═══════════════════════════════════════════════════════════════════════
    case 'road': {
      // Automatically turn into a sloped Roman bridge approach ramp when abutting a bridge end
      if (extra?.bridgeRamp && extra.bridgeRamp.targetDeckY > extra.bridgeRamp.baseGroundY + 0.13) {
        buildBridgeApproachRamp(g, mat, extra.bridgeRamp, false, connMask);
        if (hasAqueduct) {
          addAqueductArchOverRoad(g, mat, watered, connMask, extra?.aqueductConnMask);
        }
        return g;
      }

      addRoadPavingAndCurbs(g, mat, connMask, extra?.pairedRampApron);
      if (extra?.edgeWalls) {
        addRoadEdgeWalls(g, mat, extra.edgeWalls);
      }

      if (hasAqueduct) {
        addAqueductArchOverRoad(g, mat, watered, connMask, extra?.aqueductConnMask);
      }
      return g;
    }

    case 'plaza': {
      // Merged 2×2 Grand Imperial Marble Forum Plaza (flush, walkable, richly inlaid!)
      if (size === 2) {
        const span = S * 1.996;
        g.add(box(span, 0.11, span, mat.travertine, 0, 0.055, 0, false));
        g.add(box(span - 0.34, 0.018, span - 0.34, mat.marble, 0, 0.119, 0, false));
        g.add(box(span - 0.72, 0.016, span - 0.72, mat.sandArena, 0, 0.136, 0, false));
        // Classic geometric travertine border bars & grand rotated compass inlay
        g.add(box(span - 0.56, 0.014, 0.24, mat.travertine, 0, 0.151, 0, false));
        g.add(box(0.24, 0.014, span - 0.56, mat.travertine, 0, 0.151, 0, false));
        const bigDiamond = box(2.12, 0.015, 2.12, mat.marble, 0, 0.165, 0, false);
        bigDiamond.rotation.y = Math.PI / 4;
        g.add(bigDiamond);
        const innerDiamond = box(1.38, 0.014, 1.38, mat.travertine, 0, 0.179, 0, false);
        innerDiamond.rotation.y = Math.PI / 4;
        g.add(innerDiamond);
        // Central flushed gilded solar medallion & bronze compass ring (walkable!)
        g.add(cyl(0.68, 0.72, 0.018, 16, mat.marble, 0, 0.193, 0, false));
        g.add(cyl(0.46, 0.48, 0.018, 12, mat.bronze, 0, 0.208, 0, false));
        g.add(cyl(0.22, 0.24, 0.02, 10, mat.gold, 0, 0.224, 0, false));
        // 4 sculpted corner stone bollards with glowing bronze ceremonial braziers (tuck gently inward beside edge walls)
        const ew2 = extra?.edgeWalls;
        const corners2: [number, number, boolean][] = [
          [-1, -1, Boolean(ew2 && ((ew2.nSub ? ew2.nSub[0].kind : ew2.n.kind) !== 'none' || (ew2.wSub ? ew2.wSub[0].kind : ew2.w.kind) !== 'none' || ew2.diagNW))],
          [1, -1, Boolean(ew2 && ((ew2.nSub ? ew2.nSub[1].kind : ew2.n.kind) !== 'none' || (ew2.eSub ? ew2.eSub[0].kind : ew2.e.kind) !== 'none' || ew2.diagNE))],
          [-1, 1, Boolean(ew2 && ((ew2.sSub ? ew2.sSub[0].kind : ew2.s.kind) !== 'none' || (ew2.wSub ? ew2.wSub[1].kind : ew2.w.kind) !== 'none' || ew2.diagSW))],
          [1, 1, Boolean(ew2 && ((ew2.sSub ? ew2.sSub[1].kind : ew2.s.kind) !== 'none' || (ew2.eSub ? ew2.eSub[1].kind : ew2.e.kind) !== 'none' || ew2.diagSE))],
        ];
        for (const [sx, sz, walledCorner] of corners2) {
          const inset = walledCorner ? 1.84 : 2.04;
          const bx = sx * inset;
          const bz = sz * inset;
          g.add(box(0.32, 0.24, 0.32, mat.marble, bx, 0.23, bz));
          addBrazier(g, mat, bx, 0.35, bz, 0.62);
        }
        if (ew2) {
          addRoadEdgeWalls(g, mat, ew2);
        }
        return g;
      }

      if (extra?.bridgeRamp && extra.bridgeRamp.targetDeckY > extra.bridgeRamp.baseGroundY + 0.16) {
        buildBridgeApproachRamp(g, mat, extra.bridgeRamp, true, connMask);
        if (hasAqueduct) {
          addAqueductArchOverRoad(g, mat, watered, connMask, extra?.aqueductConnMask);
        }
        return g;
      }

      // Refined Roman Travertine Piazza: warm dressed limestone paving, recessed mosaic inlay border, subtle central rosette & stone corner curbs
      g.add(box(S * 0.996, 0.11, S * 0.996, mat.travertine, 0, 0.055, 0, false));
      g.add(box(S * 0.84, 0.018, S * 0.84, mat.marble, 0, 0.119, 0, false));
      g.add(box(S * 0.72, 0.016, S * 0.72, mat.sandArena, 0, 0.136, 0, false));
      // Subtle geometric travertine inlay compass & central bronze medallion (strictly stacked, zero Z-fighting)
      const diamond = box(S * 0.42, 0.014, S * 0.42, mat.travertine, 0, 0.151, 0, false);
      diamond.rotation.y = Math.PI / 4;
      g.add(diamond);
      g.add(cyl(0.24, 0.25, 0.014, 12, mat.marble, 0, 0.165, 0, false));
      g.add(cyl(0.11, 0.11, 0.016, 10, mat.bronze, 0, 0.18, 0, false));
      // Low carved travertine corner bollards with bronze finials (tuck gently inward beside edge walls)
      const ew1 = extra?.edgeWalls;
      const corners1: [number, number, boolean][] = [
        [-1, -1, Boolean(ew1 && (ew1.n.kind !== 'none' || ew1.w.kind !== 'none' || ew1.diagNW))],
        [1, -1, Boolean(ew1 && (ew1.n.kind !== 'none' || ew1.e.kind !== 'none' || ew1.diagNE))],
        [-1, 1, Boolean(ew1 && (ew1.s.kind !== 'none' || ew1.w.kind !== 'none' || ew1.diagSW))],
        [1, 1, Boolean(ew1 && (ew1.s.kind !== 'none' || ew1.e.kind !== 'none' || ew1.diagSE))],
      ];
      for (const [sx, sz, walledCorner] of corners1) {
        const inset = walledCorner ? 0.82 : 0.98;
        const bx = sx * inset;
        const bz = sz * inset;
        g.add(cyl(0.05, 0.068, 0.22, 8, mat.travertine, bx, 0.22, bz));
        g.add(cyl(0.058, 0.05, 0.045, 8, mat.bronze, bx, 0.34, bz));
      }
      if (ew1) {
        addRoadEdgeWalls(g, mat, ew1);
      }
      if (hasAqueduct) {
        addAqueductArchOverRoad(g, mat, watered, connMask, extra?.aqueductConnMask);
      }
      return g;
    }

    case 'low_bridge': {
      // Caesar III Low Wooden Bridge (Pons Sublicius): 1×1, 2×1/1×2, or merged 2×2 double-width timber bridge (top Y = 0.505)
      const bw = extra?.sizeX ?? size;
      const bd = extra?.sizeZ ?? size;
      const horizontal = (connMask & 10) !== 0 && (connMask & 5) === 0;
      if (bw === 2 && bd === 2) {
        const bg = buildLowBridge2x2Mesh(mat);
        bg.rotation.y = horizontal ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      if ((bw === 2 && bd === 1) || (bw === 1 && bd === 2)) {
        const bg = buildLowBridge2x1Mesh(mat);
        bg.rotation.y = bw === 1 && bd === 2 ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      const bg = new THREE.Group();
      bg.rotation.y = horizontal ? Math.PI / 2 : 0;
      // 6 driven oak pilings anchored deep into riverbed/lakebed with stone waterline collars
      for (const px of [-0.62, 0.62]) {
        for (const pz of [-0.88, 0, 0.88]) {
          bg.add(cyl(0.095, 0.115, 1.08, 8, mat.timberDark, px, 0.08, pz));
          bg.add(cyl(0.14, 0.16, 0.16, 8, mat.stoneDark, px, -0.14, pz));
        }
      }
      // Diagonal timber knee-braces supporting the central span
      for (const px of [-0.62, 0.62]) {
        for (const dir of [-1, 1]) {
          const brace = box(0.08, 0.08, 0.62, mat.timberDark, px, 0.18, dir * 0.44);
          brace.rotation.x = dir * 0.56;
          bg.add(brace);
        }
      }
      // Longitudinal & transverse heavy oak stringer beams (strictly within span S)
      for (const px of [-0.56, 0, 0.56]) {
        bg.add(box(0.11, 0.12, S, mat.timberDark, px, 0.34, 0));
      }
      for (const pz of [-0.88, 0, 0.88]) {
        bg.add(box(1.58, 0.11, 0.18, mat.timberDark, 0, 0.35, pz));
      }
      // Sun-weathered cedar planked roadway deck (top strictly at 0.46 + 0.045 = 0.505 = LOW_BRIDGE_DECK_Y)
      for (let i = -4; i <= 4; i++) {
        bg.add(box(1.46, 0.09, 0.236, i % 2 === 0 ? mat.timberPlank : mat.timber, 0, 0.46, i * 0.264));
      }
      // Timber wheel-guard curbs & mortised wooden side railings (exact span S)
      for (const px of [-0.74, 0.74]) {
        bg.add(box(0.1, 0.09, S, mat.timber, px * 0.9, 0.55, 0));
        bg.add(box(0.09, 0.08, S, mat.timberDark, px, 0.86, 0));
        bg.add(box(0.07, 0.06, S, mat.timber, px, 0.67, 0));
        for (const pz of [-0.92, -0.31, 0.31, 0.92]) {
          bg.add(box(0.11, 0.46, 0.11, mat.timberDark, px, 0.71, pz));
          bg.add(box(0.14, 0.045, 0.14, mat.timberPlank, px, 0.95, pz));
        }
      }
      // Small wrought-iron bridge torch lantern
      bg.add(cyl(0.028, 0.032, 0.36, 6, mat.ironMetal, 0.74, 1.06, 0));
      bg.add(cone(0.055, 0.12, 6, mat.fireGlow, 0.74, 1.26, 0, false));
      g.add(bg);
      return g;
    }

    case 'bridge': {
      // Caesar III High Stone Ship Bridge (Pons Lapideus): 1×1, 2×1/1×2, or merged 2×2 double-width stone viaduct (top Y = 1.03)
      const bw = extra?.sizeX ?? size;
      const bd = extra?.sizeZ ?? size;
      const horizontal = (connMask & 10) !== 0 && (connMask & 5) === 0;
      if (bw === 2 && bd === 2) {
        const bg = buildStoneBridge2x2Mesh(mat);
        bg.rotation.y = horizontal ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      if ((bw === 2 && bd === 1) || (bw === 1 && bd === 2)) {
        const bg = buildStoneBridge2x1Mesh(mat);
        bg.rotation.y = bw === 1 && bd === 2 ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      const bg = new THREE.Group();
      bg.rotation.y = horizontal ? Math.PI / 2 : 0;
      // Structural travertine deck slab (0.81..0.95) & basalt cobblestone roadway strictly ON TOP (0.95..1.03 = STONE_BRIDGE_DECK_Y)
      bg.add(box(1.80, 0.14, S, mat.travertine, 0, 0.88, 0));
      bg.add(box(1.44, 0.08, S, mat.roadStone, 0, 0.99, 0, false));
      // Twin high vaulted Roman stone arches spanning the river/lake with ship clearance underneath (exact span S)
      bg.add(romanArchWall(S, 1.02, 0.26, 1.62, 0.82, mat.travertine, -0.68, -0.18, 0, Math.PI / 2));
      bg.add(romanArchWall(S, 1.02, 0.26, 1.62, 0.82, mat.travertine, 0.68, -0.18, 0, Math.PI / 2));
      // Projecting carved marble arch keystones at the crown of each span
      bg.add(box(0.1, 0.24, 0.22, mat.marble, -0.82, 0.76, 0));
      bg.add(box(0.1, 0.24, 0.22, mat.marble, 0.82, 0.76, 0));
      // Dressed travertine cutwater piers over weathered stone waterline footings (strictly inside ±1.18 so zero neighbor pier overlap)
      for (const pz of [-0.96, 0.96]) {
        bg.add(box(1.84, 0.42, 0.44, mat.stoneDark, 0, -0.06, pz));
        bg.add(box(1.74, 0.68, 0.40, mat.travertine, 0, 0.46, pz));
        const cutL = cyl(0.22, 0.28, 0.82, 3, mat.travertine, -0.94, 0.20, pz);
        cutL.rotation.y = -Math.PI / 2;
        const cutR = cyl(0.22, 0.28, 0.82, 3, mat.travertine, 0.94, 0.20, pz);
        cutR.rotation.y = Math.PI / 2;
        bg.add(cutL, cutR);
      }
      // Sculpted marble balustrade parapets seated cleanly on outer travertine ledge (x = ±0.81, never overlapping roadStone)
      for (const px of [-0.81, 0.81]) {
        bg.add(box(0.20, 0.14, S, mat.marble, px, 1.02, 0));
        bg.add(box(0.22, 0.10, S, mat.marble, px, 1.43, 0));
        for (let bz = -0.92; bz <= 0.92; bz += 0.36) {
          bg.add(cyl(0.052, 0.062, 0.29, 8, mat.travertine, px, 1.235, bz));
        }
        // Central dressed marble keystone bollard + glowing bronze lantern
        bg.add(box(0.28, 0.56, 0.30, mat.marble, px, 1.26, 0));
        addBrazier(bg, mat, px, 1.54, 0, 0.52);
      }
      g.add(bg);
      return g;
    }

    case 'covered_bridge': {
      // Imperial Colonnaded Covered Viaduct Bridge (Pons Tectus): 1×1, 2×1/1×2, or merged 2×2 two-tier Roman Basilica Viaduct (top Y = 1.06)
      const bw = extra?.sizeX ?? size;
      const bd = extra?.sizeZ ?? size;
      const horizontal = (connMask & 10) !== 0 && (connMask & 5) === 0;
      if (bw === 2 && bd === 2) {
        const bg = buildCoveredBridge2x2Mesh(mat);
        bg.rotation.y = horizontal ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      if ((bw === 2 && bd === 1) || (bw === 1 && bd === 2)) {
        const bg = buildCoveredBridge2x1Mesh(mat);
        bg.rotation.y = bw === 1 && bd === 2 ? Math.PI / 2 : 0;
        g.add(bg);
        return g;
      }
      const bg = new THREE.Group();
      bg.rotation.y = horizontal ? Math.PI / 2 : 0;
      // High vaulted stone arch & inlaid marble promenade deck (0.81..1.03), basalt strip strictly ON TOP (1.03..1.06 = COVERED_BRIDGE_DECK_Y)
      bg.add(box(1.84, 0.22, S, mat.marble, 0, 0.92, 0));
      bg.add(box(1.24, 0.03, S, mat.roadStone, 0, 1.045, 0, false));
      bg.add(romanArchWall(S, 1.02, 0.28, 1.62, 0.82, mat.travertine, -0.74, -0.18, 0, Math.PI / 2));
      bg.add(romanArchWall(S, 1.02, 0.28, 1.62, 0.82, mat.travertine, 0.74, -0.18, 0, Math.PI / 2));
      bg.add(box(0.1, 0.24, 0.22, mat.marble, -0.88, 0.76, 0));
      bg.add(box(0.1, 0.24, 0.22, mat.marble, 0.88, 0.76, 0));
      for (const pz of [-0.96, 0.96]) {
        bg.add(box(1.94, 0.44, 0.44, mat.stoneDark, 0, -0.06, pz));
        bg.add(box(1.88, 0.68, 0.40, mat.travertine, 0, 0.46, pz));
      }
      // Low marble parapet curbs + 6 Corinthian columns lining both sides of the promenade
      for (const px of [-0.82, 0.82]) {
        bg.add(box(0.18, 0.28, S, mat.marble, px, 1.17, 0));
      }
      addColumns(
        bg,
        [
          [-0.8, -0.82], [-0.8, 0], [-0.8, 0.82],
          [0.8, -0.82], [0.8, 0], [0.8, 0.82],
        ],
        1.14,
        0.072,
        1.30,
        mat.marble,
        mat.gold,
      );
      // Molded gilded entablature, exposed timber cross-tie beams & gabled terracotta roof trimmed cleanly to exact tile span S
      bg.add(box(1.94, 0.14, S, mat.marble, 0, 2.48, 0));
      bg.add(box(2.0, 0.06, S, mat.gold, 0, 2.58, 0));
      for (const tz of [-0.82, 0, 0.82]) {
        bg.add(box(1.74, 0.08, 0.1, mat.timberDark, 0, 2.40, tz));
      }
      // Pass S - 0.16 because pitchedRoof adds 0.16 longitudinal eave overhang -> flush span S with zero neighbor Z-fighting!
      bg.add(pitchedRoof(2.14, 0.58, S - 0.16, mat.terracotta, 2.61, 0, 0, 0, mat.gold));
      // Crimson imperial banners draped along outer eaves
      bg.add(box(0.06, 0.52, 0.34, mat.crimson, -0.98, 2.24, 0));
      bg.add(box(0.06, 0.52, 0.34, mat.crimson, 0.98, 2.24, 0));
      g.add(bg);
      return g;
    }

    case 'roadblock': {
      // Auto-tiling Roman Toll & Walker Gate: Bridge Approach Ramps, Straight/Dead-End, 90° L-Turn, T-Intersection & 4-Way Crossroads
      const onPlaza = Boolean(extra?.onPlaza);
      if (extra?.bridgeRamp && extra.bridgeRamp.targetDeckY > extra.bridgeRamp.baseGroundY + (onPlaza ? 0.16 : 0.13)) {
        buildBridgeRampRoadblock(g, mat, extra.bridgeRamp, onPlaza, connMask);
        return g;
      }

      if (onPlaza) {
        g.add(box(S * 0.996, 0.11, S * 0.996, mat.travertine, 0, 0.055, 0, false));
        g.add(box(S * 0.84, 0.018, S * 0.84, mat.marble, 0, 0.119, 0, false));
        g.add(box(S * 0.72, 0.016, S * 0.72, mat.sandArena, 0, 0.136, 0, false));
        const diamond = box(S * 0.42, 0.014, S * 0.42, mat.travertine, 0, 0.151, 0, false);
        diamond.rotation.y = Math.PI / 4;
        g.add(diamond);
      } else {
        addRoadPavingAndCurbs(g, mat, connMask === 0 ? 5 : connMask);
      }
      if (extra?.edgeWalls) {
        addRoadEdgeWalls(g, mat, extra.edgeWalls);
      }

      const n = (connMask & 1) !== 0;
      const e = (connMask & 2) !== 0;
      const s = (connMask & 4) !== 0;
      const w = (connMask & 8) !== 0;
      const armsCount = (n ? 1 : 0) + (e ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0);

      // Case A: Straight or Dead-End
      if (armsCount <= 1 || (n && s && !e && !w) || (e && w && !n && !s)) {
        const isEW = (e || w) && !n && !s;
        if (!isEW) {
          for (const px of [-0.72, 0.72]) {
            g.add(box(0.42, 0.22, 0.46, mat.stoneDark, px, 0.14, 0));
            g.add(box(0.34, 0.78, 0.36, mat.travertine, px, 0.62, 0));
            g.add(box(0.42, 0.12, 0.44, mat.marble, px, 1.05, 0));
          }
          addRoadblockBoomArm(g, mat, -0.54, 0, 0, 1.12);
          addBrazier(g, mat, -0.72, 1.1, 0, 0.65);
          addBanner(g, mat, 0.72, 1.1, 0, 0.82, mat.crimson);
        } else {
          for (const pz of [-0.72, 0.72]) {
            g.add(box(0.46, 0.22, 0.42, mat.stoneDark, 0, 0.14, pz));
            g.add(box(0.36, 0.78, 0.34, mat.travertine, 0, 0.62, pz));
            g.add(box(0.44, 0.12, 0.42, mat.marble, 0, 1.05, pz));
          }
          addRoadblockBoomArm(g, mat, 0, -0.54, -Math.PI / 2, 1.12);
          addBrazier(g, mat, 0, 1.1, -0.72, 0.65);
          addBanner(g, mat, 0, 1.1, 0.72, 0.82, mat.crimson);
        }
        return g;
      }

      // Case B: 90° L-Turn Corner (diagonal twin piers & sweeping hinged barrier)
      if (armsCount === 2) {
        const ix = e ? 1 : -1;
        const iz = s ? 1 : -1;
        const ux = -ix * Math.SQRT1_2;
        const uz = -iz * Math.SQRT1_2;
        const yaw = Math.atan2(-uz, ux);

        for (const sign of [1, -1]) {
          const px = sign * ix * 0.76;
          const pz = sign * iz * 0.76;
          const pier = new THREE.Group();
          pier.position.set(px, 0, pz);
          pier.rotation.y = yaw;
          pier.add(box(0.40, 0.22, 0.40, mat.stoneDark, 0, 0.14, 0));
          pier.add(box(0.34, 0.76, 0.34, mat.travertine, 0, 0.61, 0));
          pier.add(box(0.40, 0.11, 0.40, mat.marble, 0, 1.04, 0));
          g.add(pier);
        }
        const hx = ix * 0.76 + ux * 0.20;
        const hz = iz * 0.76 + uz * 0.20;
        const spanLen = Math.hypot(1.52, 1.52) - 0.40;
        addRoadblockBoomArm(g, mat, hx, hz, yaw, spanLen);
        addBrazier(g, mat, ix * 0.76, 1.09, iz * 0.76, 0.62);
        addBanner(g, mat, -ix * 0.76, 1.09, -iz * 0.76, 0.78, mat.crimson);
        return g;
      }

      // Case C: T-Intersection (3 gates + 1 closed balustrade) & 4-Way Crossroads (4 gates)
      for (const [px, pz] of [
        [-0.78, -0.78],
        [0.78, -0.78],
        [0.78, 0.78],
        [-0.78, 0.78],
      ]) {
        g.add(box(0.36, 0.22, 0.36, mat.stoneDark, px, 0.14, pz));
        g.add(box(0.28, 0.76, 0.28, mat.travertine, px, 0.61, pz));
        g.add(box(0.36, 0.11, 0.36, mat.marble, px, 1.04, pz));
      }
      addBrazier(g, mat, -0.78, 1.08, -0.78, 0.58);
      addBrazier(g, mat, 0.78, 1.08, 0.78, 0.58);
      addBanner(g, mat, 0.78, 1.08, -0.78, 0.74, mat.crimson);
      addBanner(g, mat, -0.78, 1.08, 0.78, 0.74, mat.crimson);

      // North mouth
      if (n) {
        addRoadblockBoomArm(g, mat, -0.62, -0.78, 0, 1.24);
      } else {
        g.add(box(1.24, 0.24, 0.16, mat.travertine, 0, 0.24, -0.78));
        g.add(box(1.26, 0.07, 0.20, mat.marble, 0, 0.39, -0.78));
      }
      // East mouth
      if (e) {
        addRoadblockBoomArm(g, mat, 0.78, -0.62, -Math.PI / 2, 1.24);
      } else {
        g.add(box(0.16, 0.24, 1.24, mat.travertine, 0.78, 0.24, 0));
        g.add(box(0.20, 0.07, 1.26, mat.marble, 0.78, 0.39, 0));
      }
      // South mouth
      if (s) {
        addRoadblockBoomArm(g, mat, 0.62, 0.78, Math.PI, 1.24);
      } else {
        g.add(box(1.24, 0.24, 0.16, mat.travertine, 0, 0.24, 0.78));
        g.add(box(1.26, 0.07, 0.20, mat.marble, 0, 0.39, 0.78));
      }
      // West mouth
      if (w) {
        addRoadblockBoomArm(g, mat, -0.78, 0.62, Math.PI / 2, 1.24);
      } else {
        g.add(box(0.16, 0.24, 1.24, mat.travertine, -0.78, 0.24, 0));
        g.add(box(0.20, 0.07, 1.26, mat.marble, -0.78, 0.39, 0));
      }
      return g;
    }

    case 'garden': {
      // Merged 3×3 Imperial Botanical Garden & Tholos Rotunda
      if (size === 3) {
        return buildGarden3x3Mesh(mat);
      }
      // Merged 2×1 or 1×2 Promenade & Pergola Garden
      const gw = extra?.sizeX ?? size;
      const gd = extra?.sizeZ ?? size;
      if ((gw === 2 && gd === 1) || (gw === 1 && gd === 2)) {
        const bg = buildGarden2x1Mesh(mat);
        if (gd === 2) bg.rotation.y = Math.PI / 2;
        g.add(bg);
        return g;
      }
      // Merged 2×2 Grand Roman Peristyle Garden: marble curb, cross promenades, ornate central tiered fountain, marble benches, topiary flowerbeds & tall cypresses!
      if (size === 2) {
        const span = S * 1.94;
        g.add(box(span, 0.14, span, mat.marble, 0, 0.07, 0, false));
        g.add(box(span - 0.26, 0.06, span - 0.26, mat.foliageOlive, 0, 0.16, 0, false));
        // Broad travertine cross-promenades & circular central fountain court
        g.add(box(0.68, 0.075, span - 0.22, mat.sandArena, 0, 0.168, 0, false));
        g.add(box(span - 0.22, 0.075, 0.68, mat.sandArena, 0, 0.168, 0, false));
        g.add(cyl(1.18, 1.24, 0.08, 16, mat.travertine, 0, 0.18, 0, false));
        // Ornate 2-tier central marble peristyle fountain with animated waterJet
        g.add(cyl(0.92, 0.98, 0.28, 12, mat.marble, 0, 0.34, 0));
        g.add(cyl(0.76, 0.76, 0.08, 12, mat.waterPool, 0, 0.48, 0, false));
        g.add(cyl(0.16, 0.22, 0.74, 10, mat.marble, 0, 0.66, 0));
        g.add(cyl(0.42, 0.2, 0.14, 10, mat.marble, 0, 1.04, 0));
        g.add(cyl(0.1, 0.12, 0.22, 8, mat.gold, 0, 1.18, 0));
        const jet = cyl(0.08, 0.2, 0.56, 8, mat.waterPool, 0, 1.46, 0, false);
        jet.name = 'waterJet';
        g.add(jet);
        // 4 Sculpted quadrant flowerbeds, trimmed hedges, marble benches & tall Roman cypresses
        for (const [qx, qz] of [[-1.34, -1.34], [1.34, -1.34], [-1.34, 1.34], [1.34, 1.34]]) {
          g.add(box(1.36, 0.2, 1.36, mat.foliageOlive, qx, 0.26, qz));
          g.add(box(0.62, 0.14, 0.62, mat.foliageOlive, qx, 0.42, qz));
          g.add(box(0.24, 0.1, 0.24, mat.crimson, qx + 0.32 * Math.sign(qx), 0.4, qz - 0.22 * Math.sign(qz), false));
          g.add(box(0.22, 0.1, 0.22, mat.gold, qx - 0.24 * Math.sign(qx), 0.4, qz + 0.3 * Math.sign(qz), false));
          g.add(box(0.2, 0.1, 0.2, mat.vinePurple, qx - 0.28 * Math.sign(qx), 0.4, qz - 0.28 * Math.sign(qz), false));
          addCypress(g, mat, qx * 1.24, 0.2, qz * 1.24, 1.02);
        }
        // Marble garden benches lining the cross-promenade
        for (const [bx, bz, rot] of [
          [0, -1.64, 0],
          [0, 1.64, 0],
          [-1.64, 0, Math.PI / 2],
          [1.64, 0, Math.PI / 2],
        ]) {
          const bench = box(0.72, 0.2, 0.24, mat.marble, bx, 0.29, bz);
          bench.rotation.y = rot;
          g.add(bench);
        }
        return g;
      }

      // Sculpted 1×1 Roman Peristyle Garden: marble curb, cross paths, flowerbeds, tiered birdbath fountain & corner cypresses
      g.add(box(S * 0.94, 0.12, S * 0.94, mat.marble, 0, 0.06, 0, false));
      g.add(box(S * 0.82, 0.06, S * 0.82, mat.foliageOlive, 0, 0.14, 0, false));
      // Cross gravel paths
      g.add(box(0.36, 0.075, S * 0.84, mat.sandArena, 0, 0.148, 0, false));
      g.add(box(S * 0.84, 0.075, 0.36, mat.sandArena, 0, 0.148, 0, false));
      // Corner trimmed hedges, colorful blossoms & slender cypresses
      for (const [cx, cz] of [[-0.64, -0.64], [0.64, -0.64], [-0.64, 0.64], [0.64, 0.64]]) {
        g.add(box(0.54, 0.18, 0.54, mat.foliageOlive, cx, 0.24, cz));
        g.add(box(0.14, 0.08, 0.14, mat.crimson, cx + 0.1 * Math.sign(cx), 0.35, cz - 0.08 * Math.sign(cz), false));
        g.add(box(0.12, 0.08, 0.12, mat.gold, cx - 0.08 * Math.sign(cx), 0.35, cz + 0.1 * Math.sign(cz), false));
        addCypress(g, mat, cx * 1.06, 0.18, cz * 1.06, 0.66);
      }
      // Central marble tiered birdbath fountain
      g.add(cyl(0.38, 0.42, 0.16, 10, mat.marble, 0, 0.24, 0));
      g.add(cyl(0.3, 0.3, 0.06, 10, mat.waterPool, 0, 0.33, 0, false));
      g.add(cyl(0.08, 0.11, 0.44, 8, mat.marble, 0, 0.48, 0));
      g.add(cyl(0.22, 0.1, 0.1, 8, mat.marble, 0, 0.72, 0));
      g.add(cyl(0.06, 0.06, 0.14, 6, mat.bronze, 0, 0.82, 0));
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // HOUSING (1×1 Tiers 0–12 & Merged 2×2 Small Villa / Grand Villa / Imperial Palace)
    // ═══════════════════════════════════════════════════════════════════════
    case 'house': {
      // Merged 2×2 Patrician Estates: Tier 10 Small Villa, Tier 11 Grand Villa, Tier 12 Imperial Palace
      if (size === 2 && houseTier >= PATRICIAN_MIN_TIER) {
        const isImperial = houseTier >= 12;
        const isGrandVilla = houseTier === 11;
        const baseW = S * 1.94;
        const wallMat = isImperial ? mat.marble : isGrandVilla ? mat.stuccoCream : mat.stuccoWarm;
        const roofMat = isImperial ? mat.copperPatina : mat.terracotta;
        const trimMat = isImperial ? mat.gold : mat.marble;

        // Stepped marble villa podium
        g.add(box(baseW, 0.24, baseW, mat.travertine, 0, 0.12, 0));
        g.add(box(baseW - 0.24, 0.12, baseW - 0.24, mat.marble, 0, 0.28, 0));

        // Central sunken impluvium courtyard & reflecting pool
        g.add(box(1.9, 0.08, 1.9, mat.sandArena, 0, 0.36, 0.15, false));
        g.add(box(1.36, 0.16, 1.24, mat.marble, 0, 0.42, 0.15));
        g.add(box(1.12, 0.06, 1.0, mat.waterPool, 0, 0.51, 0.15, false));
        if (isImperial || isGrandVilla) {
          addRomanStatue(g, mat, 0, 0.51, 0.15, isImperial ? 0.64 : 0.52, isImperial ? mat.gold : mat.bronze);
        }

        // North main palatial residence hall with molded cornice & classical pediment
        const northH = isImperial ? 1.88 : isGrandVilla ? 1.52 : 1.18;
        g.add(box(baseW - 0.48, northH, 1.38, wallMat, 0, 0.34 + northH / 2, -1.42));
        addCorniceBand(g, mat, baseW - 0.48, 1.38, 0.34 + northH + 0.02, 0, -1.42, trimMat);
        addWindowRow(g, mat, 5, 3.0, 0.34 + northH * 0.64, -0.73, 'z+', 0.24, 0.32);
        addWindowRow(g, mat, 5, 3.0, 0.34 + northH * 0.64, -2.11, 'z-', 0.24, 0.32);
        g.add(pitchedRoof(baseW - 0.26, 0.56, 1.62, roofMat, 0.34 + northH + 0.1, 0, -1.42, 0, trimMat));
        addPedimentFront(
          g,
          mat,
          2.2,
          0.52,
          0,
          0.34 + northH + 0.04,
          -0.68,
          0,
          isImperial ? mat.crimson : isGrandVilla ? mat.gold : mat.terracotta,
        );

        // Flanking East & West peristyle residential wings
        const wingH = isImperial ? 1.3 : isGrandVilla ? 1.08 : 0.88;
        for (const sx of [-1.52, 1.52]) {
          g.add(box(1.12, wingH, 2.38, wallMat, sx, 0.34 + wingH / 2, 0.46));
          addCorniceBand(g, mat, 1.12, 2.38, 0.34 + wingH - 0.02, sx, 0.46, trimMat);
          g.add(pitchedRoof(1.26, 0.42, 2.52, roofMat, 0.34 + wingH, sx, 0.46, 0, trimMat));
          addWindowRow(g, mat, 3, 1.55, 0.34 + wingH * 0.58, sx + Math.sign(sx) * 0.56, sx > 0 ? 'x+' : 'x-', 0.22, 0.28);
        }

        // Front colonnaded entry portico + grand gateway arch
        g.add(romanArchWall(1.94, 1.18, 0.34, 0.92, 0.88, wallMat, 0, 0.34, 1.68, 0));
        g.add(box(2.08, 0.12, 0.44, trimMat, 0, 1.54, 1.68));
        addColumns(
          g,
          [
            [-0.92, 1.98],
            [-0.42, 1.98],
            [0.42, 1.98],
            [0.92, 1.98],
            [-0.86, -0.58],
            [-0.28, -0.58],
            [0.28, -0.58],
            [0.86, -0.58],
          ],
          1.12,
          0.08,
          0.34,
          mat.marble,
          trimMat,
        );

        // Tier-distinguishing crowning architecture
        if (isImperial) {
          // Tier 12 Imperial Palace: ribbed verdigris copper dome + crimson banners
          g.add(cyl(0.86, 0.92, 0.56, 14, mat.marble, 0, 2.5, -1.42));
          addRibbedDome(g, mat, 0.88, 0, 2.76, -1.42, mat.gold, mat.copperPatina);
          addBanner(g, mat, -1.16, 0.34, 2.04, 1.48, mat.crimson);
          addBanner(g, mat, 1.16, 0.34, 2.04, 1.48, mat.crimson);
        } else if (isGrandVilla) {
          // Tier 11 Grand Villa: 2-story marble belvedere lantern + gilded finial + hearth chimney
          g.add(box(1.22, 0.56, 1.0, mat.marble, 0, 2.3, -1.42));
          g.add(hipRoof(1.42, 0.38, 1.2, mat.terracottaDark, 2.58, 0, -1.42));
          addChimneyStack(g, mat, -1.52, 1.42, -0.52, 0.62, 0.24);
        } else {
          // Tier 10 Small Villa: cozy Tuscan terracotta hearth chimney & olive courtyard
          addChimneyStack(g, mat, -1.52, 1.22, -0.52, 0.58, 0.24);
        }

        // Formal garden cypresses & potted laurel urns flanking the courtyard
        addCypress(g, mat, -1.92, 0.24, 1.92, isImperial ? 0.94 : 0.82);
        addCypress(g, mat, 1.92, 0.24, 1.92, isImperial ? 0.94 : 0.82);
        addPottedPlanter(g, mat, -0.82, 0.34, 1.08, 0.82);
        addPottedPlanter(g, mat, 0.82, 0.34, 1.08, 0.82);
        return g;
      }

      // Tier 0: Cleared Survey Plot (corner stakes, surveyor ropes, stone foundation markers)
      if (houseTier === 0) {
        g.add(box(S * 0.9, 0.06, S * 0.9, mat.sandArena, 0, 0.03, 0, false));
        for (const [sx, sz] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]]) {
          g.add(cyl(0.04, 0.05, 0.44, 6, mat.timberDark, sx, 0.22, sz));
        }
        g.add(box(1.72, 0.025, 0.025, mat.clothCream, 0, 0.34, -0.86, false));
        g.add(box(1.72, 0.025, 0.025, mat.clothCream, 0, 0.34, 0.86, false));
        g.add(box(0.025, 0.025, 1.72, mat.clothCream, -0.86, 0.34, 0, false));
        g.add(box(0.025, 0.025, 1.72, mat.clothCream, 0.86, 0.34, 0, false));
        g.add(box(0.46, 0.22, 0.36, mat.travertine, -0.32, 0.17, -0.22));
        g.add(box(0.32, 0.18, 0.28, mat.marble, -0.28, 0.36, -0.24));
        g.add(cyl(0.07, 0.07, 0.74, 6, mat.timber, 0.36, 0.14, 0.24));
        const log2 = cyl(0.07, 0.07, 0.74, 6, mat.timber, 0.48, 0.14, 0.28);
        log2.rotation.x = Math.PI / 2;
        g.add(log2);
        return g;
      }

      // Tier 1: Small Tent (humble canvas A-frame tent, guy stakes & glowing campfire)
      if (houseTier === 1) {
        g.add(box(S * 0.9, 0.07, S * 0.9, mat.sandArena, 0, 0.035, 0, false));
        g.add(pitchedRoof(1.26, 0.88, 1.24, mat.clothCream, 0.07, -0.1, -0.06, 0, mat.timberDark));
        g.add(box(0.26, 0.44, 0.08, mat.windowDark, -0.1, 0.29, 0.56, false));
        for (const [gx, gz] of [[-0.8, -0.62], [0.6, -0.62], [-0.8, 0.52], [0.6, 0.52]]) {
          g.add(cyl(0.025, 0.03, 0.24, 5, mat.timberDark, gx, 0.15, gz));
        }
        g.add(cyl(0.22, 0.26, 0.11, 8, mat.stoneDark, 0.62, 0.11, 0.56));
        g.add(cone(0.12, 0.24, 6, mat.fireGlow, 0.62, 0.25, 0.56, false));
        addAmphora(g, mat.terracotta, -0.7, 0.07, 0.66, 0.62);
        return g;
      }

      // Tier 2: Large Tent (twin-pole canvas pavilion with golden stripe, lean-to & campfire)
      if (houseTier === 2) {
        g.add(box(S * 0.9, 0.08, S * 0.9, mat.sandArena, 0, 0.04, 0, false));
        g.add(box(1.52, 0.34, 1.38, mat.clothCream, -0.06, 0.25, -0.06));
        g.add(pitchedRoof(1.66, 0.72, 1.52, mat.clothCream, 0.42, -0.06, -0.06, 0, mat.timberDark));
        g.add(box(1.56, 0.14, 1.42, mat.canvasGold, -0.06, 0.38, -0.06, false));
        g.add(box(0.32, 0.52, 0.08, mat.windowDark, -0.06, 0.34, 0.64, false));
        addStripedAwning(g, mat, -0.06, 0.62, 0.84, 0.74, 0.32, mat.crimson, mat.clothCream, 3, 0.25, false);
        g.add(cyl(0.24, 0.28, 0.12, 8, mat.stoneDark, 0.68, 0.12, 0.62));
        g.add(cone(0.14, 0.28, 6, mat.fireGlow, 0.68, 0.28, 0.62, false));
        addAmphora(g, mat.terracotta, -0.74, 0.08, 0.68, 0.68);
        addAmphora(g, mat.terracotta, -0.54, 0.08, 0.78, 0.56);
        return g;
      }

      // Tier 3: Small Shack (mudbrick & timber hut with rustic pitched timber roof)
      if (houseTier === 3) {
        g.add(box(S * 0.9, 0.09, S * 0.9, mat.sandArena, 0, 0.045, 0, false));
        g.add(box(1.36, 0.74, 1.24, mat.stuccoWarm, -0.06, 0.46, -0.04));
        g.add(pitchedRoof(1.54, 0.48, 1.42, mat.timber, 0.83, -0.06, -0.04, 0, mat.timberDark));
        addDoorway(g, mat, -0.26, 0.09, 0.58, 0.3, 0.48, 0, mat.timberDark);
        addWindowRow(g, mat, 1, 0, 0.54, 0.58, 'z+', 0.2, 0.2, 0.28);
        addAmphora(g, mat.terracotta, 0.68, 0.09, 0.58, 0.62);
        g.add(box(0.42, 0.18, 0.26, mat.timberDark, -0.58, 0.18, 0.7));
        return g;
      }

      // Tier 4: Large Shack (sturdier stone-footed plaster & timber house with terracotta roof & chimney)
      if (houseTier === 4) {
        g.add(box(S * 0.9, 0.11, S * 0.9, mat.travertine, 0, 0.055, 0));
        g.add(box(1.54, 0.84, 1.38, mat.plasterOchre, -0.04, 0.53, -0.04));
        g.add(box(1.58, 0.08, 1.42, mat.timberDark, -0.04, 0.92, -0.04));
        g.add(pitchedRoof(1.72, 0.52, 1.56, mat.terracottaDark, 0.95, -0.04, -0.04, 0, mat.timberDark));
        addDoorway(g, mat, -0.32, 0.11, 0.65, 0.32, 0.5);
        addWindowRow(g, mat, 1, 0, 0.6, 0.65, 'z+', 0.22, 0.22, 0.32);
        addWindowRow(g, mat, 2, 0.64, 0.6, -0.82, 'x-', 0.2, 0.2, -0.04);
        addChimneyStack(g, mat, 0.44, 0.98, -0.4, 0.62, 0.22);
        addAmphora(g, mat.terracotta, -0.76, 0.11, 0.68, 0.64);
        return g;
      }

      // Tier 5: Small Casa (refined warm stucco home, striped awning, terracotta roof, brick chimney & planter)
      if (houseTier === 5) {
        g.add(box(S * 0.9, 0.12, S * 0.9, mat.travertine, 0, 0.06, 0));
        g.add(box(1.58, 0.9, 1.44, mat.stuccoWarm, -0.04, 0.57, -0.04));
        g.add(pitchedRoof(1.76, 0.54, 1.62, mat.terracotta, 1.02, -0.04, -0.04, 0, mat.terracottaDark));
        addDoorway(g, mat, -0.34, 0.12, 0.68, 0.32, 0.52);
        addWindowRow(g, mat, 1, 0, 0.64, 0.68, 'z+', 0.24, 0.24, 0.34);
        addWindowRow(g, mat, 2, 0.66, 0.64, -0.84, 'x-', 0.22, 0.22, -0.04);
        addChimneyStack(g, mat, 0.46, 1.06, -0.42, 0.68, 0.24);
        addStripedAwning(g, mat, -0.34, 0.74, 0.85, 0.58, 0.32, mat.crimson, mat.clothCream, 3, 0.25, false);
        addPottedPlanter(g, mat, 0.76, 0.12, 0.64, 0.58);
        addAmphora(g, mat.terracotta, -0.78, 0.12, 0.68, 0.66);
        return g;
      }

      // Tier 6: Large Casa (2-story sunny stucco Roman townhouse with cornice band & twin planters)
      if (houseTier === 6) {
        g.add(box(S * 0.92, 0.14, S * 0.92, mat.travertine, 0, 0.07, 0));
        g.add(box(1.68, 1.32, 1.54, mat.stuccoCream, 0, 0.8, -0.02));
        addCorniceBand(g, mat, 1.72, 1.58, 0.82, 0, -0.02, mat.travertine);
        addDoorway(g, mat, -0.36, 0.14, 0.75, 0.34, 0.54);
        addStripedAwning(g, mat, -0.36, 0.76, 0.92, 0.62, 0.32, mat.canvasBlue, mat.clothCream, 3, 0.25, false);
        addWindowRow(g, mat, 2, 0.76, 1.16, 0.75, 'z+', 0.22, 0.26);
        addWindowRow(g, mat, 2, 0.74, 1.16, 0.84, 'x+', 0.2, 0.24);
        g.add(hipRoof(1.88, 0.46, 1.74, mat.terracotta, 1.46, 0, -0.02));
        addChimneyStack(g, mat, 0.5, 1.52, -0.44, 0.62, 0.24);
        addPottedPlanter(g, mat, 0.74, 0.14, 0.74, 0.6);
        addPottedPlanter(g, mat, -0.78, 0.14, 0.74, 0.56);
        return g;
      }

      // Tier 7: Small Insula (2.5-story Roman brick & ochre plaster apartment block with shopfront arches)
      if (houseTier === 7) {
        g.add(box(S * 0.92, 0.14, S * 0.92, mat.stoneDark, 0, 0.07, 0));
        g.add(box(1.74, 0.6, 1.62, mat.brickRed, 0, 0.44, 0));
        g.add(box(0.38, 0.44, 0.08, mat.windowDark, -0.42, 0.36, 0.82, false));
        g.add(box(0.38, 0.44, 0.08, mat.windowDark, 0.42, 0.36, 0.82, false));
        g.add(box(1.7, 0.92, 1.58, mat.plasterOchre, 0, 1.2, 0));
        addCorniceBand(g, mat, 1.74, 1.62, 0.76, 0, 0, mat.travertine);
        addWindowRow(g, mat, 3, 1.04, 1.18, 0.79, 'z+', 0.2, 0.24);
        addWindowRow(g, mat, 2, 0.72, 1.18, 0.85, 'x+', 0.2, 0.24);
        g.add(hipRoof(1.9, 0.44, 1.78, mat.terracotta, 1.66, 0, 0));
        addChimneyStack(g, mat, 0.52, 1.72, -0.46, 0.54, 0.22);
        return g;
      }

      // Tier 8: Medium Insula (3-story brick & ochre insula with projecting timber balcony & flowerboxes)
      if (houseTier === 8) {
        g.add(box(S * 0.92, 0.14, S * 0.92, mat.stoneDark, 0, 0.07, 0));
        g.add(box(1.78, 0.64, 1.66, mat.brickRed, 0, 0.46, 0));
        g.add(box(0.38, 0.46, 0.08, mat.windowDark, -0.44, 0.38, 0.84, false));
        g.add(box(0.38, 0.46, 0.08, mat.windowDark, 0.44, 0.38, 0.84, false));
        addStripedAwning(g, mat, -0.44, 0.72, 0.98, 0.66, 0.3, mat.canvasGold, mat.clothCream, 3, 0.28, false);
        g.add(box(1.74, 1.12, 1.62, mat.plasterOchre, 0, 1.34, 0));
        addCorniceBand(g, mat, 1.76, 1.64, 0.8, 0, 0, mat.travertine);
        addCorniceBand(g, mat, 1.74, 1.62, 1.38, 0, 0, mat.marble);
        g.add(box(1.36, 0.08, 0.32, mat.timberDark, 0, 0.86, 0.92));
        g.add(box(1.36, 0.22, 0.06, mat.timberPlank, 0, 0.99, 1.05));
        g.add(box(0.36, 0.1, 0.12, mat.foliageOlive, -0.42, 1.12, 1.04, false));
        g.add(box(0.36, 0.1, 0.12, mat.foliageOlive, 0.42, 1.12, 1.04, false));
        addWindowRow(g, mat, 3, 1.06, 1.12, 0.81, 'z+', 0.2, 0.26);
        addWindowRow(g, mat, 3, 1.06, 1.64, 0.81, 'z+', 0.2, 0.24);
        addWindowRow(g, mat, 2, 0.74, 1.64, 0.87, 'x+', 0.2, 0.24);
        addWindowRow(g, mat, 2, 0.74, 1.64, -0.87, 'x-', 0.2, 0.24);
        g.add(hipRoof(1.94, 0.46, 1.84, mat.terracotta, 1.9, 0, 0));
        addChimneyStack(g, mat, 0.54, 1.96, -0.48, 0.56, 0.24);
        return g;
      }

      // Tier 9: Grand Insula (3.5-story travertine-banded insula with arched arcade loggia, twin balconies & corner pilasters)
      if (houseTier === 9) {
        g.add(box(S * 0.94, 0.16, S * 0.94, mat.travertine, 0, 0.08, 0));
        g.add(box(1.86, 0.68, 1.72, mat.brickRed, 0, 0.5, 0));
        g.add(romanArchWall(1.86, 0.66, 0.16, 0.54, 0.48, mat.travertine, 0, 0.16, 0.86, 0));
        g.add(box(1.82, 1.46, 1.68, mat.stuccoCream, 0, 1.56, 0));
        addCorniceBand(g, mat, 1.86, 1.72, 0.86, 0, 0, mat.marble);
        addCorniceBand(g, mat, 1.84, 1.7, 1.56, 0, 0, mat.marble);
        addCorniceBand(g, mat, 1.86, 1.72, 2.26, 0, 0, mat.gold);
        // Twin marble-balustrade balconies
        for (const by of [0.94, 1.64]) {
          g.add(box(1.48, 0.08, 0.3, mat.marble, 0, by, 0.94));
          g.add(box(1.48, 0.2, 0.06, mat.travertine, 0, by + 0.12, 1.06));
        }
        addWindowRow(g, mat, 3, 1.12, 1.24, 0.84, 'z+', 0.22, 0.26);
        addWindowRow(g, mat, 3, 1.12, 1.92, 0.84, 'z+', 0.22, 0.26);
        addWindowRow(g, mat, 3, 1.04, 1.92, 0.91, 'x+', 0.2, 0.24);
        addWindowRow(g, mat, 3, 1.04, 1.92, -0.91, 'x-', 0.2, 0.24);
        g.add(hipRoof(2.04, 0.48, 1.92, mat.terracotta, 2.3, 0, 0));
        addPottedPlanter(g, mat, -0.84, 0.16, 0.96, 0.56);
        addPottedPlanter(g, mat, 0.84, 0.16, 0.96, 0.56);
        return g;
      }

      // Tier 10 (1×1 fallback): Small Villa (U-shaped peristyle courtyard villa with turquoise impluvium pool)
      if (houseTier === 10) {
        g.add(box(S * 0.94, 0.16, S * 0.94, mat.travertine, 0, 0.08, 0));
        g.add(box(0.86, 0.08, 0.82, mat.marble, 0, 0.2, 0.18));
        g.add(box(0.66, 0.06, 0.62, mat.waterPool, 0, 0.25, 0.18, false));
        g.add(box(1.9, 1.08, 0.74, mat.stuccoCream, 0, 0.7, -0.58));
        g.add(pitchedRoof(2.04, 0.44, 0.88, mat.terracotta, 1.24, 0, -0.58, 0, mat.marble));
        g.add(box(0.54, 0.86, 1.38, mat.stuccoWarm, -0.68, 0.59, 0.22));
        g.add(box(0.54, 0.86, 1.38, mat.stuccoWarm, 0.68, 0.59, 0.22));
        g.add(pitchedRoof(0.64, 0.3, 1.48, mat.terracotta, 1.02, -0.68, 0.22));
        g.add(pitchedRoof(0.64, 0.3, 1.48, mat.terracotta, 1.02, 0.68, 0.22));
        g.add(romanArchWall(0.86, 0.82, 0.22, 0.44, 0.56, mat.stuccoCream, 0, 0.16, 0.84, 0));
        addCorniceBand(g, mat, 1.9, 0.74, 1.22, 0, -0.58, mat.marble);
        addColumns(g, [[-0.36, -0.12], [0.36, -0.12]], 0.86, 0.055, 0.16, mat.marble, mat.gold);
        addPottedPlanter(g, mat, -0.68, 0.16, 0.96, 0.54);
        addPottedPlanter(g, mat, 0.68, 0.16, 0.96, 0.54);
        addWindowRow(g, mat, 3, 1.2, 0.86, -0.95, 'z-', 0.2, 0.26);
        return g;
      }

      // Tier 11 (1×1 fallback): Grand Villa (2-story marble villa with belvedere loggia & gilded cornice)
      if (houseTier === 11) {
        g.add(box(S * 0.96, 0.2, S * 0.96, mat.marble, 0, 0.1, 0));
        g.add(box(1.88, 1.12, 1.64, mat.stuccoCream, 0, 0.76, -0.06));
        g.add(box(1.98, 0.1, 1.74, mat.gold, 0, 1.36, -0.06));
        g.add(hipRoof(2.08, 0.46, 1.84, mat.terracotta, 1.4, 0, -0.06));
        g.add(box(0.96, 0.54, 0.88, mat.marble, 0, 1.88, -0.14));
        g.add(hipRoof(1.12, 0.3, 1.04, mat.terracottaDark, 2.15, 0, -0.14));
        addColumns(g, [[-0.68, 0.92], [-0.24, 0.92], [0.24, 0.92], [0.68, 0.92]], 1.06, 0.06, 0.2, mat.marble, mat.gold);
        g.add(box(1.62, 0.1, 0.36, mat.marble, 0, 1.32, 0.88));
        addPedimentFront(g, mat, 1.56, 0.36, 0, 1.32, 1.02, 0, mat.gold);
        addDoorway(g, mat, 0, 0.2, 0.76, 0.38, 0.62, 0, mat.marble);
        addWindowRow(g, mat, 3, 1.12, 0.96, 0.76, 'z+', 0.2, 0.26);
        addPottedPlanter(g, mat, -0.94, 0.2, 0.86, 0.62);
        addPottedPlanter(g, mat, 0.94, 0.2, 0.86, 0.62);
        return g;
      }

      // Tier 12 (1×1 fallback): Imperial Palace (marble & ribbed verdigris copper dome, crimson banners)
      g.add(box(S * 0.98, 0.24, S * 0.98, mat.marble, 0, 0.12, 0));
      g.add(box(1.94, 1.24, 1.78, mat.marble, 0, 0.86, -0.04));
      addCorniceBand(g, mat, 1.94, 1.78, 1.5, 0, -0.04, mat.gold);
      addWindowRow(g, mat, 3, 1.2, 1.06, 0.85, 'z+', 0.2, 0.3);
      addWindowRow(g, mat, 3, 1.2, 1.06, -0.93, 'z-', 0.2, 0.3);
      addDoorway(g, mat, 0, 0.24, 0.85, 0.42, 0.68, 0, mat.gold);
      g.add(cyl(0.76, 0.82, 0.5, 14, mat.marble, 0, 1.82, -0.06));
      addRibbedDome(g, mat, 0.78, 0, 2.06, -0.06, mat.copperPatina, mat.gold);
      addColumns(g, [[-0.84, 0.98], [-0.36, 0.98], [0.36, 0.98], [0.84, 0.98]], 1.24, 0.065, 0.24, mat.marble, mat.gold);
      addPedimentFront(g, mat, 1.84, 0.42, 0, 1.48, 1.02, 0, mat.crimson);
      addBanner(g, mat, -0.96, 0.24, 0.96, 1.18, mat.crimson);
      addBanner(g, mat, 0.96, 0.24, 0.96, 1.18, mat.crimson);
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // WATER INFRASTRUCTURE (Well 1×1, Reservoir 3×3, Aqueduct 1×1, Fountain 1×1)
    // ═══════════════════════════════════════════════════════════════════════
    case 'well': {
      // Hollow stone puteus wellhead with open mouth, dark recessed shaft, deep water, windlass, rope & terracotta canopy
      g.add(cyl(0.86, 0.94, 0.14, 10, mat.travertine, 0, 0.07, 0));
      // Open-ended outer masonry curb (no top lid covering the well mouth)
      g.add(cyl(0.56, 0.62, 0.6, 10, mat.stoneDark, 0, 0.44, 0, true, true));

      // Hollow annular marble coping rim (outer lip r=0.60..0.62, open center hole r=0.40)
      const rimLathe = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.56, 0.73),
          new THREE.Vector2(0.6, 0.74),
          new THREE.Vector2(0.62, 0.83),
          new THREE.Vector2(0.4, 0.83),
          new THREE.Vector2(0.4, 0.73),
        ],
        10,
      );
      const rimGeo = rimLathe.toNonIndexed();
      rimLathe.dispose();
      rimGeo.computeVertexNormals();
      const rimMesh = new THREE.Mesh(rimGeo, mat.marble);
      rimMesh.castShadow = true;
      rimMesh.receiveShadow = true;
      g.add(rimMesh);

      // Dark recessed inner shaft lining (descending profile -> inward-facing normals)
      const innerShaftGeo = new THREE.LatheGeometry(
        [new THREE.Vector2(0.4, 0.74), new THREE.Vector2(0.4, 0.4)],
        10,
      );
      innerShaftGeo.computeVertexNormals();
      const innerShaft = new THREE.Mesh(innerShaftGeo, mat.coalDark);
      innerShaft.castShadow = false;
      innerShaft.receiveShadow = true;
      g.add(innerShaft);

      // Deep water gleaming down inside the open well shaft (top at y=0.46, 0.37 below rim)
      g.add(cyl(0.4, 0.4, 0.04, 10, mat.waterPool, 0, 0.44, 0, false));

      // Timber A-frame supports seated on the solid marble coping ring (r=0.50) & windlass roller
      g.add(box(0.1, 1.04, 0.1, mat.timberDark, -0.5, 1.14, 0));
      g.add(box(0.1, 1.04, 0.1, mat.timberDark, 0.5, 1.14, 0));
      const drum = cyl(0.08, 0.08, 1.02, 8, mat.timberPlank, 0, 1.16, 0);
      drum.rotation.z = Math.PI / 2;
      g.add(drum);
      // Rope descending from windlass roller down into the open well shaft, plus wooden bucket beside base
      g.add(cyl(0.02, 0.02, 0.68, 5, mat.clothCream, 0, 0.82, 0, false));
      g.add(cyl(0.12, 0.09, 0.18, 8, mat.timber, 0.56, 0.22, 0.44));
      // Terracotta shelter canopy
      g.add(pitchedRoof(1.42, 0.44, 1.16, mat.terracotta, 1.6, 0, 0, 0, mat.terracottaDark));
      return g;
    }

    case 'reservoir': {
      // Native 3×3 Castellum Aquae: monumental arched stone cistern with flush aqueduct sluice bridges on any of the 12 perimeter slots!
      const span = S * 2.86;
      const half = 3.09;
      const wallH = 1.68; // 0.22 plinth + 1.68 wall = 1.90, marble deck top = 1.99, water top = 2.10 (100% flush with Aqueduct!)
      const basinMat = watered ? mat.waterPool : mat.sandArena;

      // Stepped foundation plinth
      g.add(box(span, 0.22, span, mat.stoneDark, 0, 0.11, 0));
      // Outer vaulted masonry walls (3 arches per side)
      for (const side of [-1, 1]) {
        for (const offset of [-1.85, 0, 1.85]) {
          g.add(romanArchWall(1.9, wallH, 0.46, 1.16, 1.14, mat.travertine, offset, 0.22, side * half, 0));
          g.add(romanArchWall(1.9, wallH, 0.46, 1.16, 1.14, mat.travertine, side * half, 0.22, offset, Math.PI / 2));
        }
      }
      // Solid inner cistern retaining walls & rim walk (deck top = 1.99, exact match to aqueduct cornice!)
      g.add(box(span - 0.86, wallH - 0.06, span - 0.86, mat.travertine, 0, 0.22 + (wallH - 0.06) / 2, 0));
      g.add(box(span - 0.08, 0.1, span - 0.08, mat.marble, 0, AQ_CORNICE_Y, 0));
      // Water basin (top = 2.04 + 0.06 = 2.10, exact match to Aqueduct channel water!)
      const basinW = span - 1.2;
      g.add(box(basinW, 0.12, basinW, basinMat, 0, 2.04, 0, false));
      // Four corner bastion turrets placed cleanly outside ±2.67 so off-center aqueducts at ±S (±2.40) connect unobstructed!
      const bastionPos = 3.12;
      for (const [bx, bz] of [
        [-bastionPos, -bastionPos],
        [bastionPos, -bastionPos],
        [-bastionPos, bastionPos],
        [bastionPos, bastionPos],
      ]) {
        g.add(box(0.86, wallH + 0.46, 0.86, mat.travertine, bx, 0.22 + (wallH + 0.46) / 2, bz));
        g.add(box(0.98, 0.14, 0.98, mat.marble, bx, wallH + 0.72, bz));
        g.add(dome(0.32, mat.copperPatina, bx, wallH + 0.78, bz, 12, 8, 0.52));
      }
      // Central distribution valve bridge & copper-domed castellum pavilion
      g.add(box(basinW + 0.12, 0.12, 0.56, mat.travertine, 0, 2.17, 0));
      g.add(cyl(0.54, 0.62, 0.52, 12, mat.marble, 0, 2.42, 0));
      g.add(dome(0.56, mat.copperPatina, 0, 2.66, 0, 14, 8, 0.54));

      // Seamless Aqueduct Sluice Intake/Outlet Connectors for all 12 perimeter slots (bits 0..11 of connMask)
      // Bits 0..2: North (-Z) dx=-1,0,1; Bits 3..5: East (+X) dz=-1,0,1; Bits 6..8: South (+Z) dx=-1,0,1; Bits 9..11: West (-X) dz=-1,0,1
      const addReservoirSluice = (axis: 'NS' | 'EW', sign: -1 | 1, laneOffset: number) => {
        const sg = new THREE.Group();
        // Basin edge is at ±2.83; 3×3 outer tile edge is at ±3.60. Span smoothly from 2.74 to 3.64 (0.90 len, center 3.19)
        const spanLen = 0.92;
        const centerDist = 3.19;
        if (axis === 'NS') {
          sg.position.set(laneOffset, 0, sign * centerDist);
          sg.rotation.y = -Math.PI / 2;
        } else {
          sg.position.set(sign * centerDist, 0, laneOffset);
        }
        // Dressed outer support abutment pier bridging the gap cleanly from reservoir masonry wall to tile edge (x = 3.12..3.60)
        const outerLocalX = sign * 0.18;
        sg.add(box(0.54, 0.22, 0.56, mat.stoneDark, outerLocalX, 0.11, 0));
        sg.add(box(0.48, 1.68, 0.44, mat.travertine, outerLocalX, 1.06, 0));
        // Continuous marble deck ledge, stone channel parapets & flush turquoise water trough flowing straight into the pool!
        sg.add(box(spanLen, 0.1, 0.52, mat.marble, 0, AQ_CORNICE_Y, 0));
        sg.add(box(spanLen, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, -0.2));
        sg.add(box(spanLen, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, 0.2));
        sg.add(box(spanLen, 0.1, 0.28, basinMat, 0, AQ_WATER_Y, 0, false));
        // Carved bronze Roman sluice-gate collar framing the water mouth at the reservoir rim
        const mouthLocalX = -sign * 0.34;
        sg.add(box(0.08, 0.3, 0.08, mat.bronze, mouthLocalX, 2.13, -0.22));
        sg.add(box(0.08, 0.3, 0.08, mat.bronze, mouthLocalX, 2.13, 0.22));
        sg.add(box(0.1, 0.07, 0.54, mat.bronze, mouthLocalX, 2.28, 0));
        g.add(sg);
      };

      const offsets = [-S, 0, S];
      for (let i = 0; i < 3; i++) {
        if ((connMask & (1 << i)) !== 0) addReservoirSluice('NS', -1, offsets[i]); // North
        if ((connMask & (1 << (3 + i))) !== 0) addReservoirSluice('EW', 1, offsets[i]); // East
        if ((connMask & (1 << (6 + i))) !== 0) addReservoirSluice('NS', 1, offsets[i]); // South
        if ((connMask & (1 << (9 + i))) !== 0) addReservoirSluice('EW', -1, offsets[i]); // West
      }
      return g;
    }

    case 'aqueduct': {
      // Auto-tiling Roman Stone Aqueduct with true semicircular arches & elevated water channel flush with Reservoirs!
      const n = (connMask & 1) !== 0;
      const e = (connMask & 2) !== 0;
      const s = (connMask & 4) !== 0;
      const w = (connMask & 8) !== 0;
      const isolated = !n && !e && !s && !w;
      const effE = isolated ? true : e;
      const effW = isolated ? true : w;
      const channelMat = watered ? mat.waterPool : mat.sandArena;

      // Central masonry pier with molded plinth, marble cornice & central water basin
      g.add(box(0.56, 0.22, 0.56, mat.stoneDark, 0, 0.11, 0));
      g.add(box(0.44, 1.68, 0.44, mat.travertine, 0, 1.06, 0));
      g.add(box(0.54, 0.1, 0.54, mat.marble, 0, AQ_CORNICE_Y, 0));
      g.add(box(0.32, 0.1, 0.32, channelMat, 0, AQ_WATER_Y, 0, false));

      // Crisp parapet cap stones on non-connected sides of the central junction so corners & dead-ends never leak
      if (!n) g.add(box(0.5, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, -0.2));
      if (!s) g.add(box(0.5, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, 0.2));
      if (!effE) g.add(box(0.09, AQ_WALL_H, 0.5, mat.travertine, 0.2, AQ_WALL_Y, 0));
      if (!effW) g.add(box(0.09, AQ_WALL_H, 0.5, mat.travertine, -0.2, AQ_WALL_Y, 0));

      // Each arm reaches strictly from central pier edge (0.20) to exact tile edge (S/2 = 1.20) -> len = 1.00, center = 0.70!
      const armLen = S * 0.5 - 0.2;
      const armCenter = 0.2 + armLen * 0.5;
      const addArm = (dx: number, dz: number, rotY: number) => {
        const arm = new THREE.Group();
        arm.position.set(dx * armCenter, 0, dz * armCenter);
        arm.rotation.y = rotY;
        arm.add(romanArchWall(armLen, 1.85, 0.42, armLen * 0.66, 1.32, mat.travertine, 0, 0.04, 0, 0));
        arm.add(box(armLen, 0.1, 0.52, mat.marble, 0, AQ_CORNICE_Y, 0));
        arm.add(box(armLen, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, -0.2));
        arm.add(box(armLen, AQ_WALL_H, 0.09, mat.travertine, 0, AQ_WALL_Y, 0.2));
        arm.add(box(armLen, 0.1, 0.28, channelMat, 0, AQ_WATER_Y, 0, false));
        g.add(arm);
      };

      if (n) addArm(0, -1, Math.PI / 2);
      if (s) addArm(0, 1, Math.PI / 2);
      if (effE) addArm(1, 0, 0);
      if (effW) addArm(-1, 0, 0);
      return g;
    }

    case 'fountain': {
      // Ornate Marble Nymphaeum Fountain: octagonal basin, colonnaded back apse, double bowl & animated waterJet!
      g.add(cyl(1.06, 1.12, 0.14, 8, mat.travertine, 0, 0.07, 0));
      // Outer octagonal marble basin & turquoise water (or warm mosaic stone basin if dry)
      g.add(cyl(0.88, 0.94, 0.42, 8, mat.marble, 0, 0.34, 0.08));
      g.add(cyl(0.74, 0.74, 0.08, 8, watered ? mat.waterPool : mat.sandArena, 0, 0.54, 0.08, false));
      // Rear sculptural marble nymphaeum screen with flanking columns & pediment
      g.add(box(1.24, 1.12, 0.24, mat.marble, 0, 0.7, -0.72));
      addColumns(g, [[-0.56, -0.58], [0.56, -0.58]], 1.06, 0.065, 0.14, mat.marble, mat.gold);
      g.add(pitchedRoof(1.42, 0.34, 0.42, mat.terracotta, 1.24, 0, -0.66, 0, mat.gold));
      // Central tiered marble pedestal & bronze lion-head spout
      g.add(cyl(0.14, 0.22, 0.62, 8, mat.marble, 0, 0.72, 0.08));
      g.add(cyl(0.36, 0.18, 0.16, 10, mat.marble, 0, 1.06, 0.08));
      g.add(cyl(0.12, 0.16, 0.22, 8, mat.bronze, 0, 1.24, 0.08));
      if (watered) {
        // Preserved animated waterJet child name for RomanScene.ts!
        const jet = cyl(0.08, 0.22, 0.68, 8, mat.waterPool, 0, 1.56, 0.08, false);
        jet.name = 'waterJet';
        g.add(jet);
      }
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // CIVIC & HEALTH SERVICES
    // ═══════════════════════════════════════════════════════════════════════
    case 'prefecture': {
      // 1×1 Vigiles Fire & Watch Station: arched fire-cart bay, stone watchtower, bronze alarm bell, brazier & crimson pennant
      g.add(box(S * 0.92, 0.14, S * 0.92, mat.stoneDark, 0, 0.07, 0));
      // Main brick & travertine barracks hall with arched cart bay
      g.add(box(1.32, 0.94, 1.46, mat.travertine, -0.34, 0.61, 0.04));
      g.add(box(0.56, 0.56, 0.08, mat.windowDark, -0.34, 0.42, 0.78, false));
      g.add(pitchedRoof(1.46, 0.44, 1.58, mat.crimson, 1.08, -0.34, 0.04, 0, mat.gold));
      // Tall corner crenellated watchtower with bronze warning bell & signal brazier
      g.add(box(0.76, 1.88, 0.76, mat.brickRed, 0.56, 1.08, -0.38));
      g.add(box(0.88, 0.14, 0.88, mat.travertine, 0.56, 2.04, -0.38));
      for (const [mx, mz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
        g.add(box(0.2, 0.18, 0.2, mat.travertine, 0.56 + mx, 2.2, -0.38 + mz));
      }
      // Bronze fire bell & rooftop brazier
      g.add(cyl(0.08, 0.14, 0.2, 8, mat.gold, 0.56, 1.66, 0.08));
      addBrazier(g, mat, 0.56, 2.1, -0.38, 0.7);
      // Red leather water bucket & Vigiles banner
      g.add(cyl(0.14, 0.11, 0.24, 8, mat.timberDark, 0.54, 0.26, 0.54));
      addBanner(g, mat, 0.84, 0.14, 0.74, 1.32, mat.crimson);
      return g;
    }

    case 'engineer_post': {
      // 1×1 Fabri Architects' Guildhouse: drafting hall, timber leveling crane, dressed ashlar blocks & brass emblem
      g.add(box(S * 0.92, 0.14, S * 0.92, mat.stoneDark, 0, 0.07, 0));
      // Stone workshop hall with timber upper truss & tiled roof
      g.add(box(1.36, 0.94, 1.24, mat.stuccoWarm, -0.32, 0.61, -0.26));
      g.add(pitchedRoof(1.52, 0.44, 1.38, mat.terracottaDark, 1.08, -0.32, -0.26, 0, mat.timberDark));
      addDoorway(g, mat, -0.32, 0.14, 0.37, 0.34, 0.54);
      addWindowRow(g, mat, 2, 0.62, 0.72, -1.0, 'x-', 0.22, 0.24, -0.26);
      // Timber engineering crane & dressed stone blocks in yard
      addTimberCrane(g, mat, 0.64, 0.14, -0.08, 0.72, -0.45, mat.travertine);
      g.add(box(0.46, 0.24, 0.38, mat.travertine, -0.36, 0.26, 0.76));
      g.add(box(0.32, 0.22, 0.3, mat.marble, 0.14, 0.25, 0.78));
      // Hanging bronze guild square sign
      g.add(box(0.28, 0.26, 0.06, mat.bronze, -0.32, 1.28, 0.44));
      return g;
    }

    case 'barber': {
      // 1×1 Roman Tonstrina: sunny stucco pavilion, bright crimson/cream striped awning, tiled mosaic porch & bronze basin
      g.add(box(S * 0.9, 0.14, S * 0.9, mat.marble, 0, 0.07, 0));
      g.add(box(1.62, 0.96, 1.22, mat.stuccoCream, 0, 0.62, -0.26));
      g.add(hipRoof(1.82, 0.44, 1.4, mat.terracotta, 1.1, 0, -0.26));
      addDoorway(g, mat, 0, 0.14, 0.36, 0.38, 0.56);
      addWindowRow(g, mat, 2, 0.98, 0.68, 0.36, 'z+', 0.22, 0.24);
      // Iconic crimson-and-cream striped Tonstrina front awning
      addStripedAwning(g, mat, 0, 0.9, 0.68, 1.56, 0.62, mat.crimson, mat.clothCream, 7, 0.24, true, 0.14);
      // Bronze shaving basin on marble stand & barber pole emblem
      g.add(cyl(0.14, 0.16, 0.46, 8, mat.marble, -0.56, 0.37, 0.74));
      g.add(cyl(0.22, 0.12, 0.1, 8, mat.gold, -0.56, 0.62, 0.74));
      g.add(cyl(0.06, 0.06, 0.92, 8, mat.crimson, 0.68, 0.6, 0.74));
      g.add(cyl(0.07, 0.07, 0.22, 8, mat.clothCream, 0.68, 0.6, 0.74));
      g.add(cyl(0.09, 0.09, 0.1, 8, mat.gold, 0.68, 1.08, 0.74));
      return g;
    }

    case 'clinic': {
      // 1×1 Valetudinarium Clinic: serene white marble colonnade, herb planters & bold crimson healing emblem
      g.add(box(S * 0.92, 0.16, S * 0.92, mat.travertine, 0, 0.08, 0));
      g.add(box(1.68, 1.0, 1.28, mat.marble, 0, 0.66, -0.22));
      g.add(pitchedRoof(1.86, 0.48, 1.44, mat.terracotta, 1.16, 0, -0.22, 0, mat.marble));
      // 4-column front healing porch
      addColumns(g, [[-0.68, 0.66], [-0.24, 0.66], [0.24, 0.66], [0.68, 0.66]], 0.96, 0.06, 0.16, mat.marble, mat.gold);
      g.add(box(1.62, 0.12, 0.42, mat.marble, 0, 1.18, 0.62));
      addDoorway(g, mat, 0, 0.16, 0.42, 0.36, 0.58, 0, mat.marble);
      // Crimson medical cross plaque on pediment
      g.add(box(0.42, 0.12, 0.09, mat.crimson, 0, 1.42, 0.52));
      g.add(box(0.12, 0.42, 0.09, mat.crimson, 0, 1.42, 0.52));
      // Medicinal herb boxes flanking the stairs
      for (const hx of [-0.74, 0.74]) {
        g.add(box(0.36, 0.18, 0.28, mat.terracotta, hx, 0.25, 0.88));
        g.add(box(0.3, 0.12, 0.22, mat.foliageOlive, hx, 0.38, 0.88, false));
      }
      return g;
    }

    case 'hospital': {
      // Native 3×3 Imperial Valetudinarium Hospital: 4-wing cloistered courtyard, medicinal herb garden & grand pediment!
      const span = S * 2.86;
      g.add(box(span, 0.22, span, mat.travertine, 0, 0.11, 0));
      g.add(box(span - 0.34, 0.12, span - 0.34, mat.marble, 0, 0.28, 0));

      // Central sunlit medicinal garden & healing fountain
      g.add(box(3.1, 0.08, 3.1, mat.foliageOlive, 0, 0.36, 0.08, false));
      g.add(box(0.56, 0.09, 3.16, mat.sandArena, 0, 0.37, 0.08, false));
      g.add(box(3.16, 0.09, 0.56, mat.sandArena, 0, 0.37, 0.08, false));
      g.add(cyl(0.54, 0.6, 0.26, 10, mat.marble, 0, 0.48, 0.08));
      g.add(cyl(0.42, 0.42, 0.08, 10, mat.waterPool, 0, 0.61, 0.08, false));
      addCypress(g, mat, -1.04, 0.36, -0.96, 0.76);
      addCypress(g, mat, 1.04, 0.36, -0.96, 0.76);
      addCypress(g, mat, -1.04, 0.36, 1.12, 0.76);
      addCypress(g, mat, 1.04, 0.36, 1.12, 0.76);

      // North Grand Sanctuary Ward (2-story) with molded cornice, classical pediment & bold crimson healing cross
      g.add(box(span - 0.52, 1.72, 1.48, mat.marble, 0, 1.2, -2.36));
      addCorniceBand(g, mat, span - 0.52, 1.48, 2.04, 0, -2.36, mat.marble);
      g.add(pitchedRoof(span - 0.32, 0.68, 1.66, mat.terracotta, 2.08, 0, -2.36, 0, mat.marble));
      addPedimentFront(g, mat, 2.8, 0.64, 0, 2.04, -1.56, 0, mat.crimson);
      addWindowRow(g, mat, 6, 4.4, 1.42, -1.62, 'z+', 0.24, 0.34);
      addWindowRow(g, mat, 6, 4.4, 1.42, -3.1, 'z-', 0.24, 0.34);
      // Central crimson healing cross on North gable
      g.add(box(0.86, 0.22, 0.14, mat.crimson, 0, 2.38, -1.44));
      g.add(box(0.22, 0.86, 0.14, mat.crimson, 0, 2.38, -1.44));

      // East & West Cloistered Patient Wards
      for (const sx of [-2.42, 2.42]) {
        g.add(box(1.36, 1.24, 4.2, mat.stuccoCream, sx, 0.96, 0.42));
        addCorniceBand(g, mat, 1.36, 4.2, 1.56, sx, 0.42, mat.marble);
        g.add(pitchedRoof(1.52, 0.48, 4.38, mat.terracotta, 1.58, sx, 0.42, 0, mat.marble));
        addWindowRow(g, mat, 5, 3.0, 1.06, sx + Math.sign(sx) * 0.68, sx > 0 ? 'x+' : 'x-', 0.22, 0.3, 0.42);
      }

      // South Entry Gatehouse, classical portico pediment & laurel herb urns
      g.add(romanArchWall(2.6, 1.38, 0.46, 1.12, 1.02, mat.marble, 0, 0.34, 2.58, 0));
      g.add(pitchedRoof(2.8, 0.56, 0.84, mat.terracotta, 1.72, 0, 2.58, 0, mat.gold));
      addPedimentFront(g, mat, 2.6, 0.56, 0, 1.68, 2.98, 0, mat.crimson);
      g.add(box(0.64, 0.16, 0.12, mat.crimson, 0, 1.98, 3.12));
      g.add(box(0.16, 0.64, 0.12, mat.crimson, 0, 1.98, 3.12));
      addColumns(
        g,
        [[-1.36, 2.98], [-0.82, 2.98], [0.82, 2.98], [1.36, 2.98], [-1.52, -1.48], [-0.76, -1.48], [0.76, -1.48], [1.52, -1.48]],
        1.26,
        0.085,
        0.34,
        mat.marble,
        mat.gold,
      );
      addPottedPlanter(g, mat, -1.86, 0.34, 3.02, 0.95);
      addPottedPlanter(g, mat, 1.86, 0.34, 3.02, 0.95);
      return g;
    }

    case 'forum': {
      // Native 2×2 District Tax Basilica / Forum: stepped marble podium, 6-column portico, vaulted clerestory & gilded scales!
      const span = S * 1.9;
      g.add(box(span, 0.24, span, mat.travertine, 0, 0.12, 0));
      g.add(box(span - 0.32, 0.16, span - 0.32, mat.marble, 0, 0.32, 0));
      // Broad front steps
      g.add(box(2.4, 0.12, 0.52, mat.marble, 0, 0.18, 1.96));
      g.add(box(2.1, 0.12, 0.34, mat.marble, 0, 0.3, 1.8));
      // Main Basilica Treasury Hall with raised clerestory nave
      g.add(box(3.38, 1.36, 2.28, mat.marble, 0, 1.08, -0.44));
      g.add(box(2.26, 0.66, 2.02, mat.stuccoCream, 0, 2.08, -0.44));
      g.add(pitchedRoof(2.5, 0.56, 2.22, mat.terracotta, 2.4, 0, -0.44, 0, mat.gold));
      // Lower side aisle roofs
      g.add(box(0.64, 0.14, 2.38, mat.terracottaDark, -1.42, 1.8, -0.44));
      g.add(box(0.64, 0.14, 2.38, mat.terracottaDark, 1.42, 1.8, -0.44));
      addWindowRow(g, mat, 4, 1.66, 2.1, 0.58, 'z+', 0.22, 0.3);
      addWindowRow(g, mat, 4, 1.66, 1.12, -1.58, 'z-', 0.24, 0.38);
      addDoorway(g, mat, 0, 0.4, 0.71, 0.68, 0.96, 0, mat.gold);
      // Grand 6-column front portico + gilded pediment frieze
      addColumns(
        g,
        [[-1.44, 1.36], [-0.86, 1.36], [-0.28, 1.36], [0.28, 1.36], [0.86, 1.36], [1.44, 1.36]],
        1.32,
        0.095,
        0.4,
        mat.marble,
        mat.gold,
      );
      g.add(box(3.48, 0.18, 0.62, mat.marble, 0, 1.82, 1.36));
      g.add(pitchedRoof(3.62, 0.58, 0.72, mat.terracotta, 1.9, 0, 1.36, 0, mat.gold));
      addPedimentFront(g, mat, 3.44, 0.62, 0, 1.82, 1.68, 0, mat.gold);
      addCorniceBand(g, mat, 3.38, 2.28, 1.76, 0, -0.44, mat.marble);
      // Gilded Roman Magistrate Statue & potted laurel urns flanking the steps
      addRomanStatue(g, mat, -1.64, 0.4, 1.82, 0.78, mat.bronze);
      addPottedPlanter(g, mat, 1.62, 0.4, 1.86, 0.92);
      addBanner(g, mat, -1.78, 0.4, 1.34, 1.62, mat.crimson);
      addBanner(g, mat, 1.78, 0.4, 1.34, 1.62, mat.crimson);
      return g;
    }

    case 'senate': {
      // Native 5×5 Curia Senatus Imperial Complex: sweeping marble steps, 8-column temple front, ribbed copper/gold dome, twin colonnade wings & equestrian statue!
      const span = S * 4.86;
      g.add(box(span, 0.28, span, mat.travertine, 0, 0.14, 0));
      g.add(box(span - 0.6, 0.22, span - 0.6, mat.marble, 0, 0.38, 0));
      // Decorative mosaic civic forecourt & reflecting pool
      g.add(box(4.8, 0.08, 3.2, mat.sandArena, 0, 0.51, 3.0, false));
      g.add(box(2.9, 0.16, 1.85, mat.marble, 0, 0.58, 2.8));
      g.add(box(2.5, 0.08, 1.45, mat.waterPool, 0, 0.66, 2.8, false));

      // Monumental central Senate Curia Hall & stepped front stairs
      g.add(box(5.6, 0.28, 1.4, mat.marble, 0, 0.62, 1.15));
      g.add(box(5.2, 0.28, 0.9, mat.marble, 0, 0.88, 0.82));
      g.add(box(5.6, 2.68, 4.9, mat.marble, 0, 2.28, -2.1));
      g.add(box(5.96, 0.24, 5.2, mat.gold, 0, 3.7, -2.1));
      addWindowRow(g, mat, 5, 3.8, 2.24, 0.36, 'z+', 0.34, 0.66);
      addWindowRow(g, mat, 5, 3.8, 2.24, -4.56, 'z-', 0.34, 0.66);
      addDoorway(g, mat, 0, 1.0, 0.36, 1.12, 1.62, 0, mat.gold);

      // 8-column Pantheon-inspired Grand Portico + crimson/gold pediment
      addColumns(
        g,
        [[-2.45, 1.06], [-1.75, 1.06], [-1.05, 1.06], [-0.35, 1.06], [0.35, 1.06], [1.05, 1.06], [1.75, 1.06], [2.45, 1.06]],
        2.56,
        0.15,
        1.0,
        mat.marble,
        mat.gold,
      );
      g.add(box(5.9, 0.28, 1.04, mat.marble, 0, 3.68, 0.86));
      g.add(pitchedRoof(6.2, 1.28, 1.24, mat.terracotta, 3.82, 0, 0.86, 0, mat.gold));
      addPedimentFront(g, mat, 5.84, 1.26, 0, 3.68, 1.44, 0, mat.crimson);
      // Soaring Drum + Standing-Seam Ribbed Copper Imperial Dome + Skylight Oculus & Aquila Finial
      g.add(cyl(2.46, 2.6, 1.24, 20, mat.marble, 0, 4.38, -2.15));
      addRibbedDome(g, mat, 2.46, 0, 4.98, -2.15, mat.copperPatina, mat.gold);
      addPottedPlanter(g, mat, -2.92, 0.48, 1.88, 1.25);
      addPottedPlanter(g, mat, 2.92, 0.48, 1.88, 1.25);

      // Flanking Archive Colonnade Wings framing the civic plaza
      for (const sx of [-4.24, 4.24]) {
        g.add(box(2.1, 1.88, 6.8, mat.stuccoCream, sx, 1.44, -0.6));
        g.add(pitchedRoof(2.38, 0.72, 7.05, mat.terracotta, 2.38, sx, -0.6, 0, mat.gold));
        addWindowRow(g, mat, 5, 4.6, 1.56, sx + Math.sign(sx) * 1.05, sx > 0 ? 'x+' : 'x-', 0.3, 0.48, -0.6);
        // Inner colonnade facing the plaza
        const colX = sx - Math.sign(sx) * 1.28;
        addColumns(
          g,
          [[colX, -2.8], [colX, -1.4], [colX, 0], [colX, 1.4], [colX, 2.6]],
          1.76,
          0.11,
          0.48,
          mat.marble,
          mat.gold,
        );
      }

      // Gilded Equestrian Hero Monument + 4 Ceremonial Braziers & Imperial Banners
      g.add(box(1.16, 0.88, 1.16, mat.marble, 0, 0.94, 4.42));
      g.add(box(0.56, 0.48, 0.92, mat.gold, 0, 1.62, 4.42));
      g.add(cyl(0.14, 0.16, 0.64, 8, mat.gold, 0, 2.08, 4.42));
      for (const [bx, bz] of [[-2.4, 4.6], [2.4, 4.6], [-4.2, 4.6], [4.2, 4.6]]) {
        addBrazier(g, mat, bx, 0.48, bz, 1.25);
      }
      addBanner(g, mat, -3.1, 0.48, 3.1, 2.4, mat.crimson);
      addBanner(g, mat, 3.1, 0.48, 3.1, 2.4, mat.crimson);
      addCypress(g, mat, -5.0, 0.48, 4.8, 1.25);
      addCypress(g, mat, 5.0, 0.48, 4.8, 1.25);
      return g;
    }

    case 'governor_villa': {
      // Native 3×3 Governor's Estate — evolves dramatically across governorRank 0..5!
      const r = Math.max(0, Math.min(5, governorRank));
      const span = S * 2.86;
      g.add(box(span, 0.24, span, mat.travertine, 0, 0.12, 0));
      g.add(box(span - 0.36, 0.14, span - 0.36, r >= 2 ? mat.marble : mat.stuccoWarm, 0, 0.3, 0));

      // Central peristyle courtyard with reflecting pool (scales up with rank)
      g.add(box(2.9, 0.08, 2.6, mat.sandArena, 0, 0.38, 0.42, false));
      if (r >= 1) {
        g.add(box(1.86, 0.16, 1.48, mat.marble, 0, 0.44, 0.42));
        g.add(box(1.56, 0.06, 1.18, mat.waterPool, 0, 0.53, 0.42, false));
      }

      // Main North Villa Residence (grows taller & grander with rank)
      const mainH = 1.22 + r * 0.22;
      const wallMat = r >= 3 ? mat.marble : mat.stuccoCream;
      const roofMat = r >= 4 ? mat.copperPatina : mat.terracotta;
      g.add(box(span - 0.64, mainH, 1.96, wallMat, 0, 0.36 + mainH / 2, -1.96));
      addCorniceBand(g, mat, span - 0.64, 1.96, 0.36 + mainH - 0.02, 0, -1.96, mat.marble);
      g.add(pitchedRoof(span - 0.44, 0.56 + r * 0.06, 2.16, roofMat, 0.36 + mainH, 0, -1.96, 0, mat.gold));
      addPedimentFront(g, mat, 2.9, 0.56 + r * 0.06, 0, 0.36 + mainH - 0.02, -0.94, 0, mat.crimson);
      addWindowRow(g, mat, 5, 4.2, 0.36 + mainH * 0.62, -0.98, 'z+', 0.26, 0.36);
      addDoorway(g, mat, 0, 0.36, -0.98, 0.64, 0.92, 0, mat.gold);

      // Flanking peristyle garden wings (appear from rank 1+)
      if (r >= 1) {
        for (const sx of [-2.32, 2.32]) {
          g.add(box(1.36, 1.08 + r * 0.1, 3.6, wallMat, sx, 0.36 + (1.08 + r * 0.1) / 2, 0.72));
          g.add(pitchedRoof(1.52, 0.42, 3.78, roofMat, 0.36 + 1.08 + r * 0.1, sx, 0.72, 0, mat.marble));
        }
      }

      // Colonnaded courtyard loggia
      addColumns(
        g,
        [[-1.4, -0.78], [-0.7, -0.78], [0.7, -0.78], [1.4, -0.78], [-1.42, 2.48], [-0.56, 2.48], [0.56, 2.48], [1.42, 2.48]],
        1.16 + r * 0.08,
        0.09,
        0.36,
        mat.marble,
        mat.gold,
      );

      // High-rank Belvedere Ribbed Imperial Dome, Governor Statue & Golden Standards
      if (r >= 3) {
        g.add(cyl(1.06, 1.14, 0.66, 16, mat.marble, 0, 0.36 + mainH + 0.64, -1.96));
        addRibbedDome(g, mat, 1.08, 0, 0.36 + mainH + 0.94, -1.96, r >= 5 ? mat.gold : mat.copperPatina, mat.gold);
      }
      if (r >= 2) {
        addRomanStatue(g, mat, 0, 0.53, 0.42, 0.78, mat.gold);
      }
      addPottedPlanter(g, mat, -1.04, 0.36, 2.52, 0.92);
      addPottedPlanter(g, mat, 1.04, 0.36, 2.52, 0.92);
      addBanner(g, mat, -1.68, 0.36, 2.74, 1.72, mat.crimson);
      addBanner(g, mat, 1.68, 0.36, 2.74, 1.72, mat.crimson);
      addCypress(g, mat, -2.74, 0.36, 2.74, 1.05);
      addCypress(g, mat, 2.74, 0.36, 2.74, 1.05);
      return g;
    }

    case 'mission_post': {
      // 1×1 Frontier Peace Mission: timber-and-stucco lodge, covered peace porch, olive-green diplomatic banner & welcoming hearth
      g.add(box(S * 0.9, 0.14, S * 0.9, mat.travertine, 0, 0.07, 0));
      g.add(box(1.52, 0.86, 1.18, mat.stuccoCream, -0.1, 0.57, -0.22));
      // Timber half-frame accents
      g.add(box(1.56, 0.08, 1.22, mat.timberDark, -0.1, 0.96, -0.22));
      g.add(pitchedRoof(1.7, 0.46, 1.36, mat.timber, 1.0, -0.1, -0.22, 0, mat.timberDark));
      addDoorway(g, mat, -0.1, 0.14, 0.38, 0.36, 0.56, 0, mat.timberDark);
      // Covered timber porch
      g.add(cyl(0.05, 0.055, 0.86, 6, mat.timberDark, -0.68, 0.56, 0.72));
      g.add(cyl(0.05, 0.055, 0.86, 6, mat.timberDark, 0.48, 0.56, 0.72));
      g.add(box(1.32, 0.08, 0.44, mat.timber, -0.1, 0.98, 0.58));
      // Olive diplomacy banner & welcoming brazier
      addBanner(g, mat, 0.78, 0.14, 0.62, 1.42, mat.foliageOlive);
      addBrazier(g, mat, -0.74, 0.14, 0.78, 0.78);
      return g;
    }

    case 'native_hut': {
      // 1×1 Frontier Village Compound: 2 woven conical thatch roundhouses, timber palisade arc, carved totem & glowing hearth
      g.add(cyl(1.04, 1.08, 0.1, 12, mat.sandArena, 0, 0.05, 0, false));
      // Primary roundhouse with recessed doorway & woven thatch roof
      g.add(cyl(0.58, 0.62, 0.62, 10, mat.timber, -0.28, 0.38, -0.18));
      g.add(cone(0.76, 0.74, 10, mat.wheatGold, -0.28, 1.04, -0.18));
      g.add(box(0.24, 0.4, 0.1, mat.windowDark, -0.28, 0.28, 0.42, false));
      // Secondary granary roundhouse
      g.add(cyl(0.38, 0.4, 0.46, 8, mat.timberDark, 0.5, 0.3, 0.34));
      g.add(cone(0.52, 0.54, 8, mat.wheatGold, 0.5, 0.78, 0.34));
      // Carved wooden tribal totem pole & fire ring
      g.add(cyl(0.07, 0.09, 1.24, 6, mat.timberDark, 0.54, 0.68, -0.44));
      g.add(box(0.34, 0.08, 0.08, mat.crimson, 0.54, 1.08, -0.44));
      g.add(cyl(0.2, 0.24, 0.12, 8, mat.stoneDark, 0.14, 0.14, 0.58));
      g.add(cone(0.12, 0.24, 6, mat.fireGlow, 0.14, 0.28, 0.58, false));
      return g;
    }

    case 'ruins': {
      // 1×1 Smoldering Wreckage: charred ash floor, cracked stone corner wall, shattered marble column drums, fallen beams & embers
      g.add(box(S * 0.9, 0.12, S * 0.9, mat.coalDark, 0, 0.06, 0, false));
      // Cracked L-shaped corner wall stub
      g.add(box(0.92, 0.58, 0.24, mat.stoneDark, -0.42, 0.36, -0.62));
      g.add(box(0.24, 0.44, 0.78, mat.stoneDark, -0.76, 0.28, -0.24));
      g.add(box(0.52, 0.28, 0.36, mat.brickRed, 0.48, 0.24, -0.44));
      // Broken standing column & toppled column drum
      g.add(cyl(0.14, 0.16, 0.74, 8, mat.travertine, 0.44, 0.46, -0.32));
      const fallenCol = cyl(0.13, 0.13, 0.92, 8, mat.marble, -0.06, 0.22, 0.44);
      fallenCol.rotation.z = Math.PI / 2.15;
      fallenCol.rotation.y = 0.28;
      g.add(fallenCol);
      // Charred fallen roof rafters & smoldering ember
      const beam1 = box(0.12, 0.12, 1.24, mat.timberDark, 0.18, 0.3, 0.14);
      beam1.rotation.set(0.26, 0.55, 0.12);
      g.add(beam1);
      g.add(cone(0.16, 0.28, 6, mat.fireGlow, -0.22, 0.24, -0.14, false));
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // RELIGION & EDUCATION (Temple 2×2, Oracle 2×2, Bathhouse 2×2, School 2×2, Academy 3×3)
    // ═══════════════════════════════════════════════════════════════════════
    case 'temple': {
      // Five genuinely distinct 2×2 Roman Temple architectures — one unmistakable sanctuary silhouette per Roman deity!
      const span = S * 1.9;
      const god = dedicatedGod ?? 'jupiter';

      if (god === 'venus') {
        // TEMPLE OF VENUS: Romantic Circular Peripteral Garden Rotunda with turquoise reflecting pool, flowering laurel beds, fluted rose-terracotta dome & Tyrian purple banners!
        g.add(box(span, 0.2, span, mat.travertine, 0, 0.1, 0));
        // Tranquil semicircular turquoise reflecting basin & flowering garden trim at front approach
        g.add(box(2.8, 0.12, 0.88, mat.marble, 0, 0.24, 1.56));
        g.add(box(2.44, 0.08, 0.6, mat.waterPool, 0, 0.28, 1.56, false));
        // Stepped circular white marble stylobate podium
        g.add(cyl(1.66, 1.78, 0.22, 18, mat.travertine, 0, 0.3, -0.18));
        g.add(cyl(1.46, 1.54, 0.2, 18, mat.marble, 0, 0.5, -0.18));
        // Circular marble inner cella sanctuary with golden doorway
        g.add(cyl(0.86, 0.9, 1.44, 14, mat.marble, 0, 1.32, -0.18));
        addDoorway(g, mat, 0, 0.6, 0.72, 0.54, 1.04, 0, mat.gold);
        // 10 slender Corinthian columns encircling the sanctuary
        const cols: [number, number][] = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          cols.push([Math.cos(a) * 1.28, -0.18 + Math.sin(a) * 1.28]);
        }
        addColumns(g, cols, 1.46, 0.08, 0.6, mat.marble, mat.gold);
        // Circular entablature frieze & ribbed terracotta-and-gold dome crowned with gilded blossom finial
        g.add(cyl(1.44, 1.44, 0.2, 18, mat.marble, 0, 2.16, -0.18));
        g.add(cyl(1.5, 1.5, 0.08, 18, mat.vinePurple, 0, 2.28, -0.18));
        addRibbedDome(g, mat, 1.28, 0, 2.32, -0.18, mat.terracotta, mat.gold);
        // Cypresses, flowering urns & royal Tyrian purple banners framing the sacred garden
        addCypress(g, mat, -1.78, 0.2, -1.62, 0.85);
        addCypress(g, mat, 1.78, 0.2, -1.62, 0.85);
        addPottedPlanter(g, mat, -1.64, 0.2, 1.68, 0.95);
        addPottedPlanter(g, mat, 1.64, 0.2, 1.68, 0.95);
        addBanner(g, mat, -1.86, 0.2, 0.6, 1.55, mat.vinePurple);
        addBanner(g, mat, 1.86, 0.2, 0.6, 1.55, mat.vinePurple);
        return g;
      }

      if (god === 'mercury') {
        // TEMPLE OF MERCURY: Arched Maritime & Commerce Pavilion crowned by a gleaming Verdigris Copper Ribbed Dome & Winged Caduceus Spire!
        g.add(box(span, 0.28, span, mat.travertine, 0, 0.14, 0));
        g.add(box(span - 0.5, 0.28, span - 0.72, mat.marble, 0, 0.42, -0.18));
        for (let st = 0; st < 3; st++) {
          g.add(box(2.2, 0.11, 0.3, mat.marble, 0, 0.2 + st * 0.12, 1.86 - st * 0.26));
        }
        // Square arched marble pavilion base (4 open Roman arches framing the sacred trade hall)
        g.add(romanArchWall(2.8, 1.52, 0.32, 1.44, 1.12, mat.marble, 0, 0.56, 1.14, 0));
        g.add(romanArchWall(2.8, 1.52, 0.32, 1.44, 1.12, mat.marble, 0, 0.56, -1.48, 0));
        g.add(romanArchWall(2.62, 1.52, 0.32, 1.36, 1.12, mat.marble, -1.24, 0.56, -0.17, Math.PI / 2));
        g.add(romanArchWall(2.62, 1.52, 0.32, 1.36, 1.12, mat.marble, 1.24, 0.56, -0.17, Math.PI / 2));
        // Inner sanctuary core + golden azure cornice
        g.add(box(1.96, 1.4, 1.96, mat.stuccoCream, 0, 1.26, -0.17));
        g.add(box(3.04, 0.2, 2.94, mat.marble, 0, 2.18, -0.17));
        g.add(box(3.12, 0.08, 3.02, mat.canvasBlue, 0, 2.31, -0.17));
        // Octagonal drum + gleaming verdigris copper ribbed dome + gilded winged caduceus
        g.add(cyl(1.16, 1.24, 0.32, 8, mat.marble, 0, 2.48, -0.17));
        addRibbedDome(g, mat, 1.12, 0, 2.64, -0.17, mat.copperPatina, mat.gold);
        g.add(cyl(0.05, 0.05, 0.68, 6, mat.gold, 0, 4.18, -0.17));
        g.add(box(0.58, 0.12, 0.08, mat.gold, 0, 4.38, -0.17));
        // Trade amphorae, maritime altar & azure banners flanking the front stairs
        g.add(box(0.76, 0.44, 0.52, mat.marble, 0, 0.5, 1.94));
        addBrazier(g, mat, 0, 0.72, 1.94, 0.8);
        addAmphora(g, mat.terracotta, -1.48, 0.28, 1.72, 1.15);
        addAmphora(g, mat.terracotta, -1.16, 0.28, 1.86, 0.95);
        addAmphora(g, mat.terracotta, 1.48, 0.28, 1.72, 1.15);
        addAmphora(g, mat.terracotta, 1.16, 0.28, 1.86, 0.95);
        addBanner(g, mat, -1.82, 0.28, 1.62, 1.62, mat.canvasBlue);
        addBanner(g, mat, 1.82, 0.28, 1.62, 1.62, mat.canvasBlue);
        return g;
      }

      if (god === 'mars') {
        // TEMPLE OF MARS ULTOR: Heavy Fortified Martial Sanctuary over dark basalt plinth, crimson frieze shields, spear racks & war trophy apex!
        g.add(box(span, 0.38, span, mat.stoneDark, 0, 0.19, 0));
        g.add(box(span - 0.38, 0.34, span - 0.8, mat.travertine, 0, 0.54, -0.22));
        for (let st = 0; st < 3; st++) {
          g.add(box(2.5, 0.13, 0.32, mat.travertine, 0, 0.26 + st * 0.14, 1.88 - st * 0.28));
        }
        // Fortified cella in warm travertine & crimson trim
        g.add(box(2.76, 1.68, 2.38, mat.travertine, 0, 1.54, -0.68));
        addDoorway(g, mat, 0, 0.7, 0.52, 0.74, 1.2, 0, mat.bronze);
        // Heavy martial colonnade with bronze capitals
        addColumns(
          g,
          [
            [-1.54, 1.08], [-0.92, 1.08], [-0.31, 1.08], [0.31, 1.08], [0.92, 1.08], [1.54, 1.08],
            [-1.54, 0.16], [1.54, 0.16],
            [-1.54, -0.74], [1.54, -0.74],
            [-1.54, -1.56], [1.54, -1.56],
          ],
          1.62,
          0.115,
          0.7,
          mat.travertine,
          mat.bronze,
        );
        // Crimson & bronze entablature studded with round legionary shields!
        g.add(box(3.68, 0.28, 3.2, mat.stoneDark, 0, 2.44, -0.22));
        for (const sx of [-1.25, -0.42, 0.42, 1.25]) {
          const sh = cyl(0.18, 0.18, 0.06, 10, mat.crimson, sx, 2.44, 1.41);
          sh.rotation.x = Math.PI / 2;
          g.add(sh);
          const boss = cyl(0.06, 0.06, 0.08, 8, mat.gold, sx, 2.44, 1.43);
          boss.rotation.x = Math.PI / 2;
          g.add(boss);
        }
        g.add(pitchedRoof(3.86, 0.88, 3.38, mat.crimson, 2.6, 0, -0.22, 0, mat.bronze));
        addPedimentFront(g, mat, 3.68, 0.84, 0, 2.48, 1.4, 0, mat.crimson);
        // Towering bronze spear & crested crimson war shield trophy on gable apex
        g.add(cyl(0.055, 0.055, 1.0, 6, mat.gold, 0, 3.92, 1.38));
        const apexShield = cyl(0.28, 0.28, 0.08, 10, mat.bronze, 0, 3.06, 1.46);
        apexShield.rotation.x = Math.PI / 2;
        g.add(apexShield);
        // Twin iron war braziers & crimson banners flanking martial altar
        g.add(box(0.92, 0.5, 0.6, mat.stoneDark, 0, 0.62, 1.94));
        addBrazier(g, mat, -0.28, 0.88, 1.94, 0.8);
        addBrazier(g, mat, 0.28, 0.88, 1.94, 0.8);
        addBrazier(g, mat, -1.52, 0.38, 1.88, 1.0);
        addBrazier(g, mat, 1.52, 0.38, 1.88, 1.0);
        addBanner(g, mat, -1.86, 0.38, 1.62, 1.72, mat.crimson);
        addBanner(g, mat, 1.86, 0.38, 1.62, 1.72, mat.crimson);
        return g;
      }

      if (god === 'ceres') {
        // TEMPLE OF CERES: Warm Tuscan Harvest Sanctuary — sunny travertine & golden stucco cella, timber-trussed portico, wheat-sheaf urns & lush olive arbors!
        g.add(box(span, 0.28, span, mat.travertine, 0, 0.14, 0));
        g.add(box(span - 0.44, 0.24, span - 0.82, mat.sandArena, 0, 0.4, -0.22));
        for (let st = 0; st < 2; st++) {
          g.add(box(2.5, 0.12, 0.36, mat.travertine, 0, 0.22 + st * 0.12, 1.86 - st * 0.32));
        }
        // Warm Tuscan stucco sanctuary with timber fascia and arched offering niches
        g.add(box(2.84, 1.54, 2.36, mat.stuccoWarm, 0, 1.29, -0.64));
        addDoorway(g, mat, 0, 0.52, 0.55, 0.74, 1.12, 0, mat.wheatGold);
        // Wide tetrastyle harvest portico with timber-and-travertine columns
        addColumns(
          g,
          [
            [-1.48, 1.14], [-0.52, 1.14], [0.52, 1.14], [1.48, 1.14],
            [-1.48, 0.22], [1.48, 0.22],
            [-1.48, -0.7], [1.48, -0.7],
            [-1.48, -1.56], [1.48, -1.56],
          ],
          1.48,
          0.105,
          0.52,
          mat.travertine,
          mat.wheatGold,
        );
        // Warm golden wheat frieze & broad rustic overhanging terracotta hip-gable roof
        g.add(box(3.56, 0.22, 3.16, mat.travertine, 0, 2.11, -0.22));
        g.add(box(3.64, 0.09, 3.24, mat.wheatGold, 0, 2.25, -0.22));
        g.add(pitchedRoof(3.92, 0.86, 3.44, mat.terracotta, 2.28, 0, -0.22, 0, mat.wheatGold));
        addPedimentFront(g, mat, 3.6, 0.82, 0, 2.16, 1.42, 0, mat.wheatGold);
        // Golden wheat sheaf & olive wreath crowning the harvest pediment
        g.add(cyl(0.24, 0.14, 0.66, 8, mat.wheatGold, 0, 3.48, 1.4));
        g.add(box(0.68, 0.14, 0.12, mat.foliageOlive, 0, 2.68, 1.48));
        // Harvest offering baskets, amphorae, lush olive planters & golden banners
        g.add(box(0.84, 0.42, 0.56, mat.travertine, 0, 0.48, 1.94));
        g.add(cyl(0.28, 0.22, 0.28, 8, mat.wheatGold, 0, 0.82, 1.94));
        addPottedPlanter(g, mat, -1.56, 0.28, 1.88, 1.12);
        addPottedPlanter(g, mat, 1.56, 0.28, 1.88, 1.12);
        addAmphora(g, mat.terracotta, -1.04, 0.28, 1.96, 1.0);
        addAmphora(g, mat.terracotta, 1.04, 0.28, 1.96, 1.0);
        addBanner(g, mat, -1.86, 0.28, 1.58, 1.56, mat.wheatGold);
        addBanner(g, mat, 1.86, 0.28, 1.58, 1.56, mat.wheatGold);
        return g;
      }

      // TEMPLE OF JUPITER (Default): Grand Capitoline Hexastyle Marble Temple with gilded imperial eagles, thunderbolt acroterion & coffered marble portico!
      g.add(box(span, 0.36, span, mat.travertine, 0, 0.18, 0));
      g.add(box(span - 0.36, 0.36, span - 0.82, mat.marble, 0, 0.52, -0.22));
      for (let st = 0; st < 3; st++) {
        g.add(box(2.7, 0.13, 0.34, mat.marble, 0, 0.26 + st * 0.14, 1.88 - st * 0.28));
      }
      g.add(box(2.76, 1.72, 2.38, mat.marble, 0, 1.54, -0.68));
      addDoorway(g, mat, 0, 0.7, 0.52, 0.76, 1.24, 0, mat.gold);
      addColumns(
        g,
        [
          [-1.56, 1.08], [-0.94, 1.08], [-0.31, 1.08], [0.31, 1.08], [0.94, 1.08], [1.56, 1.08],
          [-1.56, 0.24], [1.56, 0.24],
          [-1.56, -0.62], [1.56, -0.62],
          [-1.56, -1.48], [1.56, -1.48],
        ],
        1.66,
        0.105,
        0.7,
        mat.marble,
        mat.gold,
      );
      g.add(box(3.68, 0.24, 3.18, mat.marble, 0, 2.44, -0.22));
      g.add(box(3.76, 0.1, 3.26, mat.gold, 0, 2.6, -0.22));
      g.add(pitchedRoof(3.86, 0.9, 3.38, mat.terracottaDark, 2.62, 0, -0.22, 0, mat.gold));
      addPedimentFront(g, mat, 3.68, 0.86, 0, 2.5, 1.4, 0, mat.gold);
      // Gilded Capitoline Eagle & Thunderbolt acroterion crowning the apex + flanking corner acroteria
      g.add(box(0.86, 0.24, 0.14, mat.gold, 0, 3.74, 1.38));
      g.add(cone(0.18, 0.48, 6, mat.gold, 0, 4.08, 1.38));
      g.add(cyl(0.08, 0.1, 0.34, 8, mat.gold, -1.78, 2.78, 1.38));
      g.add(cyl(0.08, 0.1, 0.34, 8, mat.gold, 1.78, 2.78, 1.38));
      // Twin gilded statues on marble plinths flanking the grand staircase + sacrificial altar
      g.add(box(0.86, 0.48, 0.56, mat.marble, 0, 0.6, 1.96));
      addBrazier(g, mat, 0, 0.84, 1.96, 0.92);
      g.add(box(0.46, 0.42, 0.46, mat.marble, -1.52, 0.56, 1.88));
      addRomanStatue(g, mat, -1.52, 0.77, 1.88, 0.64, mat.gold);
      g.add(box(0.46, 0.42, 0.46, mat.marble, 1.52, 0.56, 1.88));
      addRomanStatue(g, mat, 1.52, 0.77, 1.88, 0.64, mat.gold);
      addBanner(g, mat, -1.86, 0.36, 1.56, 1.72, mat.gold);
      addBanner(g, mat, 1.86, 0.36, 1.56, 1.72, mat.gold);
      return g;
    }

    case 'oracle': {
      // Native 2×2 Circular Marble Tholos Oracle: 12-column ring, gilded ribbed dome with oculus cupola, central prophetic flame & 5 pedestal deity braziers!
      g.add(cyl(2.14, 2.26, 0.28, 18, mat.travertine, 0, 0.14, 0));
      g.add(cyl(1.88, 1.96, 0.24, 18, mat.marble, 0, 0.38, 0));
      // Inner circular sanctuary drum with golden frieze
      g.add(cyl(1.06, 1.12, 1.56, 14, mat.marble, 0, 1.26, 0));
      g.add(cyl(1.14, 1.14, 0.12, 14, mat.gold, 0, 1.96, 0));
      // 12 surrounding Corinthian marble columns in a crisp classical ring
      const cols: [number, number][] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        cols.push([Math.cos(a) * 1.58, Math.sin(a) * 1.58]);
      }
      addColumns(g, cols, 1.58, 0.095, 0.5, mat.marble, mat.gold);
      // Circular entablature ring & gleaming ribbed golden Tholos dome + skylight lantern cupola
      g.add(cyl(1.74, 1.74, 0.24, 18, mat.marble, 0, 2.2, 0));
      g.add(cyl(1.82, 1.82, 0.1, 18, mat.gold, 0, 2.34, 0));
      addRibbedDome(g, mat, 1.56, 0, 2.36, 0, mat.gold, mat.marble);
      // 5 Sacred Pantheon Braziers on marble plinths encircling the sacred terrace
      const flameColors = [mat.gold, mat.wheatGold, mat.crimson, mat.waterPool, mat.vinePurple];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 10;
        const bx = Math.cos(a) * 1.96;
        const bz = Math.sin(a) * 1.96;
        g.add(box(0.32, 0.22, 0.32, mat.marble, bx, 0.39, bz));
        addBrazier(g, mat, bx, 0.5, bz, 0.85, flameColors[i]);
      }
      return g;
    }

    case 'bathhouse': {
      // Native 2×2 Roman Thermae Bathhouse: ribbed copper/azure caldarium dome with lantern oculus, vaulted side halls, corbeled hypocaust stack, laurel urns & outdoor plunge pool!
      const span = S * 1.9;
      const poolMat = watered ? mat.waterPool : mat.sandArena;
      const domeMat = watered ? mat.copperPatina : mat.terracotta;

      g.add(box(span, 0.2, span, mat.travertine, 0, 0.1, 0));
      // Central Caldarium rotunda + standing-seam ribbed dome & oculus lantern
      g.add(cyl(1.26, 1.32, 1.36, 18, mat.brickRed, 0, 0.88, -0.42));
      g.add(cyl(1.36, 1.36, 0.14, 18, mat.marble, 0, 1.58, -0.42));
      addRibbedDome(g, mat, 1.24, 0, 1.64, -0.42, domeMat, mat.gold);

      // Flanking Tepidarium & Frigidarium arched side halls with cornice trim
      for (const sx of [-1.52, 1.52]) {
        g.add(box(1.16, 1.12, 2.48, mat.stuccoWarm, sx, 0.76, -0.32));
        addCorniceBand(g, mat, 1.16, 2.48, 1.32, sx, -0.32, mat.marble);
        g.add(pitchedRoof(1.28, 0.4, 2.6, mat.terracotta, 1.36, sx, -0.32, 0, mat.marble));
        addWindowRow(g, mat, 3, 1.5, 0.88, sx + Math.sign(sx) * 0.58, sx > 0 ? 'x+' : 'x-', 0.22, 0.28, -0.32);
      }

      // Outdoor marble Frigidarium plunge pool with colonnaded screen & twin potted laurel urns
      g.add(box(2.56, 0.24, 1.36, mat.marble, 0, 0.32, 1.36));
      g.add(box(2.14, 0.08, 0.96, poolMat, 0, 0.44, 1.36, false));
      addColumns(g, [[-1.12, 0.72], [-0.42, 0.72], [0.42, 0.72], [1.12, 0.72]], 1.12, 0.08, 0.2, mat.marble, mat.gold);
      addPottedPlanter(g, mat, -1.62, 0.2, 1.66, 0.9);
      addPottedPlanter(g, mat, 1.62, 0.2, 1.66, 0.9);

      // Corbeled brick Hypocaust boiler chimney stack at rear with live rising smoke puff!
      addChimneyStack(g, mat, 1.54, 0.2, -1.68, 2.18, 0.54);
      if (watered) {
        addSmokePuff(g, mat, 1.54, 2.74, -1.68, 0.24);
      }
      addAmphora(g, mat.terracotta, -1.64, 0.2, 1.06, 0.85);
      return g;
    }

    case 'school': {
      // Native 2×2 Roman Ludus School: L-shaped colonnaded study porch, sunny courtyard with stepped stone benches & bronze sundial!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.travertine, 0, 0.09, 0));
      g.add(box(span - 0.32, 0.08, span - 0.32, mat.sandArena, 0, 0.22, 0, false));
      // North classroom wing
      g.add(box(3.86, 1.18, 1.48, mat.stuccoCream, 0, 0.78, -1.22));
      g.add(pitchedRoof(4.04, 0.52, 1.66, mat.terracotta, 1.36, 0, -1.22, 0, mat.marble));
      addDoorway(g, mat, 0.2, 0.18, -0.48, 0.52, 0.78);
      addWindowRow(g, mat, 4, 2.6, 0.86, -1.96, 'z-', 0.24, 0.3);
      // West scroll-library wing
      g.add(box(1.38, 1.06, 2.38, mat.plasterOchre, -1.28, 0.72, 0.68));
      g.add(pitchedRoof(1.52, 0.44, 2.52, mat.terracotta, 1.24, -1.28, 0.68, 0, mat.marble));
      addWindowRow(g, mat, 3, 1.44, 0.82, -1.97, 'x-', 0.22, 0.28, 0.68);
      // Open courtyard portico columns
      addColumns(
        g,
        [[-0.36, -0.26], [0.42, -0.26], [1.2, -0.26], [1.82, -0.26], [-0.36, 0.52], [-0.36, 1.32]],
        1.06,
        0.075,
        0.18,
        mat.marble,
        mat.gold,
      );
      // Outdoor stepped marble benches & central bronze sundial
      g.add(box(1.56, 0.24, 0.34, mat.marble, 0.88, 0.36, 1.56));
      g.add(box(0.34, 0.24, 1.24, mat.marble, 1.66, 0.36, 0.84));
      g.add(cyl(0.14, 0.2, 0.54, 8, mat.marble, 0.82, 0.52, 0.78));
      g.add(cyl(0.24, 0.24, 0.06, 8, mat.bronze, 0.82, 0.82, 0.78));
      g.add(cone(0.06, 0.22, 4, mat.gold, 0.82, 0.94, 0.78));
      return g;
    }

    case 'academy': {
      // Native 3×3 Bibliotheca & Stoa Academy: 2-story Celsus-style columned facade, statue niches, flanking wings & semicircular lecture exedra!
      const span = S * 2.86;
      g.add(box(span, 0.24, span, mat.travertine, 0, 0.12, 0));
      g.add(box(span - 0.38, 0.14, span - 0.38, mat.marble, 0, 0.3, 0));
      // Grand 2-story Library of Celsus facade at north with classical pediment & cornice
      g.add(box(5.4, 2.36, 2.2, mat.marble, 0, 1.54, -1.96));
      addCorniceBand(g, mat, 5.4, 2.2, 2.74, 0, -1.96, mat.gold);
      g.add(pitchedRoof(5.8, 0.88, 2.52, mat.copperPatina, 2.84, 0, -1.96, 0, mat.gold));
      addPedimentFront(g, mat, 4.4, 0.86, 0, 2.78, -0.82, 0, mat.gold);
      // Two tiers of grand Corinthian columns along the library facade
      addColumns(
        g,
        [[-2.2, -0.68], [-1.32, -0.68], [-0.44, -0.68], [0.44, -0.68], [1.32, -0.68], [2.2, -0.68]],
        1.14,
        0.1,
        0.36,
        mat.marble,
        mat.gold,
      );
      addColumns(
        g,
        [[-1.76, -0.74], [-0.88, -0.74], [0.88, -0.74], [1.76, -0.74]],
        1.04,
        0.085,
        1.64,
        mat.marble,
        mat.gold,
      );
      addDoorway(g, mat, 0, 0.36, -0.86, 0.78, 1.14, 0, mat.gold);
      addWindowRow(g, mat, 4, 3.6, 2.1, -0.86, 'z+', 0.26, 0.42);
      // Flanking philosophical stoa colonnades
      for (const sx of [-2.42, 2.42]) {
        g.add(box(1.24, 1.32, 3.6, mat.stuccoCream, sx, 1.02, 0.92));
        addCorniceBand(g, mat, 1.24, 3.6, 1.66, sx, 0.92, mat.marble);
        g.add(pitchedRoof(1.42, 0.48, 3.78, mat.terracotta, 1.68, sx, 0.92, 0, mat.marble));
      }
      // Semicircular outdoor marble lecture exedra & sculpted bronze philosopher statue
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 0.15 + (i / 6) * Math.PI * 0.7;
        const bx = Math.cos(a) * 1.48;
        const bz = 0.86 + Math.sin(a) * 1.24;
        const bench = box(0.66, 0.28, 0.36, mat.marble, bx, 0.5, bz);
        bench.rotation.y = -a + Math.PI / 2;
        g.add(bench);
      }
      addRomanStatue(g, mat, 0, 0.36, 0.84, 1.15, mat.bronze);
      addPottedPlanter(g, mat, -1.78, 0.36, 2.74, 0.95);
      addPottedPlanter(g, mat, 1.78, 0.36, 2.74, 0.95);
      addCypress(g, mat, -2.74, 0.36, 2.86, 1.0);
      addCypress(g, mat, 2.74, 0.36, 2.86, 1.0);
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ENTERTAINMENT & MONUMENTS
    // ═══════════════════════════════════════════════════════════════════════
    case 'actor_colony': {
      // 1×1 Collegium Histrionum: raised wooden rehearsal stage, painted backdrop wall, gilded comedy/tragedy mask & crimson drapes
      g.add(box(S * 0.92, 0.14, S * 0.92, mat.travertine, 0, 0.07, 0));
      // Main troupe hall with theatrical pediment
      g.add(box(1.74, 1.02, 1.06, mat.stuccoCream, 0, 0.65, -0.38));
      g.add(pitchedRoof(1.9, 0.48, 1.22, mat.terracotta, 1.16, 0, -0.38, 0, mat.gold));
      // Raised timber rehearsal apron stage in front
      g.add(box(1.66, 0.26, 0.82, mat.timberPlank, 0, 0.27, 0.56));
      // Crimson stage curtains framing the rear scaena portal
      g.add(box(0.24, 0.74, 0.14, mat.crimson, -0.58, 0.76, 0.18));
      g.add(box(0.24, 0.74, 0.14, mat.crimson, 0.58, 0.76, 0.18));
      g.add(box(1.4, 0.16, 0.14, mat.crimson, 0, 1.08, 0.18));
      addDoorway(g, mat, 0, 0.4, 0.16, 0.44, 0.64, 0, mat.gold);
      // Gilded mask emblem on the gable
      g.add(cyl(0.22, 0.2, 0.08, 8, mat.gold, 0, 1.4, 0.22));
      return g;
    }

    case 'gladiator_school': {
      // Native 2×2 Ludus Gladiatorius: walled barracks compound around circular sand sparring ring, wooden palus posts & crimson banners!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.stoneDark, 0, 0.09, 0));
      g.add(box(span - 0.36, 0.08, span - 0.36, mat.sandArena, 0, 0.22, 0, false));
      // Central circular sand training pit with low stone curb
      g.add(cyl(1.18, 1.24, 0.2, 14, mat.travertine, 0.22, 0.28, 0.26));
      g.add(cyl(1.04, 1.04, 0.22, 14, mat.sandArena, 0.22, 0.28, 0.26, false));
      // Wooden palus sparring posts & combat dummy
      for (const [px, pz] of [[-0.22, 0.18], [0.64, 0.42]]) {
        g.add(cyl(0.08, 0.09, 0.92, 6, mat.timberDark, px, 0.72, pz));
        g.add(box(0.42, 0.08, 0.08, mat.timber, px, 0.98, pz));
      }
      // North & West 2-story arched gladiator barracks wings
      g.add(box(span - 0.3, 1.38, 1.18, mat.brickRed, 0, 0.87, -1.46));
      g.add(pitchedRoof(span - 0.14, 0.48, 1.34, mat.terracottaDark, 1.56, 0, -1.46, 0, mat.stoneDark));
      addWindowRow(g, mat, 4, 2.8, 1.12, -0.87, 'z+', 0.24, 0.3);
      g.add(box(1.12, 1.24, 2.96, mat.travertine, -1.52, 0.8, 0.55));
      g.add(pitchedRoof(1.28, 0.42, 3.08, mat.terracottaDark, 1.42, -1.52, 0.55, 0, mat.stoneDark));
      // Perimeter compound wall + arched entrance gate anchored cleanly into West wing and SE corner pier
      g.add(romanArchWall(2.9, 1.06, 0.28, 0.96, 0.8, mat.travertine, 0.41, 0.18, 1.9, 0));
      g.add(box(2.76, 0.06, 0.32, mat.stoneDark, 0.41, 1.27, 1.9));
      g.add(box(0.28, 1.06, 2.72, mat.travertine, 1.96, 0.71, 0.46));
      g.add(box(0.32, 0.06, 2.62, mat.stoneDark, 1.96, 1.27, 0.43));
      // SE compound corner pier joining front gate wall and east perimeter wall seamlessly
      g.add(box(0.34, 1.12, 0.34, mat.travertine, 1.96, 0.74, 1.9));
      g.add(box(0.4, 0.08, 0.4, mat.stoneDark, 1.96, 1.34, 1.9));
      // Crimson gladiator shield rack & banners flanking the arched gate
      for (let i = 0; i < 3; i++) {
        g.add(cyl(0.2, 0.2, 0.06, 8, mat.crimson, -0.84, 0.58, -0.24 + i * 0.56));
      }
      addBanner(g, mat, -0.27, 0.18, 2.08, 1.62, mat.crimson);
      addBanner(g, mat, 1.09, 0.18, 2.08, 1.62, mat.crimson);
      return g;
    }

    case 'lion_house': {
      // Native 2×2 Vivarium Menagerie: vaulted stone beast dens, wrought-iron barred enclosure, rocky den & sculpted golden lion pair!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.stoneDark, 0, 0.09, 0));
      g.add(box(span - 0.42, 0.08, span - 0.42, mat.sandArena, 0, 0.22, 0, false));
      // Vaulted stone beast-keeper's den at rear (3 dark arched cages)
      g.add(box(span - 0.36, 1.38, 1.46, mat.travertine, 0, 0.87, -1.26));
      g.add(box(span - 0.22, 0.14, 1.58, mat.stoneDark, 0, 1.62, -1.26));
      for (const ox of [-1.24, 0, 1.24]) {
        g.add(box(0.84, 0.84, 0.1, mat.windowDark, ox, 0.6, -0.52, false));
        // Iron bars across each arched beast cage
        for (let b = -0.28; b <= 0.28; b += 0.14) {
          g.add(cyl(0.02, 0.02, 0.86, 5, mat.ironMetal, ox + b, 0.6, -0.46));
        }
      }
      // Front open iron-barred menagerie paddock
      g.add(box(3.56, 0.26, 0.22, mat.stoneDark, 0, 0.31, 1.88));
      g.add(box(0.22, 0.26, 2.38, mat.stoneDark, -1.78, 0.31, 0.72));
      g.add(box(0.22, 0.26, 2.38, mat.stoneDark, 1.78, 0.31, 0.72));
      // Top iron fence rail & vertical wrought-iron bars
      g.add(box(3.56, 0.07, 0.08, mat.ironMetal, 0, 1.16, 1.88));
      for (let bx = -1.6; bx <= 1.6; bx += 0.32) {
        g.add(cyl(0.025, 0.025, 0.76, 5, mat.ironMetal, bx, 0.78, 1.88));
      }
      // Rocky sandstone sunning mound inside paddock
      g.add(box(1.16, 0.42, 0.88, mat.travertine, -0.86, 0.42, 0.76));
      g.add(box(0.74, 0.34, 0.62, mat.stoneDark, -0.92, 0.74, 0.72));
      // Two sculpted African Lions (one lounging on the sunning mound, one prowling the paddock)
      const lionSpecs: [number, number, number, number, 'lounging' | 'standing'][] = [
        [-0.86, 0.91, 0.74, 0.35, 'lounging'],
        [0.76, 0.26, 0.94, -0.55, 'standing'],
      ];
      for (const [lx, ly, lz, rot, pose] of lionSpecs) {
        const lion = createSculptedLionMesh({
          scale: 1.05,
          sharedGeos: false,
          materials: getPaletteLionMats(mat),
          pose,
        });
        lion.position.set(lx, ly, lz);
        lion.rotation.y = rot;
        g.add(lion);
      }
      addBanner(g, mat, -1.86, 0.18, 1.94, 1.62, mat.canvasGold);
      addBanner(g, mat, 1.86, 0.18, 1.94, 1.62, mat.crimson);
      return g;
    }

    case 'chariot_maker': {
      // Native 2×2 Officina Quadrigaria: arched carriage workshop, wheelwright rack & 2 detailed crimson/blue racing chariots!
      const span = S * 1.9;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      g.add(box(span - 0.34, 0.06, span - 0.34, mat.sandArena, 0, 0.19, 0, false));
      // Main carriage-maker's arched barn hall
      g.add(box(span - 0.36, 1.38, 1.92, mat.stuccoWarm, 0, 0.85, -1.04));
      g.add(pitchedRoof(span - 0.16, 0.62, 2.12, mat.terracotta, 1.54, 0, -1.04, 0, mat.timberDark));
      // Wide double carriage bay doors
      g.add(romanArchWall(1.76, 1.18, 0.16, 1.16, 0.98, mat.brickRed, -0.96, 0.16, -0.06, 0));
      g.add(romanArchWall(1.76, 1.18, 0.16, 1.16, 0.98, mat.brickRed, 0.96, 0.16, -0.06, 0));
      // Spare spoked bronze-rimmed chariot wheels leaning against the wall
      for (let i = 0; i < 4; i++) {
        const wheel = cyl(0.32, 0.32, 0.07, 10, mat.timberDark, -1.78, 0.48, 0.44 + i * 0.42);
        wheel.rotation.z = Math.PI / 2.2;
        g.add(wheel);
        const rim = cyl(0.24, 0.24, 0.08, 8, mat.gold, -1.78, 0.48, 0.44 + i * 0.42);
        rim.rotation.z = Math.PI / 2.2;
        g.add(rim);
      }
      // Two detailed racing Bigae / Quadrigae chariots displayed in the forecourt!
      for (const [cx, cz, bodyMat, rot] of [[-0.58, 1.06, mat.crimson, 0.18], [0.98, 1.02, mat.canvasBlue, -0.22]] as [number, number, THREE.Material, number][]) {
        const ch = new THREE.Group();
        ch.position.set(cx, 0.22, cz);
        ch.rotation.y = rot;
        // Curved chariot cab with gilded trim
        ch.add(cyl(0.34, 0.36, 0.58, 8, bodyMat, 0, 0.48, 0));
        ch.add(cyl(0.36, 0.36, 0.08, 8, mat.gold, 0, 0.78, 0));
        // Twin bronze wheels & axle
        const ax = cyl(0.04, 0.04, 0.98, 6, mat.timberDark, 0, 0.32, 0);
        ax.rotation.z = Math.PI / 2;
        ch.add(ax);
        for (const wx of [-0.46, 0.46]) {
          const wh = cyl(0.32, 0.32, 0.07, 10, mat.bronze, wx, 0.32, 0);
          wh.rotation.z = Math.PI / 2;
          ch.add(wh);
        }
        // Yoke pole
        ch.add(box(0.08, 0.08, 1.06, mat.timberPlank, 0, 0.38, 0.68));
        ch.add(box(0.68, 0.07, 0.08, mat.gold, 0, 0.42, 1.18));
        g.add(ch);
      }
      addBanner(g, mat, 1.88, 0.16, 1.86, 1.56, mat.crimson);
      return g;
    }

    case 'theater': {
      // Native 3×3 Semicircular Roman Odeon Theater: concave stepped marble Cavea crowned by a terracotta-roofed semicircular colonnade gallery, facing an articulated 2-story arched Scaenae Frons!
      const span = S * 2.86;
      g.add(box(span, 0.22, span, mat.travertine, 0, 0.11, 0));
      const centerZ = 1.18;
      // Helper to extrude a true semicircular stepped Cavea ring spanning the North semicircle
      const addCaveaRing = (rOuter: number, rInner: number, h: number, m: THREE.Material, yBase = 0.22) => {
        const shape = new THREE.Shape();
        shape.absarc(0, 0, rOuter, 0, Math.PI, false);
        shape.lineTo(-rInner, 0);
        shape.absarc(0, 0, rInner, Math.PI, 0, true);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 22 });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(0, yBase, centerZ);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
      };
      addCaveaRing(3.18, 2.66, 1.66, mat.travertine);
      addCaveaRing(2.68, 2.16, 1.26, mat.marble);
      addCaveaRing(2.18, 1.66, 0.86, mat.travertine);
      addCaveaRing(1.68, 1.18, 0.46, mat.marble);

      // Continuous semicircular colonnaded upper Porticus gallery with terracotta gallery roof!
      const galleryCols: [number, number][] = [];
      for (let i = 1; i < 10; i++) {
        const a = (i / 10) * Math.PI;
        galleryCols.push([Math.cos(a) * 2.88, centerZ - Math.sin(a) * 2.88]);
      }
      addColumns(g, galleryCols, 0.72, 0.072, 1.88, mat.marble, mat.gold);
      addCaveaRing(3.26, 2.62, 0.12, mat.marble, 2.6);
      addCaveaRing(3.36, 2.52, 0.22, mat.terracotta, 2.72);
      // Curved exterior travertine blind-arch ribs along outer Cavea perimeter
      for (let i = 1; i < 8; i++) {
        const a = (i / 8) * Math.PI;
        const pil = box(0.24, 1.66, 0.24, mat.marble, Math.cos(a) * 3.16, 1.05, centerZ - Math.sin(a) * 3.16);
        pil.rotation.y = a;
        g.add(pil);
      }

      // Sunken semicircular sandy Orchestra pit nestled cleanly inside the Cavea
      const orchShape = new THREE.Shape();
      orchShape.absarc(0, 0, 1.2, 0, Math.PI, false);
      orchShape.closePath();
      const orchGeo = new THREE.ExtrudeGeometry(orchShape, { depth: 0.12, bevelEnabled: false, curveSegments: 16 });
      orchGeo.rotateX(-Math.PI / 2);
      const orch = new THREE.Mesh(orchGeo, mat.sandArena);
      orch.position.set(0, 0.22, centerZ);
      orch.receiveShadow = true;
      g.add(orch);

      // Radiating marble stairways (scalaria) dividing the concave Cavea wedges
      for (let i = 1; i < 6; i++) {
        const a = (i / 6) * Math.PI;
        const stair = box(0.18, 0.08, 1.96, mat.marble, Math.cos(a) * 2.18, 1.06, centerZ - Math.sin(a) * 2.18);
        stair.rotation.order = 'YXZ';
        stair.rotation.y = a - Math.PI / 2;
        stair.rotation.x = 0.54;
        g.add(stair);
      }

      // Ornate 2-story Scaenae Frons stage house with true arched South exterior arcade & warm travertine masonry!
      g.add(box(6.24, 0.42, 0.96, mat.timberPlank, 0, 0.43, 1.56));
      // Recessed dark interior core of stage house
      g.add(box(5.96, 2.28, 0.52, mat.travertine, 0, 1.36, 2.34));
      // Articulated 5-bay arched exterior arcade along the South street facade (+Z)
      for (let i = -2; i <= 2; i++) {
        const bx = i * 1.22;
        g.add(romanArchWall(1.24, 1.18, 0.34, 0.68, 0.86, mat.travertine, bx, 0.22, 2.74, 0));
        g.add(box(0.68, 0.84, 0.08, mat.windowDark, bx, 0.64, 2.58, false));
        g.add(romanArchWall(1.24, 1.04, 0.3, 0.58, 0.72, mat.stuccoCream, bx, 1.44, 2.74, 0));
        g.add(box(0.58, 0.7, 0.08, mat.windowDark, bx, 1.79, 2.58, false));
        // Engaged exterior pilasters between arcade bays
        g.add(box(0.18, 2.28, 0.44, mat.marble, bx - 0.61, 1.36, 2.76));
      }
      g.add(box(0.18, 2.28, 0.44, mat.marble, 3.05, 1.36, 2.76));
      // Mid-story & crowning marble entablature stringcourses + overhanging terracotta tiled roof + central pediment!
      addCorniceBand(g, mat, 6.28, 0.92, 1.42, 0, 2.48, mat.marble);
      addCorniceBand(g, mat, 6.32, 0.96, 2.5, 0, 2.48, mat.marble);
      g.add(pitchedRoof(6.58, 0.72, 1.24, mat.terracotta, 2.56, 0, 2.48, 0, mat.gold));
      addPedimentFront(g, mat, 2.42, 0.54, 0, 2.46, 2.94, 0, mat.crimson);

      // Decorative 2-tier columned stage backdrop facing the audience + gilded Muse statues!
      addColumns(
        g,
        [[-2.4, 1.92], [-1.44, 1.92], [-0.48, 1.92], [0.48, 1.92], [1.44, 1.92], [2.4, 1.92]],
        1.78,
        0.1,
        0.58,
        mat.marble,
        mat.gold,
      );
      addRomanStatue(g, mat, -1.92, 0.62, 1.76, 0.72, mat.gold, Math.PI);
      addRomanStatue(g, mat, 1.92, 0.62, 1.76, 0.72, mat.gold, Math.PI);
      // Crimson velvet stage banner & arched royal stage portal
      g.add(box(1.12, 1.18, 0.12, mat.crimson, 0, 1.24, 1.98));
      addBanner(g, mat, -2.96, 0.22, 2.94, 2.1, mat.crimson);
      addBanner(g, mat, 2.96, 0.22, 2.94, 2.1, mat.crimson);

      // Animated live play interior (toggled visible in RomanScene ONLY when staffed & actor feeder ready!)
      const show = new THREE.Group();
      show.name = 'venueShow';
      show.visible = false;
      const actors = new THREE.Group();
      actors.name = 'venueActors';
      const actorSpecs: [number, THREE.Material][] = [
        [-1.1, mat.crimson],
        [0, mat.canvasBlue],
        [1.1, mat.vinePurple],
      ];
      for (let i = 0; i < actorSpecs.length; i++) {
        const [ax, aMat] = actorSpecs[i];
        const act = buildVenuePerformer(mat, aMat, 'actor');
        act.position.set(ax, 0.64, 1.46);
        act.rotation.y = Math.PI;
        act.userData = { baseX: ax, phase: i * 2.1 };
        actors.add(act);
      }
      show.add(actors);
      const crowd = new THREE.Group();
      crowd.name = 'venueCrowd';
      const crowdMats = [mat.clothCream, mat.crimson, mat.canvasGold, mat.canvasBlue, mat.foliageOlive];
      const tiers: [number, number][] = [
        [1.42, 0.72],
        [1.92, 1.12],
        [2.42, 1.52],
      ];
      let cIdx = 0;
      for (const [rad, seatY] of tiers) {
        for (let s = 1; s <= 6; s++) {
          const a = (s / 7) * Math.PI;
          const sp = cyl(0.08, 0.09, 0.22, 6, crowdMats[cIdx % crowdMats.length], Math.cos(a) * rad, seatY, centerZ - Math.sin(a) * rad, false);
          sp.userData = { baseY: seatY, phase: cIdx * 0.7 };
          crowd.add(sp);
          cIdx++;
        }
      }
      show.add(crowd);
      g.add(show);
      return g;
    }

    case 'amphitheater': {
      // Native 3×3 Elliptical 2-Tier Roman Amphitheater: TRUE arched stone arcades (32 real curved arches!), engaged columns, stepped marble bowl & radial sun-awnings!
      g.add(cyl(3.26, 3.38, 0.24, 22, mat.travertine, 0, 0.12, 0));
      const bays = 16;
      const rx = 2.98;
      const rz = 2.52;
      for (let i = 0; i < bays; i++) {
        const a = (i / bays) * Math.PI * 2;
        const x = Math.cos(a) * rx;
        const z = Math.sin(a) * rz;
        const bay = new THREE.Group();
        bay.position.set(x, 0.24, z);
        bay.rotation.y = -a + Math.PI / 2;
        // True curved semicircular Roman arches on both tiers!
        bay.add(romanArchWall(1.26, 0.96, 0.42, 0.64, 0.74, mat.travertine, 0, 0, 0.08, 0));
        bay.add(romanArchWall(1.26, 0.92, 0.4, 0.58, 0.68, mat.travertine, 0, 1.04, 0.08, 0));
        // Shadowed recessed ambulatory backing behind arches
        bay.add(box(1.22, 1.92, 0.14, mat.windowDark, 0, 0.96, -0.18, false));
        // Molded horizontal travertine/marble stringcourses & crowning attic cornice
        bay.add(box(1.32, 0.12, 0.56, mat.marble, 0, 1.0, 0.04));
        bay.add(box(1.36, 0.16, 0.62, mat.marble, 0, 2.02, 0.04));
        // Engaged half-column with base & capital between bays
        bay.add(cyl(0.085, 0.1, 1.98, 8, mat.marble, 0.62, 0.99, 0.28));
        bay.add(box(0.24, 0.1, 0.24, mat.travertine, 0.62, 0.05, 0.28));
        bay.add(box(0.24, 0.1, 0.24, mat.marble, 0.62, 1.94, 0.28));
        g.add(bay);
      }
      // Inner stepped marble seating tiers (scaled oval)
      const seat1 = new THREE.Mesh(new THREE.CylinderGeometry(2.42, 1.88, 1.24, 22, 1, true), mat.marble);
      seat1.position.set(0, 1.12, 0);
      seat1.scale.set(1.12, 1, 0.94);
      seat1.receiveShadow = true;
      g.add(seat1);
      // Sunken sandy combat arena floor
      const arena = new THREE.Mesh(new THREE.CylinderGeometry(2.08, 2.08, 0.14, 22), mat.sandArena);
      arena.position.set(0, 0.3, 0);
      arena.scale.set(1.12, 1, 0.94);
      arena.receiveShadow = true;
      g.add(arena);
      // Imperial viewing box & pleated crimson/linen velarium awning sails
      g.add(box(1.24, 0.68, 0.68, mat.marble, 0, 2.42, -2.52));
      g.add(box(1.36, 0.18, 0.82, mat.crimson, 0, 2.82, -2.52));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sail = box(1.18, 0.06, 0.72, i % 2 === 0 ? mat.crimson : mat.clothCream, Math.cos(a) * 2.52, 2.34, Math.sin(a) * 2.12);
        sail.rotation.order = 'YXZ';
        sail.rotation.y = -a + Math.PI / 2;
        sail.rotation.x = 0.22;
        g.add(sail);
      }

      // Animated live Amphitheater gladiator bout + crowd (hidden when unstaffed or lacking feeders!)
      const show = new THREE.Group();
      show.name = 'venueShow';
      show.visible = false;
      const glads = new THREE.Group();
      glads.name = 'venueGladiators';
      const g1 = buildVenuePerformer(mat, mat.crimson, 'gladiator');
      g1.position.set(-0.68, 0.37, 0);
      g1.userData = { pairIdx: 0, side: -1, radius: 0.72, centerX: 0, centerZ: 0 };
      const g2 = buildVenuePerformer(mat, mat.canvasBlue, 'gladiator');
      g2.position.set(0.68, 0.37, 0);
      g2.userData = { pairIdx: 0, side: 1, radius: 0.72, centerX: 0, centerZ: 0 };
      glads.add(g1, g2);
      show.add(glads);
      const crowd = new THREE.Group();
      crowd.name = 'venueCrowd';
      const crowdMats = [mat.clothCream, mat.crimson, mat.canvasGold, mat.canvasBlue, mat.foliageOlive];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const seatY = i % 2 === 0 ? 1.18 : 1.56;
        const rMul = i % 2 === 0 ? 1.0 : 1.12;
        const sp = cyl(
          0.08,
          0.09,
          0.22,
          6,
          crowdMats[i % crowdMats.length],
          Math.cos(a) * 2.16 * rMul,
          seatY,
          Math.sin(a) * 1.82 * rMul,
          false,
        );
        sp.userData = { baseY: seatY, phase: i * 0.65 };
        crowd.add(sp);
      }
      show.add(crowd);
      g.add(show);
      return g;
    }

    case 'colosseum': {
      // Native 5×5 Monumental Flavian Colosseum: 3-story 24-bay TRUE ARCHED travertine arcade (72 real curved stone arches!), engaged classical orders, gilded arch statues, stepped inner bowl, imperial loggia & velarium masts!
      g.add(cyl(5.68, 5.86, 0.3, 28, mat.travertine, 0, 0.15, 0));
      const bays = 24;
      const rx = 5.26;
      const rz = 4.46;
      for (let i = 0; i < bays; i++) {
        const a = (i / bays) * Math.PI * 2;
        const x = Math.cos(a) * rx;
        const z = Math.sin(a) * rz;
        const bay = new THREE.Group();
        bay.position.set(x, 0.3, z);
        bay.rotation.y = -a + Math.PI / 2;

        // 3 stacked true curved Roman stone arch stories (Tuscan, Ionic, Corinthian levels!)
        bay.add(romanArchWall(1.44, 1.12, 0.56, 0.74, 0.88, mat.travertine, 0, 0, 0.12, 0));
        bay.add(romanArchWall(1.44, 1.06, 0.52, 0.68, 0.82, mat.travertine, 0, 1.24, 0.12, 0));
        bay.add(romanArchWall(1.44, 1.02, 0.48, 0.64, 0.76, mat.travertine, 0, 2.42, 0.12, 0));
        // Shadowed recessed vaulted ambulatory wall behind the open arches
        bay.add(box(1.4, 3.44, 0.18, mat.windowDark, 0, 1.72, -0.26, false));
        // Crowning Flavian attic wall with sculpted bronze clipeus shield medallions
        bay.add(box(1.46, 0.46, 0.56, mat.travertine, 0, 3.68, 0.1));
        if (i % 2 === 1) {
          const shield = cyl(0.16, 0.16, 0.08, 10, mat.bronze, 0, 3.68, 0.4);
          shield.rotation.x = Math.PI / 2;
          bay.add(shield);
        }
        // Historical gilded hero statue standing inside alternate 2nd-story arches!
        if (i % 2 === 0) {
          bay.add(box(0.24, 0.16, 0.24, mat.marble, 0, 1.32, 0.18));
          bay.add(cyl(0.08, 0.1, 0.42, 8, mat.gold, 0, 1.6, 0.18));
          bay.add(cyl(0.07, 0.07, 0.12, 8, mat.gold, 0, 1.86, 0.18));
        }
        // Crisp projecting horizontal marble entablature stringcourses & attic cornice
        bay.add(box(1.54, 0.14, 0.74, mat.marble, 0, 1.18, 0.1));
        bay.add(box(1.54, 0.14, 0.72, mat.marble, 0, 2.36, 0.1));
        bay.add(box(1.56, 0.16, 0.7, mat.marble, 0, 3.46, 0.1));
        bay.add(box(1.6, 0.2, 0.78, mat.marble, 0, 3.96, 0.1));
        // Engaged classical half-column with plinth & capitals between every bay
        bay.add(cyl(0.105, 0.12, 3.86, 8, mat.marble, 0.71, 1.93, 0.4));
        bay.add(box(0.28, 0.14, 0.28, mat.travertine, 0.71, 0.07, 0.4));
        bay.add(box(0.28, 0.12, 0.28, mat.gold, 0.71, 3.86, 0.4));
        // Soaring wooden Velarium awning masts & pleated inward-shading linen/crimson sun-sails!
        if (i % 2 === 0) {
          bay.add(cyl(0.045, 0.055, 1.08, 6, mat.timberDark, 0, 4.5, 0.22));
          const vel = box(1.26, 0.055, 1.18, i % 4 === 0 ? mat.crimson : mat.clothCream, 0, 4.46, -0.46);
          vel.rotation.x = -0.15;
          bay.add(vel);
        }
        g.add(bay);
      }

      // Stepped inner marble Cavea bowl (upper + lower tiers + podium ring)
      const innerOuter = new THREE.Mesh(new THREE.CylinderGeometry(4.56, 3.36, 2.74, 28, 1, true), mat.marble);
      innerOuter.position.set(0, 2.02, 0);
      innerOuter.scale.set(1.12, 1, 0.95);
      innerOuter.receiveShadow = true;
      g.add(innerOuter);
      const innerPodium = new THREE.Mesh(new THREE.CylinderGeometry(3.38, 3.38, 0.84, 28, 1, true), mat.travertine);
      innerPodium.position.set(0, 0.7, 0);
      innerPodium.scale.set(1.12, 1, 0.95);
      innerPodium.receiveShadow = true;
      g.add(innerPodium);

      // Sunken sandy arena floor with wooden hypogeum trapdoor planking
      const arena = new THREE.Mesh(new THREE.CylinderGeometry(3.48, 3.48, 0.16, 28), mat.sandArena);
      arena.position.set(0, 0.36, 0);
      arena.scale.set(1.12, 1, 0.95);
      arena.receiveShadow = true;
      g.add(arena);
      g.add(box(2.8, 0.04, 1.2, mat.timberPlank, 0, 0.45, 0, false));

      // Emperor's Crimson & Gold Imperial Box with classical pediment + Cardinal Triumphal Banners
      g.add(box(2.14, 1.14, 1.08, mat.marble, 0, 4.66, -4.46));
      g.add(pitchedRoof(2.42, 0.58, 1.28, mat.crimson, 5.22, 0, -4.46, 0, mat.gold));
      addPedimentFront(g, mat, 2.24, 0.56, 0, 5.18, -3.88, 0, mat.gold);
      addBanner(g, mat, -5.6, 0.3, 0, 3.1, mat.crimson);
      addBanner(g, mat, 5.6, 0.3, 0, 3.1, mat.crimson);
      addBanner(g, mat, 0, 0.3, 4.92, 3.1, mat.crimson);

      // Animated live Colosseum gladiator duels, prowling lions & cheering crowd (hidden when unstaffed/unfed!)
      const show = new THREE.Group();
      show.name = 'venueShow';
      show.visible = false;
      const glads = new THREE.Group();
      glads.name = 'venueGladiators';
      const duelPairs: [number, number, THREE.Material, THREE.Material][] = [
        [-1.25, -0.45, mat.crimson, mat.canvasBlue],
        [1.25, 0.55, mat.canvasGold, mat.foliageOlive],
      ];
      duelPairs.forEach(([cx, cz, mA, mB], idx) => {
        const fA = buildVenuePerformer(mat, mA, 'gladiator');
        fA.position.set(cx - 0.55, 0.46, cz);
        fA.userData = { pairIdx: idx, side: -1, radius: 0.64, centerX: cx, centerZ: cz };
        const fB = buildVenuePerformer(mat, mB, 'gladiator');
        fB.position.set(cx + 0.55, 0.46, cz);
        fB.userData = { pairIdx: idx, side: 1, radius: 0.64, centerX: cx, centerZ: cz };
        glads.add(fA, fB);
      });
      show.add(glads);
      const lions = new THREE.Group();
      lions.name = 'venueLions';
      for (let i = 0; i < 2; i++) {
        const lion = buildArenaLion(mat);
        lion.position.set(i === 0 ? -1.4 : 1.4, 0.46, i === 0 ? 1.2 : -1.2);
        lion.userData = { phase: i * Math.PI, rx: 2.35, rz: 1.75 };
        lions.add(lion);
      }
      show.add(lions);
      const crowd = new THREE.Group();
      crowd.name = 'venueCrowd';
      const crowdMats = [mat.clothCream, mat.crimson, mat.canvasGold, mat.canvasBlue, mat.foliageOlive];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const row = i % 2;
        const seatY = row === 0 ? 1.78 : 2.66;
        const rxS = row === 0 ? 4.16 : 4.68;
        const rzS = row === 0 ? 3.52 : 3.96;
        const sp = cyl(0.11, 0.12, 0.28, 6, crowdMats[i % crowdMats.length], Math.cos(a) * rxS, seatY, Math.sin(a) * rzS, false);
        sp.userData = { baseY: seatY, phase: i * 0.55 };
        crowd.add(sp);
      }
      show.add(crowd);
      g.add(show);
      return g;
    }

    case 'hippodrome': {
      // Native 5×5 Circus Maximus Hippodrome: oval racecourse, western arched Carceres starting gates, tiered stands under crimson/gold awnings, ornate central Spina with Egyptian Obelisk, bronze Metae turning cones & 2 racing chariots!
      const span = S * 4.86;
      g.add(box(span, 0.22, span, mat.travertine, 0, 0.11, 0));
      // Sandy racecourse floor
      g.add(box(span - 1.1, 0.08, span - 2.3, mat.sandArena, 0, 0.26, 0, false));

      // North & South grand tiered marble spectator stands + vibrant canopies
      for (const side of [-1, 1]) {
        const zBase = side * 4.76;
        g.add(box(9.2, 1.62, 1.62, mat.travertine, 0.2, 1.03, zBase));
        // Stepped marble seating rows facing the track
        g.add(box(8.8, 0.96, 0.68, mat.marble, 0.2, 0.72, side * 3.84));
        g.add(box(8.8, 0.52, 0.52, mat.marble, 0.2, 0.48, side * 3.36));
        // Exterior arched facade windows
        addWindowRow(g, mat, 8, 7.6, 1.06, side * 5.58, side > 0 ? 'z+' : 'z-', 0.42, 0.62, 0.2);
        // Crimson & Gold Imperial spectator canopies
        for (let i = 0; i < 6; i++) {
          const sx = -3.55 + i * 1.5;
          g.add(box(1.36, 0.12, 1.18, i % 2 === 0 ? mat.crimson : mat.canvasGold, sx, 2.02, side * 4.44));
        }
      }
      // Imperial Pulvinar Viewing Box with classical pediment on the North grandstand
      g.add(box(2.2, 0.92, 1.18, mat.marble, 0.15, 2.28, -4.62));
      g.add(pitchedRoof(2.44, 0.52, 1.36, mat.crimson, 2.74, 0.15, -4.62, 0, mat.gold));
      addPedimentFront(g, mat, 2.24, 0.52, 0.15, 2.7, -3.96, 0, mat.gold);

      // East curved Sphendone turn with crowning triumphal arch
      g.add(box(1.42, 1.62, 7.9, mat.travertine, 4.94, 1.03, 0));
      g.add(romanArchWall(2.6, 2.38, 0.84, 1.38, 1.58, mat.marble, 5.18, 0.22, 0, Math.PI / 2));
      g.add(box(0.96, 0.24, 2.86, mat.gold, 5.18, 2.68, 0));

      // West arched Carceres (starting gates) + flanking twin starter towers
      for (const tz of [-3.62, 3.62]) {
        g.add(box(1.36, 2.52, 1.36, mat.travertine, -4.96, 1.48, tz));
        g.add(hipRoof(1.56, 0.62, 1.56, mat.terracotta, 2.74, -4.96, tz));
      }
      for (const gz of [-2.0, -0.68, 0.68, 2.0]) {
        g.add(romanArchWall(1.34, 1.48, 0.72, 0.84, 1.02, mat.travertine, -4.96, 0.22, gz, Math.PI / 2));
      }
      g.add(box(0.86, 0.34, 6.1, mat.marble, -4.96, 1.84, 0));

      // Ornate central marble Spina divider: Egyptian Obelisk, turquoise Euripus basins, gilded Victory shrine, bronze dolphin lap counter & Metae turning cones!
      g.add(box(6.1, 0.44, 0.88, mat.marble, 0.15, 0.48, 0));
      // Turquoise Euripus water basins flanking the obelisk
      g.add(box(1.72, 0.08, 0.54, mat.waterPool, -1.56, 0.72, 0, false));
      g.add(box(1.72, 0.08, 0.54, mat.waterPool, 1.86, 0.72, 0, false));
      // Bronze dolphin lap-counter archway + gilded Victory statue on the Spina
      addRomanStatue(g, mat, -1.56, 0.72, 0, 0.72, mat.gold);
      g.add(box(0.14, 0.68, 0.14, mat.marble, 1.38, 1.04, 0));
      g.add(box(0.14, 0.68, 0.14, mat.marble, 2.34, 1.04, 0));
      g.add(box(1.16, 0.12, 0.2, mat.bronze, 1.86, 1.38, 0));
      for (let d = 0; d < 4; d++) {
        g.add(cyl(0.06, 0.08, 0.16, 6, mat.gold, 1.52 + d * 0.22, 1.5, 0));
      }
      // Tall carved Egyptian Obelisk in the heart of the Spina
      g.add(box(0.76, 0.52, 0.76, mat.marble, 0.15, 0.94, 0));
      g.add(cyl(0.18, 0.32, 2.68, 4, mat.plasterOchre, 0.15, 2.54, 0));
      g.add(cone(0.24, 0.42, 4, mat.gold, 0.15, 4.08, 0));
      // Twin sets of 3 gilded bronze Metae turning cones at Spina ends
      for (const mx of [-3.12, 3.42]) {
        g.add(cyl(0.46, 0.52, 0.42, 10, mat.marble, mx, 0.46, 0));
        for (const [ox, oz] of [[0, -0.18], [0, 0.18], [Math.sign(mx) * 0.18, 0]]) {
          g.add(cone(0.13, 0.92, 8, mat.gold, mx + ox, 1.12, oz));
        }
      }

      // 4 Circus Faction banners (Reds, Blues, Greens, Whites) crowning the Carceres towers
      addBanner(g, mat, -5.28, 0.22, -4.62, 2.4, mat.crimson);
      addBanner(g, mat, -5.28, 0.22, 4.62, 2.4, mat.canvasBlue);
      addBanner(g, mat, 5.28, 0.22, -4.62, 2.4, mat.foliageOlive);
      addBanner(g, mat, 5.28, 0.22, 4.62, 2.4, mat.clothCream);

      // Animated live Hippodrome faction chariot race + cheering grandstands (hidden when unstaffed/unfed!)
      const show = new THREE.Group();
      show.name = 'venueShow';
      show.visible = false;
      const chariots = new THREE.Group();
      chariots.name = 'venueChariots';
      const factions: [THREE.Material, number, number, number][] = [
        [mat.crimson, 0.0, 0.85, 1.88],
        [mat.canvasBlue, 1.55, 0.92, 2.28],
        [mat.foliageOlive, 3.15, 0.88, 1.94],
        [mat.clothCream, 4.72, 0.82, 2.34],
      ];
      for (const [fMat, phase, speed, laneRz] of factions) {
        const ch = buildRacingChariot(mat, fMat);
        ch.position.set(Math.cos(phase) * 3.85, 0.3, Math.sin(phase) * laneRz);
        ch.userData = { phase, speed, rx: 3.85, rz: laneRz };
        chariots.add(ch);
      }
      show.add(chariots);
      const crowd = new THREE.Group();
      crowd.name = 'venueCrowd';
      const crowdMats = [mat.clothCream, mat.crimson, mat.canvasGold, mat.canvasBlue, mat.foliageOlive];
      let cIdx = 0;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 12; i++) {
          const sx = -3.7 + i * 0.72;
          const seatY = i % 2 === 0 ? 1.32 : 0.86;
          const sz = side * (i % 2 === 0 ? 3.84 : 3.36);
          const sp = cyl(0.1, 0.11, 0.24, 6, crowdMats[cIdx % crowdMats.length], sx, seatY, sz, false);
          sp.userData = { baseY: seatY, phase: cIdx * 0.5 };
          crowd.add(sp);
          cIdx++;
        }
      }
      show.add(crowd);
      g.add(show);
      return g;
    }

    case 'monument': {
      // 1×1 Trajanic Victory Column & Monument: stepped marble dais, inscribed bronze plinth, tall fluted column, gilded imperial hero statue & 4 corner braziers!
      g.add(box(S * 0.88, 0.18, S * 0.88, mat.travertine, 0, 0.09, 0));
      g.add(box(1.52, 0.22, 1.52, mat.marble, 0, 0.28, 0));
      g.add(box(0.88, 0.56, 0.88, mat.marble, 0, 0.66, 0));
      g.add(box(0.66, 0.32, 0.92, mat.bronze, 0, 0.66, 0));
      g.add(box(0.92, 0.32, 0.66, mat.bronze, 0, 0.66, 0));
      // Tall fluted marble victory column with golden capital & hero statue
      g.add(cyl(0.24, 0.28, 1.62, 12, mat.marble, 0, 1.74, 0));
      g.add(cyl(0.32, 0.26, 0.16, 10, mat.gold, 0, 2.62, 0));
      g.add(cyl(0.12, 0.16, 0.52, 8, mat.gold, 0, 2.96, 0));
      const heroHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat.gold);
      heroHead.position.set(0, 3.3, 0);
      heroHead.castShadow = true;
      g.add(heroHead);
      // 4 Glowing bronze corner braziers
      for (const [bx, bz] of [[-0.64, -0.64], [0.64, -0.64], [-0.64, 0.64], [0.64, 0.64]]) {
        addBrazier(g, mat, bx, 0.38, bz, 0.68);
      }
      return g;
    }

    case 'triumphal_arch': {
      // Native 2×2 Triple-Bay Arcus Triumphalis (Arch of Constantine): true arched central & side portals, 8 engaged columns, bronze inscription attic & gilded 4-horse Quadriga chariot on top!
      const span = S * 1.88;
      g.add(box(span, 0.22, span * 0.72, mat.travertine, 0, 0.11, 0));
      // Central grand arched portal + flanking smaller arched bays
      g.add(romanArchWall(2.04, 2.52, 1.18, 1.24, 1.78, mat.marble, 0, 0.22, 0, 0));
      g.add(romanArchWall(1.22, 2.28, 1.08, 0.68, 1.16, mat.marble, -1.56, 0.22, 0, 0));
      g.add(romanArchWall(1.22, 2.28, 1.08, 0.68, 1.16, mat.marble, 1.56, 0.22, 0, 0));
      // Bold molded entablature & inscribed bronze attic story
      addCorniceBand(g, mat, 4.44, 1.24, 2.74, 0, 0, mat.marble);
      g.add(box(4.28, 0.74, 1.16, mat.marble, 0, 3.22, 0));
      g.add(box(2.14, 0.44, 1.22, mat.bronze, 0, 3.22, 0));
      addCorniceBand(g, mat, 4.36, 1.2, 3.64, 0, 0, mat.gold);
      // 8 Corinthian engaged columns front & back + sculpted marble Dacian statues on pedestals above the columns
      addColumns(
        g,
        [
          [-2.04, 0.68], [-0.98, 0.68], [0.98, 0.68], [2.04, 0.68],
          [-2.04, -0.68], [-0.98, -0.68], [0.98, -0.68], [2.04, -0.68],
        ],
        2.36,
        0.11,
        0.22,
        mat.marble,
        mat.gold,
      );
      addRomanStatue(g, mat, -2.04, 2.82, 0.66, 0.62, mat.marble);
      addRomanStatue(g, mat, 2.04, 2.82, 0.66, 0.62, mat.marble);
      // Gilded Bronze Quadriga (triumphal chariot + 4 rearing bronze horses) crowning the arch!
      g.add(box(0.84, 0.46, 0.56, mat.gold, 0, 3.96, -0.14));
      for (const hx of [-0.56, -0.18, 0.18, 0.56]) {
        g.add(box(0.2, 0.42, 0.54, mat.gold, hx, 3.98, 0.34));
        g.add(box(0.14, 0.26, 0.18, mat.gold, hx, 4.28, 0.52));
      }
      // Flanking crimson victory banners & ceremonial potted laurel urns
      addBanner(g, mat, -1.56, 2.74, 0.64, 1.24, mat.crimson);
      addBanner(g, mat, 1.56, 2.74, 0.64, 1.24, mat.crimson);
      addPottedPlanter(g, mat, -2.1, 0.22, 1.18, 0.86);
      addPottedPlanter(g, mat, 2.1, 0.22, 1.18, 0.86);
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MILITARY FORTIFICATIONS (Wall 1×1 & 2×2 Bastion, Gatehouse 1×1, Watchtower 1×1, Ballista Tower 2×2, Barracks 3×3, Fort 4×4)
    // ═══════════════════════════════════════════════════════════════════════
    case 'wall': {
      if (size === 2) {
        addThickBastionBase(g, mat, connMask);
        return g;
      }
      // Auto-tiling Roman Battered Ashlar Wall with timber rampart walkway, merlons & parapet sconces
      const n = (connMask & 1) !== 0;
      const e = (connMask & 2) !== 0;
      const s = (connMask & 4) !== 0;
      const w = (connMask & 8) !== 0;
      const wallH = 1.58;
      const coreW = 0.88;
      // Central wall pier + plinth + crenellated merlons
      g.add(box(coreW + 0.14, 0.22, coreW + 0.14, mat.stoneDark, 0, 0.11, 0));
      g.add(box(coreW, wallH, coreW, mat.travertine, 0, 0.22 + wallH / 2, 0));
      g.add(box(coreW + 0.08, 0.1, coreW + 0.08, mat.timberDark, 0, 0.22 + wallH + 0.04, 0));
      for (const [mx, mz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
        g.add(box(0.24, 0.26, 0.24, mat.travertine, mx, 0.22 + wallH + 0.2, mz));
      }
      const addWallArm = (dx: number, dz: number) => {
        const len = S * 0.52;
        const isEW = dx !== 0;
        const wx = dx * S * 0.26;
        const wz = dz * S * 0.26;
        g.add(box(isEW ? len : coreW + 0.1, 0.22, isEW ? coreW + 0.1 : len, mat.stoneDark, wx, 0.11, wz));
        g.add(box(isEW ? len : coreW, wallH, isEW ? coreW : len, mat.travertine, wx, 0.22 + wallH / 2, wz));
        g.add(box(isEW ? len : coreW * 0.72, 0.08, isEW ? coreW * 0.72 : len, mat.timberPlank, wx, 0.22 + wallH + 0.04, wz));
        // Crenellated merlons along both faces of the arm
        for (const side of [-0.32, 0.32]) {
          g.add(
            box(
              isEW ? 0.32 : 0.18,
              0.26,
              isEW ? 0.18 : 0.32,
              mat.travertine,
              isEW ? wx + dx * 0.16 : side,
              0.22 + wallH + 0.2,
              isEW ? side : wz + dz * 0.16,
            ),
          );
        }
      };
      if (n) addWallArm(0, -1);
      if (s) addWallArm(0, 1);
      if (e) addWallArm(1, 0);
      if (w) addWallArm(-1, 0);
      if (!n && !e && !s && !w) {
        addWallArm(1, 0);
        addWallArm(-1, 0);
      }
      return g;
    }

    case 'ballista_tower': {
      // 2×2 Wall-Mounted Fortress Keep with walk-around sentinel terrace (y=1.88), overhanging hoarding & rotating Heavy Torsion Ballista!
      addThickBastionBase(g, mat, connMask);

      // Central stone tower keep (1.56 wide on 4.0 bastion leaves clear 1.22u rampart walkway on all 4 sides)
      g.add(box(1.56, 1.42, 1.56, mat.travertine, 0, 1.88 + 0.71, 0));
      for (const [px, pz] of [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]]) {
        g.add(box(0.24, 1.42, 0.24, mat.stoneDark, px, 1.88 + 0.71, pz));
      }
      // Rampart doorway arches & upper arrow slits on all 4 keep faces
      addDoorway(g, mat, 0, 1.88, 0.78, 0.48, 0.72, 0, mat.stoneDark);
      addDoorway(g, mat, 0, 1.88, -0.78, 0.48, 0.72, Math.PI, mat.stoneDark);
      addDoorway(g, mat, 0.78, 1.88, 0, 0.48, 0.72, Math.PI / 2, mat.stoneDark);
      addDoorway(g, mat, -0.78, 1.88, 0, 0.48, 0.72, -Math.PI / 2, mat.stoneDark);
      addWindowRow(g, mat, 2, 0.56, 2.9, 0.78, 'z+', 0.11, 0.36);
      addWindowRow(g, mat, 2, 0.56, 2.9, -0.78, 'z-', 0.11, 0.36);
      addWindowRow(g, mat, 2, 0.56, 2.9, 0.78, 'x+', 0.11, 0.36);
      addWindowRow(g, mat, 2, 0.56, 2.9, -0.78, 'x-', 0.11, 0.36);

      // Corbel collar, overhanging timber hoarding gallery & fighting deck
      g.add(box(1.92, 0.18, 1.92, mat.stoneDark, 0, 3.24, 0));
      g.add(box(2.56, 0.34, 2.56, mat.timberDark, 0, 3.49, 0));
      g.add(box(2.68, 0.08, 2.68, mat.timberPlank, 0, 3.68, 0));
      // Merlons along mid-edges of gallery (leaving corners open for braziers & banners)
      for (const [mx, mz, isEW] of [
        [-0.48, -1.24, true], [0.48, -1.24, true],
        [-0.48, 1.24, true], [0.48, 1.24, true],
        [-1.24, -0.48, false], [-1.24, 0.48, false],
        [1.24, -0.48, false], [1.24, 0.48, false],
      ] as [number, number, boolean][]) {
        g.add(box(isEW ? 0.38 : 0.2, 0.28, isEW ? 0.2 : 0.38, mat.travertine, mx, 3.86, mz));
      }
      addBrazier(g, mat, -1.04, 3.72, -1.04, 0.72);
      addBrazier(g, mat, 1.04, 3.72, 1.04, 0.72);
      addBanner(g, mat, -1.1, 3.72, 1.06, 1.15, mat.crimson);
      addBanner(g, mat, 1.1, 3.72, -1.06, 1.15, mat.crimson);

      // Dynamic rotating Heavy Torsion Ballista turret
      const turret = new THREE.Group();
      turret.name = 'ballistaTurret';
      turret.position.set(0, 3.72, 0);
      turret.add(cyl(0.56, 0.62, 0.14, 10, mat.bronze, 0, 0.07, 0));
      turret.add(box(0.54, 0.26, 0.48, mat.timberDark, 0, 0.24, 0));
      turret.add(box(0.24, 0.18, 1.62, mat.timber, 0, 0.42, 0.14));
      turret.add(box(1.18, 0.18, 0.24, mat.bronze, 0, 0.42, 0.46));
      turret.add(cyl(0.13, 0.13, 0.42, 8, mat.ironMetal, -0.42, 0.42, 0.46));
      turret.add(cyl(0.13, 0.13, 0.42, 8, mat.ironMetal, 0.42, 0.42, 0.46));
      const armL = box(0.46, 0.1, 0.1, mat.timberDark, -0.62, 0.42, 0.3);
      armL.rotation.y = 0.55;
      const armR = box(0.46, 0.1, 0.1, mat.timberDark, 0.62, 0.42, 0.3);
      armR.rotation.y = -0.55;
      turret.add(armL, armR);
      turret.add(box(1.48, 0.025, 0.025, mat.clothCream, 0, 0.43, 0.16, false));
      const winch = cyl(0.2, 0.2, 0.06, 8, mat.ironMetal, 0.2, 0.44, -0.56);
      winch.rotation.z = Math.PI / 2;
      turret.add(winch);
      // Heavy iron-and-gold siege bolt resting in the launch groove
      const boltShaft = cyl(0.045, 0.06, 1.48, 6, mat.ironMetal, 0, 0.54, 0.34);
      boltShaft.rotation.x = Math.PI / 2;
      const boltHead = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), mat.gold);
      boltHead.rotation.x = Math.PI / 2;
      boltHead.position.set(0, 0.54, 1.15);
      turret.add(boltShaft, boltHead);
      g.add(turret);
      return g;
    }

    case 'gatehouse': {
      // 1×1 Twin-Towered Porta Praetoria: curved Roman stone arch over road, iron portcullis teeth, crenellated gate towers & crimson banners!
      const roadNS = (connMask & 5) !== 0 && (connMask & 10) === 0;
      const gg = new THREE.Group();
      gg.rotation.y = roadNS ? 0 : Math.PI / 2;
      // Road paving passing straight through the gatehouse
      gg.add(box(1.18, 0.1, S * 1.02, mat.roadStone, 0, 0.05, 0, false));
      // True semicircular Roman arch spanning the gate road
      gg.add(romanArchWall(S * 1.0, 1.98, 0.88, 1.12, 1.38, mat.travertine, 0, 0.06, 0, 0));
      // Raised wrought-iron portcullis grille inside arch
      for (let px = -0.4; px <= 0.4; px += 0.2) {
        gg.add(cyl(0.025, 0.025, 0.56, 5, mat.ironMetal, px, 1.12, 0));
      }
      gg.add(box(1.04, 0.08, 0.08, mat.ironMetal, 0, 1.24, 0));
      // Twin flanking fortified travertine ashlar gate towers over battered stone bases
      for (const tx of [-0.88, 0.88]) {
        gg.add(box(0.76, 0.54, 1.12, mat.stoneDark, tx, 0.27, 0));
        gg.add(box(0.68, 1.88, 1.04, mat.travertine, tx, 1.48, 0));
        gg.add(box(0.78, 0.14, 1.14, mat.marble, tx, 2.46, 0));
        for (const [mx, mz] of [[-0.26, -0.4], [0.26, -0.4], [-0.26, 0.4], [0.26, 0.4]]) {
          gg.add(box(0.2, 0.22, 0.2, mat.travertine, tx + mx, 2.64, mz));
        }
        addBanner(gg, mat, tx, 2.52, 0.44, 0.98, mat.crimson);
      }
      // Rampart parapet bridge connecting the towers
      g.add(gg);
      return g;
    }

    case 'watchtower': {
      // 1×1 Roman Ballista Watchtower: battered stone turret, timber hoarding gallery, signal brazier & sculpted Torsion Ballista!
      g.add(box(S * 0.86, 0.22, S * 0.86, mat.stoneDark, 0, 0.11, 0));
      // Battered stone tower shaft with recessed arrow slits
      g.add(cyl(0.78, 0.94, 2.02, 4, mat.travertine, 0, 1.22, 0));
      g.children[g.children.length - 1].rotation.y = Math.PI / 4;
      addWindowRow(g, mat, 1, 0, 1.48, 0.62, 'z+', 0.12, 0.42);
      addWindowRow(g, mat, 1, 0, 1.48, -0.62, 'z-', 0.12, 0.42);
      // Overhanging timber hoarding gallery & crenellations
      g.add(box(1.48, 0.34, 1.48, mat.timberDark, 0, 2.34, 0));
      g.add(box(1.56, 0.1, 1.56, mat.timberPlank, 0, 2.54, 0));
      for (const [mx, mz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
        g.add(box(0.24, 0.26, 0.24, mat.timberDark, mx, 2.68, mz));
      }
      // Rooftop Roman Torsion Ballista (stock, twin torsion cylinders, bow arms & iron bolt)
      g.add(cyl(0.14, 0.18, 0.24, 6, mat.timberDark, 0, 2.7, 0));
      g.add(box(0.16, 0.12, 0.96, mat.timber, 0, 2.86, 0.1));
      g.add(box(0.88, 0.12, 0.16, mat.bronze, 0, 2.88, 0.34));
      g.add(cyl(0.08, 0.08, 0.26, 6, mat.ironMetal, -0.32, 2.88, 0.34));
      g.add(cyl(0.08, 0.08, 0.26, 6, mat.ironMetal, 0.32, 2.88, 0.34));
      g.add(cyl(0.03, 0.03, 1.04, 5, mat.ironMetal, 0, 2.94, 0.24));
      g.children[g.children.length - 1].rotation.x = Math.PI / 2;
      addBrazier(g, mat, -0.52, 2.58, -0.52, 0.62);
      return g;
    }

    case 'barracks': {
      // Native 3×3 Roman Legionary Barracks (Castra): U-shaped quarters around cobbled drill square, armory portico with crimson shields, sparring posts & centurion banner!
      const span = S * 2.86;
      g.add(box(span, 0.2, span, mat.stoneDark, 0, 0.1, 0));
      g.add(box(span - 0.56, 0.08, span - 0.56, mat.sandArena, 0, 0.24, 0.34, false));

      // North Main Centurion & Armory Hall
      g.add(box(span - 0.44, 1.48, 1.88, mat.travertine, 0, 0.94, -2.14));
      g.add(pitchedRoof(span - 0.24, 0.64, 2.08, mat.terracottaDark, 1.68, 0, -2.14, 0, mat.stoneDark));
      addDoorway(g, mat, 0, 0.2, -1.2, 0.72, 1.04, 0, mat.stoneDark);
      addWindowRow(g, mat, 5, 4.4, 1.08, -1.2, 'z+', 0.26, 0.34);
      addColumns(g, [[-2.0, -0.86], [-1.0, -0.86], [1.0, -0.86], [2.0, -0.86]], 1.24, 0.09, 0.2, mat.travertine, mat.crimson);

      // Flanking East & West Soldier Contubernia Sleeping Wings
      for (const sx of [-2.36, 2.36]) {
        g.add(box(1.42, 1.18, 3.84, mat.stuccoWarm, sx, 0.79, 0.74));
        g.add(pitchedRoof(1.58, 0.48, 4.02, mat.terracottaDark, 1.38, sx, 0.74, 0, mat.stoneDark));
        addWindowRow(g, mat, 4, 2.5, 0.88, sx - Math.sign(sx) * 0.71, sx > 0 ? 'x-' : 'x+', 0.24, 0.3, 0.74);
      }

      // Drill Yard Training Props: shield racks, wooden sparring posts & Legion Standard!
      for (let i = 0; i < 4; i++) {
        g.add(box(0.28, 0.44, 0.08, mat.crimson, -1.36 + i * 0.34, 0.52, -0.78));
        g.add(box(0.08, 0.08, 0.1, mat.gold, -1.36 + i * 0.34, 0.52, -0.76));
      }
      for (const [px, pz] of [[-0.78, 1.08], [0.78, 1.08], [0, 1.88]]) {
        g.add(cyl(0.08, 0.09, 0.96, 6, mat.timberDark, px, 0.74, pz));
        g.add(box(0.46, 0.08, 0.08, mat.timber, px, 1.02, pz));
      }
      addBanner(g, mat, 0, 0.26, 0.42, 2.28, mat.crimson);
      addBrazier(g, mat, -1.42, 0.2, 2.74, 0.92);
      addBrazier(g, mat, 1.42, 0.2, 2.74, 0.92);
      return g;
    }

    case 'fort': {
      // Native 4×4 Roman Castellum Legionary Fortress: 4 crenellated bastion towers, arched twin-towered gatehouse, flanking troop barracks, columned Principia HQ & soaring Golden Legion Aquila!
      const span = S * 3.88;
      const half = span * 0.46;
      g.add(box(span, 0.24, span, mat.stoneDark, 0, 0.12, 0));
      g.add(box(span - 0.84, 0.08, span - 0.84, mat.sandArena, 0, 0.26, 0, false));

      // Crenellated Perimeter Curtain Walls + Rampart Merlons
      g.add(box(span - 0.4, 1.48, 0.46, mat.travertine, 0, 0.98, -half));
      g.add(box(span * 0.32, 1.48, 0.46, mat.travertine, -span * 0.32, 0.98, half));
      g.add(box(span * 0.32, 1.48, 0.46, mat.travertine, span * 0.32, 0.98, half));
      g.add(box(0.46, 1.48, span - 0.4, mat.travertine, -half, 0.98, 0));
      g.add(box(0.46, 1.48, span - 0.4, mat.travertine, half, 0.98, 0));
      for (let m = -3.0; m <= 3.0; m += 1.0) {
        g.add(box(0.36, 0.24, 0.2, mat.travertine, m, 1.84, -half - 0.12));
        g.add(box(0.2, 0.24, 0.36, mat.travertine, -half - 0.12, 1.84, m));
        g.add(box(0.2, 0.24, 0.36, mat.travertine, half + 0.12, 1.84, m));
      }

      // Arched Front Porta Praetoria Gatehouse & Flanking Warm Travertine Gate Towers
      g.add(romanArchWall(2.6, 1.98, 0.62, 1.42, 1.38, mat.travertine, 0, 0.24, half, 0));
      g.add(box(2.74, 0.14, 0.72, mat.marble, 0, 2.24, half));
      for (const gx of [-1.42, 1.42]) {
        g.add(box(1.04, 0.56, 1.08, mat.stoneDark, gx, 0.52, half));
        g.add(box(0.92, 1.98, 0.96, mat.travertine, gx, 1.78, half));
        addCorniceBand(g, mat, 0.94, 0.98, 2.78, gx, half, mat.marble);
        for (const [mx, mz] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) {
          g.add(box(0.22, 0.22, 0.22, mat.travertine, gx + mx, 2.94, half + mz));
        }
        addBanner(g, mat, gx, 2.86, half + 0.36, 1.24, mat.crimson);
      }

      // Four Corner Travertine Ashlar Bastion Watchtowers with battered stone plinths, timber hoarding galleries & overhanging terracotta hipped burgus roofs!
      for (const [bx, bz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
        g.add(box(1.52, 0.62, 1.52, mat.stoneDark, bx, 0.55, bz));
        g.add(box(1.36, 1.94, 1.36, mat.travertine, bx, 1.82, bz));
        addCorniceBand(g, mat, 1.38, 1.38, 2.74, bx, bz, mat.travertine);
        // Arrow slits on outer faces
        g.add(box(0.14, 0.44, 0.08, mat.windowDark, bx, 1.92, bz + Math.sign(bz) * 0.69, false));
        g.add(box(0.08, 0.44, 0.14, mat.windowDark, bx + Math.sign(bx) * 0.69, 1.92, bz, false));
        // Overhanging timber machicolation hoarding gallery
        g.add(box(1.56, 0.32, 1.56, mat.timberPlank, bx, 2.94, bz));
        g.add(box(1.62, 0.08, 1.62, mat.timberDark, bx, 2.79, bz));
        g.add(hipRoof(1.86, 0.82, 1.86, mat.terracotta, 3.08, bx, bz));
        addBrazier(g, mat, bx - Math.sign(bx) * 0.52, 1.74, bz - Math.sign(bz) * 0.52, 0.72);
      }

      // Flanking Red-Roofed Legionary Troop Barracks along East & West inner walls
      for (const sx of [-2.82, 2.82]) {
        g.add(box(1.42, 0.98, 4.72, mat.stuccoWarm, sx, 0.75, -0.26));
        g.add(pitchedRoof(1.58, 0.48, 4.92, mat.terracotta, 1.24, sx, -0.26, 0, mat.terracottaDark));
        addWindowRow(g, mat, 5, 3.4, 0.84, sx - Math.sign(sx) * 0.71, sx > 0 ? 'x-' : 'x+', 0.22, 0.28, -0.26);
      }

      // Central Colonnaded Principia Command HQ with sculpted classical pediment + Soaring Golden Legion Aquila Standard
      g.add(box(2.74, 1.46, 2.28, mat.marble, 0, 0.99, -1.86));
      g.add(pitchedRoof(2.96, 0.74, 2.48, mat.crimson, 1.72, 0, -1.86, 0, mat.gold));
      addPedimentFront(g, mat, 2.82, 0.72, 0, 1.7, -0.62, 0, mat.gold);
      addColumns(g, [[-1.08, -0.56], [-0.36, -0.56], [0.36, -0.56], [1.08, -0.56]], 1.36, 0.09, 0.26, mat.marble, mat.gold);
      addDoorway(g, mat, 0, 0.26, -0.72, 0.64, 0.96, 0, mat.gold);
      // Tall Golden Legion Aquila Flagstaff on the parade ground
      g.add(cyl(0.07, 0.08, 3.2, 8, mat.gold, 0, 1.86, 1.24));
      g.add(box(1.06, 0.64, 0.08, mat.crimson, 0.56, 3.04, 1.24));
      g.add(box(0.54, 0.22, 0.14, mat.gold, 0, 3.56, 1.24));
      return g;
    }

    default: {
      // Defensive fallback (should never be hit since all 61 types are explicitly authored)
      g.add(box(S * 0.88, 0.16, S * 0.88, mat.travertine, 0, 0.08, 0));
      g.add(box(1.4, 1.0, 1.4, mat.stuccoWarm, 0, 0.66, 0));
      g.add(pitchedRoof(1.56, 0.44, 1.56, mat.terracotta, 1.16, 0, 0));
      return g;
    }
  }
}
