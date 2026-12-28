import * as THREE from 'three';
import type { AnimalKind } from '../game/types';

export interface LionMaterialSet {
  coat: THREE.Material;
  belly: THREE.Material;
  mane: THREE.Material;
  maneDark: THREE.Material;
  nose: THREE.Material;
  eye: THREE.Material;
  paw: THREE.Material;
}

export interface SculptedLionOptions {
  scale?: number;
  sharedGeos?: boolean;
  materials?: LionMaterialSet;
  pose?: 'standing' | 'lounging';
}

// Shared cached materials for roaming province wildlife & companion lions (zero per-spawn leaks)
let _mats: Record<string, THREE.Material> | null = null;
function getMats(): Record<string, THREE.Material> {
  if (_mats) return _mats;
  _mats = {
    wool: new THREE.MeshStandardMaterial({ color: 0xf0eadb, roughness: 0.94, flatShading: true }),
    woolShade: new THREE.MeshStandardMaterial({ color: 0xe2d9c5, roughness: 0.95, flatShading: true }),
    sheepFace: new THREE.MeshStandardMaterial({ color: 0x3b352f, roughness: 0.88 }),
    deerCoat: new THREE.MeshStandardMaterial({ color: 0x9b663b, roughness: 0.86, flatShading: true }),
    deerDark: new THREE.MeshStandardMaterial({ color: 0x6f4424, roughness: 0.88, flatShading: true }),
    deerBelly: new THREE.MeshStandardMaterial({ color: 0xeadcc6, roughness: 0.9, flatShading: true }),
    antler: new THREE.MeshStandardMaterial({ color: 0xd0be9c, roughness: 0.78 }),
    boarCoat: new THREE.MeshStandardMaterial({ color: 0x523b2c, roughness: 0.92, flatShading: true }),
    boarBristle: new THREE.MeshStandardMaterial({ color: 0x2b1f18, roughness: 0.96, flatShading: true }),
    boarSnout: new THREE.MeshStandardMaterial({ color: 0x7b5649, roughness: 0.84 }),
    tusk: new THREE.MeshStandardMaterial({ color: 0xf4ecd9, roughness: 0.45 }),
    wolfCoat: new THREE.MeshStandardMaterial({ color: 0x6d7278, roughness: 0.89, flatShading: true }),
    wolfDark: new THREE.MeshStandardMaterial({ color: 0x41454a, roughness: 0.91, flatShading: true }),
    wolfLight: new THREE.MeshStandardMaterial({ color: 0xc2c7cc, roughness: 0.9, flatShading: true }),
    gazelleCoat: new THREE.MeshStandardMaterial({ color: 0xc99455, roughness: 0.84, flatShading: true }),
    gazelleStripe: new THREE.MeshStandardMaterial({ color: 0x4a311c, roughness: 0.9 }),
    gazelleBelly: new THREE.MeshStandardMaterial({ color: 0xf1e6d2, roughness: 0.9 }),
    hoof: new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.82 }),
    eyeDark: new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.25 }),
    eyeAmber: new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28 }),
    lionCoat: new THREE.MeshStandardMaterial({ color: 0xcf9b48, roughness: 0.85, flatShading: true }),
    lionBelly: new THREE.MeshStandardMaterial({ color: 0xe8d09a, roughness: 0.9, flatShading: true }),
    lionMane: new THREE.MeshStandardMaterial({ color: 0x7c431c, roughness: 0.92, flatShading: true }),
    lionManeDark: new THREE.MeshStandardMaterial({ color: 0x4f270f, roughness: 0.95, flatShading: true }),
    lionNose: new THREE.MeshStandardMaterial({ color: 0x261b15, roughness: 0.65 }),
    lionPaw: new THREE.MeshStandardMaterial({ color: 0x996d36, roughness: 0.86, flatShading: true }),
    contactShadow: new THREE.MeshBasicMaterial({
      color: 0x1b1610,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  };
  return _mats;
}

function makeShadowDiscGeo(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(0.32, 12);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createAnimalGeos(kind: AnimalKind): Record<string, THREE.BufferGeometry> {
  const g: Record<string, THREE.BufferGeometry> = {
    shadow: makeShadowDiscGeo(),
    eye: new THREE.SphereGeometry(0.017, 6, 5),
    nose: new THREE.BoxGeometry(0.048, 0.036, 0.036),
  };
  if (kind === 'sheep') {
    g.legUpper = new THREE.CylinderGeometry(0.044, 0.034, 0.12, 6);
    g.legLower = new THREE.CylinderGeometry(0.032, 0.025, 0.11, 6);
    g.hoof = new THREE.BoxGeometry(0.052, 0.05, 0.068);
    g.barrel = new THREE.DodecahedronGeometry(0.24, 1);
    g.puff = new THREE.DodecahedronGeometry(0.18, 0);
    g.puffSmall = new THREE.DodecahedronGeometry(0.12, 0);
    g.tail = new THREE.DodecahedronGeometry(0.075, 0);
    g.head = new THREE.BoxGeometry(0.16, 0.15, 0.18);
    g.snout = new THREE.BoxGeometry(0.105, 0.09, 0.11);
    g.ear = new THREE.BoxGeometry(0.11, 0.042, 0.055);
  } else if (kind === 'boar') {
    g.legUpper = new THREE.CylinderGeometry(0.05, 0.038, 0.11, 6);
    g.legLower = new THREE.CylinderGeometry(0.036, 0.028, 0.1, 6);
    g.hoof = new THREE.BoxGeometry(0.058, 0.05, 0.076);
    g.chest = new THREE.DodecahedronGeometry(0.25, 1);
    g.barrel = new THREE.DodecahedronGeometry(0.22, 1);
    g.haunch = new THREE.DodecahedronGeometry(0.2, 1);
    g.ridge = new THREE.BoxGeometry(0.065, 0.085, 0.18);
    g.head = new THREE.BoxGeometry(0.2, 0.18, 0.22);
    g.snout = new THREE.CylinderGeometry(0.062, 0.082, 0.15, 6);
    g.snout.rotateX(Math.PI / 2);
    g.snoutDisc = new THREE.CylinderGeometry(0.064, 0.064, 0.03, 7);
    g.snoutDisc.rotateX(Math.PI / 2);
    g.tusk = new THREE.ConeGeometry(0.022, 0.13, 5);
    g.ear = new THREE.ConeGeometry(0.045, 0.1, 4);
    g.tailShaft = new THREE.CylinderGeometry(0.014, 0.018, 0.16, 5);
    g.tailTuft = new THREE.DodecahedronGeometry(0.036, 0);
  } else if (kind === 'wolf') {
    g.legUpper = new THREE.CylinderGeometry(0.048, 0.034, 0.16, 6);
    g.legLower = new THREE.CylinderGeometry(0.032, 0.024, 0.15, 6);
    g.paw = new THREE.BoxGeometry(0.054, 0.045, 0.082);
    g.chest = new THREE.BoxGeometry(0.27, 0.24, 0.28);
    g.barrel = new THREE.BoxGeometry(0.22, 0.2, 0.3);
    g.haunch = new THREE.BoxGeometry(0.24, 0.22, 0.22);
    g.hackle = new THREE.DodecahedronGeometry(0.15, 0);
    g.head = new THREE.BoxGeometry(0.18, 0.155, 0.18);
    g.cheek = new THREE.BoxGeometry(0.06, 0.08, 0.12);
    g.snout = new THREE.BoxGeometry(0.095, 0.082, 0.16);
    g.earOuter = new THREE.ConeGeometry(0.046, 0.115, 4);
    g.earInner = new THREE.ConeGeometry(0.024, 0.075, 4);
    g.tailBase = new THREE.CylinderGeometry(0.048, 0.036, 0.22, 6);
    g.tailTip = new THREE.ConeGeometry(0.048, 0.18, 6);
  } else if (kind === 'deer') {
    g.legUpper = new THREE.CylinderGeometry(0.044, 0.03, 0.2, 6);
    g.legLower = new THREE.CylinderGeometry(0.028, 0.022, 0.2, 6);
    g.hoof = new THREE.BoxGeometry(0.046, 0.05, 0.066);
    g.chest = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    g.barrel = new THREE.BoxGeometry(0.23, 0.23, 0.32);
    g.haunch = new THREE.BoxGeometry(0.25, 0.25, 0.23);
    g.belly = new THREE.BoxGeometry(0.19, 0.075, 0.48);
    g.rump = new THREE.BoxGeometry(0.19, 0.16, 0.06);
    g.neck = new THREE.CylinderGeometry(0.068, 0.098, 0.31, 7);
    g.throat = new THREE.BoxGeometry(0.08, 0.24, 0.07);
    g.head = new THREE.BoxGeometry(0.135, 0.13, 0.19);
    g.snout = new THREE.BoxGeometry(0.085, 0.075, 0.13);
    g.ear = new THREE.ConeGeometry(0.038, 0.125, 4);
    g.earInner = new THREE.ConeGeometry(0.02, 0.085, 4);
    g.antlerMain = new THREE.CylinderGeometry(0.015, 0.022, 0.26, 5);
    g.antlerTine = new THREE.CylinderGeometry(0.009, 0.014, 0.14, 4);
    g.tail = new THREE.BoxGeometry(0.075, 0.115, 0.065);
  } else {
    // Gazelle
    g.legUpper = new THREE.CylinderGeometry(0.036, 0.024, 0.21, 6);
    g.legLower = new THREE.CylinderGeometry(0.023, 0.018, 0.21, 6);
    g.hoof = new THREE.BoxGeometry(0.04, 0.045, 0.058);
    g.chest = new THREE.BoxGeometry(0.21, 0.22, 0.24);
    g.barrel = new THREE.BoxGeometry(0.185, 0.195, 0.3);
    g.haunch = new THREE.BoxGeometry(0.2, 0.22, 0.2);
    g.belly = new THREE.BoxGeometry(0.15, 0.07, 0.44);
    g.stripe = new THREE.BoxGeometry(0.018, 0.042, 0.42);
    g.rump = new THREE.BoxGeometry(0.16, 0.14, 0.055);
    g.neck = new THREE.CylinderGeometry(0.052, 0.076, 0.32, 7);
    g.head = new THREE.BoxGeometry(0.11, 0.11, 0.165);
    g.snout = new THREE.BoxGeometry(0.07, 0.065, 0.12);
    g.faceStripe = new THREE.BoxGeometry(0.018, 0.028, 0.13);
    g.ear = new THREE.ConeGeometry(0.03, 0.12, 4);
    g.hornLower = new THREE.CylinderGeometry(0.016, 0.021, 0.16, 5);
    g.hornUpper = new THREE.ConeGeometry(0.015, 0.14, 5);
    g.tail = new THREE.CylinderGeometry(0.015, 0.02, 0.16, 5);
  }
  return g;
}

const _geos: Partial<Record<AnimalKind, Record<string, THREE.BufferGeometry>>> = {};
function getGeos(kind: AnimalKind): Record<string, THREE.BufferGeometry> {
  if (!_geos[kind]) _geos[kind] = createAnimalGeos(kind);
  return _geos[kind]!;
}

function createLionGeos(): Record<string, THREE.BufferGeometry> {
  return {
    shadow: makeShadowDiscGeo(),
    chest: new THREE.BoxGeometry(0.32, 0.28, 0.29),
    waist: new THREE.BoxGeometry(0.24, 0.22, 0.28),
    haunch: new THREE.BoxGeometry(0.27, 0.25, 0.23),
    belly: new THREE.BoxGeometry(0.19, 0.07, 0.5),
    maneCrown: new THREE.DodecahedronGeometry(0.215, 1),
    maneRuff: new THREE.DodecahedronGeometry(0.245, 0),
    maneCheek: new THREE.DodecahedronGeometry(0.115, 0),
    maneBib: new THREE.ConeGeometry(0.145, 0.25, 7),
    skull: new THREE.BoxGeometry(0.19, 0.17, 0.17),
    brow: new THREE.BoxGeometry(0.17, 0.048, 0.08),
    muzzle: new THREE.BoxGeometry(0.115, 0.09, 0.12),
    whiskerPad: new THREE.BoxGeometry(0.125, 0.052, 0.065),
    chin: new THREE.BoxGeometry(0.085, 0.036, 0.075),
    nose: new THREE.BoxGeometry(0.056, 0.036, 0.032),
    eye: new THREE.SphereGeometry(0.019, 6, 5),
    earOuter: new THREE.CylinderGeometry(0.044, 0.048, 0.032, 7),
    earInner: new THREE.CylinderGeometry(0.025, 0.028, 0.036, 6),
    legUpper: new THREE.CylinderGeometry(0.056, 0.042, 0.145, 7),
    legLower: new THREE.CylinderGeometry(0.04, 0.034, 0.135, 7),
    paw: new THREE.BoxGeometry(0.082, 0.055, 0.105),
    tailSegA: new THREE.CylinderGeometry(0.016, 0.024, 0.22, 6),
    tailSegB: new THREE.CylinderGeometry(0.014, 0.018, 0.2, 6),
    tailTuft: new THREE.ConeGeometry(0.042, 0.115, 6),
  };
}

let _lionGeos: Record<string, THREE.BufferGeometry> | null = null;
function getLionGeos(shared: boolean): Record<string, THREE.BufferGeometry> {
  if (!shared) return createLionGeos();
  if (!_lionGeos) _lionGeos = createLionGeos();
  return _lionGeos;
}

function buildArticulatedLeg(
  name: string,
  lx: number,
  hipY: number,
  lz: number,
  upperGeo: THREE.BufferGeometry,
  lowerGeo: THREE.BufferGeometry,
  footGeo: THREE.BufferGeometry,
  upperMat: THREE.Material,
  lowerMat: THREE.Material,
  footMat: THREE.Material,
  upperH: number,
  lowerH: number,
  footH: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(lx, hipY, lz);

  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.position.y = -upperH * 0.5;
  upper.castShadow = true;

  const lower = new THREE.Mesh(lowerGeo, lowerMat);
  lower.position.set(0, -upperH - lowerH * 0.5, 0.006);
  lower.castShadow = true;

  const foot = new THREE.Mesh(footGeo, footMat);
  foot.position.set(0, -upperH - lowerH - footH * 0.5, 0.018);
  foot.castShadow = true;

  pivot.add(upper, lower, foot);
  return pivot;
}

/**
 * Builds a unified sculpted Roman lion with layered mane ruff, muzzle, ears, amber eyes,
 * hip-pivoted articulated legs with broad paws, and a curved tufted S-tail.
 * Set `sharedGeos: false` and pass `MaterialPalette` materials when embedding in static buildings.
 */
export function createSculptedLionMesh(options: SculptedLionOptions = {}): THREE.Group {
  const scale = options.scale ?? 1.0;
  const shared = options.sharedGeos !== false;
  const g = getLionGeos(shared);
  const m = getMats();
  const lm: LionMaterialSet = options.materials ?? {
    coat: m.lionCoat,
    belly: m.lionBelly,
    mane: m.lionMane,
    maneDark: m.lionManeDark,
    nose: m.lionNose,
    eye: m.eyeAmber,
    paw: m.lionPaw,
  };
  const lounging = options.pose === 'lounging';

  const root = new THREE.Group();
  root.userData.kind = 'lion';
  if (shared) root.userData.sharedGeometries = true;

  const body = new THREE.Group();
  body.name = 'animalBody';
  body.scale.setScalar(scale);

  const torsoY = lounging ? 0.145 : 0.36;
  const hipY = lounging ? 0.13 : 0.335;

  const chest = new THREE.Mesh(g.chest, lm.coat);
  chest.position.set(0, torsoY + 0.03, 0.16);
  chest.castShadow = true;
  const waist = new THREE.Mesh(g.waist, lm.coat);
  waist.position.set(0, torsoY + 0.018, -0.05);
  waist.castShadow = true;
  const haunch = new THREE.Mesh(g.haunch, lm.coat);
  haunch.position.set(0, torsoY + 0.022, -0.22);
  haunch.castShadow = true;
  const belly = new THREE.Mesh(g.belly, lm.belly);
  belly.position.set(0, torsoY - 0.088, -0.02);
  body.add(chest, waist, haunch, belly);

  const legSpecs: [string, number, number][] = [
    ['lionLegFL', -0.115, 0.21],
    ['lionLegFR', 0.115, 0.21],
    ['lionLegBL', -0.105, -0.23],
    ['lionLegBR', 0.105, -0.23],
  ];
  for (const [legName, lx, lz] of legSpecs) {
    const leg = buildArticulatedLeg(
      legName,
      lx,
      hipY,
      lz,
      g.legUpper,
      g.legLower,
      g.paw,
      lm.coat,
      lm.coat,
      lm.paw,
      0.145,
      0.135,
      0.055,
    );
    if (lounging) {
      if (legName.includes('F')) {
        leg.position.y = 0.082;
        leg.rotation.x = -1.4;
        leg.rotation.y = legName === 'lionLegFL' ? -0.1 : 0.1;
      } else {
        // Tuck hind legs neatly forward beside the haunches like a resting sphinx
        leg.position.set(lx * 1.4, 0.082, -0.22);
        leg.rotation.x = -1.36;
        leg.rotation.y = legName === 'lionLegBL' ? -0.12 : 0.12;
      }
    }
    body.add(leg);
  }

  // Sculpted proud head + layered mane ruff + whisker pads + amber eyes + ears
  const lionHead = new THREE.Group();
  lionHead.name = 'lionHead';
  lionHead.position.set(0, torsoY + 0.115, 0.295);
  if (lounging) lionHead.rotation.y = 0.22;

  const maneRuff = new THREE.Mesh(g.maneRuff, lm.maneDark);
  maneRuff.position.set(0, 0.005, -0.04);
  maneRuff.scale.set(1.0, 1.0, 0.88);
  maneRuff.castShadow = true;

  const maneCrown = new THREE.Mesh(g.maneCrown, lm.mane);
  maneCrown.position.set(0, 0.025, 0.01);
  maneCrown.scale.set(1.0, 1.04, 0.88);
  maneCrown.castShadow = true;

  const cheekL = new THREE.Mesh(g.maneCheek, lm.maneDark);
  cheekL.position.set(-0.145, -0.035, 0.02);
  const cheekR = new THREE.Mesh(g.maneCheek, lm.maneDark);
  cheekR.position.set(0.145, -0.035, 0.02);

  const maneBib = new THREE.Mesh(g.maneBib, lm.mane);
  maneBib.position.set(0, -0.155, 0.025);
  maneBib.rotation.x = Math.PI - 0.15;

  const skull = new THREE.Mesh(g.skull, lm.coat);
  skull.position.set(0, 0.015, 0.095);
  skull.castShadow = true;

  const brow = new THREE.Mesh(g.brow, lm.coat);
  brow.position.set(0, 0.072, 0.155);

  const muzzle = new THREE.Mesh(g.muzzle, lm.coat);
  muzzle.position.set(0, -0.025, 0.195);
  muzzle.castShadow = true;

  const whiskerPad = new THREE.Mesh(g.whiskerPad, lm.belly);
  whiskerPad.position.set(0, -0.044, 0.22);

  const chin = new THREE.Mesh(g.chin, lm.belly);
  chin.position.set(0, -0.078, 0.19);

  const nose = new THREE.Mesh(g.nose, lm.nose);
  nose.position.set(0, -0.008, 0.258);

  const eyeL = new THREE.Mesh(g.eye, lm.eye);
  eyeL.position.set(-0.056, 0.038, 0.18);
  const eyeR = new THREE.Mesh(g.eye, lm.eye);
  eyeR.position.set(0.056, 0.038, 0.18);

  const earL = new THREE.Mesh(g.earOuter, lm.coat);
  earL.rotation.x = Math.PI / 2;
  earL.position.set(-0.105, 0.168, 0.045);
  const earInnerL = new THREE.Mesh(g.earInner, lm.maneDark);
  earInnerL.rotation.x = Math.PI / 2;
  earInnerL.position.set(-0.105, 0.168, 0.052);
  const earR = new THREE.Mesh(g.earOuter, lm.coat);
  earR.rotation.x = Math.PI / 2;
  earR.position.set(0.105, 0.168, 0.045);
  const earInnerR = new THREE.Mesh(g.earInner, lm.maneDark);
  earInnerR.rotation.x = Math.PI / 2;
  earInnerR.position.set(0.105, 0.168, 0.052);

  lionHead.add(
    maneRuff,
    maneCrown,
    cheekL,
    cheekR,
    maneBib,
    skull,
    brow,
    muzzle,
    whiskerPad,
    chin,
    nose,
    eyeL,
    eyeR,
    earL,
    earInnerL,
    earR,
    earInnerR,
  );
  body.add(lionHead);

  // Curved S-tail with dark tuft
  const lionTail = new THREE.Group();
  lionTail.name = 'lionTail';
  lionTail.position.set(0, torsoY + 0.055, -0.325);
  const tailSegA = new THREE.Mesh(g.tailSegA, lm.coat);
  tailSegA.position.set(0, 0.035, -0.09);
  tailSegA.rotation.x = -1.1;
  const tailSegB = new THREE.Mesh(g.tailSegB, lm.coat);
  tailSegB.position.set(0, 0.145, -0.2);
  tailSegB.rotation.x = -0.35;
  const tailTuft = new THREE.Mesh(g.tailTuft, lm.maneDark);
  tailTuft.position.set(0, 0.255, -0.235);
  tailTuft.rotation.x = -0.2;
  if (lounging) {
    lionTail.rotation.set(1.25, 0.55, 0);
  }
  lionTail.add(tailSegA, tailSegB, tailTuft);
  body.add(lionTail);

  root.add(body);
  return root;
}

/** Build a sculpted, hip-pivoted low-poly 3D wildlife mesh with named limbs, headGroup, tailGroup & contactShadow. */
export function createAnimalMesh(kind: AnimalKind): THREE.Group {
  const m = getMats();
  const g = getGeos(kind);
  const root = new THREE.Group();
  root.userData.kind = kind;
  root.userData.sharedGeometries = true;

  // Grounding contact shadow disc
  const shadow = new THREE.Mesh(g.shadow, m.contactShadow);
  shadow.name = 'contactShadow';
  shadow.position.y = 0.024;
  if (kind === 'deer' || kind === 'gazelle') shadow.scale.set(0.92, 1, 1.38);
  else if (kind === 'wolf') shadow.scale.set(0.95, 1, 1.36);
  else shadow.scale.set(1.0, 1, 1.24);
  root.add(shadow);

  const animalBody = new THREE.Group();
  animalBody.name = 'animalBody';
  root.add(animalBody);

  const headGroup = new THREE.Group();
  headGroup.name = 'headGroup';
  const tailGroup = new THREE.Group();
  tailGroup.name = 'tailGroup';

  if (kind === 'sheep') {
    const hipY = 0.275;
    const bodyY = 0.39;
    const legSpecs: [string, number, number][] = [
      ['legFL', -0.125, 0.175],
      ['legFR', 0.125, 0.175],
      ['legBL', -0.125, -0.175],
      ['legBR', 0.125, -0.175],
    ];
    for (const [name, lx, lz] of legSpecs) {
      animalBody.add(
        buildArticulatedLeg(name, lx, hipY, lz, g.legUpper, g.legLower, g.hoof, m.sheepFace, m.sheepFace, m.hoof, 0.12, 0.11, 0.05),
      );
    }

    const barrel = new THREE.Mesh(g.barrel, m.wool);
    barrel.scale.set(0.96, 0.88, 1.34);
    barrel.position.set(0, bodyY, 0);
    barrel.castShadow = true;
    const chestPuff = new THREE.Mesh(g.puff, m.wool);
    chestPuff.position.set(0, bodyY + 0.02, 0.2);
    const rumpPuff = new THREE.Mesh(g.puff, m.woolShade);
    rumpPuff.position.set(0, bodyY + 0.03, -0.2);
    const topPuff = new THREE.Mesh(g.puff, m.wool);
    topPuff.scale.set(1.08, 0.72, 1.25);
    topPuff.position.set(0, bodyY + 0.11, -0.02);
    animalBody.add(barrel, chestPuff, rumpPuff, topPuff);

    tailGroup.position.set(0, bodyY + 0.03, -0.34);
    const tail = new THREE.Mesh(g.tail, m.woolShade);
    tail.position.set(0, -0.02, -0.04);
    tailGroup.add(tail);
    animalBody.add(tailGroup);

    headGroup.position.set(0, bodyY + 0.09, 0.31);
    const head = new THREE.Mesh(g.head, m.sheepFace);
    head.position.set(0, 0, 0.075);
    head.castShadow = true;
    const snout = new THREE.Mesh(g.snout, m.sheepFace);
    snout.position.set(0, -0.028, 0.175);
    const woolCap = new THREE.Mesh(g.puffSmall, m.wool);
    woolCap.scale.set(0.92, 0.65, 0.82);
    woolCap.position.set(0, 0.095, 0.04);
    const eyeL = new THREE.Mesh(g.eye, m.eyeDark);
    eyeL.position.set(-0.072, 0.02, 0.125);
    const eyeR = new THREE.Mesh(g.eye, m.eyeDark);
    eyeR.position.set(0.072, 0.02, 0.125);
    const earL = new THREE.Mesh(g.ear, m.sheepFace);
    earL.position.set(-0.115, 0.032, 0.03);
    earL.rotation.z = -0.45;
    const earR = new THREE.Mesh(g.ear, m.sheepFace);
    earR.position.set(0.115, 0.032, 0.03);
    earR.rotation.z = 0.45;
    headGroup.add(head, snout, woolCap, eyeL, eyeR, earL, earR);
    animalBody.add(headGroup);
  } else if (kind === 'boar') {
    const hipY = 0.255;
    const bodyY = 0.36;
    const legSpecs: [string, number, number][] = [
      ['legFL', -0.135, 0.18],
      ['legFR', 0.135, 0.18],
      ['legBL', -0.125, -0.185],
      ['legBR', 0.125, -0.185],
    ];
    for (const [name, lx, lz] of legSpecs) {
      animalBody.add(
        buildArticulatedLeg(name, lx, hipY, lz, g.legUpper, g.legLower, g.hoof, m.boarCoat, m.hoof, m.hoof, 0.11, 0.1, 0.05),
      );
    }

    const chest = new THREE.Mesh(g.chest, m.boarCoat);
    chest.scale.set(0.95, 0.92, 1.0);
    chest.position.set(0, bodyY + 0.02, 0.14);
    chest.castShadow = true;
    const barrel = new THREE.Mesh(g.barrel, m.boarCoat);
    barrel.scale.set(0.9, 0.85, 1.08);
    barrel.position.set(0, bodyY, -0.05);
    barrel.castShadow = true;
    const haunch = new THREE.Mesh(g.haunch, m.boarCoat);
    haunch.position.set(0, bodyY - 0.02, -0.2);
    const ridgeA = new THREE.Mesh(g.ridge, m.boarBristle);
    ridgeA.position.set(0, bodyY + 0.21, 0.12);
    const ridgeB = new THREE.Mesh(g.ridge, m.boarBristle);
    ridgeB.position.set(0, bodyY + 0.19, -0.06);
    animalBody.add(chest, barrel, haunch, ridgeA, ridgeB);

    tailGroup.position.set(0, bodyY + 0.03, -0.35);
    const tailShaft = new THREE.Mesh(g.tailShaft, m.boarBristle);
    tailShaft.position.set(0, -0.04, -0.05);
    tailShaft.rotation.x = 0.65;
    const tailTuft = new THREE.Mesh(g.tailTuft, m.boarBristle);
    tailTuft.position.set(0, -0.095, -0.11);
    tailGroup.add(tailShaft, tailTuft);
    animalBody.add(tailGroup);

    headGroup.position.set(0, bodyY + 0.0, 0.295);
    const head = new THREE.Mesh(g.head, m.boarCoat);
    head.position.set(0, 0, 0.08);
    head.castShadow = true;
    const snout = new THREE.Mesh(g.snout, m.boarCoat);
    snout.position.set(0, -0.042, 0.205);
    const snoutDisc = new THREE.Mesh(g.snoutDisc, m.boarSnout);
    snoutDisc.position.set(0, -0.042, 0.285);
    const tuskL = new THREE.Mesh(g.tusk, m.tusk);
    tuskL.position.set(-0.072, -0.05, 0.22);
    tuskL.rotation.set(0.35, 0, 0.55);
    const tuskR = new THREE.Mesh(g.tusk, m.tusk);
    tuskR.position.set(0.072, -0.05, 0.22);
    tuskR.rotation.set(0.35, 0, -0.55);
    const earL = new THREE.Mesh(g.ear, m.boarBristle);
    earL.position.set(-0.082, 0.115, 0.02);
    earL.rotation.set(-0.15, 0, 0.3);
    const earR = new THREE.Mesh(g.ear, m.boarBristle);
    earR.position.set(0.082, 0.115, 0.02);
    earR.rotation.set(-0.15, 0, -0.3);
    const eyeL = new THREE.Mesh(g.eye, m.eyeDark);
    eyeL.position.set(-0.088, 0.032, 0.14);
    const eyeR = new THREE.Mesh(g.eye, m.eyeDark);
    eyeR.position.set(0.088, 0.032, 0.14);
    headGroup.add(head, snout, snoutDisc, tuskL, tuskR, earL, earR, eyeL, eyeR);
    animalBody.add(headGroup);
  } else if (kind === 'wolf') {
    const hipY = 0.35;
    const bodyY = 0.43;
    const legSpecs: [string, number, number][] = [
      ['legFL', -0.105, 0.215],
      ['legFR', 0.105, 0.215],
      ['legBL', -0.1, -0.225],
      ['legBR', 0.1, -0.225],
    ];
    for (const [name, lx, lz] of legSpecs) {
      animalBody.add(
        buildArticulatedLeg(name, lx, hipY, lz, g.legUpper, g.legLower, g.paw, m.wolfCoat, m.wolfLight, m.wolfLight, 0.16, 0.15, 0.045),
      );
    }

    const chest = new THREE.Mesh(g.chest, m.wolfCoat);
    chest.position.set(0, bodyY + 0.005, 0.17);
    chest.castShadow = true;
    const hackle = new THREE.Mesh(g.hackle, m.wolfLight);
    hackle.scale.set(1.0, 0.9, 0.85);
    hackle.position.set(0, bodyY - 0.02, 0.25);
    const barrel = new THREE.Mesh(g.barrel, m.wolfCoat);
    barrel.scale.y = 1.08;
    barrel.position.set(0, bodyY + 0.01, -0.04);
    barrel.castShadow = true;
    const haunch = new THREE.Mesh(g.haunch, m.wolfCoat);
    haunch.position.set(0, bodyY + 0.005, -0.21);
    animalBody.add(chest, hackle, barrel, haunch);

    tailGroup.position.set(0, bodyY + 0.02, -0.315);
    const tailBase = new THREE.Mesh(g.tailBase, m.wolfCoat);
    tailBase.position.set(0, -0.04, -0.1);
    tailBase.rotation.x = 1.15;
    const tailTip = new THREE.Mesh(g.tailTip, m.wolfDark);
    tailTip.position.set(0, -0.115, -0.25);
    tailTip.rotation.x = -1.92;
    tailGroup.add(tailBase, tailTip);
    animalBody.add(tailGroup);

    headGroup.position.set(0, bodyY + 0.115, 0.285);
    const head = new THREE.Mesh(g.head, m.wolfCoat);
    head.position.set(0, 0.02, 0.07);
    head.castShadow = true;
    const cheekL = new THREE.Mesh(g.cheek, m.wolfLight);
    cheekL.position.set(-0.088, -0.01, 0.06);
    const cheekR = new THREE.Mesh(g.cheek, m.wolfLight);
    cheekR.position.set(0.088, -0.01, 0.06);
    const snout = new THREE.Mesh(g.snout, m.wolfDark);
    snout.position.set(0, -0.012, 0.19);
    const nose = new THREE.Mesh(g.nose, m.eyeDark);
    nose.position.set(0, 0.006, 0.27);
    const eyeL = new THREE.Mesh(g.eye, m.eyeAmber);
    eyeL.position.set(-0.056, 0.042, 0.155);
    const eyeR = new THREE.Mesh(g.eye, m.eyeAmber);
    eyeR.position.set(0.056, 0.042, 0.155);
    const earL = new THREE.Mesh(g.earOuter, m.wolfDark);
    earL.position.set(-0.068, 0.135, 0.04);
    earL.rotation.z = 0.14;
    const earIL = new THREE.Mesh(g.earInner, m.wolfLight);
    earIL.position.set(-0.065, 0.125, 0.055);
    earIL.rotation.z = 0.14;
    const earR = new THREE.Mesh(g.earOuter, m.wolfDark);
    earR.position.set(0.068, 0.135, 0.04);
    earR.rotation.z = -0.14;
    const earIR = new THREE.Mesh(g.earInner, m.wolfLight);
    earIR.position.set(0.065, 0.125, 0.055);
    earIR.rotation.z = -0.14;
    headGroup.add(head, cheekL, cheekR, snout, nose, eyeL, eyeR, earL, earIL, earR, earIR);
    animalBody.add(headGroup);
  } else if (kind === 'deer') {
    const hipY = 0.445;
    const bodyY = 0.54;
    const legSpecs: [string, number, number][] = [
      ['legFL', -0.105, 0.23],
      ['legFR', 0.105, 0.23],
      ['legBL', -0.1, -0.23],
      ['legBR', 0.1, -0.23],
    ];
    for (const [name, lx, lz] of legSpecs) {
      animalBody.add(
        buildArticulatedLeg(name, lx, hipY, lz, g.legUpper, g.legLower, g.hoof, m.deerCoat, m.deerDark, m.hoof, 0.2, 0.2, 0.05),
      );
    }

    const chest = new THREE.Mesh(g.chest, m.deerCoat);
    chest.position.set(0, bodyY + 0.005, 0.19);
    chest.castShadow = true;
    const barrel = new THREE.Mesh(g.barrel, m.deerCoat);
    barrel.scale.y = 1.06;
    barrel.position.set(0, bodyY + 0.012, -0.02);
    barrel.castShadow = true;
    const haunch = new THREE.Mesh(g.haunch, m.deerCoat);
    haunch.position.set(0, bodyY + 0.005, -0.22);
    const belly = new THREE.Mesh(g.belly, m.deerBelly);
    belly.position.set(0, bodyY - 0.1, 0);
    const rump = new THREE.Mesh(g.rump, m.deerBelly);
    rump.position.set(0, bodyY - 0.01, -0.34);
    animalBody.add(chest, barrel, haunch, belly, rump);

    tailGroup.position.set(0, bodyY + 0.055, -0.355);
    const tail = new THREE.Mesh(g.tail, m.deerBelly);
    tail.position.set(0, -0.02, -0.02);
    tail.rotation.x = 0.25;
    tailGroup.add(tail);
    animalBody.add(tailGroup);

    headGroup.position.set(0, bodyY + 0.09, 0.265);
    const neck = new THREE.Mesh(g.neck, m.deerCoat);
    neck.position.set(0, 0.135, 0.055);
    neck.rotation.x = 0.28;
    neck.castShadow = true;
    const throat = new THREE.Mesh(g.throat, m.deerBelly);
    throat.position.set(0, 0.11, 0.115);
    throat.rotation.x = 0.28;
    const head = new THREE.Mesh(g.head, m.deerCoat);
    head.position.set(0, 0.285, 0.135);
    head.castShadow = true;
    const snout = new THREE.Mesh(g.snout, m.deerDark);
    snout.position.set(0, 0.262, 0.255);
    const nose = new THREE.Mesh(g.nose, m.hoof);
    nose.position.set(0, 0.268, 0.315);
    const eyeL = new THREE.Mesh(g.eye, m.eyeDark);
    eyeL.position.set(-0.062, 0.305, 0.19);
    const eyeR = new THREE.Mesh(g.eye, m.eyeDark);
    eyeR.position.set(0.062, 0.305, 0.19);
    const earL = new THREE.Mesh(g.ear, m.deerCoat);
    earL.position.set(-0.088, 0.35, 0.075);
    earL.rotation.set(-0.25, 0, 0.55);
    const earIL = new THREE.Mesh(g.earInner, m.deerBelly);
    earIL.position.set(-0.084, 0.345, 0.088);
    earIL.rotation.set(-0.25, 0, 0.55);
    const earR = new THREE.Mesh(g.ear, m.deerCoat);
    earR.position.set(0.088, 0.35, 0.075);
    earR.rotation.set(-0.25, 0, -0.55);
    const earIR = new THREE.Mesh(g.earInner, m.deerBelly);
    earIR.position.set(0.084, 0.345, 0.088);
    earIR.rotation.set(-0.25, 0, -0.55);
    headGroup.add(neck, throat, head, snout, nose, eyeL, eyeR, earL, earIL, earR, earIR);

    // Branched stag antlers (swept main beams + brow tines + upper forks)
    for (const side of [-1, 1] as const) {
      const mainBeam = new THREE.Mesh(g.antlerMain, m.antler);
      mainBeam.position.set(side * 0.085, 0.435, 0.09);
      mainBeam.rotation.set(-0.32, 0, side * -0.42);
      const browTine = new THREE.Mesh(g.antlerTine, m.antler);
      browTine.position.set(side * 0.085, 0.415, 0.165);
      browTine.rotation.set(0.75, 0, side * -0.2);
      const upperFork = new THREE.Mesh(g.antlerTine, m.antler);
      upperFork.position.set(side * 0.155, 0.54, 0.04);
      upperFork.rotation.set(-0.1, 0, side * -0.18);
      const rearTine = new THREE.Mesh(g.antlerTine, m.antler);
      rearTine.position.set(side * 0.145, 0.505, -0.01);
      rearTine.rotation.set(-0.85, 0, side * -0.5);
      headGroup.add(mainBeam, browTine, upperFork, rearTine);
    }
    animalBody.add(headGroup);
  } else {
    // Gazelle
    const hipY = 0.46;
    const bodyY = 0.53;
    const legSpecs: [string, number, number][] = [
      ['legFL', -0.088, 0.22],
      ['legFR', 0.088, 0.22],
      ['legBL', -0.085, -0.22],
      ['legBR', 0.085, -0.22],
    ];
    for (const [name, lx, lz] of legSpecs) {
      animalBody.add(
        buildArticulatedLeg(name, lx, hipY, lz, g.legUpper, g.legLower, g.hoof, m.gazelleCoat, m.gazelleBelly, m.hoof, 0.21, 0.21, 0.045),
      );
    }

    const chest = new THREE.Mesh(g.chest, m.gazelleCoat);
    chest.position.set(0, bodyY + 0.004, 0.18);
    chest.castShadow = true;
    const barrel = new THREE.Mesh(g.barrel, m.gazelleCoat);
    barrel.scale.y = 1.07;
    barrel.position.set(0, bodyY + 0.01, -0.02);
    barrel.castShadow = true;
    const haunch = new THREE.Mesh(g.haunch, m.gazelleCoat);
    haunch.position.set(0, bodyY + 0.004, -0.21);
    const belly = new THREE.Mesh(g.belly, m.gazelleBelly);
    belly.position.set(0, bodyY - 0.088, -0.01);
    const stripeL = new THREE.Mesh(g.stripe, m.gazelleStripe);
    stripeL.position.set(-0.1, bodyY - 0.032, -0.01);
    const stripeR = new THREE.Mesh(g.stripe, m.gazelleStripe);
    stripeR.position.set(0.1, bodyY - 0.032, -0.01);
    const rump = new THREE.Mesh(g.rump, m.gazelleBelly);
    rump.position.set(0, bodyY - 0.008, -0.32);
    animalBody.add(chest, barrel, haunch, belly, stripeL, stripeR, rump);

    tailGroup.position.set(0, bodyY + 0.03, -0.33);
    const tail = new THREE.Mesh(g.tail, m.gazelleStripe);
    tail.position.set(0, -0.055, -0.025);
    tail.rotation.x = 0.28;
    tailGroup.add(tail);
    animalBody.add(tailGroup);

    headGroup.position.set(0, bodyY + 0.085, 0.255);
    const neck = new THREE.Mesh(g.neck, m.gazelleCoat);
    neck.position.set(0, 0.145, 0.04);
    neck.rotation.x = 0.2;
    neck.castShadow = true;
    const head = new THREE.Mesh(g.head, m.gazelleCoat);
    head.position.set(0, 0.3, 0.11);
    head.castShadow = true;
    const snout = new THREE.Mesh(g.snout, m.gazelleBelly);
    snout.position.set(0, 0.278, 0.22);
    const nose = new THREE.Mesh(g.nose, m.hoof);
    nose.position.set(0, 0.282, 0.275);
    const fStripeL = new THREE.Mesh(g.faceStripe, m.gazelleStripe);
    fStripeL.position.set(-0.044, 0.296, 0.175);
    const fStripeR = new THREE.Mesh(g.faceStripe, m.gazelleStripe);
    fStripeR.position.set(0.044, 0.296, 0.175);
    const eyeL = new THREE.Mesh(g.eye, m.eyeDark);
    eyeL.position.set(-0.052, 0.315, 0.155);
    const eyeR = new THREE.Mesh(g.eye, m.eyeDark);
    eyeR.position.set(0.052, 0.315, 0.155);
    const earL = new THREE.Mesh(g.ear, m.gazelleCoat);
    earL.position.set(-0.068, 0.36, 0.05);
    earL.rotation.set(-0.2, 0, 0.48);
    const earR = new THREE.Mesh(g.ear, m.gazelleCoat);
    earR.position.set(0.068, 0.36, 0.05);
    earR.rotation.set(-0.2, 0, -0.48);
    headGroup.add(neck, head, snout, nose, fStripeL, fStripeR, eyeL, eyeR, earL, earR);

    // 2-segment curved lyre horns
    for (const side of [-1, 1] as const) {
      const hornLower = new THREE.Mesh(g.hornLower, m.hoof);
      hornLower.position.set(side * 0.042, 0.41, 0.065);
      hornLower.rotation.set(-0.48, 0, side * -0.18);
      const hornUpper = new THREE.Mesh(g.hornUpper, m.hoof);
      hornUpper.position.set(side * 0.065, 0.52, -0.005);
      hornUpper.rotation.set(-0.1, 0, side * 0.16);
      headGroup.add(hornLower, hornUpper);
    }
    animalBody.add(headGroup);
  }

  return root;
}
