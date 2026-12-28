import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { WalkerRole } from '../game/types';
import { createWalkerMesh } from './walkerMeshes';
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

const ALL_ROLES: WalkerRole[] = [
  'immigrant',
  'emigrant',
  'labor_seeker',
  'market_trader',
  'market_buyer',
  'bath_attendant',
  'cart_pusher',
  'merchant',
  'prefect',
  'engineer',
  'doctor',
  'scholar',
  'schoolchild',
  'actor',
  'gladiator',
  'lion_tamer',
  'missionary',
  'festival_dancer',
  'tax_collector',
  'priest',
  'legionary',
  'veles',
  'sagittarius',
  'eques',
  'sentinel',
  'raider',
  'rioter',
  'siege_ram',
  'imperial_legion',
];

function assertFinitePositions(root: THREE.Object3D, label: string) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const pos = obj.geometry.attributes.position;
      assert.ok(pos && pos.count > 0, `${label} mesh must have vertices`);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(
          Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
          `${label} vertex ${i} must be finite`,
        );
      }
    }
  });
}

describe('Procedural 3D walker meshes', () => {
  const mat = createHeadlessPalette();

  it('builds valid non-NaN groups with expected limbs and shadow disc scales for all 29 WalkerRoles', () => {
    assert.equal(ALL_ROLES.length, 29);

    for (const role of ALL_ROLES) {
      const g = createWalkerMesh(role, mat);
      assert.equal(g.userData.role, role, `${role} userData.role mismatch`);
      assertFinitePositions(g, role);

      assert.ok(g.getObjectByName('contactShadow'), `${role} must include named contactShadow node`);

      if (role !== 'siege_ram') {
        assert.ok(g.getObjectByName('body'), `${role} must include body node`);
        assert.ok(g.getObjectByName('leftLeg'), `${role} must include leftLeg`);
        assert.ok(g.getObjectByName('rightLeg'), `${role} must include rightLeg`);
        assert.ok(g.getObjectByName('leftArm'), `${role} must include leftArm`);
        assert.ok(g.getObjectByName('rightArm'), `${role} must include rightArm`);
      }

      if (role === 'eques') {
        for (const name of ['horseMount', 'horseLegFL', 'horseLegFR', 'horseLegBL', 'horseLegBR', 'horseHead', 'horseTail']) {
          assert.ok(g.getObjectByName(name), `eques must include ${name}`);
        }
        const shadow = g.getObjectByName('contactShadow') as THREE.Mesh;
        assert.ok(shadow.scale.z >= 1.8, `eques contactShadow scale.z must be >= 1.8, got ${shadow.scale.z}`);
      }

      if (role === 'cart_pusher' || role === 'merchant') {
        assert.ok(g.getObjectByName('walkerCart'), `${role} must include walkerCart`);
        assert.ok(g.getObjectByName('cartWheelL'), `${role} must include cartWheelL`);
        assert.ok(g.getObjectByName('cartWheelR'), `${role} must include cartWheelR`);
      }

      if (role === 'lion_tamer') {
        for (const name of ['lionCompanion', 'lionLegFL', 'lionLegFR', 'lionLegBL', 'lionLegBR', 'lionHead', 'lionTail']) {
          assert.ok(g.getObjectByName(name), `lion_tamer must include ${name}`);
        }
        const lionComp = g.getObjectByName('lionCompanion')!;
        let lionMeshCount = 0;
        lionComp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) lionMeshCount++;
        });
        assert.ok(lionMeshCount >= 18, `lion_tamer lionCompanion must be sculpted (>=18 meshes, got ${lionMeshCount})`);
      }

      if (role === 'schoolchild') {
        const body = g.getObjectByName('body')!;
        assert.ok(body.scale.y < 0.75, `schoolchild body must be child stature, got ${body.scale.y}`);
        assert.ok(g.getObjectByName('waxTablet'), 'schoolchild must carry waxTablet');
        const shadow = g.children.find(
          (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material === mat.contactShadow,
        );
        assert.ok(shadow, 'schoolchild must have contactShadow disc');
        assert.equal(shadow!.scale.y, 1, 'schoolchild shadowDisc Y scale must stay 1');
        assert.ok(shadow!.scale.x < 0.8, `schoolchild shadowDisc must be smaller than adult, got ${shadow!.scale.x}`);
      }

      if (role === 'market_trader' || role === 'market_buyer') {
        for (const prefix of ['marketHelper1', 'marketHelper2'] as const) {
          const helper = g.getObjectByName(prefix);
          assert.ok(helper, `${role} must include ${prefix}`);
          assert.ok(helper!.position.z < -0.3, `${role} ${prefix} must trail behind walker, got z=${helper!.position.z}`);
          assert.ok(helper!.scale.y < 0.7, `${role} ${prefix} must be child stature, got scale.y=${helper!.scale.y}`);
          for (const suffix of ['LegL', 'LegR', 'ArmL', 'ArmR', 'Basket']) {
            assert.ok(g.getObjectByName(`${prefix}${suffix}`), `${role} must include ${prefix}${suffix}`);
          }
        }
      }

      if (
        role === 'siege_ram' ||
        role === 'eques' ||
        role === 'cart_pusher' ||
        role === 'merchant' ||
        role === 'lion_tamer' ||
        role === 'market_trader' ||
        role === 'market_buyer'
      ) {
        const shadow = g.children.find(
          (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material === mat.contactShadow,
        );
        assert.ok(shadow, `${role} must have contactShadow disc`);
        assert.equal(shadow!.scale.y, 1, `${role} shadowDisc Y scale must stay 1 (rotated onto XZ plane)`);
        assert.ok(shadow!.scale.z > 1, `${role} shadowDisc Z scale must elongate (>1), got ${shadow!.scale.z}`);
      }
    }
  });
});
