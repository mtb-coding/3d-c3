import * as THREE from 'three';
import type { AnimalKind } from '../game/types';

// Shared cached geometries & materials for roaming province wildlife (lightweight, zero per-spawn leaks)
let _mats: Record<string, THREE.MeshStandardMaterial> | null = null;
function getMats(): Record<string, THREE.MeshStandardMaterial> {
  if (_mats) return _mats;
  _mats = {
    wool: new THREE.MeshStandardMaterial({ color: 0xeee8d8, roughness: 0.94, flatShading: true }),
    sheepFace: new THREE.MeshStandardMaterial({ color: 0x3b352f, roughness: 0.88 }),
    deerCoat: new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.88 }),
    deerBelly: new THREE.MeshStandardMaterial({ color: 0xe6d7bf, roughness: 0.9 }),
    antler: new THREE.MeshStandardMaterial({ color: 0xcab898, roughness: 0.8 }),
    boarCoat: new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.92, flatShading: true }),
    tusk: new THREE.MeshStandardMaterial({ color: 0xf2ead6, roughness: 0.5 }),
    wolfCoat: new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.9 }),
    wolfLight: new THREE.MeshStandardMaterial({ color: 0xb7bcc2, roughness: 0.9 }),
    gazelleCoat: new THREE.MeshStandardMaterial({ color: 0xc79558, roughness: 0.86 }),
    hoof: new THREE.MeshStandardMaterial({ color: 0x26221e, roughness: 0.85 }),
  };
  return _mats;
}

let _geos: Partial<Record<AnimalKind, Record<string, THREE.BufferGeometry>>> | null = null;
function getGeos(kind: AnimalKind): Record<string, THREE.BufferGeometry> {
  if (!_geos) _geos = {};
  if (_geos[kind]) return _geos[kind]!;
  const g: Record<string, THREE.BufferGeometry> = {};
  if (kind === 'sheep') {
    g.leg = new THREE.CylinderGeometry(0.038, 0.03, 0.28, 5);
    g.body = new THREE.DodecahedronGeometry(0.28, 1);
    g.woolBack = new THREE.DodecahedronGeometry(0.22, 0);
    g.head = new THREE.BoxGeometry(0.18, 0.17, 0.24);
    g.ear = new THREE.BoxGeometry(0.11, 0.05, 0.06);
  } else if (kind === 'boar') {
    g.leg = new THREE.CylinderGeometry(0.038, 0.03, 0.28, 5);
    g.body = new THREE.DodecahedronGeometry(0.26, 1);
    g.snout = new THREE.ConeGeometry(0.12, 0.24, 6);
    g.tusk = new THREE.ConeGeometry(0.022, 0.11, 4);
  } else if (kind === 'wolf') {
    g.leg = new THREE.CylinderGeometry(0.036, 0.028, 0.34, 5);
    g.body = new THREE.BoxGeometry(0.26, 0.24, 0.62);
    g.chest = new THREE.BoxGeometry(0.22, 0.18, 0.24);
    g.tail = new THREE.ConeGeometry(0.06, 0.32, 5);
    g.head = new THREE.BoxGeometry(0.17, 0.16, 0.26);
    g.ear = new THREE.ConeGeometry(0.04, 0.1, 4);
  } else {
    g.leg = new THREE.CylinderGeometry(0.032, 0.024, 0.44, 5);
    g.body = new THREE.BoxGeometry(0.26, 0.26, 0.64);
    g.tail = new THREE.BoxGeometry(0.08, 0.1, 0.08);
    g.neck = new THREE.CylinderGeometry(0.065, 0.09, 0.32, 6);
    g.head = new THREE.BoxGeometry(0.13, 0.13, 0.24);
    if (kind === 'deer') {
      g.antler = new THREE.CylinderGeometry(0.015, 0.02, 0.26, 4);
    } else {
      g.horn = new THREE.ConeGeometry(0.02, 0.24, 4);
    }
  }
  _geos[kind] = g;
  return g;
}

/** Build a lightweight articulated low-poly 3D wildlife mesh with named limbs & headGroup for walking/grazing animation. */
export function createAnimalMesh(kind: AnimalKind): THREE.Group {
  const m = getMats();
  const g = getGeos(kind);
  const root = new THREE.Group();
  root.userData.kind = kind;
  root.userData.sharedGeometries = true;

  const legGeo = g.leg;
  const legH = kind === 'deer' || kind === 'gazelle' ? 0.44 : kind === 'wolf' ? 0.34 : 0.28;
  const legMat =
    kind === 'sheep'
      ? m.sheepFace
      : kind === 'boar'
        ? m.hoof
        : kind === 'wolf'
          ? m.wolfCoat
          : kind === 'gazelle'
            ? m.gazelleCoat
            : m.deerCoat;

  const bodyY = legH + (kind === 'sheep' ? 0.16 : kind === 'boar' ? 0.14 : 0.15);
  const legSpreadX = kind === 'sheep' || kind === 'boar' ? 0.14 : 0.11;
  const legSpreadZ = kind === 'deer' || kind === 'wolf' || kind === 'gazelle' ? 0.22 : 0.18;

  const legDefs: [string, number, number][] = [
    ['legFL', -legSpreadX, legSpreadZ],
    ['legFR', legSpreadX, legSpreadZ],
    ['legBL', -legSpreadX, -legSpreadZ],
    ['legBR', legSpreadX, -legSpreadZ],
  ];
  for (const [name, lx, lz] of legDefs) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.name = name;
    leg.position.set(lx, legH * 0.5, lz);
    leg.castShadow = true;
    root.add(leg);
  }

  const headGroup = new THREE.Group();
  headGroup.name = 'headGroup';

  if (kind === 'sheep') {
    const body = new THREE.Mesh(g.body, m.wool);
    body.scale.set(0.95, 0.85, 1.32);
    body.position.set(0, bodyY, 0);
    body.castShadow = true;
    root.add(body);

    const woolBack = new THREE.Mesh(g.woolBack, m.wool);
    woolBack.position.set(0, bodyY + 0.05, -0.14);
    root.add(woolBack);

    headGroup.position.set(0, bodyY + 0.06, 0.34);
    const head = new THREE.Mesh(g.head, m.sheepFace);
    head.position.set(0, 0, 0.08);
    const earL = new THREE.Mesh(g.ear, m.sheepFace);
    earL.position.set(-0.11, 0.04, 0.02);
    earL.rotation.z = -0.35;
    const earR = earL.clone();
    earR.position.x = 0.11;
    earR.rotation.z = 0.35;
    headGroup.add(head, earL, earR);
    root.add(headGroup);
  } else if (kind === 'boar') {
    const body = new THREE.Mesh(g.body, m.boarCoat);
    body.scale.set(0.92, 0.82, 1.42);
    body.position.set(0, bodyY, 0);
    body.castShadow = true;
    root.add(body);

    headGroup.position.set(0, bodyY - 0.02, 0.34);
    const snout = new THREE.Mesh(g.snout, m.boarCoat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.02, 0.11);
    const tuskL = new THREE.Mesh(g.tusk, m.tusk);
    tuskL.position.set(-0.07, -0.04, 0.16);
    tuskL.rotation.set(0.5, 0, 0.4);
    const tuskR = tuskL.clone();
    tuskR.position.x = 0.07;
    tuskR.rotation.z = -0.4;
    headGroup.add(snout, tuskL, tuskR);
    root.add(headGroup);
  } else if (kind === 'wolf') {
    const body = new THREE.Mesh(g.body, m.wolfCoat);
    body.position.set(0, bodyY, 0);
    body.castShadow = true;
    root.add(body);

    const chest = new THREE.Mesh(g.chest, m.wolfLight);
    chest.position.set(0, bodyY - 0.04, 0.18);
    root.add(chest);

    const tail = new THREE.Mesh(g.tail, m.wolfCoat);
    tail.position.set(0, bodyY + 0.02, -0.4);
    tail.rotation.x = -0.9;
    root.add(tail);

    headGroup.position.set(0, bodyY + 0.12, 0.3);
    const head = new THREE.Mesh(g.head, m.wolfCoat);
    head.position.set(0, 0.02, 0.1);
    const earL = new THREE.Mesh(g.ear, m.wolfCoat);
    earL.position.set(-0.06, 0.13, 0.02);
    const earR = earL.clone();
    earR.position.x = 0.06;
    headGroup.add(head, earL, earR);
    root.add(headGroup);
  } else {
    // Deer or Gazelle
    const coat = kind === 'gazelle' ? m.gazelleCoat : m.deerCoat;
    const body = new THREE.Mesh(g.body, coat);
    body.position.set(0, bodyY, 0);
    body.castShadow = true;
    root.add(body);

    const tail = new THREE.Mesh(g.tail, m.deerBelly);
    tail.position.set(0, bodyY + 0.06, -0.34);
    root.add(tail);

    headGroup.position.set(0, bodyY + 0.1, 0.28);
    const neck = new THREE.Mesh(g.neck, coat);
    neck.position.set(0, 0.14, 0.05);
    neck.rotation.x = 0.25;
    const head = new THREE.Mesh(g.head, coat);
    head.position.set(0, 0.29, 0.14);
    headGroup.add(neck, head);

    if (kind === 'deer') {
      const antL = new THREE.Mesh(g.antler, m.antler);
      antL.position.set(-0.07, 0.44, 0.08);
      antL.rotation.set(-0.2, 0, 0.35);
      const antR = antL.clone();
      antR.position.x = 0.07;
      antR.rotation.z = -0.35;
      headGroup.add(antL, antR);
    } else {
      const hornL = new THREE.Mesh(g.horn, m.hoof);
      hornL.position.set(-0.045, 0.43, 0.08);
      hornL.rotation.x = -0.32;
      const hornR = hornL.clone();
      hornR.position.x = 0.045;
      headGroup.add(hornL, hornR);
    }
    root.add(headGroup);
  }

  return root;
}
