import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  addColumns,
  addRibbedDome,
  addSmokePuff,
  addWindowRow,
  box,
  cone,
  cyl,
  dome,
  hipRoof,
  pitchedRoof,
  romanArchWall,
} from './archHelpers';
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

function assertValidGeometries(root: THREE.Object3D, label: string): number {
  let meshCount = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount++;
      const pos = obj.geometry.attributes.position;
      assert.ok(pos && pos.count > 0, `${label} must produce non-empty vertex positions`);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(
          Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
          `${label} vertex ${i} must be finite`,
        );
      }
    }
  });
  assert.ok(meshCount > 0, `${label} must create at least one mesh`);
  return meshCount;
}

describe('Procedural architectural helpers', () => {
  const mat = createHeadlessPalette();

  it('builds valid finite geometry primitives and roof/arch builders', () => {
    assertValidGeometries(box(1.5, 2.0, 1.2, mat.travertine, 0, 1, 0), 'box');
    assertValidGeometries(cyl(0.4, 0.5, 2.0, 10, mat.marble), 'cyl');
    assertValidGeometries(cone(0.8, 1.5, 8, mat.terracotta), 'cone');
    assertValidGeometries(dome(1.2, mat.marble), 'dome');
    assertValidGeometries(pitchedRoof(2.0, 0.8, 3.0, mat.terracotta, 2.0), 'pitchedRoof');
    assertValidGeometries(hipRoof(2.2, 0.9, 2.6, mat.terracotta, 2.0), 'hipRoof');
    assertValidGeometries(romanArchWall(2.4, 2.0, 0.8, 1.1, 1.3, mat.travertine), 'romanArchWall');

    const cols = new THREE.Group();
    addColumns(cols, [[-1, 0], [0, 0], [1, 0]], 1.6, 0.14, 0, mat.marble, mat.travertine);
    assertValidGeometries(cols, 'addColumns');

    const ribbed = new THREE.Group();
    addRibbedDome(ribbed, mat, 1.4, 0, 1.0, 0, mat.copperPatina, mat.gold);
    assertValidGeometries(ribbed, 'addRibbedDome');

    const wins = new THREE.Group();
    addWindowRow(wins, mat, 3, 1.6, 1.2, 0.9, 'z+');
    assertValidGeometries(wins, 'addWindowRow');

    const smoke = new THREE.Group();
    addSmokePuff(smoke, mat, 0, 2.5, 0, 0.2);
    assertValidGeometries(smoke, 'addSmokePuff');
    assert.ok(smoke.getObjectByName('smokePuff'), 'addSmokePuff must name node smokePuff');
  });
});
