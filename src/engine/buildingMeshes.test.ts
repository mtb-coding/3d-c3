import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BUILDINGS } from '../game/catalog';
import type { BuildingType } from '../game/types';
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

  it('builds distinct rich multi-part 3D groups for all 63 building types without errors', () => {
    const types = Object.keys(BUILDINGS) as BuildingType[];
    assert.equal(types.length, 63);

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
});

