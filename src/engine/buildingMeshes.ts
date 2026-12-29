import * as THREE from 'three';
import type { BuildingType, ResourceId } from '../game/types';
import type { MaterialPalette } from './materials';
import { box, cyl, S } from './archHelpers';
import { buildIndustryBuildingMesh } from './buildingsIndustry';
import { buildCivicBuildingMesh } from './buildingsCivic';
import type { BridgeRampInfo, PairedRampApronInfo } from './bridgeElevation';
import type { RoadEdgeWallsInfo } from './roadEdgeWalls';

export interface BuildingMeshExtra {
  watered?: boolean;
  hasAqueduct?: boolean;
  aqueductConnMask?: number;
  inventory?: Partial<Record<ResourceId, number>>;
  bridgeRamp?: BridgeRampInfo | null;
  pairedRampApron?: PairedRampApronInfo | null;
  edgeWalls?: RoadEdgeWallsInfo | null;
  onPlaza?: boolean;
  sizeX?: number;
  sizeZ?: number;
}

/**
 * Exact native authored footprint (in tiles) for every multi-tile building.
 * Every building in the catalog is authored natively at its exact footprint
 * so no structure is stretched or distorted by post-hoc box scaling.
 */
export const AUTHORED_BASE_SIZE: Partial<Record<BuildingType, number>> = {
  // 2×2 Native Buildings
  fishing_wharf: 2,
  clay_pit: 2,
  iron_mine: 2,
  marble_quarry: 2,
  timber_yard: 2,
  bakery: 2,
  pottery_workshop: 2,
  furniture_workshop: 2,
  oil_press: 2,
  winery: 2,
  weaponsmith: 2,
  market: 2,
  harbor: 2,
  temple: 2,
  oracle: 2,
  bathhouse: 2,
  school: 2,
  gladiator_school: 2,
  lion_house: 2,
  chariot_maker: 2,
  triumphal_arch: 2,
  forum: 2,
  ballista_tower: 2,

  // 3×3 Native Buildings
  wheat_farm: 3,
  fruit_orchard: 3,
  pig_farm: 3,
  olive_grove: 3,
  vineyard: 3,
  granary: 3,
  warehouse: 3,
  reservoir: 3,
  hospital: 3,
  academy: 3,
  theater: 3,
  amphitheater: 3,
  governor_villa: 3,
  barracks: 3,

  // 4×4 Native Buildings
  fort: 4,

  // 5×5 Native Buildings
  senate: 5,
  colosseum: 5,
  hippodrome: 5,
};

/** Ground-level / over-water building types that should not get a land-building shadow apron */
const NO_SHADOW_APRON_TYPES = new Set<BuildingType>([
  'road',
  'plaza',
  'low_bridge',
  'bridge',
  'covered_bridge',
  'aqueduct',
  'fishing_wharf',
  'harbor',
  'garden',
  'ruins',
  'roadblock',
  'wall',
  'ballista_tower',
  'wheat_farm',
  'olive_grove',
  'vineyard',
  'fruit_orchard',
  'pig_farm',
  'clay_pit',
  'timber_yard',
  'reservoir',
]);

/**
 * Adds a feathered ambient-occlusion + directional drop-shadow apron directly beneath
 * every solid land building, offsetting opposite our golden Mediterranean sun (+56, +36, -34)
 * so every structure feels warmly grounded on both GPU and software WebGL.
 */
function attachBuildingShadowApron(
  group: THREE.Group,
  type: BuildingType,
  mat: MaterialPalette,
  footprint: number,
  houseTier: number,
): void {
  if (NO_SHADOW_APRON_TYPES.has(type)) return;
  if (type === 'house' && houseTier === 0) return;

  const span = footprint * S * 1.2;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mat.buildingShadow);
  apron.rotation.x = -Math.PI / 2;
  // Offset clearly toward (-X, +Z), away from our (+62, +30, -38) raking golden sun
  const shift = 0.36 + (footprint - 1) * 0.2;
  apron.position.set(-shift, 0.026, shift * 0.66);
  apron.renderOrder = 1;
  apron.castShadow = false;
  apron.receiveShadow = false;
  group.add(apron);
}

function buildRawBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  houseTier: number,
  dedicatedGod: string | undefined,
  connMask: number,
  stockLevel: number,
  size: number,
  governorRank: number,
  extra?: BuildingMeshExtra,
): THREE.Group {
  const industryMesh = buildIndustryBuildingMesh(type, mat, {
    stockLevel,
    inventory: extra?.inventory,
  });
  if (industryMesh) return industryMesh;

  return buildCivicBuildingMesh(
    type,
    mat,
    houseTier,
    dedicatedGod,
    connMask,
    size,
    governorRank,
    extra,
  );
}

export function createBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  houseTier = 1,
  dedicatedGod?: string,
  connMask = 0,
  stockLevel = 0,
  size = 1,
  governorRank = 0,
  extra?: BuildingMeshExtra,
): THREE.Group {
  const inner = buildRawBuildingMesh(
    type,
    mat,
    houseTier,
    dedicatedGod,
    connMask,
    stockLevel,
    size,
    governorRank,
    extra,
  );
  // House, garden, plaza, wall, and bridges handle 1x1 and merged footprints natively without extra scaling
  if (
    type === 'house' ||
    type === 'garden' ||
    type === 'plaza' ||
    type === 'wall' ||
    type === 'low_bridge' ||
    type === 'bridge' ||
    type === 'covered_bridge'
  ) {
    attachBuildingShadowApron(inner, type, mat, size, houseTier);
    return inner;
  }

  const authored = AUTHORED_BASE_SIZE[type] ?? 1;
  if (size <= authored) {
    attachBuildingShadowApron(inner, type, mat, authored, houseTier);
    return inner;
  }

  const wrapper = new THREE.Group();
  wrapper.userData = { ...inner.userData };
  const ratioXZ = size / authored;
  const ratioY = 1 + (ratioXZ - 1) * 0.35;
  inner.scale.set(ratioXZ, ratioY, ratioXZ);
  wrapper.add(inner);
  attachBuildingShadowApron(wrapper, type, mat, size, houseTier);
  return wrapper;
}

export function createFireIndicator(mat: MaterialPalette, size = 1): THREE.Group {
  const f = new THREE.Group();
  f.name = 'fire_fx';
  const sc = 1 + (size - 1) * 0.35;
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.32 * sc, 0.9 * sc, 6), mat.fireGlow);
  c1.position.y = 1.45 + (size - 1) * 0.4;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.22 * sc, 0.68 * sc, 6), mat.gold);
  c2.position.set(0.2 * sc, 1.32 + (size - 1) * 0.4, 0.15 * sc);
  f.add(c1, c2);
  return f;
}

export function createAlertBeacon(
  kind: 'crime' | 'workers' | 'plague' | 'blocked',
  mat: MaterialPalette,
  size = 1,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'alert_beacon';
  const baseY = 2.95 + (size - 1) * 0.72;
  if (kind === 'blocked') {
    const scale = 1 + (size - 1) * 0.18;
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * scale, 0.32 * scale, 0.08, 6),
      mat.crimson,
    );
    shield.rotation.x = Math.PI / 2;
    shield.position.y = baseY + 0.14;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.32 * scale, 0.045 * scale, 6, 6),
      mat.gold,
    );
    rim.position.y = baseY + 0.14;
    const stem = new THREE.Mesh(
      new THREE.BoxGeometry(0.09 * scale, 0.24 * scale, 0.12),
      mat.clothCream,
    );
    stem.position.y = baseY + 0.2;
    const dot = new THREE.Mesh(
      new THREE.BoxGeometry(0.09 * scale, 0.08 * scale, 0.12),
      mat.clothCream,
    );
    dot.position.y = baseY + 0.0;
    g.add(shield, rim, stem, dot);
    return g;
  }
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22 + (size - 1) * 0.06, 0),
    kind === 'crime' ? mat.crimson : kind === 'plague' ? mat.vinePurple : mat.gold,
  );
  diamond.position.y = baseY;
  g.add(diamond);
  return g;
}

/** Tapered curved Roman vessel hull facing +Z */
function buildTaperedHull(len: number, beam: number, height: number, mat: THREE.Material): THREE.Mesh {
  const hl = len * 0.5;
  const hb = beam * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(0, hl);
  shape.quadraticCurveTo(hb * 1.15, hl * 0.35, hb, -hl * 0.35);
  shape.quadraticCurveTo(hb * 0.85, -hl * 0.9, 0, -hl);
  shape.quadraticCurveTo(-hb * 0.85, -hl * 0.9, -hb, -hl * 0.35);
  shape.quadraticCurveTo(-hb * 1.15, hl * 0.35, 0, hl);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 8 });
  geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = height;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Curved billowing Roman square sail facing +Z */
function buildBillowingSail(w: number, h: number, mat: THREE.Material, y: number, z: number): THREE.Mesh {
  const r = w * 1.35;
  const thetaLen = w / r;
  const geo = new THREE.CylinderGeometry(r, r, h, 10, 1, true, -thetaLen * 0.5, thetaLen);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, y, z - r + 0.14);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function createShipMesh(
  kind: 'galley' | 'fishing_boat' | 'pirate_galley',
  mat: MaterialPalette,
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'galley') {
    // Roman Merchant Corbita / Galley facing +Z
    g.add(buildTaperedHull(2.15, 0.86, 0.36, mat.timber));
    g.add(buildTaperedHull(1.78, 0.64, 0.06, mat.timberPlank));
    g.children[g.children.length - 1].position.y = 0.38;
    // Curved stern awning cabin & carved swan-neck aphlaston
    g.add(box(0.5, 0.28, 0.52, mat.crimson, 0, 0.44, -0.62));
    g.add(cyl(0.05, 0.07, 0.52, 6, mat.gold, 0, 0.54, -0.96));
    // Bronze prow ram
    g.add(box(0.18, 0.16, 0.44, mat.bronze, 0, 0.2, 1.14));
    // Mast, yardarm & curved billowing Roman square sail with Tyrian stripe
    g.add(cyl(0.05, 0.065, 1.72, 8, mat.timberDark, 0, 0.98, 0.08));
    g.add(box(1.48, 0.06, 0.06, mat.timberDark, 0, 1.62, 0.14));
    g.add(buildBillowingSail(1.38, 0.94, mat.clothCream, 1.14, 0.14));
    g.add(buildBillowingSail(1.4, 0.19, mat.crimson, 1.14, 0.16));
    // Oar banks
    for (const oz of [0.36, 0.08, -0.2]) {
      g.add(box(1.36, 0.045, 0.055, mat.timberDark, 0, 0.22, oz));
    }
  } else if (kind === 'pirate_galley') {
    // Hostile Cilician Pirate War Galley
    g.add(buildTaperedHull(2.26, 0.9, 0.38, mat.stoneDark));
    g.add(box(0.24, 0.18, 0.56, mat.ironMetal, 0, 0.2, 1.24));
    g.add(cyl(0.05, 0.065, 1.78, 8, mat.timberDark, 0, 1.02, 0.08));
    g.add(box(1.52, 0.06, 0.06, mat.timberDark, 0, 1.66, 0.14));
    g.add(buildBillowingSail(1.42, 0.96, mat.coalDark, 1.18, 0.14));
    g.add(buildBillowingSail(1.18, 0.22, mat.crimson, 1.18, 0.16));
    for (const oz of [0.42, 0.1, -0.22]) {
      g.add(box(1.44, 0.05, 0.06, mat.timberDark, 0, 0.22, oz));
    }
  } else {
    // Nimble Mediterranean fishing skiff facing +Z
    g.add(buildTaperedHull(1.26, 0.54, 0.22, mat.timberDark));
    g.add(cyl(0.03, 0.04, 1.08, 7, mat.timber, 0, 0.6, 0.05));
    const sail = buildBillowingSail(0.76, 0.62, mat.clothCream, 0.72, 0.08);
    sail.rotation.z = 0.14;
    g.add(sail);
    g.add(cyl(0.14, 0.11, 0.2, 8, mat.wheatGold, 0, 0.28, -0.24));
  }
  return g;
}
