import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { BuildingEntity, GameState, TileData } from '../game/types';
import { createBuildingMesh } from './buildingMeshes';
import type { MaterialPalette } from './materials';
import { extractBuildingRenderData } from './meshOptimizer';
import {
  addRoadEdgeWalls,
  clampEmbankmentDepth,
  clampRetainingHeight,
  computeRoadEdgeWalls,
  getRoadEdgeWallsSignature,
  isPavedEdgeWallHost,
  type RoadEdgeWallsInfo,
} from './roadEdgeWalls';

function makeMockPalette(): MaterialPalette {
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  return new Proxy({} as MaterialPalette, {
    get(_target, prop: string) {
      if (!matCache.has(prop)) {
        matCache.set(prop, new THREE.MeshStandardMaterial({ color: 0xd0c4b0 }));
      }
      return matCache.get(prop)!;
    },
  });
}

function makeMiniState(gridSize = 10): GameState {
  const tiles: TileData[] = [];
  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      tiles.push({
        x,
        z,
        terrain: 'grass',
        elevation: 0.02,
        buildingId: null,
      } as TileData);
    }
  }
  return { gridSize, tiles, buildings: [] } as unknown as GameState;
}

function addMiniBuilding(
  state: GameState,
  byId: Map<string, BuildingEntity>,
  id: string,
  type: BuildingEntity['type'],
  x: number,
  z: number,
  size = 1,
): BuildingEntity {
  const b = { id, type, x, z, size, rotation: 0 } as BuildingEntity;
  state.buildings.push(b);
  byId.set(id, b);
  for (let dz = 0; dz < size; dz++) {
    for (let dx = 0; dx < size; dx++) {
      const t = state.tiles[(z + dz) * state.gridSize + (x + dx)];
      if (t) t.buildingId = id;
    }
  }
  return b;
}

test('Retaining height and embankment depth clamping stays within architectural bounds', () => {
  assert.equal(clampRetainingHeight(0.2), 0.76);
  assert.equal(clampRetainingHeight(1.25), 1.25);
  assert.equal(clampRetainingHeight(5.0), 1.85);
  assert.equal(clampEmbankmentDepth(0.1, 0.86), 0.78);
  assert.equal(clampEmbankmentDepth(1.2, 0.86), 1.2);
  assert.equal(clampEmbankmentDepth(9.0, 0.86), 1.85);
});

test('isPavedEdgeWallHost restricts walls to roads, plazas, and roadblocks only', () => {
  assert.equal(isPavedEdgeWallHost('road'), true);
  assert.equal(isPavedEdgeWallHost('plaza'), true);
  assert.equal(isPavedEdgeWallHost('roadblock'), true);
  assert.equal(isPavedEdgeWallHost('house'), false);
  assert.equal(isPavedEdgeWallHost('garden'), false);
  assert.equal(isPavedEdgeWallHost('bridge'), false);
  assert.equal(isPavedEdgeWallHost('wall'), false);
});

test('computeRoadEdgeWalls classifies cliff/rock retaining walls, water quays, drop-offs, and skips bridges/harbors/ramps', () => {
  const state = makeMiniState(10);
  const byId = new Map<string, BuildingEntity>();
  const setTile = (x: number, z: number, terrain: TileData['terrain'], elevation: number) => {
    const t = state.tiles[z * state.gridSize + x];
    t.terrain = terrain;
    t.elevation = elevation;
  };

  // Cliff N + unelevated Rock E around road at (4,4): cliff gets retaining wall, unelevated rock does NOT
  setTile(4, 3, 'cliff', 1.02);
  setTile(5, 4, 'rock', 0.36);
  const cliffRoad = addMiniBuilding(state, byId, 'r1', 'road', 4, 4);
  const cliffInfo = computeRoadEdgeWalls(state, cliffRoad, byId, false);
  assert.ok(cliffInfo);
  assert.equal(cliffInfo.n.kind, 'retaining');
  assert.equal(cliffInfo.e.kind, 'none', 'Unelevated rock outcrops must not generate retaining walls');
  assert.equal(cliffInfo.s.kind, 'none');
  assert.equal(cliffInfo.w.kind, 'none');
  assert.ok((cliffInfo.n.height ?? 0) >= 0.95);

  // Bridge approach ramp roads skip edge walls entirely (they have their own cheek walls)
  assert.equal(computeRoadEdgeWalls(state, cliffRoad, byId, true), null);

  // Riverfront road at (2,7) with water to S, bridge to E on water, harbor to W on water
  setTile(2, 8, 'water', -0.35);
  setTile(3, 7, 'water', -0.35);
  setTile(1, 7, 'water', -0.35);
  setTile(2, 6, 'ramp', 0.42);
  addMiniBuilding(state, byId, 'br1', 'bridge', 3, 7);
  addMiniBuilding(state, byId, 'hb1', 'harbor', 0, 6, 2); // occupies (0..1, 6..7)
  const riverRoad = addMiniBuilding(state, byId, 'r2', 'road', 2, 7);
  const riverInfo = computeRoadEdgeWalls(state, riverRoad, byId, false);
  assert.ok(riverInfo);
  assert.equal(riverInfo.s.kind, 'quay');
  assert.equal(riverInfo.e.kind, 'none', 'Bridge edge must stay open');
  assert.equal(riverInfo.w.kind, 'none', 'Harbor edge must stay open');
  assert.equal(riverInfo.n.kind, 'none', 'Natural ramp edge must stay open');

  // Hilltop drop-off road at (7,7) elevated to 0.96 overlooking lowland grass (0.02) and lower plateau cliff rim (0.72)
  setTile(7, 7, 'grass', 0.96);
  setTile(7, 6, 'grass', 0.96);
  setTile(6, 7, 'grass', 0.96);
  setTile(8, 7, 'cliff', 0.72); // plateau cliff rim sits below plateau top
  const dropRoad = addMiniBuilding(state, byId, 'r3', 'road', 7, 7);
  const dropInfo = computeRoadEdgeWalls(state, dropRoad, byId, false);
  assert.ok(dropInfo);
  assert.equal(dropInfo.e.kind, 'dropoff', 'Lower plateau cliff rim must produce a drop-off wall, not an uphill retaining wall');
  assert.equal(dropInfo.s.kind, 'dropoff');
  assert.equal(dropInfo.n.kind, 'none');
  assert.equal(dropInfo.w.kind, 'none');

  // Diagonal cliff corner stitching on outer bend at (3,4) (NE neighbor (4,3) is cliff)
  const bendRoad = addMiniBuilding(state, byId, 'r4', 'road', 3, 4);
  const bendInfo = computeRoadEdgeWalls(state, bendRoad, byId, false);
  assert.ok(bendInfo);
  assert.equal(bendInfo.n.kind, 'none');
  assert.equal(bendInfo.e.kind, 'none');
  assert.equal(bendInfo.diagNE, 'retaining');
});

test('computeRoadEdgeWalls supports partial 2x2 Grand Plaza perimeter edges without blocking bridge openings', () => {
  const state = makeMiniState(10);
  const byId = new Map<string, BuildingEntity>();
  const setTile = (x: number, z: number, terrain: TileData['terrain'], elevation: number) => {
    const t = state.tiles[z * state.gridSize + x];
    t.terrain = terrain;
    t.elevation = elevation;
  };

  // 2x2 plaza at (4..5, 4..5): North has cliff at (4,3) and grass at (5,3); South has water at (4,6) and bridge at (5,6)
  setTile(4, 3, 'cliff', 1.1);
  setTile(4, 6, 'water', -0.35);
  setTile(5, 6, 'water', -0.35);
  addMiniBuilding(state, byId, 'br_south', 'bridge', 5, 6);
  const plaza = addMiniBuilding(state, byId, 'p2', 'plaza', 4, 4, 2);

  const info = computeRoadEdgeWalls(state, plaza, byId, false);
  assert.ok(info);
  assert.equal(info.spanX, 2);
  assert.equal(info.spanZ, 2);
  assert.equal(info.isFullTile, true);
  assert.equal(info.nSub?.[0].kind, 'retaining');
  assert.equal(info.nSub?.[1].kind, 'none');
  assert.equal(info.sSub?.[0].kind, 'quay');
  assert.equal(info.sSub?.[1].kind, 'none', 'South-East sub-edge must open cleanly to the bridge');

  const sigBefore = getRoadEdgeWallsSignature(info);
  assert.ok(sigBefore.length > 0);

  // Verify mesh builds and extracts cleanly with partial 2x2 sub-edges
  const mat = makeMockPalette();
  const mesh = createBuildingMesh('plaza', mat, 1, undefined, 0, 0, 2, 0, { edgeWalls: info });
  const extracted = extractBuildingRenderData(mesh);
  assert.ok(extracted.staticBuckets.length > 0);
});

test('addRoadEdgeWalls builds grounded, chunk-mergeable retaining walls, L-corners, river quays, drop-offs, and 2x2 plaza edges', () => {
  const mat = makeMockPalette();

  const cases: {
    label: string;
    baseType: 'road' | 'plaza' | 'roadblock';
    size: number;
    connMask: number;
    walls: RoadEdgeWallsInfo;
    expectMaxYAtLeast: number;
    expectMinYAtMost: number;
  }[] = [
    {
      label: 'Cliffside L-Corner Road (N + E Retaining + Corner Pilaster)',
      baseType: 'road',
      size: 1,
      connMask: 4 | 8,
      walls: {
        n: { kind: 'retaining', height: 1.28 },
        e: { kind: 'retaining', height: 1.28 },
        s: { kind: 'none' },
        w: { kind: 'none' },
      },
      expectMaxYAtLeast: 1.28,
      expectMinYAtMost: -0.2,
    },
    {
      label: 'Cliffside Roadblock (E Retaining)',
      baseType: 'roadblock',
      size: 1,
      connMask: 1 | 4,
      walls: {
        n: { kind: 'none' },
        e: { kind: 'retaining', height: 1.15 },
        s: { kind: 'none' },
        w: { kind: 'none' },
      },
      expectMaxYAtLeast: 1.15,
      expectMinYAtMost: -0.2,
    },
    {
      label: 'Riverfront Road Quay (N Water Quay)',
      baseType: 'road',
      size: 1,
      connMask: 2 | 8,
      walls: {
        n: { kind: 'quay', depth: 0.88 },
        e: { kind: 'none' },
        s: { kind: 'none' },
        w: { kind: 'none' },
      },
      expectMaxYAtLeast: 0.34,
      expectMinYAtMost: -0.78,
    },
    {
      label: 'Cliff-Top Drop-Off Road Corner (E + S Drop-off)',
      baseType: 'road',
      size: 1,
      connMask: 1 | 8,
      walls: {
        n: { kind: 'none' },
        e: { kind: 'dropoff', depth: 1.25 },
        s: { kind: 'dropoff', depth: 1.25 },
        w: { kind: 'none' },
      },
      expectMaxYAtLeast: 0.38,
      expectMinYAtMost: -1.15,
    },
    {
      label: '2x2 Grand Plaza with North Retaining Wall + South River Quay',
      baseType: 'plaza',
      size: 2,
      connMask: 0,
      walls: {
        n: { kind: 'retaining', height: 1.38 },
        e: { kind: 'none' },
        s: { kind: 'quay', depth: 0.88 },
        w: { kind: 'none' },
        isFullTile: true,
        spanX: 2,
        spanZ: 2,
      },
      expectMaxYAtLeast: 1.38,
      expectMinYAtMost: -0.78,
    },
    {
      label: 'Diagonal-Only Cliff Corner Accent on Straight Road',
      baseType: 'road',
      size: 1,
      connMask: 1 | 4,
      walls: {
        n: { kind: 'none' },
        e: { kind: 'none' },
        s: { kind: 'none' },
        w: { kind: 'none' },
        diagNE: 'retaining',
      },
      expectMaxYAtLeast: 0.88,
      expectMinYAtMost: -0.2,
    },
  ];

  for (const c of cases) {
    const group = createBuildingMesh(c.baseType, mat, 1, undefined, c.connMask, 0, c.size, 0);
    addRoadEdgeWalls(group, mat, c.walls);
    group.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(group);
    assert.ok(
      box.max.y >= c.expectMaxYAtLeast,
      `${c.label}: max Y ${box.max.y.toFixed(2)} should be >= ${c.expectMaxYAtLeast}`,
    );
    assert.ok(
      box.min.y <= c.expectMinYAtMost,
      `${c.label}: min Y ${box.min.y.toFixed(2)} should ground down to <= ${c.expectMinYAtMost}`,
    );

    const extracted = extractBuildingRenderData(group);
    assert.ok(extracted.staticBuckets.length > 0, `${c.label} must extract into static chunk buckets`);
  }
});

