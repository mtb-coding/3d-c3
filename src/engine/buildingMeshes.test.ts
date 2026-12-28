import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BUILDINGS } from '../game/catalog';
import { placeBuilding } from '../game/simulation';
import type { BuildingType } from '../game/types';
import { createInitialGameState, tileIndex } from '../game/worldGen';
import { AQUEDUCT_CONNECT_SET, computeConnMask, DRAG_LINE_TOOLS, DRAG_RECT_TOOLS } from './RomanScene';
import { getRoadBridgeRampInfo, sampleWalkableElevation } from './bridgeElevation';
import {
  AUTHORED_BASE_SIZE,
  createAlertBeacon,
  createBuildingMesh,
  createFireIndicator,
  createShipMesh,
} from './buildingMeshes';
import type { MaterialPalette } from './materials';

function createHeadlessPalette(): MaterialPalette {
  const mk = (color: number) => new THREE.MeshStandardMaterial({ color });
  return {
    travertine: mk(0xd8ccb5),
    marble: mk(0xf0eadf),
    stuccoWarm: mk(0xdfb888),
    stuccoCream: mk(0xeee2cc),
    terracotta: mk(0xc46039),
    terracottaDark: mk(0x8c3c22),
    timber: mk(0x885c37),
    timberDark: mk(0x4f3520),
    stoneDark: mk(0x6e6a62),
    roadStone: mk(0x8f887b),
    gold: mk(0xe0b646),
    bronze: mk(0x9b743c),
    crimson: mk(0xa82a2a),
    clothCream: mk(0xf4ead8),
    waterPool: mk(0x3ba3c4),
    wheatGold: mk(0xdcb448),
    foliageOlive: mk(0x607a44),
    foliageCypress: mk(0x3a5b32),
    vinePurple: mk(0x6e3768),
    ironMetal: mk(0x525a63),
    clayEarth: mk(0xb85f3c),
    sandArena: mk(0xdcc292),
    fireGlow: mk(0xff6b21),
    windowDark: mk(0x221d18),
    brickRed: mk(0xa84f37),
    plasterOchre: mk(0xd49a52),
    copperPatina: mk(0x4c8273),
    timberPlank: mk(0x996d3f),
    coalDark: mk(0x2a2826),
    canvasBlue: mk(0x2c5c84),
    canvasGold: mk(0xcf9b38),
    contactShadow: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    buildingShadow: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    grassTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    fertileTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    sandTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    roadTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    terrainGrainTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    dispose: () => {},
  };
}

function countMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) n++;
  });
  return n;
}

describe('Procedural Roman 3D building meshes', () => {
  const mat = createHeadlessPalette();

  it('authors every multi-tile building natively at its exact catalog footprint', () => {
    for (const [key, def] of Object.entries(BUILDINGS)) {
      const type = key as BuildingType;
      const fp = def.footprint ?? 1;
      if (fp > 1) {
        assert.equal(
          AUTHORED_BASE_SIZE[type],
          fp,
          `Expected ${type} to be authored natively at footprint ${fp}`,
        );
      }
    }
  });

  it('builds distinct rich multi-part 3D groups for all 64 building types without errors', () => {
    const types = Object.keys(BUILDINGS) as BuildingType[];
    assert.equal(types.length, 64);

    for (const type of types) {
      const def = BUILDINGS[type];
      const fp = def.footprint ?? 1;
      const group = createBuildingMesh(type, mat, 3, 'jupiter', 5, 0.8, fp, 3, {
        watered: true,
        hasAqueduct: false,
      });
      assert.equal(group.position.x, 0, `${type} root group x must be 0`);
      assert.equal(group.position.y, 0, `${type} root group y must be 0`);
      assert.equal(group.position.z, 0, `${type} root group z must be 0`);
      const meshCount = countMeshes(group);
      assert.ok(
        meshCount >= 5,
        `Expected ${type} to have detailed multi-part geometry (>=5 meshes), got ${meshCount}`,
      );
    }

    // Verify all 3 Caesar III bridge tiers produce rich, escalating 3D architectural complexity
    const lowCount = countMeshes(createBuildingMesh('low_bridge', mat, 1, undefined, 10, 0, 1));
    const stoneCount = countMeshes(createBuildingMesh('bridge', mat, 1, undefined, 10, 0, 1));
    const coveredCount = countMeshes(createBuildingMesh('covered_bridge', mat, 1, undefined, 10, 0, 1));
    assert.ok(lowCount >= 20, `Wooden low_bridge should have rich timber framing (>=20 meshes), got ${lowCount}`);
    assert.ok(stoneCount >= 25, `Stone ship bridge should have vaulted arches & balusters (>=25 meshes), got ${stoneCount}`);
    assert.ok(coveredCount >= 35, `Covered viaduct should have colonnade & roof (>=35 meshes), got ${coveredCount}`);
  });

  it('builds all 13 housing states (0..12) plus merged 2×2 Patrician & Imperial estates', () => {
    for (let tier = 0; tier <= 12; tier++) {
      const g = createBuildingMesh('house', mat, tier, undefined, 0, 0, 1);
      assert.ok(countMeshes(g) >= 8, `House tier ${tier} should have >=8 meshes`);
    }
    for (const tier of [10, 11, 12]) {
      const estate = createBuildingMesh('house', mat, tier, undefined, 0, 0, 2);
      assert.ok(countMeshes(estate) >= 35, `Merged 2x2 estate tier ${tier} should have >=35 meshes`);
    }
    const villa10Count = countMeshes(createBuildingMesh('house', mat, 10, undefined, 0, 0, 2));
    const villa11Count = countMeshes(createBuildingMesh('house', mat, 11, undefined, 0, 0, 2));
    const palace12Count = countMeshes(createBuildingMesh('house', mat, 12, undefined, 0, 0, 2));
    assert.ok(
      villa11Count > villa10Count && palace12Count > villa11Count,
      `2x2 Villa/Palace meshes should grow in complexity (got T10=${villa10Count}, T11=${villa11Count}, T12=${palace12Count})`,
    );
    const tier9As1x1 = countMeshes(createBuildingMesh('house', mat, 9, undefined, 0, 0, 1));
    const tier9As2x2 = countMeshes(createBuildingMesh('house', mat, 9, undefined, 0, 0, 2));
    assert.equal(tier9As2x2, tier9As1x1, 'Tier 9 with size=2 must not render as a 2x2 Small Villa');
    assert.ok(tier9As2x2 < villa10Count, 'Tier 9 fallback must be distinct from 2x2 Small Villa');
  });

  it('builds 2×2 merged gardens & plazas, 12-bit reservoir sluices, and venueShow interior groups', () => {
    const garden2x2 = createBuildingMesh('garden', mat, 1, undefined, 0, 0, 2);
    assert.ok(countMeshes(garden2x2) >= 20, 'Merged 2x2 Grand Garden should have rich fountain & colonnade meshes');
    assert.ok(garden2x2.getObjectByName('waterJet'), 'Merged 2x2 Grand Garden fountain must animate waterJet');

    const plaza2x2 = createBuildingMesh('plaza', mat, 1, undefined, 0, 0, 2);
    assert.ok(countMeshes(plaza2x2) >= 15, 'Merged 2x2 Grand Plaza should have inlaid marble forum & braziers');

    const resDry = createBuildingMesh('reservoir', mat, 1, undefined, 0, 0, 3, 0, { watered: true });
    const resConnected = createBuildingMesh('reservoir', mat, 1, undefined, (1 << 1) | (1 << 4), 0, 3, 0, { watered: true });
    assert.ok(
      countMeshes(resConnected) > countMeshes(resDry),
      'Reservoir with aqueduct connections must build matching sluice-bridge connector geometry',
    );

    for (const [venue, childName] of [
      ['theater', 'venueActors'],
      ['amphitheater', 'venueGladiators'],
      ['colosseum', 'venueLions'],
      ['hippodrome', 'venueChariots'],
    ] as const) {
      const fp = BUILDINGS[venue].footprint ?? 3;
      const g = createBuildingMesh(venue, mat, 1, undefined, 0, 0, fp);
      const show = g.getObjectByName('venueShow');
      assert.ok(show, `${venue} must include a toggleable venueShow interior group`);
      assert.equal(show!.visible, false, `${venue} venueShow must default to hidden (empty) until staffed & active`);
      assert.ok(show!.getObjectByName(childName), `${venue} venueShow must include ${childName}`);
      assert.ok(show!.getObjectByName('venueCrowd'), `${venue} venueShow must include venueCrowd`);
    }
  });

  it('preserves all animated named children (waterJet, smokePuff, cropGrowth, cropFruits, farmLivestock, spinRotor)', () => {
    assert.ok(createBuildingMesh('fountain', mat, 1, undefined, 0, 0, 1, 0, { watered: true }).getObjectByName('waterJet'));
    assert.ok(createBuildingMesh('bakery', mat, 1, undefined, 0, 0, 2).getObjectByName('smokePuff'));
    assert.ok(createBuildingMesh('bakery', mat, 1, undefined, 0, 0, 2).getObjectByName('spinRotor'));
    assert.ok(createBuildingMesh('pottery_workshop', mat, 1, undefined, 0, 0, 2).getObjectByName('smokePuff'));
    assert.ok(createBuildingMesh('pottery_workshop', mat, 1, undefined, 0, 0, 2).getObjectByName('spinRotor'));
    assert.ok(createBuildingMesh('oil_press', mat, 1, undefined, 0, 0, 2).getObjectByName('spinRotor'));
    assert.ok(createBuildingMesh('weaponsmith', mat, 1, undefined, 0, 0, 2).getObjectByName('smokePuff'));
    assert.ok(createBuildingMesh('bathhouse', mat, 1, undefined, 0, 0, 2, 0, { watered: true }).getObjectByName('smokePuff'));

    const wheat = createBuildingMesh('wheat_farm', mat, 1, undefined, 0, 0, 3);
    const cropGrowth = wheat.getObjectByName('cropGrowth');
    assert.ok(cropGrowth && cropGrowth.userData.cropMat, 'wheat_farm must preserve cropGrowth + cropMat');

    assert.ok(createBuildingMesh('olive_grove', mat, 1, undefined, 0, 0, 3).getObjectByName('cropFruits'));
    const orchard = createBuildingMesh('fruit_orchard', mat, 1, undefined, 0, 0, 3);
    const orchardFruits = orchard.getObjectByName('cropFruits');
    assert.ok(orchardFruits && orchardFruits.userData.fruitMat, 'fruit_orchard must preserve cropFruits + fruitMat');
    assert.ok(orchard.getObjectByName('cropBlossoms'), 'fruit_orchard must include spring cropBlossoms group');
    assert.ok(orchard.getObjectByName('cropBasketFill'), 'fruit_orchard must include harvest cropBasketFill group');
    assert.ok(createBuildingMesh('vineyard', mat, 1, undefined, 0, 0, 3).getObjectByName('cropFruits'));
    assert.ok(createBuildingMesh('pig_farm', mat, 1, undefined, 0, 0, 3).getObjectByName('farmLivestock'));
  });

  it('builds 5 distinct architectural temple models (Jupiter, Ceres, Mars, Mercury, Venus) and bridge approach ramps', () => {
    const gods = ['jupiter', 'ceres', 'mars', 'mercury', 'venus'] as const;
    const counts = new Map<string, number>();
    for (const god of gods) {
      const g = createBuildingMesh('temple', mat, 1, god, 0, 0, 2);
      const n = countMeshes(g);
      assert.ok(n >= 18, `Temple of ${god} should have detailed multi-part architecture (>=18 meshes), got ${n}`);
      counts.set(god, n);
    }
    // Distinct deity architectures must not all collapse to the exact same template
    assert.ok(new Set(counts.values()).size >= 4, `Expected distinct temple architectures across gods, got ${JSON.stringify([...counts])}`);

    const roadRamp = createBuildingMesh('road', mat, 1, undefined, 10, 0, 1, 0, {
      bridgeRamp: { dir: 'E', targetDeckY: 1.03, baseGroundY: 0, bridgeType: 'bridge' },
    });
    assert.ok(countMeshes(roadRamp) >= 6, 'Road bridge approach ramp should build sloped deck, walls, and curbs');

    const plazaRamp = createBuildingMesh('plaza', mat, 1, undefined, 5, 0, 1, 0, {
      bridgeRamp: { dir: 'N', targetDeckY: 0.505, baseGroundY: 0, bridgeType: 'low_bridge' },
    });
    assert.ok(countMeshes(plazaRamp) >= 6, 'Plaza bridge approach ramp should build sloped deck, walls, and curbs');

    // Validate all 6 turn/intersection ramp variants across all 3 bridge types and both road/plaza
    const bridgeTypes = [
      { type: 'low_bridge' as const, deckY: 0.505 },
      { type: 'bridge' as const, deckY: 1.03 },
      { type: 'covered_bridge' as const, deckY: 1.06 },
    ];
    const variants = [
      { label: 'L-left', hasBack: false, hasLeft: true, hasRight: false, connMask: 9 },
      { label: 'L-right', hasBack: false, hasLeft: false, hasRight: true, connMask: 3 },
      { label: 'T-back-left', hasBack: true, hasLeft: true, hasRight: false, connMask: 13 },
      { label: 'T-back-right', hasBack: true, hasLeft: false, hasRight: true, connMask: 7 },
      { label: 'T-left-right', hasBack: false, hasLeft: true, hasRight: true, connMask: 11 },
      { label: 'crossroads', hasBack: true, hasLeft: true, hasRight: true, connMask: 15 },
    ];
    for (const surface of ['road', 'plaza'] as const) {
      for (const bt of bridgeTypes) {
        for (const v of variants) {
          const g = createBuildingMesh(surface, mat, 1, undefined, v.connMask, 0, 1, 0, {
            bridgeRamp: {
              dir: 'N',
              targetDeckY: bt.deckY,
              baseGroundY: 0,
              bridgeType: bt.type,
              hasBack: v.hasBack,
              hasLeft: v.hasLeft,
              hasRight: v.hasRight,
            },
          });
          g.updateMatrixWorld(true);
          assert.ok(countMeshes(g) >= 4, `${surface}/${bt.type}/${v.label} should build multi-part ramp geometry`);
          const box = new THREE.Box3().setFromObject(g);
          assert.ok(
            box.min.x >= -1.22 && box.max.x <= 1.22 && box.min.z >= -1.22 && box.max.z <= 1.22,
            `${surface}/${bt.type}/${v.label} protruded outside tile bounds: x=[${box.min.x.toFixed(3)},${box.max.x.toFixed(3)}] z=[${box.min.z.toFixed(3)},${box.max.z.toFixed(3)}]`,
          );
          let deckUpTris = 0;
          g.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            const pos = obj.geometry.attributes.position as THREE.BufferAttribute;
            const norm = obj.geometry.attributes.normal as THREE.BufferAttribute;
            const uv = obj.geometry.attributes.uv as THREE.BufferAttribute;
            assert.ok(pos && norm && uv, `${surface}/${bt.type}/${v.label} missing pos/norm/uv`);
            for (let i = 0; i < pos.count; i++) {
              assert.ok(
                Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
                `${surface}/${bt.type}/${v.label} has non-finite position`,
              );
              assert.ok(
                Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
                `${surface}/${bt.type}/${v.label} has non-finite normal`,
              );
            }
            const isRoadDeck =
              obj.material === (surface === 'plaza' ? mat.travertine : mat.roadStone) &&
              !obj.castShadow &&
              !(obj.geometry instanceof THREE.CylinderGeometry);
            if (isRoadDeck) {
              for (let i = 0; i < pos.count; i += 3) {
                const avgNy = (norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2)) / 3;
                if (avgNy > 0.2) deckUpTris++;
                assert.ok(
                  avgNy > -0.1,
                  `${surface}/${bt.type}/${v.label} has downward-facing deck triangle (ny=${avgNy.toFixed(3)})`,
                );
              }
            }
          });
          assert.ok(deckUpTris >= 2, `${surface}/${bt.type}/${v.label} must have upward-facing top deck triangles`);
        }
      }
    }
  });

  it('renders plaza paving under onPlaza roadblocks while keeping hinged roadblockArm', () => {
    const plain = createBuildingMesh('roadblock', mat, 1, undefined, 0, 0, 1);
    const paved = createBuildingMesh('roadblock', mat, 1, undefined, 0, 0, 1, 0, { onPlaza: true });
    assert.ok(paved.getObjectByName('roadblockArm'), 'onPlaza roadblock must preserve hinged roadblockArm');
    let plainRoadStone = 0;
    let pavedRoadStone = 0;
    let pavedSandArena = 0;
    plain.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === mat.roadStone) plainRoadStone++;
    });
    paved.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === mat.roadStone) pavedRoadStone++;
      if (o instanceof THREE.Mesh && o.material === mat.sandArena) pavedSandArena++;
    });
    assert.ok(plainRoadStone >= 1, 'plain roadblock should render roadStone cobble paving');
    assert.equal(pavedRoadStone, 0, 'onPlaza roadblock must not render roadStone base');
    assert.ok(pavedSandArena >= 1, 'onPlaza roadblock should render plaza sandArena paving layer');
  });

  it('builds topology-aware roadblocks for straight, 90° L-turn, T-intersection, and 4-way crossroads (and computes roadblock connMask)', () => {
    // 1. Verify computeConnMask accurately populates N/E/S/W bits for roadblock tiles
    const s = createInitialGameState('tarraco');
    s.screen = 'playing';
    s.denarii = 40000;
    for (let z = 10; z <= 18; z++) {
      for (let x = 14; x <= 22; x++) {
        const t = s.tiles[tileIndex(x, z, s.gridSize)];
        t.buildingId = null;
        t.terrain = 'grass';
        t.elevation = 0;
      }
    }
    s.buildings = s.buildings.filter((b) => b.x < 14 || b.x > 22 || b.z < 10 || b.z > 18);
    assert.equal(placeBuilding(s, 'road', 17, 14).ok, true);
    const rb = placeBuilding(s, 'roadblock', 17, 14).building!;
    assert.equal(placeBuilding(s, 'road', 17, 13).ok, true); // N (1)
    assert.equal(placeBuilding(s, 'road', 18, 14).ok, true); // E (2)
    assert.equal(placeBuilding(s, 'road', 17, 15).ok, true); // S (4)
    const byId = new Map(s.buildings.map((b) => [b.id, b]));
    assert.equal(computeConnMask(s, rb, byId), 7, 'T-intersection roadblock (N+E+S) should have connMask 7');

    // 2. Verify arm counts & tile bounds across every topology (plain and onPlaza)
    const cases: { mask: number; expectedArms: number; label: string }[] = [
      { mask: 0, expectedArms: 1, label: 'isolated' },
      { mask: 5, expectedArms: 1, label: 'straight-NS' },
      { mask: 10, expectedArms: 1, label: 'straight-EW' },
      { mask: 3, expectedArms: 1, label: 'turn-NE' },
      { mask: 6, expectedArms: 1, label: 'turn-ES' },
      { mask: 12, expectedArms: 1, label: 'turn-SW' },
      { mask: 9, expectedArms: 1, label: 'turn-WN' },
      { mask: 7, expectedArms: 3, label: 'T-NES' },
      { mask: 14, expectedArms: 3, label: 'T-ESW' },
      { mask: 13, expectedArms: 3, label: 'T-SWN' },
      { mask: 11, expectedArms: 3, label: 'T-WNE' },
      { mask: 15, expectedArms: 4, label: 'crossroads' },
    ];
    for (const onPlaza of [false, true]) {
      for (const c of cases) {
        const g = createBuildingMesh('roadblock', mat, 1, undefined, c.mask, 0, 1, 0, { onPlaza });
        g.updateMatrixWorld(true);
        let armCount = 0;
        g.traverse((o) => {
          if (o.name === 'roadblockArm') armCount++;
        });
        assert.equal(armCount, c.expectedArms, `${c.label} (onPlaza=${onPlaza}) should have ${c.expectedArms} roadblockArm(s), got ${armCount}`);
        const bbox = new THREE.Box3().setFromObject(g);
        assert.ok(
          bbox.min.x >= -1.22 && bbox.max.x <= 1.22 && bbox.min.z >= -1.22 && bbox.max.z <= 1.22,
          `${c.label} (onPlaza=${onPlaza}) exceeded tile bounds: x=[${bbox.min.x.toFixed(3)},${bbox.max.x.toFixed(3)}] z=[${bbox.min.z.toFixed(3)},${bbox.max.z.toFixed(3)}]`,
        );
      }
    }
  });

  it('builds roadblock bridge-ramp models for all 7 variants × 3 bridge types × onPlaza × 4 directions', () => {
    const bridgeTypes = [
      { type: 'low_bridge' as const, deckY: 0.505 },
      { type: 'bridge' as const, deckY: 1.03 },
      { type: 'covered_bridge' as const, deckY: 1.06 },
    ];
    const variants = [
      { label: 'straight', hasBack: true, hasLeft: false, hasRight: false, expectedArms: 1 },
      { label: 'L-left', hasBack: false, hasLeft: true, hasRight: false, expectedArms: 1 },
      { label: 'L-right', hasBack: false, hasLeft: false, hasRight: true, expectedArms: 1 },
      { label: 'T-back-left', hasBack: true, hasLeft: true, hasRight: false, expectedArms: 3 },
      { label: 'T-back-right', hasBack: true, hasLeft: false, hasRight: true, expectedArms: 3 },
      { label: 'T-left-right', hasBack: false, hasLeft: true, hasRight: true, expectedArms: 3 },
      { label: 'crossroads', hasBack: true, hasLeft: true, hasRight: true, expectedArms: 4 },
    ];
    const dirs = ['N', 'E', 'S', 'W'] as const;
    const toMask = (dir: (typeof dirs)[number], b: boolean, l: boolean, r: boolean) => {
      let m = 0;
      if (dir === 'N') m = 1 | (b ? 4 : 0) | (l ? 8 : 0) | (r ? 2 : 0);
      else if (dir === 'E') m = 2 | (b ? 8 : 0) | (l ? 1 : 0) | (r ? 4 : 0);
      else if (dir === 'S') m = 4 | (b ? 1 : 0) | (l ? 2 : 0) | (r ? 8 : 0);
      else m = 8 | (b ? 2 : 0) | (l ? 4 : 0) | (r ? 1 : 0);
      return m;
    };

    for (const dir of dirs) {
      for (const onPlaza of [false, true]) {
        for (const bt of bridgeTypes) {
          for (const v of variants) {
            const label = `roadblock/${dir}/onPlaza=${onPlaza}/${bt.type}/${v.label}`;
            const g = createBuildingMesh(
              'roadblock',
              mat,
              1,
              undefined,
              toMask(dir, v.hasBack, v.hasLeft, v.hasRight),
              0,
              1,
              0,
              {
                onPlaza,
                bridgeRamp: {
                  dir,
                  targetDeckY: bt.deckY,
                  baseGroundY: 0,
                  bridgeType: bt.type,
                  hasBack: v.hasBack,
                  hasLeft: v.hasLeft,
                  hasRight: v.hasRight,
                },
              },
            );
            g.updateMatrixWorld(true);
            let armCount = 0;
            g.traverse((o) => {
              if (o.name === 'roadblockArm') armCount++;
            });
            assert.equal(armCount, v.expectedArms, `${label} expected ${v.expectedArms} roadblockArm(s), got ${armCount}`);

            const bbox = new THREE.Box3().setFromObject(g);
            assert.ok(
              bbox.min.x >= -1.22 && bbox.max.x <= 1.22 && bbox.min.z >= -1.22 && bbox.max.z <= 1.22,
              `${label} exceeded tile bounds: x=[${bbox.min.x.toFixed(3)},${bbox.max.x.toFixed(3)}] z=[${bbox.min.z.toFixed(3)},${bbox.max.z.toFixed(3)}]`,
            );

            let deckUpTris = 0;
            g.traverse((obj) => {
              if (!(obj instanceof THREE.Mesh)) return;
              const pos = obj.geometry.attributes.position as THREE.BufferAttribute;
              const norm = obj.geometry.attributes.normal as THREE.BufferAttribute;
              const uv = obj.geometry.attributes.uv as THREE.BufferAttribute;
              assert.ok(pos && norm && uv, `${label} missing pos/norm/uv`);
              for (let i = 0; i < pos.count; i++) {
                assert.ok(
                  Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
                  `${label} has non-finite position`,
                );
                assert.ok(
                  Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
                  `${label} has non-finite normal`,
                );
              }
              const isRoadDeck =
                obj.material === (onPlaza ? mat.travertine : mat.roadStone) &&
                !obj.castShadow &&
                !(obj.geometry instanceof THREE.CylinderGeometry);
              if (isRoadDeck) {
                for (let i = 0; i < pos.count; i += 3) {
                  const avgNy = (norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2)) / 3;
                  if (avgNy > 0.2) deckUpTris++;
                  assert.ok(avgNy > -0.1, `${label} has downward-facing deck triangle (ny=${avgNy.toFixed(3)})`);
                }
              }
            });
            assert.ok(deckUpTris >= 2, `${label} must have upward-facing deck triangles`);
          }
        }
      }
    }
  });

  it('matches sampleWalkableElevation against 3D raycast deck surfaces across all 7 ramp variants and 4 directions', () => {
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const dirs = [
      { dir: 'N' as const, dx: 0, dz: -1 },
      { dir: 'E' as const, dx: 1, dz: 0 },
      { dir: 'S' as const, dx: 0, dz: 1 },
      { dir: 'W' as const, dx: -1, dz: 0 },
    ];
    const variants = ['straight', 'L-left', 'L-right', 'T-back-left', 'T-back-right', 'T-left-right', 'crossroads'] as const;

    const raycastDeckY = (group: THREE.Group, lx: number, lz: number, deckMat: THREE.Material): number | null => {
      group.updateMatrixWorld(true);
      const deckMeshes: THREE.Mesh[] = [];
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material === deckMat && !o.castShadow && !(o.geometry instanceof THREE.CylinderGeometry)) {
          deckMeshes.push(o);
        }
      });
      raycaster.set(new THREE.Vector3(lx, 5, lz), down);
      const hits = raycaster.intersectObjects(deckMeshes, false);
      return hits.length > 0 ? hits[0].point.y : null;
    };

    for (const d of dirs) {
      const rx = -d.dz;
      const rz = d.dx;
      const lx = d.dz;
      const lz = -d.dx;
      for (const variant of variants) {
        const s = createInitialGameState('tarraco');
        s.denarii = 50000;
        const cx = 20;
        const cz = 20;
        for (let z = cz - 5; z <= cz + 5; z++) {
          for (let x = cx - 5; x <= cx + 5; x++) {
            const t = s.tiles[tileIndex(x, z, s.gridSize)];
            t.buildingId = null;
            t.terrain = 'grass';
            t.elevation = 0;
          }
        }
        s.buildings = s.buildings.filter((b) => b.x < cx - 5 || b.x > cx + 5 || b.z < cz - 5 || b.z > cz + 5);
        for (let k = 1; k <= 3; k++) {
          const t = s.tiles[tileIndex(cx + d.dx * k, cz + d.dz * k, s.gridSize)];
          t.terrain = 'water';
          t.elevation = -0.4;
          placeBuilding(s, 'bridge', cx + d.dx * k, cz + d.dz * k);
        }
        placeBuilding(s, 'road', cx, cz);
        const hasBack = variant === 'straight' || variant === 'T-back-left' || variant === 'T-back-right' || variant === 'crossroads';
        const hasLeft = variant === 'L-left' || variant === 'T-back-left' || variant === 'T-left-right' || variant === 'crossroads';
        const hasRight = variant === 'L-right' || variant === 'T-back-right' || variant === 'T-left-right' || variant === 'crossroads';
        if (hasBack) placeBuilding(s, 'road', cx - d.dx, cz - d.dz);
        if (hasLeft) placeBuilding(s, 'road', cx + lx, cz + lz);
        if (hasRight) placeBuilding(s, 'road', cx + rx, cz + rz);

        const byId = new Map(s.buildings.map((b) => [b.id, b]));
        const ramp = getRoadBridgeRampInfo(s, cx, cz, byId)!;
        const g = createBuildingMesh('road', mat, 1, undefined, 0, 0, 1, 0, { bridgeRamp: ramp });

        const paths: [number, number][][] = [];
        if (hasBack) {
          paths.push(Array.from({ length: 21 }, (_, i) => {
            const u = -0.49 + i * 0.049;
            return [d.dx * u, d.dz * u] as [number, number];
          }));
        }
        if (hasLeft) {
          paths.push([
            ...Array.from({ length: 11 }, (_, i) => [lx * (0.49 - i * 0.049), lz * (0.49 - i * 0.049)] as [number, number]),
            ...Array.from({ length: 11 }, (_, i) => [d.dx * (i * 0.049), d.dz * (i * 0.049)] as [number, number]),
          ]);
        }
        if (hasRight) {
          paths.push([
            ...Array.from({ length: 11 }, (_, i) => [rx * (0.49 - i * 0.049), rz * (0.49 - i * 0.049)] as [number, number]),
            ...Array.from({ length: 11 }, (_, i) => [d.dx * (i * 0.049), d.dz * (i * 0.049)] as [number, number]),
          ]);
        }
        if (hasLeft && hasRight) {
          paths.push(Array.from({ length: 21 }, (_, i) => {
            const u = -0.49 + i * 0.049;
            return [rx * u, rz * u] as [number, number];
          }));
        }

        const isCurved = variant === 'L-left' || variant === 'L-right';
        const tol = isCurved ? 0.015 : 0.001;
        for (const pts of paths) {
          for (const [fx, fz] of pts) {
            const sy = sampleWalkableElevation(s, cx + fx, cz + fz, byId);
            const my = raycastDeckY(g, fx * 2.4, fz * 2.4, mat.roadStone);
            assert.ok(my !== null, `${d.dir}/${variant} raycast missed deck at (${fx.toFixed(2)}, ${fz.toFixed(2)})`);
            const err = Math.abs(sy - my);
            assert.ok(err < tol, `${d.dir}/${variant} deck err=${err.toFixed(4)} >= ${tol} at (${fx.toFixed(2)}, ${fz.toFixed(2)})`);
          }
        }
      }
    }
  });

  it('prevents aqueducts from connecting to fountains while keeping aqueduct/reservoir/crossing links', () => {
    assert.equal(AQUEDUCT_CONNECT_SET.has('fountain'), false);
    assert.equal(AQUEDUCT_CONNECT_SET.has('aqueduct'), true);
    assert.equal(AQUEDUCT_CONNECT_SET.has('reservoir'), true);

    const s = createInitialGameState('tarraco');
    s.screen = 'playing';
    s.denarii = 40000;
    for (let z = 10; z <= 18; z++) {
      for (let x = 14; x <= 22; x++) {
        const t = s.tiles[tileIndex(x, z, s.gridSize)];
        t.buildingId = null;
        t.terrain = 'grass';
        t.elevation = 0;
        t.hasAqueduct = false;
      }
    }
    s.buildings = s.buildings.filter((b) => b.x < 14 || b.x > 22 || b.z < 10 || b.z > 18);

    // Straight E-W aqueduct at (17, 14) with: aqueduct W (16, 14), crossing road E (18, 14), fountain S (17, 15)
    assert.equal(placeBuilding(s, 'aqueduct', 16, 14).ok, true);
    const aq = placeBuilding(s, 'aqueduct', 17, 14).building!;
    assert.equal(placeBuilding(s, 'road', 18, 14).ok, true);
    s.tiles[tileIndex(18, 14, s.gridSize)].hasAqueduct = true;
    assert.equal(placeBuilding(s, 'fountain', 17, 15).ok, true);

    const byId = new Map(s.buildings.map((b) => [b.id, b]));
    const mask = computeConnMask(s, aq, byId);
    assert.equal(mask & 4, 0, 'Aqueduct must NOT connect south bit (4) to adjacent fountain');
    assert.equal(mask & 8, 8, 'Aqueduct must connect west bit (8) to adjacent aqueduct');
    assert.equal(mask & 2, 2, 'Aqueduct must connect east bit (2) to adjacent road crossing with hasAqueduct');

    // Add a reservoir on the north side (17, 11..13, 3x3 -> touching (17, 13))
    assert.equal(placeBuilding(s, 'reservoir', 16, 11).ok, true);
    const byId2 = new Map(s.buildings.map((b) => [b.id, b]));
    assert.equal(computeConnMask(s, aq, byId2) & 1, 1, 'Aqueduct must connect north bit (1) to adjacent reservoir');
  });

  it('builds ships, fire indicators, alert beacons, aligned reservoir N/S sluices, perpendicular aqueduct arches, and YXZ Euler order', () => {
    for (const kind of ['galley', 'fishing_boat', 'pirate_galley'] as const) {
      const ship = createShipMesh(kind, mat);
      assert.ok(countMeshes(ship) >= 4, `${kind} should build multi-part ship geometry`);
    }

    const fire = createFireIndicator(mat, 2);
    assert.ok(countMeshes(fire) >= 2, 'createFireIndicator should build flame meshes');

    for (const alertKind of ['crime', 'workers', 'plague', 'blocked'] as const) {
      const beacon = createAlertBeacon(alertKind, mat, 1);
      assert.ok(countMeshes(beacon) >= 1, `createAlertBeacon(${alertKind}) should build beacon meshes`);
    }

    // Reservoir N/S sluice outer piers sit outside inner collar (|worldZ| > 3.19)
    const resN = createBuildingMesh('reservoir', mat, 1, undefined, 1 << 1, 0, 3, 0, { watered: true });
    resN.updateMatrixWorld(true);
    let minWorldZ = Infinity;
    resN.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const wp = new THREE.Vector3();
        obj.getWorldPosition(wp);
        if (wp.z < minWorldZ) minWorldZ = wp.z;
      }
    });
    assert.ok(minWorldZ < -3.3, `North reservoir sluice outer pier should extend past z=-3.3, got ${minWorldZ}`);

    const resS = createBuildingMesh('reservoir', mat, 1, undefined, 1 << 7, 0, 3, 0, { watered: true });
    resS.updateMatrixWorld(true);
    let maxWorldZ = -Infinity;
    resS.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const wp = new THREE.Vector3();
        obj.getWorldPosition(wp);
        if (wp.z > maxWorldZ) maxWorldZ = wp.z;
      }
    });
    assert.ok(maxWorldZ > 3.3, `South reservoir sluice outer pier should extend past z=3.3, got ${maxWorldZ}`);

    // Standalone aqueduct-over-road perpendicular fallback when aqueductConnMask === 0
    const aqOverNSRoad = createBuildingMesh('road', mat, 1, undefined, 5, 0, 1, 0, {
      hasAqueduct: true,
      aqueductConnMask: 0,
      watered: true,
    });
    const aqOverEWRoad = createBuildingMesh('road', mat, 1, undefined, 10, 0, 1, 0, {
      hasAqueduct: true,
      aqueductConnMask: 0,
      watered: true,
    });
    const findArchGroupRot = (root: THREE.Group) =>
      root.children.find((c) => c instanceof THREE.Group && Math.abs(c.rotation.y) >= 0 && countMeshes(c) >= 6)?.rotation.y;
    assert.equal(findArchGroupRot(aqOverNSRoad), 0, 'Aqueduct over N-S road with no aqueduct neighbors should span E-W (rotY=0)');
    assert.equal(
      findArchGroupRot(aqOverEWRoad),
      Math.PI / 2,
      'Aqueduct over E-W road with no aqueduct neighbors should span N-S (rotY=PI/2)',
    );

    // Theater stairways and amphitheater velarium sails use 'YXZ' Euler order
    const theater = createBuildingMesh('theater', mat, 1, undefined, 0, 0, BUILDINGS.theater.footprint ?? 3);
    let theaterYxz = 0;
    theater.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.rotation.order === 'YXZ') theaterYxz++;
    });
    assert.ok(theaterYxz >= 1, 'Theater stairways must use YXZ Euler rotation order');

    const amph = createBuildingMesh('amphitheater', mat, 1, undefined, 0, 0, BUILDINGS.amphitheater.footprint ?? 4);
    let amphYxz = 0;
    amph.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.rotation.order === 'YXZ') amphYxz++;
    });
    assert.ok(amphYxz >= 1, 'Amphitheater velarium sails must use YXZ Euler rotation order');
  });

  it('builds continuous straight N-S and E-W road slabs with tile-continuous [0, 1] UVs', () => {
    const ns = createBuildingMesh('road', mat, 1, undefined, 5, 0, 1);
    const ew = createBuildingMesh('road', mat, 1, undefined, 10, 0, 1);

    assert.equal(countMeshes(ns), 5, 'Straight N-S road should have 5 meshes (slab + 2 curbs + 2 footings)');
    assert.equal(countMeshes(ew), 5, 'Straight E-W road should have 5 meshes (slab + 2 curbs + 2 footings)');

    const checkContinuousSlab = (group: THREE.Group, axis: 'z' | 'x') => {
      const roadMeshes: THREE.Mesh[] = [];
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material === mat.roadStone) roadMeshes.push(obj);
      });
      assert.equal(roadMeshes.length, 1, `Straight ${axis.toUpperCase()} road must have exactly 1 paving slab`);
      const slab = roadMeshes[0];
      const box = new THREE.Box3().setFromObject(slab);
      if (axis === 'z') {
        assert.ok(Math.abs(box.min.z + 1.2) < 1e-4 && Math.abs(box.max.z - 1.2) < 1e-4, 'N-S slab must span [-1.2, 1.2]');
      } else {
        assert.ok(Math.abs(box.min.x + 1.2) < 1e-4 && Math.abs(box.max.x - 1.2) < 1e-4, 'E-W slab must span [-1.2, 1.2]');
      }
      const norm = slab.geometry.attributes.normal as THREE.BufferAttribute;
      const uv = slab.geometry.attributes.uv as THREE.BufferAttribute;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let i = 0; i < norm.count; i++) {
        if (norm.getY(i) > 0.5) {
          minU = Math.min(minU, uv.getX(i));
          maxU = Math.max(maxU, uv.getX(i));
          minV = Math.min(minV, uv.getY(i));
          maxV = Math.max(maxV, uv.getY(i));
        }
      }
      if (axis === 'z') {
        assert.ok(Math.abs(minV - 0) < 1e-4 && Math.abs(maxV - 1) < 1e-4, `N-S top V must span [0, 1], got [${minV}, ${maxV}]`);
      } else {
        assert.ok(Math.abs(minU - 0) < 1e-4 && Math.abs(maxU - 1) < 1e-4, `E-W top U must span [0, 1], got [${minU}, ${maxU}]`);
      }
    };

    checkContinuousSlab(ns, 'z');
    checkContinuousSlab(ew, 'x');

    const isolated = createBuildingMesh('road', mat, 1, undefined, 0, 0, 1);
    const cornerSE = createBuildingMesh('road', mat, 1, undefined, 6, 0, 1);
    assert.ok(countMeshes(isolated) >= 5, 'Isolated road must have >=5 meshes');
    assert.ok(countMeshes(cornerSE) >= 5, 'Corner road must have >=5 meshes');
    const isoBox = new THREE.Box3().setFromObject(isolated);
    assert.ok(isoBox.min.x >= -0.721 && isoBox.max.x <= 0.721, `Isolated road X bounds out of range: [${isoBox.min.x}, ${isoBox.max.x}]`);
    assert.ok(isoBox.min.z >= -0.721 && isoBox.max.z <= 0.721, `Isolated road Z bounds out of range: [${isoBox.min.z}, ${isoBox.max.z}]`);
    const cornerBox = new THREE.Box3().setFromObject(cornerSE);
    assert.ok(cornerBox.min.x >= -0.721, `SE corner closed west curb must not protrude: ${cornerBox.min.x}`);
    assert.ok(cornerBox.min.z >= -0.721, `SE corner closed north curb must not protrude: ${cornerBox.min.z}`);
  });

  it('connects gladiator_school front arch gate flush to both the west barracks wing and east compound wall', () => {
    const g = createBuildingMesh('gladiator_school', mat, 1, undefined, 0, 0, 2);
    g.updateMatrixWorld(true);
    const meshes: { mesh: THREE.Mesh; box: THREE.Box3; size: THREE.Vector3 }[] = [];
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const box = new THREE.Box3().setFromObject(obj);
        const size = new THREE.Vector3();
        box.getSize(size);
        meshes.push({ mesh: obj, box, size });
      }
    });

    const archWall = meshes.find((m) => m.mesh.geometry instanceof THREE.ExtrudeGeometry);
    assert.ok(archWall, 'Expected ExtrudeGeometry front arch gate wall on gladiator_school');

    // West barracks wing: travertine box on the left side (min.x < -1.8, size.z > 2.5)
    const westWing = meshes.find(
      (m) =>
        m.mesh.material === mat.travertine &&
        m.box.min.x < -1.8 &&
        m.size.z > 2.5 &&
        m.size.y > 1.0,
    );
    assert.ok(westWing, 'Expected travertine west barracks wing');

    // SE corner pier: travertine pier near (1.96, *, 1.90) connecting front arch wall and east wall
    const sePier = meshes.find(
      (m) =>
        m.mesh.material === mat.travertine &&
        m.box.min.x > 1.7 &&
        m.box.max.x > 2.05 &&
        m.box.max.z > 2.0 &&
        m.size.x < 0.5 &&
        m.size.z < 0.5,
    );
    assert.ok(sePier, 'Expected SE corner pier anchoring the front arch gate to the east compound wall');

    // East perimeter wall: travertine wall running along the right side (min.x > 1.7, size.z > 2.0)
    const eastWall = meshes.find(
      (m) =>
        m.mesh.material === mat.travertine &&
        m.box.min.x > 1.7 &&
        m.size.z > 2.0 &&
        m.size.y > 0.9,
    );
    assert.ok(eastWall, 'Expected east compound wall');

    // Verify zero gaps: arch wall overlaps west wing on the left and SE pier on the right, and east wall overlaps SE pier
    assert.ok(
      archWall.box.min.x < westWing.box.max.x,
      `Front arch gate left edge (${archWall.box.min.x.toFixed(3)}) must embed into west wing (${westWing.box.max.x.toFixed(3)})`,
    );
    assert.ok(
      archWall.box.max.z <= westWing.box.max.z + 0.03,
      `Front arch gate Z (${archWall.box.max.z.toFixed(3)}) must sit flush with west wing front (${westWing.box.max.z.toFixed(3)})`,
    );
    assert.ok(
      archWall.box.max.x > sePier.box.min.x,
      `Front arch gate right edge (${archWall.box.max.x.toFixed(3)}) must embed into SE corner pier (${sePier.box.min.x.toFixed(3)})`,
    );
    assert.ok(
      eastWall.box.max.z > sePier.box.min.z,
      `East compound wall front (${eastWall.box.max.z.toFixed(3)}) must embed into SE corner pier (${sePier.box.min.z.toFixed(3)})`,
    );
  });

  it('builds well with an open hollow shaft (no top cap covering the hole) and recessed water inside', () => {
    const well = createBuildingMesh('well', mat, 1, undefined, 0, 0, 1);
    well.updateMatrixWorld(true);

    let foundWater = false;
    let waterTopY = 0;
    let rimTopY = 0;
    const v = new THREE.Vector3();

    well.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.material === mat.waterPool) {
        foundWater = true;
        const box = new THREE.Box3().setFromObject(obj);
        waterTopY = box.max.y;
      }
      if (obj.material === mat.marble || obj.material === mat.stoneDark) {
        const pos = obj.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
          if (obj.material === mat.marble && v.y > rimTopY) rimTopY = v.y;
          if (v.y > 0.5) {
            const radial = Math.hypot(v.x, v.z);
            assert.ok(
              radial >= 0.35,
              `Well ${obj.material === mat.marble ? 'marble rim' : 'stone curb'} must not cover the center hole (vertex at r=${radial.toFixed(3)}, y=${v.y.toFixed(3)})`,
            );
          }
        }
      }
    });

    assert.equal(foundWater, true, 'Well must contain a water surface inside the shaft');
    assert.ok(
      rimTopY - waterTopY >= 0.3,
      `Well water surface (y=${waterTopY.toFixed(2)}) must sit recessed below the coping rim (y=${rimTopY.toFixed(2)})`,
    );
  });

  it('builds native 2×2 Thick Walls & Ballista Towers without double-scaling and computes 8-bit perimeter masks', () => {
    const thickWall = createBuildingMesh('wall', mat, 1, undefined, 255, 0, 2);
    const tower = createBuildingMesh('ballista_tower', mat, 1, undefined, 0, 0, 2);

    const assertFiniteAndNative2x2 = (root: THREE.Object3D, label: string) => {
      root.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const pos = obj.geometry.getAttribute('position');
        assert.ok(pos && pos.count > 0, `${label} mesh must have vertices`);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
          assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `${label} vertex must be finite`);
        }
      });
      const bounds = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      bounds.getSize(size);
      assert.ok(
        size.x >= 4.6 && size.x <= 5.05 && size.z >= 4.6 && size.z <= 5.05,
        `${label} must span native 2×2 world footprint (~4.8u), got ${size.x.toFixed(2)}×${size.z.toFixed(2)}`,
      );
    };

    assertFiniteAndNative2x2(thickWall, 'Thick Wall (2×2)');
    assertFiniteAndNative2x2(tower, 'Ballista Tower (2×2)');
    assert.ok(tower.getObjectByName('ballistaTurret'), 'Ballista Tower must include rotating ballistaTurret node');

    // Check 8-bit perimeter mask on a 2×2 Thick Wall adjacent to a 1×1 wall (NW) and a 2×2 Ballista Tower (E)
    const state = createInitialGameState('tarraco');
    state.denarii = 50000;
    const base = state.tiles.find(
      (t) =>
        t.x >= 10 &&
        t.x <= 25 &&
        t.z >= 10 &&
        t.z <= 25 &&
        [0, 1, 2, 3].every((dx) =>
          [0, 1, 2].every((dz) => {
            const tile = state.tiles[tileIndex(t.x + dx, t.z - 1 + dz, state.gridSize)];
            return tile && tile.terrain !== 'water' && tile.terrain !== 'rock' && tile.terrain !== 'ramp' && !tile.buildingId;
          }),
        ),
    );
    assert.ok(base, 'Expected a flat open patch for wall connectivity test');
    const wx = base.x;
    const wz = base.z;
    // Place 2×2 Thick Wall at (wx, wz), 2×2 Ballista Tower at (wx + 2, wz), and 1×1 wall at (wx, wz - 1)
    assert.equal(placeBuilding(state, 'wall', wx, wz).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 1, wz).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx, wz + 1).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 1, wz + 1).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 2, wz).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 3, wz).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 2, wz + 1).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx + 3, wz + 1).ok, true);
    assert.equal(placeBuilding(state, 'ballista_tower', wx + 2, wz).ok, true);
    assert.equal(placeBuilding(state, 'wall', wx, wz - 1).ok, true);

    const byId = new Map(state.buildings.map((b) => [b.id, b]));
    const leftWallId = state.tiles[tileIndex(wx, wz, state.gridSize)].buildingId!;
    const leftWall = byId.get(leftWallId)!;
    assert.equal(leftWall.size, 2);
    // NW (bit 0 = 1) + EN (bit 2 = 4) + ES (bit 3 = 8) = 13
    assert.equal(computeConnMask(state, leftWall, byId), 1 | 4 | 8);

    // Walls are grid/rectangle-draggable (like houses & gardens) rather than line-draggable
    assert.equal(DRAG_RECT_TOOLS.has('wall'), true);
    assert.equal(DRAG_LINE_TOOLS.has('wall'), false);
  });
});

