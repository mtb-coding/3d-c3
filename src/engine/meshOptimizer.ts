import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ANIMATED_NODE_NAMES = new Set<string>([
  'waterJet',
  'smokePuff',
  'alert_beacon',
  'fire_fx',
  'spinRotor',
  'cropGrowth',
  'cropBlossoms',
  'cropFruits',
  'cropBasketFill',
  'farmLivestock',
  'venueShow',
  'roadblockArm',
  'ballistaTurret',
]);

export interface StaticGeometryBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  geometry: THREE.BufferGeometry;
}

export interface ExtractedBuildingRenderData {
  staticBuckets: StaticGeometryBucket[];
  dynamicGroup: THREE.Group | null;
}

interface RawBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  geos: THREE.BufferGeometry[];
}

function normalizeGeometryForMerge(
  geo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry | null {
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  g.clearGroups();

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }

  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function bucketKey(
  material: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean,
  renderOrder: number,
  matIds: Map<THREE.Material, number>,
): string {
  let id = matIds.get(material);
  if (id === undefined) {
    id = matIds.size;
    matIds.set(material, id);
  }
  return `${id}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}|${renderOrder}`;
}

/**
 * Separates a building's static meshes (merged per material/shadow/renderOrder bucket in local space)
 * from its animated named subtrees so static city blocks can be chunk-batched without losing animation.
 */
export function extractBuildingRenderData(rootGroup: THREE.Group): ExtractedBuildingRenderData {
  rootGroup.updateMatrixWorld(true);

  const animatedRoots: THREE.Object3D[] = [];
  const staticMeshes: THREE.Mesh[] = [];

  const visit = (node: THREE.Object3D): void => {
    if (node !== rootGroup && ANIMATED_NODE_NAMES.has(node.name)) {
      animatedRoots.push(node);
      return;
    }
    if (node instanceof THREE.Mesh) {
      staticMeshes.push(node);
    }
    for (let i = 0; i < node.children.length; i++) {
      visit(node.children[i]);
    }
  };
  visit(rootGroup);

  let dynamicGroup: THREE.Group | null = null;
  if (animatedRoots.length > 0) {
    dynamicGroup = new THREE.Group();
    dynamicGroup.updateMatrixWorld(true);
    for (const animNode of animatedRoots) {
      dynamicGroup.attach(animNode);
    }
  }

  const matIds = new Map<THREE.Material, number>();
  const rawBuckets = new Map<string, RawBucket>();
  const staticGeosToDispose = new Set<THREE.BufferGeometry>();

  for (const mesh of staticMeshes) {
    if (Array.isArray(mesh.material)) continue;
    const mat = mesh.material;
    if (!(mat instanceof THREE.Material)) continue;

    const normalized = normalizeGeometryForMerge(mesh.geometry, mesh.matrixWorld);
    staticGeosToDispose.add(mesh.geometry);
    if (!normalized) continue;

    const key = bucketKey(mat, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, matIds);
    let bucket = rawBuckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        geos: [],
      };
      rawBuckets.set(key, bucket);
    }
    bucket.geos.push(normalized);
  }

  const staticBuckets: StaticGeometryBucket[] = [];
  for (const bucket of rawBuckets.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) {
      throw new Error(`mergeGeometries failed for bucket (${bucket.geos.length} meshes, renderOrder=${bucket.renderOrder})`);
    }
    merged.computeBoundingSphere();
    staticBuckets.push({
      material: bucket.material,
      castShadow: bucket.castShadow,
      receiveShadow: bucket.receiveShadow,
      renderOrder: bucket.renderOrder,
      geometry: merged,
    });
  }

  for (const oldGeo of staticGeosToDispose) {
    oldGeo.dispose();
  }

  return { staticBuckets, dynamicGroup };
}

/**
 * Merges cached building static buckets into one THREE.Mesh per (material, shadow, renderOrder)
 * bucket in world space for an entire spatial chunk.
 */
export function buildMergedChunkGroup(
  items: ReadonlyArray<{ buckets: ReadonlyArray<StaticGeometryBucket>; matrix: THREE.Matrix4 }>,
): THREE.Group {
  const chunkGroup = new THREE.Group();
  if (items.length === 0) return chunkGroup;

  const matIds = new Map<THREE.Material, number>();
  const rawBuckets = new Map<string, RawBucket>();

  for (const item of items) {
    for (const b of item.buckets) {
      const transformed = normalizeGeometryForMerge(b.geometry, item.matrix);
      if (!transformed) continue;
      const key = bucketKey(b.material, b.castShadow, b.receiveShadow, b.renderOrder, matIds);
      let raw = rawBuckets.get(key);
      if (!raw) {
        raw = {
          material: b.material,
          castShadow: b.castShadow,
          receiveShadow: b.receiveShadow,
          renderOrder: b.renderOrder,
          geos: [],
        };
        rawBuckets.set(key, raw);
      }
      raw.geos.push(transformed);
    }
  }

  for (const raw of rawBuckets.values()) {
    if (raw.geos.length === 0) continue;
    const merged = raw.geos.length === 1 ? raw.geos[0] : mergeGeometries(raw.geos, false);
    if (raw.geos.length > 1) {
      for (const g of raw.geos) g.dispose();
    }
    if (!merged) {
      throw new Error(`Chunk mergeGeometries failed for bucket (${raw.geos.length} geometries)`);
    }
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, raw.material);
    mesh.castShadow = raw.castShadow;
    mesh.receiveShadow = raw.receiveShadow;
    mesh.renderOrder = raw.renderOrder;
    chunkGroup.add(mesh);
  }

  return chunkGroup;
}

/** Disposes cached building static bucket geometries without touching shared palette materials. */
export function disposeStaticBuckets(buckets: ReadonlyArray<StaticGeometryBucket>): void {
  for (const b of buckets) {
    b.geometry.dispose();
  }
}
