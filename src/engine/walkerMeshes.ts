import * as THREE from 'three';
import type { WalkerRole } from '../game/types';
import type { MaterialPalette } from './materials';
import { createSculptedLionMesh } from './animalMeshes';

const sharedGeos = {
  shadowDisc: new THREE.CircleGeometry(0.32, 12),
  // Articulated Roman body proportions (~0.92 world units tall)
  torsoCore: new THREE.CylinderGeometry(0.115, 0.135, 0.28, 10),
  tunicSkirt: new THREE.CylinderGeometry(0.125, 0.165, 0.19, 10),
  belt: new THREE.CylinderGeometry(0.132, 0.132, 0.045, 10),
  chestPlate: new THREE.CylinderGeometry(0.128, 0.122, 0.22, 10),
  shoulderGuard: new THREE.SphereGeometry(0.068, 8, 6),
  neck: new THREE.CylinderGeometry(0.042, 0.048, 0.06, 8),
  head: new THREE.SphereGeometry(0.095, 12, 10),
  hairCap: new THREE.SphereGeometry(0.102, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58),
  nose: new THREE.BoxGeometry(0.024, 0.032, 0.034),
  legUpper: new THREE.CylinderGeometry(0.042, 0.036, 0.14, 7),
  legLower: new THREE.CylinderGeometry(0.034, 0.028, 0.13, 7),
  sandal: new THREE.BoxGeometry(0.066, 0.034, 0.115),
  armUpper: new THREE.CylinderGeometry(0.034, 0.029, 0.13, 7),
  armLower: new THREE.CylinderGeometry(0.027, 0.024, 0.12, 7),
  hand: new THREE.SphereGeometry(0.028, 6, 6),
  helmet: new THREE.SphereGeometry(0.11, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
  helmetConical: new THREE.ConeGeometry(0.106, 0.17, 10),
  helmetBrim: new THREE.CylinderGeometry(0.122, 0.126, 0.022, 10),
  plume: new THREE.BoxGeometry(0.042, 0.1, 0.2),
  togaSash: new THREE.BoxGeometry(0.075, 0.34, 0.22),
  shieldRect: new THREE.BoxGeometry(0.048, 0.36, 0.24),
  shieldRound: new THREE.CylinderGeometry(0.15, 0.15, 0.035, 12),
  shieldOval: new THREE.CylinderGeometry(0.135, 0.135, 0.032, 12),
  spear: new THREE.CylinderGeometry(0.015, 0.015, 0.72, 6),
  spearTip: new THREE.ConeGeometry(0.03, 0.1, 5),
  lance: new THREE.CylinderGeometry(0.016, 0.02, 1.15, 6),
  javelin: new THREE.CylinderGeometry(0.011, 0.011, 0.56, 5),
  javelinTip: new THREE.ConeGeometry(0.022, 0.08, 4),
  swordBlade: new THREE.BoxGeometry(0.032, 0.28, 0.014),
  // Velites wolfskin pelt & hood
  wolfHood: new THREE.SphereGeometry(0.116, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
  wolfEar: new THREE.ConeGeometry(0.028, 0.068, 4),
  wolfCape: new THREE.ConeGeometry(0.175, 0.38, 8),
  // Sagittarii quiver, arrows & composite recurve bow
  quiver: new THREE.CylinderGeometry(0.036, 0.03, 0.26, 7),
  arrowShaft: new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5),
  arrowFletch: new THREE.BoxGeometry(0.022, 0.045, 0.01),
  bowLimb: new THREE.BoxGeometry(0.024, 0.23, 0.018),
  bowTip: new THREE.BoxGeometry(0.02, 0.12, 0.016),
  bowGrip: new THREE.CylinderGeometry(0.02, 0.02, 0.09, 6),
  bowString: new THREE.CylinderGeometry(0.004, 0.004, 0.52, 4),
  // Equites sculpted Roman warhorse parts
  horseChest: new THREE.BoxGeometry(0.28, 0.26, 0.3),
  horseBarrel: new THREE.BoxGeometry(0.25, 0.24, 0.38),
  horseHaunch: new THREE.BoxGeometry(0.27, 0.26, 0.26),
  horseNeck: new THREE.CylinderGeometry(0.072, 0.105, 0.34, 8),
  horseMane: new THREE.BoxGeometry(0.042, 0.28, 0.09),
  horseHead: new THREE.BoxGeometry(0.13, 0.125, 0.22),
  horseMuzzle: new THREE.BoxGeometry(0.09, 0.088, 0.14),
  horseEar: new THREE.ConeGeometry(0.028, 0.09, 4),
  horseEye: new THREE.SphereGeometry(0.016, 6, 5),
  horseBridle: new THREE.BoxGeometry(0.138, 0.026, 0.032),
  horseLegUpper: new THREE.CylinderGeometry(0.048, 0.034, 0.19, 7),
  horseLegLower: new THREE.CylinderGeometry(0.03, 0.024, 0.18, 6),
  horseHoof: new THREE.BoxGeometry(0.056, 0.05, 0.072),
  horseTailA: new THREE.CylinderGeometry(0.024, 0.032, 0.22, 6),
  horseTailB: new THREE.ConeGeometry(0.04, 0.22, 6),
  saddleCloth: new THREE.BoxGeometry(0.295, 0.17, 0.34),
  saddleTrim: new THREE.BoxGeometry(0.305, 0.034, 0.35),
  saddleSeat: new THREE.BoxGeometry(0.22, 0.06, 0.22),
  cavalryCape: new THREE.BoxGeometry(0.24, 0.34, 0.032),
  bucket: new THREE.CylinderGeometry(0.075, 0.058, 0.12, 8),
  basket: new THREE.CylinderGeometry(0.14, 0.095, 0.13, 10),
  scroll: new THREE.CylinderGeometry(0.025, 0.025, 0.18, 7),
  pack: new THREE.BoxGeometry(0.18, 0.2, 0.12),
  cartFrame: new THREE.BoxGeometry(0.32, 0.14, 0.4),
  cartHandle: new THREE.CylinderGeometry(0.016, 0.016, 0.36, 6),
  cartWheel: new THREE.CylinderGeometry(0.12, 0.12, 0.036, 12),
  cartCargo: new THREE.CylinderGeometry(0.075, 0.06, 0.2, 8),
  cloak: new THREE.ConeGeometry(0.175, 0.36, 9),
  torchFlame: new THREE.ConeGeometry(0.065, 0.18, 6),
  ramRoof: new THREE.BoxGeometry(0.64, 0.36, 0.96),
  ramBeam: new THREE.CylinderGeometry(0.085, 0.095, 1.24, 8),
  wreath: new THREE.TorusGeometry(0.105, 0.024, 6, 12),
  waxTablet: new THREE.BoxGeometry(0.085, 0.115, 0.022),
  waxTabletFace: new THREE.BoxGeometry(0.068, 0.095, 0.025),
  basketProduce: new THREE.SphereGeometry(0.052, 7, 6),
};

sharedGeos.shadowDisc.rotateX(-Math.PI / 2);
sharedGeos.shieldRound.rotateZ(Math.PI / 2);
sharedGeos.shieldOval.rotateZ(Math.PI / 2);
sharedGeos.shieldOval.scale(1, 1.28, 0.86);
sharedGeos.cartWheel.rotateZ(Math.PI / 2);
sharedGeos.cartHandle.rotateX(Math.PI / 2);
sharedGeos.ramBeam.rotateX(Math.PI / 2);
sharedGeos.wreath.rotateX(Math.PI / 2);

const tunicColors: Record<WalkerRole, number> = {
  immigrant: 0xd4c2a3,
  emigrant: 0x6e5f52,
  labor_seeker: 0x8f7e68,
  market_trader: 0x2f7d55,
  market_buyer: 0x4b8a6b,
  bath_attendant: 0x3b8ea5,
  cart_pusher: 0x9c7648,
  merchant: 0xb87a24,
  prefect: 0xb02222,
  engineer: 0xc98a2b,
  doctor: 0x26828a,
  scholar: 0x334d85,
  schoolchild: 0xd99f4c,
  actor: 0xd49635,
  gladiator: 0x8f2e20,
  lion_tamer: 0xc47922,
  missionary: 0x54784a,
  festival_dancer: 0xd94364,
  tax_collector: 0x6c3582,
  priest: 0xf4efe2,
  legionary: 0xa61d22,
  veles: 0x7a5b3c,
  sagittarius: 0x3b6048,
  eques: 0x9e1b22,
  sentinel: 0x46526b,
  raider: 0x3d332b,
  rioter: 0x5c2316,
  siege_ram: 0x5e4028,
  imperial_legion: 0x731222,
};

export function getWalkerColorHex(role: WalkerRole): number {
  return tunicColors[role] ?? 0xd4c2a3;
}

const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b28d, roughness: 0.74 });
const hairDarkMat = new THREE.MeshStandardMaterial({ color: 0x38281d, roughness: 0.88 });
const hairGreyMat = new THREE.MeshStandardMaterial({ color: 0xbcb6ad, roughness: 0.85 });
const leatherMat = new THREE.MeshStandardMaterial({ color: 0x57371f, roughness: 0.84 });
const wolfPeltMat = new THREE.MeshStandardMaterial({ color: 0x6b665d, roughness: 0.92, flatShading: true });
const horseCoatMat = new THREE.MeshStandardMaterial({ color: 0x6e4226, roughness: 0.84, flatShading: true });
const horseManeMat = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.92, flatShading: true });
const horseHoofMat = new THREE.MeshStandardMaterial({ color: 0x231d19, roughness: 0.75 });
const helperTunicLightMat = new THREE.MeshStandardMaterial({ color: 0xdcb782, roughness: 0.8, metalness: 0.03 });
const helperTunicWarmMat = new THREE.MeshStandardMaterial({ color: 0xc77d58, roughness: 0.8, metalness: 0.03 });
const tunicMats: Partial<Record<WalkerRole, THREE.MeshStandardMaterial>> = {};

function getTunicMat(role: WalkerRole): THREE.MeshStandardMaterial {
  if (!tunicMats[role]) {
    tunicMats[role] = new THREE.MeshStandardMaterial({
      color: tunicColors[role],
      roughness: 0.78,
      metalness: 0.04,
    });
  }
  return tunicMats[role]!;
}

function buildLimbLeg(tunicMat: THREE.Material, side: -1 | 1): THREE.Group {
  const leg = new THREE.Group();
  leg.name = side < 0 ? 'leftLeg' : 'rightLeg';
  leg.position.set(side * 0.068, 0.27, 0);

  const upper = new THREE.Mesh(sharedGeos.legUpper, tunicMat);
  upper.position.y = -0.06;
  upper.castShadow = true;
  leg.add(upper);

  const lower = new THREE.Mesh(sharedGeos.legLower, skinMat);
  lower.position.y = -0.18;
  lower.castShadow = true;
  leg.add(lower);

  const foot = new THREE.Mesh(sharedGeos.sandal, leatherMat);
  foot.position.set(0, -0.25, 0.025);
  leg.add(foot);

  return leg;
}

function buildLimbArm(sleeveMat: THREE.Material, side: -1 | 1): THREE.Group {
  const arm = new THREE.Group();
  arm.name = side < 0 ? 'leftArm' : 'rightArm';
  arm.position.set(side * 0.155, 0.56, 0);

  const upper = new THREE.Mesh(sharedGeos.armUpper, sleeveMat);
  upper.position.y = -0.055;
  upper.castShadow = true;
  arm.add(upper);

  const lower = new THREE.Mesh(sharedGeos.armLower, skinMat);
  lower.position.set(0, -0.165, 0.02);
  lower.rotation.x = -0.22;
  lower.castShadow = true;
  arm.add(lower);

  const hand = new THREE.Mesh(sharedGeos.hand, skinMat);
  hand.position.set(0, -0.225, 0.04);
  arm.add(hand);

  return arm;
}

function buildFilledBasket(
  mat: MaterialPalette,
  goodsMats: THREE.Material[],
  scale = 1,
): THREE.Group {
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const basket = new THREE.Mesh(sharedGeos.basket, mat.timberPlank);
  basket.castShadow = true;
  group.add(basket);

  const moundPositions: [number, number, number][] = [
    [-0.045, 0.068, 0.02],
    [0.045, 0.072, 0.015],
    [0, 0.076, -0.04],
  ];
  for (let i = 0; i < moundPositions.length; i++) {
    const [mx, my, mz] = moundPositions[i];
    const mound = new THREE.Mesh(sharedGeos.basketProduce, goodsMats[i % goodsMats.length]);
    mound.position.set(mx, my, mz);
    mound.castShadow = true;
    group.add(mound);
  }

  return group;
}

function buildMarketHelperChild(
  prefix: 'marketHelper1' | 'marketHelper2',
  tunicMat: THREE.Material,
  mat: MaterialPalette,
  carryMode: 'arms' | 'head',
  goodsMats: THREE.Material[],
): THREE.Group {
  const helper = new THREE.Group();
  helper.name = prefix;
  helper.userData.carryMode = carryMode;

  const legL = buildLimbLeg(tunicMat, -1);
  legL.name = `${prefix}LegL`;
  const legR = buildLimbLeg(tunicMat, 1);
  legR.name = `${prefix}LegR`;
  helper.add(legL, legR);

  const skirt = new THREE.Mesh(sharedGeos.tunicSkirt, tunicMat);
  skirt.position.y = 0.31;
  skirt.castShadow = true;
  helper.add(skirt);

  const torso = new THREE.Mesh(sharedGeos.torsoCore, tunicMat);
  torso.position.y = 0.48;
  torso.castShadow = true;
  helper.add(torso);

  const belt = new THREE.Mesh(sharedGeos.belt, leatherMat);
  belt.position.y = 0.38;
  helper.add(belt);

  const armL = buildLimbArm(tunicMat, -1);
  armL.name = `${prefix}ArmL`;
  const armR = buildLimbArm(tunicMat, 1);
  armR.name = `${prefix}ArmR`;
  helper.add(armL, armR);

  const neck = new THREE.Mesh(sharedGeos.neck, skinMat);
  neck.position.y = 0.64;
  helper.add(neck);

  const head = new THREE.Mesh(sharedGeos.head, skinMat);
  head.position.y = 0.725;
  head.scale.setScalar(1.16);
  head.castShadow = true;
  helper.add(head);

  const nose = new THREE.Mesh(sharedGeos.nose, skinMat);
  nose.position.set(0, 0.715, 0.092);
  helper.add(nose);

  const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
  hair.position.y = 0.745;
  hair.scale.setScalar(1.16);
  helper.add(hair);

  const basket = buildFilledBasket(mat, goodsMats, carryMode === 'arms' ? 0.96 : 0.92);
  basket.name = `${prefix}Basket`;
  if (carryMode === 'arms') {
    basket.position.set(0, 0.47, 0.21);
    armL.rotation.set(-0.95, 0.18, 0);
    armR.rotation.set(-0.95, -0.18, 0);
  } else {
    basket.position.set(0, 0.905, 0);
    armR.rotation.set(-2.85, 0, 0.15);
  }
  helper.add(basket);

  return helper;
}

export function createWalkerMesh(role: WalkerRole, mat: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.userData.role = role;

  // Grounding contact shadow disc
  const shadow = new THREE.Mesh(sharedGeos.shadowDisc, mat.contactShadow);
  shadow.name = 'contactShadow';
  shadow.position.y = 0.03;
  if (role === 'siege_ram') shadow.scale.set(2.3, 1, 2.7);
  else if (role === 'eques') shadow.scale.set(1.25, 1, 2.05);
  else if (role === 'cart_pusher' || role === 'merchant') shadow.scale.set(1.3, 1, 1.85);
  else if (role === 'market_trader' || role === 'market_buyer') {
    shadow.scale.set(1.25, 1, 1.95);
    shadow.position.z = -0.28;
  } else if (role === 'lion_tamer') {
    shadow.scale.set(1.0, 1, 1.82);
    shadow.position.z = -0.34;
  } else if (role === 'schoolchild') {
    shadow.scale.set(0.68, 1, 0.68);
  }
  root.add(shadow);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'body';
  if (role === 'schoolchild') {
    bodyGroup.scale.set(0.68, 0.64, 0.68);
  }
  root.add(bodyGroup);

  // Heavy Timber Battering Ram (siege engine)
  if (role === 'siege_ram') {
    const shed = new THREE.Mesh(sharedGeos.ramRoof, mat.timberDark);
    shed.position.set(0, 0.38, 0);
    shed.castShadow = true;
    bodyGroup.add(shed);

    const beam = new THREE.Mesh(sharedGeos.ramBeam, mat.timber);
    beam.position.set(0, 0.26, 0.16);
    beam.castShadow = true;
    bodyGroup.add(beam);

    const ramHead = new THREE.Mesh(sharedGeos.head, mat.bronze);
    ramHead.scale.set(1.25, 1.15, 1.5);
    ramHead.position.set(0, 0.26, 0.8);
    bodyGroup.add(ramHead);

    for (const [wx, wz] of [[-0.34, -0.3], [0.34, -0.3], [-0.34, 0.3], [0.34, 0.3]]) {
      const wheel = new THREE.Mesh(sharedGeos.cartWheel, mat.timber);
      wheel.scale.setScalar(1.35);
      wheel.position.set(wx, 0.14, wz);
      bodyGroup.add(wheel);
    }
    return root;
  }

  // Mounted Roman Equites Cavalryman + Articulated Warhorse
  if (role === 'eques') {
    const tunicMat = getTunicMat(role);
    const horseMount = new THREE.Group();
    horseMount.name = 'horseMount';

    const hBodyY = 0.54;
    const hChest = new THREE.Mesh(sharedGeos.horseChest, horseCoatMat);
    hChest.position.set(0, hBodyY + 0.02, 0.24);
    hChest.castShadow = true;
    const hBarrel = new THREE.Mesh(sharedGeos.horseBarrel, horseCoatMat);
    hBarrel.position.set(0, hBodyY, -0.02);
    hBarrel.castShadow = true;
    const hHaunch = new THREE.Mesh(sharedGeos.horseHaunch, horseCoatMat);
    hHaunch.position.set(0, hBodyY + 0.02, -0.26);
    hHaunch.castShadow = true;

    const saddleCloth = new THREE.Mesh(sharedGeos.saddleCloth, mat.crimson);
    saddleCloth.position.set(0, hBodyY + 0.03, -0.02);
    saddleCloth.scale.set(1.06, 1.25, 1.0);
    const saddleTrim = new THREE.Mesh(sharedGeos.saddleTrim, mat.gold);
    saddleTrim.position.set(0, hBodyY - 0.068, -0.02);
    saddleTrim.scale.set(1.06, 1.0, 1.0);
    const saddleSeat = new THREE.Mesh(sharedGeos.saddleSeat, leatherMat);
    saddleSeat.position.set(0, hBodyY + 0.145, -0.02);
    horseMount.add(hChest, hBarrel, hHaunch, saddleCloth, saddleTrim, saddleSeat);

    const hLegSpecs: [string, number, number][] = [
      ['horseLegFL', -0.105, 0.29],
      ['horseLegFR', 0.105, 0.29],
      ['horseLegBL', -0.105, -0.28],
      ['horseLegBR', 0.105, -0.28],
    ];
    for (const [legName, lx, lz] of hLegSpecs) {
      const pivot = new THREE.Group();
      pivot.name = legName;
      pivot.position.set(lx, 0.42, lz);
      const upper = new THREE.Mesh(sharedGeos.horseLegUpper, horseCoatMat);
      upper.position.y = -0.095;
      upper.castShadow = true;
      const lower = new THREE.Mesh(sharedGeos.horseLegLower, horseCoatMat);
      lower.position.set(0, -0.28, 0.006);
      lower.castShadow = true;
      const hoof = new THREE.Mesh(sharedGeos.horseHoof, horseHoofMat);
      hoof.position.set(0, -0.395, 0.014);
      pivot.add(upper, lower, hoof);
      horseMount.add(pivot);
    }

    const horseHead = new THREE.Group();
    horseHead.name = 'horseHead';
    horseHead.position.set(0, hBodyY + 0.1, 0.34);
    const neck = new THREE.Mesh(sharedGeos.horseNeck, horseCoatMat);
    neck.position.set(0, 0.16, 0.08);
    neck.rotation.x = 0.45;
    neck.castShadow = true;
    const mane = new THREE.Mesh(sharedGeos.horseMane, horseManeMat);
    mane.position.set(0, 0.19, 0.02);
    mane.rotation.x = 0.45;
    const hHead = new THREE.Mesh(sharedGeos.horseHead, horseCoatMat);
    hHead.position.set(0, 0.31, 0.22);
    hHead.rotation.x = 0.28;
    hHead.castShadow = true;
    const muzzle = new THREE.Mesh(sharedGeos.horseMuzzle, horseCoatMat);
    muzzle.position.set(0, 0.265, 0.345);
    muzzle.rotation.x = 0.28;
    const bridle = new THREE.Mesh(sharedGeos.horseBridle, mat.gold);
    bridle.position.set(0, 0.3, 0.25);
    bridle.rotation.x = 0.28;
    const earL = new THREE.Mesh(sharedGeos.horseEar, horseCoatMat);
    earL.position.set(-0.045, 0.4, 0.16);
    earL.rotation.set(-0.15, 0, 0.18);
    const earR = new THREE.Mesh(sharedGeos.horseEar, horseCoatMat);
    earR.position.set(0.045, 0.4, 0.16);
    earR.rotation.set(-0.15, 0, -0.18);
    const hEyeL = new THREE.Mesh(sharedGeos.horseEye, horseManeMat);
    hEyeL.position.set(-0.068, 0.335, 0.275);
    const hEyeR = new THREE.Mesh(sharedGeos.horseEye, horseManeMat);
    hEyeR.position.set(0.068, 0.335, 0.275);
    horseHead.add(neck, mane, hHead, muzzle, bridle, earL, earR, hEyeL, hEyeR);
    horseMount.add(horseHead);

    const horseTail = new THREE.Group();
    horseTail.name = 'horseTail';
    horseTail.position.set(0, hBodyY + 0.06, -0.4);
    const tailA = new THREE.Mesh(sharedGeos.horseTailA, horseManeMat);
    tailA.position.set(0, -0.08, -0.05);
    tailA.rotation.x = 0.55;
    const tailB = new THREE.Mesh(sharedGeos.horseTailB, horseManeMat);
    tailB.position.set(0, -0.24, -0.11);
    tailB.rotation.x = Math.PI - 0.15;
    horseTail.add(tailA, tailB);
    horseMount.add(horseTail);

    bodyGroup.add(horseMount);

    // Seated Roman cavalry rider inside bodyGroup so ramp pitch & KO collapse move together
    const riderOffsetY = 0.4;
    const riderOffsetZ = -0.02;

    const leftLeg = buildLimbLeg(tunicMat, -1);
    const rightLeg = buildLimbLeg(tunicMat, 1);
    leftLeg.position.set(-0.165, riderOffsetY + 0.26, riderOffsetZ + 0.04);
    rightLeg.position.set(0.165, riderOffsetY + 0.26, riderOffsetZ + 0.04);
    leftLeg.rotation.x = -0.25;
    rightLeg.rotation.x = -0.25;
    bodyGroup.add(leftLeg, rightLeg);

    const skirt = new THREE.Mesh(sharedGeos.tunicSkirt, tunicMat);
    skirt.position.set(0, riderOffsetY + 0.31, riderOffsetZ);
    const torso = new THREE.Mesh(sharedGeos.torsoCore, mat.bronze);
    torso.position.set(0, riderOffsetY + 0.48, riderOffsetZ);
    torso.castShadow = true;
    const belt = new THREE.Mesh(sharedGeos.belt, mat.gold);
    belt.position.set(0, riderOffsetY + 0.38, riderOffsetZ);
    const chest = new THREE.Mesh(sharedGeos.chestPlate, mat.bronze);
    chest.position.set(0, riderOffsetY + 0.5, riderOffsetZ);
    const shL = new THREE.Mesh(sharedGeos.shoulderGuard, mat.bronze);
    shL.position.set(-0.145, riderOffsetY + 0.58, riderOffsetZ);
    const shR = new THREE.Mesh(sharedGeos.shoulderGuard, mat.bronze);
    shR.position.set(0.145, riderOffsetY + 0.58, riderOffsetZ);
    const cape = new THREE.Mesh(sharedGeos.cavalryCape, mat.crimson);
    cape.position.set(0, riderOffsetY + 0.44, riderOffsetZ - 0.145);
    cape.rotation.x = 0.28;
    bodyGroup.add(skirt, torso, belt, chest, shL, shR, cape);

    const leftArm = buildLimbArm(tunicMat, -1);
    const rightArm = buildLimbArm(tunicMat, 1);
    leftArm.position.set(-0.16, riderOffsetY + 0.57, riderOffsetZ);
    rightArm.position.set(0.16, riderOffsetY + 0.57, riderOffsetZ);
    bodyGroup.add(leftArm, rightArm);

    const neckRider = new THREE.Mesh(sharedGeos.neck, skinMat);
    neckRider.position.set(0, riderOffsetY + 0.64, riderOffsetZ);
    const headRider = new THREE.Mesh(sharedGeos.head, skinMat);
    headRider.position.set(0, riderOffsetY + 0.725, riderOffsetZ);
    headRider.castShadow = true;
    const noseRider = new THREE.Mesh(sharedGeos.nose, skinMat);
    noseRider.position.set(0, riderOffsetY + 0.715, riderOffsetZ + 0.092);
    const helm = new THREE.Mesh(sharedGeos.helmet, mat.bronze);
    helm.position.set(0, riderOffsetY + 0.745, riderOffsetZ);
    const brim = new THREE.Mesh(sharedGeos.helmetBrim, mat.bronze);
    brim.position.set(0, riderOffsetY + 0.75, riderOffsetZ);
    const plume = new THREE.Mesh(sharedGeos.plume, mat.crimson);
    plume.position.set(0, riderOffsetY + 0.86, riderOffsetZ);
    bodyGroup.add(neckRider, headRider, noseRider, helm, brim, plume);

    // Oval cavalry clipeus shield on left arm
    const shield = new THREE.Mesh(sharedGeos.shieldOval, mat.crimson);
    shield.position.set(-0.045, -0.14, 0.08);
    const boss = new THREE.Mesh(sharedGeos.hand, mat.gold);
    boss.scale.setScalar(1.25);
    boss.position.set(-0.075, -0.14, 0.08);
    leftArm.add(shield, boss);

    // Long Roman cavalry lance (hasta) in right arm
    const lance = new THREE.Mesh(sharedGeos.lance, mat.timberDark);
    lance.position.set(0.04, -0.14, 0.16);
    lance.rotation.x = 0.88;
    const lTip = new THREE.Mesh(sharedGeos.spearTip, mat.ironMetal);
    lTip.position.set(0.04, 0.252, 0.634);
    lTip.rotation.x = 0.88;
    rightArm.add(lance, lTip);

    return root;
  }

  const tunicMat = getTunicMat(role);
  const isArmored =
    role === 'legionary' ||
    role === 'imperial_legion' ||
    role === 'prefect' ||
    role === 'sagittarius' ||
    role === 'sentinel';
  const armorMat =
    role === 'imperial_legion'
      ? mat.gold
      : role === 'prefect' || role === 'sagittarius'
        ? mat.bronze
        : mat.ironMetal;

  // Articulated legs
  const leftLeg = buildLimbLeg(tunicMat, -1);
  const rightLeg = buildLimbLeg(tunicMat, 1);
  bodyGroup.add(leftLeg, rightLeg);

  // Sculpted Roman Tunic skirt + torso + belt
  const skirt = new THREE.Mesh(sharedGeos.tunicSkirt, tunicMat);
  skirt.position.y = 0.31;
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  const torso = new THREE.Mesh(sharedGeos.torsoCore, isArmored ? armorMat : tunicMat);
  torso.position.y = 0.48;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const belt = new THREE.Mesh(sharedGeos.belt, isArmored ? mat.gold : leatherMat);
  belt.position.y = 0.38;
  bodyGroup.add(belt);

  if (isArmored) {
    const chest = new THREE.Mesh(sharedGeos.chestPlate, armorMat);
    chest.position.y = 0.5;
    bodyGroup.add(chest);
    const shL = new THREE.Mesh(sharedGeos.shoulderGuard, armorMat);
    shL.position.set(-0.145, 0.58, 0);
    const shR = new THREE.Mesh(sharedGeos.shoulderGuard, armorMat);
    shR.position.set(0.145, 0.58, 0);
    bodyGroup.add(shL, shR);
  }

  // Articulated arms
  const leftArm = buildLimbArm(tunicMat, -1);
  const rightArm = buildLimbArm(tunicMat, 1);
  bodyGroup.add(leftArm, rightArm);

  // Neck + Sculpted Head + Facing Nose
  const neck = new THREE.Mesh(sharedGeos.neck, skinMat);
  neck.position.y = 0.64;
  bodyGroup.add(neck);

  const head = new THREE.Mesh(sharedGeos.head, skinMat);
  head.position.y = 0.725;
  if (role === 'schoolchild') {
    head.scale.setScalar(1.16);
  }
  head.castShadow = true;
  bodyGroup.add(head);

  const nose = new THREE.Mesh(sharedGeos.nose, skinMat);
  nose.position.set(0, 0.715, 0.092);
  bodyGroup.add(nose);

  // Role-specific hair, helmets, cloaks, and handheld props
  if (role === 'legionary' || role === 'imperial_legion') {
    const isPraetorian = role === 'imperial_legion';
    const helm = new THREE.Mesh(sharedGeos.helmet, isPraetorian ? mat.gold : mat.ironMetal);
    helm.position.y = 0.745;
    bodyGroup.add(helm);

    const brim = new THREE.Mesh(sharedGeos.helmetBrim, isPraetorian ? mat.gold : mat.ironMetal);
    brim.position.y = 0.75;
    bodyGroup.add(brim);

    const plume = new THREE.Mesh(sharedGeos.plume, isPraetorian ? mat.gold : mat.crimson);
    plume.position.set(0, 0.86, 0);
    bodyGroup.add(plume);

    // Curved Roman Scutum on left arm
    const shield = new THREE.Mesh(sharedGeos.shieldRect, isPraetorian ? mat.gold : mat.crimson);
    shield.position.set(-0.05, -0.15, 0.08);
    leftArm.add(shield);

    const boss = new THREE.Mesh(sharedGeos.hand, isPraetorian ? mat.crimson : mat.gold);
    boss.scale.setScalar(1.3);
    boss.position.set(-0.08, -0.15, 0.08);
    leftArm.add(boss);

    // Roman Pilum in right arm
    const spear = new THREE.Mesh(sharedGeos.spear, mat.timber);
    spear.position.set(0.02, -0.04, 0.08);
    spear.rotation.x = 0.24;
    rightArm.add(spear);

    const tip = new THREE.Mesh(sharedGeos.spearTip, mat.ironMetal);
    tip.position.set(0.02, 0.34, 0.16);
    tip.rotation.x = 0.24;
    rightArm.add(tip);
  } else if (role === 'veles') {
    // Classic Velites skirmisher: wolfskin hood & cape, round parma shield, javelin bundle
    const helm = new THREE.Mesh(sharedGeos.helmet, mat.bronze);
    helm.position.y = 0.74;
    const hood = new THREE.Mesh(sharedGeos.wolfHood, wolfPeltMat);
    hood.position.set(0, 0.755, -0.015);
    const wEarL = new THREE.Mesh(sharedGeos.wolfEar, wolfPeltMat);
    wEarL.position.set(-0.068, 0.84, -0.01);
    wEarL.rotation.z = 0.18;
    const wEarR = new THREE.Mesh(sharedGeos.wolfEar, wolfPeltMat);
    wEarR.position.set(0.068, 0.84, -0.01);
    wEarR.rotation.z = -0.18;
    const peltCape = new THREE.Mesh(sharedGeos.wolfCape, wolfPeltMat);
    peltCape.position.set(0, 0.46, -0.075);
    peltCape.scale.set(0.92, 1.0, 0.62);
    peltCape.rotation.x = 0.14;
    bodyGroup.add(helm, hood, wEarL, wEarR, peltCape);

    // Spare javelin bundle strapped across the back
    for (const [jx, rz] of [[-0.04, 0.42], [0.03, 0.32]] as [number, number][]) {
      const spare = new THREE.Mesh(sharedGeos.javelin, mat.timber);
      spare.position.set(jx, 0.56, -0.155);
      spare.rotation.z = rz;
      const spareTip = new THREE.Mesh(sharedGeos.javelinTip, mat.ironMetal);
      spareTip.position.set(jx - Math.sin(rz) * 0.31, 0.56 + Math.cos(rz) * 0.31, -0.155);
      spareTip.rotation.z = rz;
      bodyGroup.add(spare, spareTip);
    }

    // Round wooden parma shield on left arm
    const parma = new THREE.Mesh(sharedGeos.shieldRound, mat.timberDark);
    parma.scale.set(1, 0.86, 0.86);
    parma.position.set(-0.045, -0.14, 0.08);
    const boss = new THREE.Mesh(sharedGeos.hand, mat.bronze);
    boss.position.set(-0.068, -0.14, 0.08);
    leftArm.add(parma, boss);

    // Thrown javelin in right hand
    const jav = new THREE.Mesh(sharedGeos.javelin, mat.timber);
    jav.position.set(0.02, -0.06, 0.1);
    jav.rotation.x = 0.45;
    const tip = new THREE.Mesh(sharedGeos.javelinTip, mat.ironMetal);
    tip.position.set(0.02, 0.21, 0.23);
    tip.rotation.x = 0.45;
    rightArm.add(jav, tip);
  } else if (role === 'sagittarius') {
    // Auxiliary archer: conical bronze helmet, quiver of arrows, recurve composite bow
    const helm = new THREE.Mesh(sharedGeos.helmetConical, mat.bronze);
    helm.position.y = 0.82;
    const brim = new THREE.Mesh(sharedGeos.helmetBrim, mat.bronze);
    brim.position.y = 0.745;
    bodyGroup.add(helm, brim);

    // Quiver with 3 feathered arrow fletchings on back
    const quiver = new THREE.Mesh(sharedGeos.quiver, leatherMat);
    quiver.position.set(0.075, 0.54, -0.145);
    quiver.rotation.z = -0.32;
    bodyGroup.add(quiver);
    for (let i = 0; i < 3; i++) {
      const fletch = new THREE.Mesh(sharedGeos.arrowFletch, mat.clothCream);
      fletch.position.set(0.115 + (i - 1) * 0.02, 0.68, -0.145 + (i - 1) * 0.014);
      fletch.rotation.z = -0.32;
      bodyGroup.add(fletch);
    }

    // Recurve composite bow held in left arm
    const bowGroup = new THREE.Group();
    bowGroup.position.set(-0.02, -0.18, 0.14);
    const grip = new THREE.Mesh(sharedGeos.bowGrip, leatherMat);
    const upperLimb = new THREE.Mesh(sharedGeos.bowLimb, mat.timberDark);
    upperLimb.position.set(0, 0.13, -0.02);
    upperLimb.rotation.x = -0.22;
    const lowerLimb = new THREE.Mesh(sharedGeos.bowLimb, mat.timberDark);
    lowerLimb.position.set(0, -0.13, -0.02);
    lowerLimb.rotation.x = 0.22;
    const tipU = new THREE.Mesh(sharedGeos.bowTip, mat.bronze);
    tipU.position.set(0, 0.26, -0.01);
    tipU.rotation.x = 0.45;
    const tipL = new THREE.Mesh(sharedGeos.bowTip, mat.bronze);
    tipL.position.set(0, -0.26, -0.01);
    tipL.rotation.x = -0.45;
    const string = new THREE.Mesh(sharedGeos.bowString, mat.clothCream);
    string.position.set(0, 0, -0.055);
    bowGroup.add(grip, upperLimb, lowerLimb, tipU, tipL, string);
    leftArm.add(bowGroup);

    // Drawn arrow in right hand
    const arrow = new THREE.Mesh(sharedGeos.arrowShaft, mat.timber);
    arrow.position.set(0.01, -0.16, 0.15);
    arrow.rotation.x = Math.PI / 2 - 0.15;
    const arrowFletch = new THREE.Mesh(sharedGeos.arrowFletch, mat.crimson);
    arrowFletch.position.set(0.01, -0.195, -0.018);
    arrowFletch.rotation.x = Math.PI / 2 - 0.15;
    rightArm.add(arrow, arrowFletch);
  } else if (role === 'sentinel') {
    // Rampart Wall Sentinel: bronze galea helm with gold plume, iron cuirass, bronze buckler & wall-javelin
    const helm = new THREE.Mesh(sharedGeos.helmet, mat.bronze);
    helm.position.y = 0.745;
    const brim = new THREE.Mesh(sharedGeos.helmetBrim, mat.bronze);
    brim.position.y = 0.75;
    const plume = new THREE.Mesh(sharedGeos.plume, mat.gold);
    plume.scale.set(0.9, 0.9, 0.9);
    plume.position.set(0, 0.855, 0);
    bodyGroup.add(helm, brim, plume);

    const buckler = new THREE.Mesh(sharedGeos.shieldRound, mat.bronze);
    buckler.scale.set(1, 0.8, 0.8);
    buckler.position.set(-0.045, -0.14, 0.08);
    const boss = new THREE.Mesh(sharedGeos.hand, mat.gold);
    boss.position.set(-0.068, -0.14, 0.08);
    leftArm.add(buckler, boss);

    const jav = new THREE.Mesh(sharedGeos.javelin, mat.timber);
    jav.position.set(0.02, -0.06, 0.1);
    jav.rotation.x = 0.38;
    const tip = new THREE.Mesh(sharedGeos.javelinTip, mat.ironMetal);
    tip.position.set(0.02, 0.22, 0.21);
    tip.rotation.x = 0.38;
    rightArm.add(jav, tip);
  } else if (role === 'prefect') {
    const helm = new THREE.Mesh(sharedGeos.helmet, mat.bronze);
    helm.position.y = 0.745;
    bodyGroup.add(helm);

    const plume = new THREE.Mesh(sharedGeos.plume, mat.crimson);
    plume.scale.set(0.85, 0.75, 0.85);
    plume.position.set(0, 0.84, 0);
    bodyGroup.add(plume);

    // Water/fire bucket in left hand + short gladius in right hand
    const bucket = new THREE.Mesh(sharedGeos.bucket, mat.timber);
    bucket.position.set(-0.01, -0.26, 0.05);
    leftArm.add(bucket);

    const blade = new THREE.Mesh(sharedGeos.swordBlade, mat.ironMetal);
    blade.position.set(0.02, -0.18, 0.14);
    blade.rotation.x = 1.05;
    rightArm.add(blade);
  } else if (role === 'gladiator') {
    const helm = new THREE.Mesh(sharedGeos.helmet, mat.bronze);
    helm.position.y = 0.745;
    bodyGroup.add(helm);

    const crest = new THREE.Mesh(sharedGeos.plume, mat.gold);
    crest.position.set(0, 0.86, 0);
    bodyGroup.add(crest);

    const buckler = new THREE.Mesh(sharedGeos.shieldRound, mat.bronze);
    buckler.position.set(-0.04, -0.16, 0.08);
    leftArm.add(buckler);

    const gladius = new THREE.Mesh(sharedGeos.swordBlade, mat.ironMetal);
    gladius.position.set(0.02, -0.16, 0.14);
    gladius.rotation.x = 1.05;
    rightArm.add(gladius);
  } else if (role === 'raider') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const cloak = new THREE.Mesh(sharedGeos.cloak, mat.timberDark);
    cloak.position.set(0, 0.44, -0.06);
    bodyGroup.add(cloak);

    const shield = new THREE.Mesh(sharedGeos.shieldRound, mat.timber);
    shield.position.set(-0.04, -0.16, 0.08);
    leftArm.add(shield);

    const axe = new THREE.Mesh(sharedGeos.spear, mat.timberDark);
    axe.scale.set(1.1, 0.62, 1.1);
    axe.position.set(0.02, -0.1, 0.09);
    axe.rotation.x = 0.55;
    rightArm.add(axe);

    const axeHead = new THREE.Mesh(sharedGeos.swordBlade, mat.ironMetal);
    axeHead.scale.set(1.6, 0.42, 2.2);
    axeHead.position.set(0.02, 0.07, 0.22);
    rightArm.add(axeHead);
  } else if (role === 'rioter') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const torchStick = new THREE.Mesh(sharedGeos.spear, mat.timberDark);
    torchStick.scale.set(1.0, 0.52, 1.0);
    torchStick.position.set(0.02, -0.08, 0.12);
    torchStick.rotation.x = 0.35;
    rightArm.add(torchStick);

    const flame = new THREE.Mesh(sharedGeos.torchFlame, mat.fireGlow);
    flame.position.set(0.02, 0.12, 0.18);
    rightArm.add(flame);
  } else if (role === 'cart_pusher' || role === 'merchant') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    // Arms angled forward holding cart shafts
    leftArm.rotation.x = -0.85;
    rightArm.rotation.x = -0.85;

    const cart = new THREE.Group();
    cart.name = 'walkerCart';
    cart.position.set(0, 0.0, 0.44);
    const bed = new THREE.Mesh(sharedGeos.cartFrame, role === 'merchant' ? mat.gold : mat.timber);
    bed.position.y = 0.2;
    bed.castShadow = true;
    cart.add(bed);

    const handleL = new THREE.Mesh(sharedGeos.cartHandle, mat.timberDark);
    handleL.position.set(-0.13, 0.26, -0.26);
    const handleR = new THREE.Mesh(sharedGeos.cartHandle, mat.timberDark);
    handleR.position.set(0.13, 0.26, -0.26);
    cart.add(handleL, handleR);

    const cargo1 = new THREE.Mesh(sharedGeos.cartCargo, role === 'merchant' ? mat.crimson : mat.terracotta);
    cargo1.position.set(-0.07, 0.34, 0.02);
    const cargo2 = new THREE.Mesh(sharedGeos.cartCargo, role === 'merchant' ? mat.clothCream : mat.wheatGold);
    cargo2.position.set(0.07, 0.34, -0.04);
    cart.add(cargo1, cargo2);

    const wheelL = new THREE.Mesh(sharedGeos.cartWheel, mat.timberDark);
    wheelL.name = 'cartWheelL';
    wheelL.position.set(-0.19, 0.12, 0.04);
    const wheelR = new THREE.Mesh(sharedGeos.cartWheel, mat.timberDark);
    wheelR.name = 'cartWheelR';
    wheelR.position.set(0.19, 0.12, 0.04);
    cart.add(wheelL, wheelR);
    bodyGroup.add(cart);
  } else if (role === 'immigrant' || role === 'emigrant' || role === 'labor_seeker') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, role === 'emigrant' ? hairGreyMat : hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const pack = new THREE.Mesh(
      sharedGeos.pack,
      role === 'immigrant' ? mat.clothCream : role === 'emigrant' ? leatherMat : mat.timber,
    );
    pack.position.set(0, 0.5, -0.15);
    pack.castShadow = true;
    bodyGroup.add(pack);

    if (role === 'emigrant') {
      const cloak = new THREE.Mesh(sharedGeos.cloak, getTunicMat('emigrant'));
      cloak.position.set(0, 0.44, -0.05);
      cloak.rotation.x = 0.14;
      bodyGroup.add(cloak);
    }

    const staff = new THREE.Mesh(sharedGeos.spear, mat.timber);
    staff.scale.set(1.0, 0.88, 1.0);
    staff.position.set(0.02, -0.06, 0.06);
    rightArm.add(staff);
  } else if (role === 'market_trader' || role === 'market_buyer') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const sash = new THREE.Mesh(sharedGeos.togaSash, role === 'market_buyer' ? mat.wheatGold : mat.clothCream);
    sash.position.set(0.02, 0.48, 0.01);
    sash.rotation.z = 0.32;
    bodyGroup.add(sash);

    const basket = buildFilledBasket(
      mat,
      role === 'market_buyer'
        ? [mat.wheatGold, mat.clothCream, mat.terracotta]
        : [mat.wheatGold, mat.terracotta, mat.foliageOlive],
      1,
    );
    if (role === 'market_buyer') {
      basket.position.set(0, 0.44, 0.22);
      leftArm.rotation.x = -0.65;
      rightArm.rotation.x = -0.65;
    } else {
      basket.position.set(0, 0.87, 0);
    }
    bodyGroup.add(basket);

    const helper1 = buildMarketHelperChild(
      'marketHelper1',
      helperTunicLightMat,
      mat,
      'arms',
      role === 'market_trader'
        ? [mat.wheatGold, mat.terracotta, mat.foliageOlive]
        : [mat.wheatGold, mat.clothCream, mat.clayEarth],
    );
    helper1.position.set(-0.19, 0, -0.44);
    helper1.scale.set(0.64, 0.6, 0.64);

    const helper2 = buildMarketHelperChild(
      'marketHelper2',
      helperTunicWarmMat,
      mat,
      'head',
      role === 'market_trader'
        ? [mat.vinePurple, mat.wheatGold, mat.terracotta]
        : [mat.terracotta, mat.wheatGold, mat.clothCream],
    );
    helper2.position.set(0.18, 0, -0.62);
    helper2.scale.set(0.58, 0.55, 0.58);

    root.add(helper1, helper2);
  } else if (role === 'bath_attendant') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const sash = new THREE.Mesh(sharedGeos.togaSash, mat.clothCream);
    sash.position.set(0, 0.48, 0);
    sash.rotation.z = -0.34;
    bodyGroup.add(sash);

    const oilJar = new THREE.Mesh(sharedGeos.bucket, mat.bronze);
    oilJar.position.set(0.02, -0.22, 0.08);
    rightArm.add(oilJar);
  } else if (role === 'lion_tamer') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const whip = new THREE.Mesh(sharedGeos.spear, mat.timberDark);
    whip.scale.set(0.85, 0.65, 0.85);
    whip.position.set(0.02, -0.08, 0.1);
    whip.rotation.x = 0.45;
    rightArm.add(whip);

    // Articulated sculpted Roman lion companion (attached to root so gait bobs independently of tamer)
    const lion = createSculptedLionMesh({ scale: 0.72, sharedGeos: true });
    lion.name = 'lionCompanion';
    lion.position.set(0, 0, -0.62);
    root.add(lion);
  } else if (role === 'festival_dancer') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const sash = new THREE.Mesh(sharedGeos.togaSash, mat.gold);
    sash.position.set(0, 0.48, 0);
    sash.rotation.z = -0.3;
    bodyGroup.add(sash);

    const wreath = new THREE.Mesh(sharedGeos.wreath, mat.gold);
    wreath.position.set(0, 0.81, 0);
    bodyGroup.add(wreath);
  } else if (role === 'priest') {
    const hood = new THREE.Mesh(sharedGeos.helmet, mat.clothCream);
    hood.position.y = 0.745;
    bodyGroup.add(hood);

    const sash = new THREE.Mesh(sharedGeos.togaSash, mat.gold);
    sash.position.set(0.01, 0.48, 0.01);
    sash.rotation.z = 0.35;
    bodyGroup.add(sash);
  } else if (role === 'tax_collector' || role === 'scholar' || role === 'doctor' || role === 'missionary') {
    const hair = new THREE.Mesh(
      sharedGeos.hairCap,
      role === 'scholar' || role === 'doctor' ? hairGreyMat : hairDarkMat,
    );
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const sashMat =
      role === 'tax_collector' ? mat.gold : role === 'doctor' ? mat.clothCream : mat.clothCream;
    const sash = new THREE.Mesh(sharedGeos.togaSash, sashMat);
    sash.position.set(0, 0.48, 0);
    sash.rotation.z = 0.32;
    bodyGroup.add(sash);

    if (role === 'scholar' || role === 'tax_collector') {
      const scroll = new THREE.Mesh(sharedGeos.scroll, mat.clothCream);
      scroll.position.set(0.02, -0.2, 0.08);
      scroll.rotation.x = Math.PI / 2;
      rightArm.add(scroll);
    } else {
      const staff = new THREE.Mesh(sharedGeos.spear, role === 'missionary' ? mat.gold : mat.bronze);
      staff.scale.set(0.95, 0.85, 0.95);
      staff.position.set(0.02, -0.05, 0.06);
      rightArm.add(staff);
    }
  } else if (role === 'schoolchild') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.745;
    hair.scale.setScalar(1.16);
    bodyGroup.add(hair);

    const tablet = new THREE.Group();
    tablet.name = 'waxTablet';
    tablet.position.set(0.025, -0.18, 0.065);
    tablet.rotation.set(0.35, -0.2, 0.15);
    const frame = new THREE.Mesh(sharedGeos.waxTablet, mat.timber);
    frame.castShadow = true;
    const wax = new THREE.Mesh(sharedGeos.waxTabletFace, mat.clothCream);
    wax.position.z = 0.002;
    tablet.add(frame, wax);
    rightArm.add(tablet);
  } else if (role === 'actor') {
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const mask = new THREE.Mesh(sharedGeos.head, mat.gold);
    mask.scale.set(0.75, 0.85, 0.35);
    mask.position.set(0, 0.73, 0.09);
    bodyGroup.add(mask);
  } else {
    // Engineer and fallback Roman citizen
    const hair = new THREE.Mesh(sharedGeos.hairCap, hairDarkMat);
    hair.position.y = 0.74;
    bodyGroup.add(hair);

    const rod = new THREE.Mesh(sharedGeos.spear, mat.bronze);
    rod.scale.set(0.95, 0.86, 0.95);
    rod.position.set(0.02, -0.05, 0.07);
    rightArm.add(rod);
  }

  return root;
}
