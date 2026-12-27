import * as THREE from 'three';
import type { WalkerRole } from '../game/types';
import type { MaterialPalette } from './materials';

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
  helmetBrim: new THREE.CylinderGeometry(0.122, 0.126, 0.022, 10),
  plume: new THREE.BoxGeometry(0.042, 0.1, 0.2),
  togaSash: new THREE.BoxGeometry(0.075, 0.34, 0.22),
  shieldRect: new THREE.BoxGeometry(0.048, 0.36, 0.24),
  shieldRound: new THREE.CylinderGeometry(0.15, 0.15, 0.035, 12),
  spear: new THREE.CylinderGeometry(0.015, 0.015, 0.72, 6),
  spearTip: new THREE.ConeGeometry(0.03, 0.1, 5),
  swordBlade: new THREE.BoxGeometry(0.032, 0.28, 0.014),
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
  lionBody: new THREE.BoxGeometry(0.2, 0.16, 0.34),
  lionMane: new THREE.SphereGeometry(0.11, 8, 8),
  lionSnout: new THREE.BoxGeometry(0.08, 0.065, 0.07),
  lionLeg: new THREE.CylinderGeometry(0.025, 0.022, 0.14, 6),
  lionTail: new THREE.CylinderGeometry(0.012, 0.016, 0.2, 5),
  lionTailTuft: new THREE.SphereGeometry(0.028, 6, 5),
  waxTablet: new THREE.BoxGeometry(0.085, 0.115, 0.022),
  waxTabletFace: new THREE.BoxGeometry(0.068, 0.095, 0.025),
  basketProduce: new THREE.SphereGeometry(0.052, 7, 6),
};

sharedGeos.shadowDisc.rotateX(-Math.PI / 2);
sharedGeos.shieldRound.rotateZ(Math.PI / 2);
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
  else if (role === 'cart_pusher' || role === 'merchant') shadow.scale.set(1.3, 1, 1.85);
  else if (role === 'market_trader' || role === 'market_buyer') {
    shadow.scale.set(1.25, 1, 1.95);
    shadow.position.z = -0.28;
  } else if (role === 'lion_tamer') {
    shadow.scale.set(1.0, 1, 1.55);
    shadow.position.z = -0.2;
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

  const tunicMat = getTunicMat(role);
  const isArmored = role === 'legionary' || role === 'imperial_legion' || role === 'prefect';
  const armorMat =
    role === 'imperial_legion' ? mat.gold : role === 'prefect' ? mat.bronze : mat.ironMetal;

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

    // Articulated mini golden lion companion (attached to root so gait bobs independently of tamer)
    const lion = new THREE.Group();
    lion.name = 'lionCompanion';
    lion.position.set(0, 0.0, -0.44);
    const lBody = new THREE.Mesh(sharedGeos.lionBody, mat.gold);
    lBody.position.y = 0.19;
    lBody.castShadow = true;
    lion.add(lBody);

    const lionHead = new THREE.Group();
    lionHead.name = 'lionHead';
    lionHead.position.set(0, 0.24, 0.16);
    const lMane = new THREE.Mesh(sharedGeos.lionMane, mat.terracotta);
    lMane.castShadow = true;
    const lSnout = new THREE.Mesh(sharedGeos.lionSnout, mat.gold);
    lSnout.position.set(0, -0.02, 0.085);
    lSnout.castShadow = true;
    lionHead.add(lMane, lSnout);
    lion.add(lionHead);

    const legSpecs: [string, number, number][] = [
      ['lionLegFL', -0.07, 0.11],
      ['lionLegFR', 0.07, 0.11],
      ['lionLegBL', -0.07, -0.11],
      ['lionLegBR', 0.07, -0.11],
    ];
    for (const [legName, lx, lz] of legSpecs) {
      const legPivot = new THREE.Group();
      legPivot.name = legName;
      legPivot.position.set(lx, 0.15, lz);
      const lLeg = new THREE.Mesh(sharedGeos.lionLeg, mat.gold);
      lLeg.position.y = -0.07;
      lLeg.castShadow = true;
      legPivot.add(lLeg);
      lion.add(legPivot);
    }

    const lionTail = new THREE.Group();
    lionTail.name = 'lionTail';
    lionTail.position.set(0, 0.22, -0.16);
    const tailShaft = new THREE.Mesh(sharedGeos.lionTail, mat.gold);
    tailShaft.position.set(0, 0.04, -0.08);
    tailShaft.rotation.x = -0.65;
    const tailTuft = new THREE.Mesh(sharedGeos.lionTailTuft, mat.terracotta);
    tailTuft.position.set(0, 0.11, -0.16);
    lionTail.add(tailShaft, tailTuft);
    lion.add(lionTail);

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
