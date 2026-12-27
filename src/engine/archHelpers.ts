import * as THREE from 'three';
import { TILE_SIZE } from '../game/catalog';
import type { MaterialPalette } from './materials';

export const S = TILE_SIZE; // 2.4 world units per tile

const WORLD_UV_SCALE = 0.52;

/**
 * Rescales BoxGeometry UVs proportionally to world dimensions (w, h, d)
 * so procedural masonry, plaster, wood, and tile textures keep consistent
 * architectural scale instead of stretching on wide walls.
 */
function applyWorldBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number, scale = WORLD_UV_SCALE): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +X (d×h), -X (d×h), +Y (w×d), -Y (w×d), +Z (w×h), -Z (w×h)
  const faceDims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [uDim, vDim] = faceDims[f];
    const uMul = Math.max(0.25, uDim * scale);
    const vMul = Math.max(0.25, vDim * scale);
    const base = f * 4;
    for (let k = 0; k < 4; k++) {
      uv.setXY(base + k, uv.getX(base + k) * uMul, uv.getY(base + k) * vMul);
    }
  }
  uv.needsUpdate = true;
}

/** Rescales ExtrudeGeometry planar UVs to world units so stone courses align cleanly. */
function applyWorldExtrudeUVs(geo: THREE.BufferGeometry, scale = WORLD_UV_SCALE): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
  }
  uv.needsUpdate = true;
}

export function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  applyWorldBoxUVs(geo, w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
  openEnded = false,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, openEnded);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const rAvg = Math.max(0.15, (rt + rb) * 0.5);
  const uMul = Math.max(1, Math.round(rAvg * Math.PI * 2 * WORLD_UV_SCALE));
  const vMul = Math.max(0.4, h * WORLD_UV_SCALE);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uMul, uv.getY(i) * vMul);
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function cone(
  r: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const geo = new THREE.ConeGeometry(r, h, seg);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const uMul = Math.max(1, Math.round(r * Math.PI * 1.6 * WORLD_UV_SCALE));
  const vMul = Math.max(0.5, Math.hypot(r, h) * WORLD_UV_SCALE);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uMul, uv.getY(i) * vMul);
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function dome(
  r: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  widthSeg = 20,
  heightSeg = 12,
  arc = 0.55,
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(r, widthSeg, heightSeg, 0, Math.PI * 2, 0, Math.PI * arc);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const uMul = Math.max(2, Math.round(r * Math.PI * 1.4 * WORLD_UV_SCALE));
  const vMul = Math.max(1, Math.round(r * Math.PI * 0.7 * WORLD_UV_SCALE));
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uMul, uv.getY(i) * vMul);
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Architectural Roman gabled roof with true overhanging sloped tile planes
 * (UVs oriented so curved imbrex/tegula terracotta tiles run cleanly down the slope),
 * recessed gable core, bargeboard fascia, and a rounded ridge cap beam.
 */
export function pitchedRoof(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  yBottom: number,
  x = 0,
  z = 0,
  rotY = 0,
  ridgeMat?: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(x, yBottom, z);
  grp.rotation.y = rotY;

  const eaveOverhangX = Math.min(0.14, w * 0.08);
  const eaveOverhangZ = Math.min(0.14, d * 0.08);
  const coreW = Math.max(0.2, w - eaveOverhangX * 0.85);
  const coreD = Math.max(0.2, d - eaveOverhangZ * 0.85);
  const slabThick = Math.min(0.11, Math.max(0.065, h * 0.16));

  // Solid gable fill core recessed slightly inside the overhanging eaves
  const shape = new THREE.Shape();
  shape.moveTo(-coreW / 2, 0);
  shape.lineTo(coreW / 2, 0);
  shape.lineTo(0, Math.max(0.08, h - slabThick * 0.4));
  shape.closePath();
  const coreGeo = new THREE.ExtrudeGeometry(shape, { depth: coreD, bevelEnabled: false });
  coreGeo.translate(0, 0, -coreD / 2);
  applyWorldExtrudeUVs(coreGeo);
  const coreMesh = new THREE.Mesh(coreGeo, mat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  grp.add(coreMesh);

  // Two overhanging sloped terracotta roof planes with tile UVs flowing down-slope
  const halfSpan = w * 0.5 + eaveOverhangX * 0.55;
  const slopeAngle = Math.atan2(h, w * 0.5);
  const slopeLen = Math.hypot(halfSpan, halfSpan * Math.tan(slopeAngle)) + 0.06;
  const roofDepth = d + eaveOverhangZ;

  // Build sloped plane with U along ridge (roofDepth) and V down the slope (slopeLen)
  const makeSlope = (side: -1 | 1) => {
    const geo = new THREE.BoxGeometry(slopeLen, slabThick, roofDepth);
    // Custom UV orientation on top/bottom faces (+Y/-Y) so vertical texture ribs run along X (down-slope)
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const uAlongRidge = Math.max(0.6, roofDepth * 0.65);
    const vDownSlope = Math.max(0.6, slopeLen * 0.65);
    // +Y face (indices 8..11) and -Y face (indices 12..15): swap U/V so texture U runs along Z (ridge), V along X (slope)
    for (const faceBase of [8, 12]) {
      for (let k = 0; k < 4; k++) {
        const ou = uv.getX(faceBase + k);
        const ov = uv.getY(faceBase + k);
        uv.setXY(faceBase + k, ov * uAlongRidge, ou * vDownSlope);
      }
    }
    // Side fascia faces
    for (let f = 0; f < 6; f++) {
      if (f === 2 || f === 3) continue;
      const base = f * 4;
      for (let k = 0; k < 4; k++) {
        uv.setXY(base + k, uv.getX(base + k) * 0.8, uv.getY(base + k) * 0.35);
      }
    }
    uv.needsUpdate = true;

    const slab = new THREE.Mesh(geo, mat);
    const midX = side * (halfSpan * 0.5 - 0.02);
    const midY = h - (halfSpan * 0.5) * Math.tan(slopeAngle) + slabThick * 0.35;
    slab.position.set(midX, midY, 0);
    slab.rotation.z = -side * slopeAngle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    return slab;
  };
  grp.add(makeSlope(-1), makeSlope(1));

  // Sculpted half-round Roman ridge tile beam crowning the roof apex
  const rMat = ridgeMat ?? mat;
  const ridgeR = Math.min(0.085, Math.max(0.048, slabThick * 0.72));
  const ridge = cyl(ridgeR, ridgeR * 1.08, roofDepth + 0.06, 8, rMat, 0, h + slabThick * 0.42, 0, false);
  ridge.rotation.x = Math.PI / 2;
  grp.add(ridge);

  return grp;
}

/**
 * 4-sided hipped Roman tiled roof with overhanging eave lip, world-proportioned tile UVs,
 * and sculpted horizontal ridge tile cap.
 */
export function hipRoof(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  yBottom: number,
  x = 0,
  z = 0,
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(x, yBottom, z);

  const ow = w + Math.min(0.14, w * 0.06);
  const od = d + Math.min(0.14, d * 0.06);
  const topW = ow > od ? Math.max(0.14, (ow - od) * 0.62) : 0.08;
  const topD = od > ow ? Math.max(0.14, (od - ow) * 0.62) : 0.08;

  // Thin overhanging eave fascia rim so hip roofs cast crisp edge definition
  const eaveH = Math.min(0.075, h * 0.16);
  grp.add(box(ow, eaveH, od, mat, 0, eaveH * 0.5, 0));

  const geo = new THREE.CylinderGeometry(0.18, 1.0, h, 4, 1);
  geo.rotateY(Math.PI / 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const sx = ow * 0.7071;
  const sz = od * 0.7071;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    if (vy > 0) {
      pos.setXYZ(i, Math.sign(vx) * topW * 0.5, vy, Math.sign(vz) * topD * 0.5);
    } else {
      pos.setXYZ(i, vx * sx, vy, vz * sz);
    }
  }
  geo.computeVertexNormals();
  // Scale UVs proportionally to perimeter & slope height so roof tiles never look stretched
  const uScale = Math.max(2, Math.round((ow + od) * 1.15 * 0.65));
  const vScale = Math.max(0.8, Math.hypot(Math.min(ow, od) * 0.5, h) * 0.68);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;

  const m = new THREE.Mesh(geo, mat);
  m.position.y = eaveH * 0.65 + h / 2;
  m.castShadow = true;
  m.receiveShadow = true;
  grp.add(m);

  // Sculpted ridge cap beam along the longer hip axis
  const ridgeLen = Math.max(topW, topD) + 0.12;
  const ridge = cyl(0.055, 0.065, ridgeLen, 7, mat, 0, eaveH * 0.65 + h + 0.02, 0, false);
  if (ow >= od) {
    ridge.rotation.z = Math.PI / 2;
  } else {
    ridge.rotation.x = Math.PI / 2;
  }
  grp.add(ridge);

  return grp;
}

/** Classical Roman Corinthian columns with stepped Attic bases, double torus rings, tapered shafts, and flared capitals */
export function addColumns(
  group: THREE.Group,
  positions: [number, number][],
  height: number,
  radius: number,
  yBase: number,
  mat: THREE.Material,
  capMat: THREE.Material,
): void {
  const plinthH = Math.min(0.11, height * 0.085);
  const ringH = Math.min(0.055, height * 0.045);
  const capH = Math.min(0.11, height * 0.09);
  const shaftH = Math.max(0.15, height - plinthH - ringH * 2 - capH);
  const plinthGeo = new THREE.BoxGeometry(radius * 2.85, plinthH, radius * 2.85);
  const baseRingGeo = new THREE.CylinderGeometry(radius * 1.14, radius * 1.3, ringH, 12);
  const colGeo = new THREE.CylinderGeometry(radius * 0.83, radius, shaftH, 12);
  const neckRingGeo = new THREE.CylinderGeometry(radius * 1.26, radius * 0.9, ringH * 1.15, 12);
  const capGeo = new THREE.BoxGeometry(radius * 3.1, capH, radius * 3.1);
  for (const [cx, cz] of positions) {
    const p = new THREE.Mesh(plinthGeo, mat);
    p.position.set(cx, yBase + plinthH / 2, cz);
    p.receiveShadow = true;
    const br = new THREE.Mesh(baseRingGeo, mat);
    br.position.set(cx, yBase + plinthH + ringH / 2, cz);
    br.castShadow = true;
    const c = new THREE.Mesh(colGeo, mat);
    c.position.set(cx, yBase + plinthH + ringH + shaftH / 2, cz);
    c.castShadow = true;
    c.receiveShadow = true;
    const nr = new THREE.Mesh(neckRingGeo, capMat);
    nr.position.set(cx, yBase + plinthH + ringH + shaftH + ringH / 2, cz);
    nr.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(cx, yBase + plinthH + ringH * 2 + shaftH + capH / 2, cz);
    cap.castShadow = true;
    group.add(p, br, c, nr, cap);
  }
}

/** True curved Roman stone arch opening (extruded frame with smooth semicircular cutout & world-scaled ashlar UVs) */
export function romanArchWall(
  totalW: number,
  totalH: number,
  depth: number,
  openingW: number,
  openingH: number,
  mat: THREE.Material,
  x = 0,
  yBottom = 0,
  z = 0,
  rotY = 0,
): THREE.Mesh {
  const r = Math.min(openingW * 0.5, openingH * 0.65);
  const springY = Math.max(0.05, openingH - r);
  const hw = totalW * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-r, 0);
  shape.lineTo(-r, springY);
  shape.absarc(0, springY, r, Math.PI, 0, true);
  shape.lineTo(r, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, totalH);
  shape.lineTo(-hw, totalH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 });
  geo.translate(0, 0, -depth / 2);
  applyWorldExtrudeUVs(geo);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, yBottom, z);
  m.rotation.y = rotY;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Add architecturally framed Roman windows with projecting stone sills, side jambs, dark recessed reveals & carved lintels */
export function addWindowRow(
  g: THREE.Group,
  mat: MaterialPalette,
  count: number,
  span: number,
  yCenter: number,
  faceOffset: number,
  axis: 'z+' | 'z-' | 'x+' | 'x-',
  winW = 0.22,
  winH = 0.3,
  centerOffset = 0,
): void {
  const step = count > 1 ? span / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const pos = centerOffset + (count > 1 ? -span / 2 + i * step : 0);
    if (axis === 'z+' || axis === 'z-') {
      const sign = axis === 'z+' ? 1 : -1;
      // Shadowed dark inner window opening
      g.add(box(winW, winH, 0.05, mat.windowDark, pos, yCenter, faceOffset + sign * 0.014, false));
      // Stone side jambs framing the recessed opening
      const jambW = Math.min(0.055, winW * 0.24);
      g.add(box(jambW, winH + 0.02, 0.075, mat.travertine, pos - (winW + jambW) * 0.5, yCenter, faceOffset + sign * 0.028, false));
      g.add(box(jambW, winH + 0.02, 0.075, mat.travertine, pos + (winW + jambW) * 0.5, yCenter, faceOffset + sign * 0.028, false));
      // Projecting stone sill & carved marble architrave header
      g.add(box(winW + jambW * 2 + 0.05, 0.055, 0.11, mat.travertine, pos, yCenter - winH / 2 - 0.025, faceOffset + sign * 0.04, false));
      g.add(box(winW + jambW * 2 + 0.06, 0.065, 0.1, mat.marble, pos, yCenter + winH / 2 + 0.03, faceOffset + sign * 0.036, false));
      // Subtle center vertical mullion on taller windows
      if (winW >= 0.26 && winH >= 0.34) {
        g.add(box(0.03, winH - 0.02, 0.06, mat.timberDark, pos, yCenter, faceOffset + sign * 0.022, false));
      }
    } else {
      const sign = axis === 'x+' ? 1 : -1;
      g.add(box(0.05, winH, winW, mat.windowDark, faceOffset + sign * 0.014, yCenter, pos, false));
      const jambW = Math.min(0.055, winW * 0.24);
      g.add(box(0.075, winH + 0.02, jambW, mat.travertine, faceOffset + sign * 0.028, yCenter, pos - (winW + jambW) * 0.5, false));
      g.add(box(0.075, winH + 0.02, jambW, mat.travertine, faceOffset + sign * 0.028, yCenter, pos + (winW + jambW) * 0.5, false));
      g.add(box(0.11, 0.055, winW + jambW * 2 + 0.05, mat.travertine, faceOffset + sign * 0.04, yCenter - winH / 2 - 0.025, pos, false));
      g.add(box(0.1, 0.065, winW + jambW * 2 + 0.06, mat.marble, faceOffset + sign * 0.036, yCenter + winH / 2 + 0.03, pos, false));
      if (winW >= 0.26 && winH >= 0.34) {
        g.add(box(0.06, winH - 0.02, 0.03, mat.timberDark, faceOffset + sign * 0.022, yCenter, pos, false));
      }
    }
  }
}

/** Recessed dark Roman doorway with carved stone jambs, timber door panels, threshold step & molded pedimented lintel */
export function addDoorway(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  w = 0.36,
  h = 0.56,
  rotY = 0,
  frameMat?: THREE.Material,
): void {
  const d = new THREE.Group();
  d.position.set(x, yBottom, z);
  d.rotation.y = rotY;
  const fm = frameMat ?? mat.travertine;
  // Dark recessed door cavity & recessed wooden double-door leaf
  d.add(box(w, h, 0.06, mat.windowDark, 0, h / 2, 0.015, false));
  d.add(box(w * 0.84, h * 0.88, 0.04, mat.timberDark, 0, h * 0.45, 0.03, false));
  // Carved threshold step, flanking pilasters & projecting cornice lintel
  d.add(box(w + 0.2, 0.055, 0.16, mat.travertine, 0, 0.025, 0.05, false));
  d.add(box(0.08, h + 0.06, 0.12, fm, -w / 2 - 0.035, (h + 0.06) / 2, 0.035));
  d.add(box(0.08, h + 0.06, 0.12, fm, w / 2 + 0.035, (h + 0.06) / 2, 0.035));
  d.add(box(w + 0.24, 0.085, 0.15, mat.marble, 0, h + 0.06, 0.045));
  d.add(box(w + 0.3, 0.05, 0.18, fm, 0, h + 0.12, 0.055));
  g.add(d);
}

/** Real LatheGeometry Roman amphora / jar silhouette */
export function addAmphora(
  g: THREE.Group,
  mat: THREE.Material,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
): void {
  const pts = [
    new THREE.Vector2(0.03, 0),
    new THREE.Vector2(0.09, 0.07),
    new THREE.Vector2(0.14, 0.2),
    new THREE.Vector2(0.13, 0.3),
    new THREE.Vector2(0.055, 0.38),
    new THREE.Vector2(0.06, 0.46),
    new THREE.Vector2(0.085, 0.49),
    new THREE.Vector2(0.045, 0.49),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, yBottom, z);
  m.scale.setScalar(scale);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
}

/** Bronze tripod brazier with glowing fire cone */
export function addBrazier(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
  flameMat?: THREE.Material,
): void {
  g.add(cyl(0.055 * scale, 0.115 * scale, 0.32 * scale, 8, mat.bronze, x, yBottom + 0.16 * scale, z));
  g.add(cyl(0.17 * scale, 0.1 * scale, 0.12 * scale, 10, mat.bronze, x, yBottom + 0.34 * scale, z));
  g.add(cone(0.1 * scale, 0.22 * scale, 7, flameMat ?? mat.fireGlow, x, yBottom + 0.47 * scale, z, false));
}

/** Roman standard / vexillum banner on gilded bronze pole with crossbar finial */
export function addBanner(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  poleH = 1.25,
  clothMat?: THREE.Material,
  rotY = 0,
): void {
  const b = new THREE.Group();
  b.position.set(x, yBottom, z);
  b.rotation.y = rotY;
  b.add(cyl(0.024, 0.032, poleH, 7, mat.bronze, 0, poleH / 2, 0));
  b.add(cone(0.05, 0.14, 6, mat.gold, 0, poleH + 0.06, 0));
  b.add(box(0.38, 0.04, 0.04, mat.gold, 0, poleH - 0.1, 0));
  b.add(box(0.32, 0.44, 0.04, clothMat ?? mat.crimson, 0, poleH - 0.34, 0.01));
  b.add(box(0.32, 0.045, 0.045, mat.gold, 0, poleH - 0.56, 0.01));
  g.add(b);
}

/** Multi-tier slender Tuscan cypress tree for villa gardens, avenues, and courtyards */
export function addCypress(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
): void {
  g.add(cyl(0.045 * scale, 0.07 * scale, 0.28 * scale, 7, mat.timberDark, x, yBottom + 0.14 * scale, z));
  g.add(cyl(0.18 * scale, 0.14 * scale, 0.36 * scale, 8, mat.foliageCypress, x, yBottom + 0.42 * scale, z));
  g.add(cone(0.21 * scale, 0.68 * scale, 8, mat.foliageCypress, x, yBottom + 0.78 * scale, z));
  g.add(cone(0.13 * scale, 0.56 * scale, 8, mat.foliageOlive, x, yBottom + 1.12 * scale, z));
}

/** Multi-lobe Mediterranean olive/fruit tree with sculpted soft 5-cluster organic canopy */
export function addLeafyTree(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
  foliageMat?: THREE.Material,
): void {
  const fm = foliageMat ?? mat.foliageOlive;
  const fmDeep = mat.foliageCypress;
  g.add(cyl(0.075 * scale, 0.13 * scale, 0.68 * scale, 7, mat.timberDark, x, yBottom + 0.34 * scale, z));
  const crownGeo = new THREE.IcosahedronGeometry(0.42 * scale, 1);
  const lobes: [number, number, number, number, number, number, THREE.Material][] = [
    [0, 0.86, 0, 1.25, 0.72, 1.18, fm],
    [0.24, 0.78, 0.16, 0.88, 0.64, 0.84, fmDeep],
    [-0.22, 0.82, -0.14, 0.82, 0.66, 0.82, fm],
    [0.08, 1.0, -0.12, 0.76, 0.62, 0.74, fm],
    [-0.14, 0.74, 0.22, 0.74, 0.58, 0.72, fmDeep],
  ];
  for (const [ox, oy, oz, sx, sy, sz, m] of lobes) {
    const c = new THREE.Mesh(crownGeo, m);
    c.position.set(x + ox * scale, yBottom + oy * scale, z + oz * scale);
    c.scale.set(sx, sy, sz);
    c.castShadow = true;
    c.receiveShadow = true;
    g.add(c);
  }
}

/** Striped Roman shop awning supported by timber posts */
export function addStripedAwning(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yTop: number,
  z: number,
  w: number,
  d: number,
  stripeA: THREE.Material,
  stripeB: THREE.Material,
  stripes = 5,
  tiltX = 0.22,
  posts = true,
  yFloor = 0.12,
): void {
  const aw = new THREE.Group();
  aw.position.set(x, yTop, z);
  aw.rotation.x = tiltX;
  const sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    const sx = -w / 2 + sw * (i + 0.5);
    aw.add(box(sw + 0.005, 0.06, d, i % 2 === 0 ? stripeA : stripeB, sx, 0, 0));
  }
  // Decorative scalloped front valance lip
  aw.add(box(w, 0.1, 0.04, stripeA, 0, -0.06, d * 0.5));
  g.add(aw);
  if (posts) {
    const postH = Math.max(0.2, yTop - yFloor - Math.sin(tiltX) * (d * 0.45));
    const frontZ = z + d * 0.42;
    g.add(cyl(0.035, 0.04, postH, 7, mat.timberDark, x - w * 0.44, yFloor + postH / 2, frontZ));
    g.add(cyl(0.035, 0.04, postH, 7, mat.timberDark, x + w * 0.44, yFloor + postH / 2, frontZ));
  }
}

/** Roman timber crane with mast, angled jib boom, rigging & suspended cargo */
export function addTimberCrane(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBase: number,
  z: number,
  scale = 1,
  rotY = 0,
  cargoMat?: THREE.Material,
): void {
  const cr = new THREE.Group();
  cr.position.set(x, yBase, z);
  cr.rotation.y = rotY;
  cr.scale.setScalar(scale);
  // A-frame legs & winch drum
  cr.add(box(0.11, 1.38, 0.11, mat.timberDark, -0.22, 0.69, 0));
  cr.add(box(0.11, 1.38, 0.11, mat.timberDark, 0.22, 0.69, 0));
  cr.add(cyl(0.12, 0.12, 0.48, 8, mat.timberPlank, 0, 0.42, 0));
  // Angled crane boom
  const boom = box(0.1, 0.11, 1.56, mat.timber, 0, 1.48, 0.46);
  boom.rotation.x = -0.32;
  cr.add(boom);
  // Pulley rope & suspended cargo block
  cr.add(cyl(0.018, 0.018, 0.72, 5, mat.clothCream, 0, 1.32, 1.12, false));
  if (cargoMat) {
    cr.add(box(0.36, 0.3, 0.36, cargoMat, 0, 0.86, 1.12));
  }
  g.add(cr);
}

/** Animated rising smoke puff sphere attached to chimney tip */
export function addSmokePuff(g: THREE.Group, mat: MaterialPalette, x: number, y: number, z: number, r = 0.2): void {
  const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat.clothCream);
  puff.name = 'smokePuff';
  puff.position.set(x, y, z);
  puff.userData.baseY = y;
  g.add(puff);
}

/** Classical Roman triangular pediment facade with recessed tympanum, dentil frieze, gilded relief medallion & 3 acroteria ornaments */
export function addPedimentFront(
  g: THREE.Group,
  mat: MaterialPalette,
  w: number,
  h: number,
  x: number,
  yBottom: number,
  z: number,
  rotY = 0,
  emblemMat?: THREE.Material,
): void {
  const p = new THREE.Group();
  p.position.set(x, yBottom, z);
  p.rotation.y = rotY;
  // Horizontal architrave & projecting dentil cornice
  p.add(box(w + 0.16, 0.14, 0.22, mat.marble, 0, 0.04, 0.06));
  p.add(box(w + 0.24, 0.07, 0.28, mat.gold, 0, 0.14, 0.08));
  // Recessed triangular tympanum panel
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.46, 0.16);
  shape.lineTo(w * 0.46, 0.16);
  shape.lineTo(0, h * 0.88);
  shape.closePath();
  const tympGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  applyWorldExtrudeUVs(tympGeo);
  const tymp = new THREE.Mesh(tympGeo, mat.travertine);
  tymp.position.z = -0.02;
  tymp.castShadow = true;
  p.add(tymp);
  // Sculpted central relief medallion inside tympanum
  p.add(cyl(Math.min(0.24, h * 0.24), Math.min(0.24, h * 0.24), 0.08, 12, emblemMat ?? mat.gold, 0, 0.18 + h * 0.28, 0.1));
  p.children[p.children.length - 1].rotation.x = Math.PI / 2;
  // Raking marble cornice beams framing the gable triangle
  const slopeLen = Math.hypot(w * 0.52, h);
  const angle = Math.atan2(h, w * 0.52);
  const leftBeam = box(slopeLen, 0.11, 0.24, mat.marble, -w * 0.26, h * 0.52, 0.08);
  leftBeam.rotation.z = angle;
  const rightBeam = box(slopeLen, 0.11, 0.24, mat.marble, w * 0.26, h * 0.52, 0.08);
  rightBeam.rotation.z = -angle;
  p.add(leftBeam, rightBeam);
  // 3 Classical Gilded Acroteria finials (left corner, right corner, and apex)
  const acrS = Math.min(0.18, w * 0.045);
  p.add(cone(acrS, acrS * 2.2, 6, mat.gold, -w * 0.48, 0.24 + acrS, 0.1));
  p.add(cone(acrS, acrS * 2.2, 6, mat.gold, w * 0.48, 0.24 + acrS, 0.1));
  p.add(cone(acrS * 1.25, acrS * 2.8, 6, mat.gold, 0, h + acrS * 1.3, 0.1));
  g.add(p);
}

/** Molded architectural stone cornice band with subtle dentil shadow trim wrapping a building wall */
export function addCorniceBand(
  g: THREE.Group,
  mat: MaterialPalette,
  w: number,
  d: number,
  yCenter: number,
  x = 0,
  z = 0,
  trimMat?: THREE.Material,
): void {
  const tm = trimMat ?? mat.marble;
  g.add(box(w + 0.14, 0.08, d + 0.14, mat.travertine, x, yCenter - 0.04, z));
  g.add(box(w + 0.24, 0.09, d + 0.24, tm, x, yCenter + 0.03, z));
}

/** Sculpted classical Roman hero/senator statue on a molded marble pedestal */
export function addRomanStatue(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
  statueMat?: THREE.Material,
  rotY = 0,
): void {
  const st = new THREE.Group();
  st.position.set(x, yBottom, z);
  st.rotation.y = rotY;
  st.scale.setScalar(scale);
  const sm = statueMat ?? mat.gold;
  // Molded marble pedestal
  st.add(box(0.42, 0.12, 0.42, mat.travertine, 0, 0.06, 0));
  st.add(box(0.32, 0.36, 0.32, mat.marble, 0, 0.3, 0));
  st.add(box(0.4, 0.08, 0.4, mat.marble, 0, 0.52, 0));
  // Draped toga body, shoulder mantle, raised spear/scroll & sculpted head
  st.add(cyl(0.11, 0.16, 0.46, 10, sm, 0, 0.78, 0));
  st.add(box(0.28, 0.16, 0.16, sm, 0, 0.96, 0));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), sm);
  head.position.set(0, 1.15, 0);
  head.castShadow = true;
  st.add(head);
  // Ceremonial bronze staff/spear held upright
  st.add(cyl(0.018, 0.02, 0.88, 6, mat.bronze, 0.17, 1.0, 0.04));
  g.add(st);
}

/** Ornamental terracotta urn planter with sculpted laurel topiary & blossoms */
export function addPottedPlanter(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  scale = 1,
): void {
  const u = new THREE.Group();
  u.position.set(x, yBottom, z);
  u.scale.setScalar(scale);
  u.add(cyl(0.18, 0.11, 0.24, 10, mat.terracotta, 0, 0.12, 0));
  u.add(cyl(0.21, 0.18, 0.055, 10, mat.marble, 0, 0.25, 0));
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 1), mat.foliageOlive);
  bush.position.set(0, 0.43, 0);
  bush.castShadow = true;
  u.add(bush);
  u.add(box(0.07, 0.07, 0.07, mat.crimson, 0.09, 0.52, 0.06, false));
  u.add(box(0.06, 0.06, 0.06, mat.gold, -0.07, 0.49, -0.05, false));
  g.add(u);
}

/** Corbeled Roman brick chimney stack with marble coping & terracotta flue pot */
export function addChimneyStack(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  yBottom: number,
  z: number,
  h = 0.85,
  w = 0.32,
): void {
  g.add(box(w, h, w, mat.brickRed, x, yBottom + h / 2, z));
  g.add(box(w + 0.09, 0.08, w + 0.09, mat.travertine, x, yBottom + h + 0.03, z));
  g.add(cyl(w * 0.28, w * 0.34, 0.18, 10, mat.terracotta, x, yBottom + h + 0.16, z));
}

/**
 * Architectural 3D Ribbed Roman Cupola Dome with stepped drum cornice,
 * actual sculpted meridian ribs catching raking sunlight, and a colonnaded skylight oculus lantern.
 */
export function addRibbedDome(
  g: THREE.Group,
  mat: MaterialPalette,
  r: number,
  x: number,
  yBase: number,
  z: number,
  domeMat: THREE.Material,
  ribMat?: THREE.Material,
): void {
  const grp = new THREE.Group();
  grp.position.set(x, yBase, z);

  // Smooth high-segment dome shell
  grp.add(dome(r, domeMat, 0, 0, 0, 24, 14, 0.52));

  // Stepped classical cornice rings at dome springing
  grp.add(cyl(r * 1.06, r * 1.09, 0.12, 22, mat.travertine, 0, 0.01, 0));
  grp.add(cyl(r * 1.09, r * 1.05, 0.08, 22, mat.marble, 0, 0.1, 0));

  // Actual 3D sculpted meridian ribs hugging the dome curvature!
  const ribMaterial = ribMat ?? mat.gold;
  const ribCount = r >= 1.4 ? 12 : 8;
  const ribTube = Math.min(0.055, Math.max(0.022, r * 0.028));
  const ribGeo = new THREE.TorusGeometry(r * 1.006, ribTube, 5, 14, Math.PI * 0.49);
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, ribMaterial);
    rib.rotation.y = a;
    rib.castShadow = true;
    rib.receiveShadow = true;
    grp.add(rib);
  }

  // Colonnaded classical skylight oculus lantern crowning the dome apex
  const lanY = r * 0.94;
  const lanR = r * 0.25;
  const lanH = r * 0.26;
  grp.add(cyl(lanR * 1.15, lanR * 1.24, 0.08, 14, mat.marble, 0, lanY, 0));
  grp.add(cyl(lanR * 0.72, lanR * 0.72, lanH, 10, mat.windowDark, 0, lanY + lanH * 0.5, 0, false));
  const colGeo = new THREE.CylinderGeometry(lanR * 0.11, lanR * 0.12, lanH, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lc = new THREE.Mesh(colGeo, mat.marble);
    lc.position.set(Math.cos(a) * lanR * 0.92, lanY + lanH * 0.5 + 0.02, Math.sin(a) * lanR * 0.92);
    lc.castShadow = true;
    grp.add(lc);
  }
  grp.add(cyl(lanR * 1.16, lanR * 1.08, 0.07, 14, mat.marble, 0, lanY + lanH + 0.03, 0));
  grp.add(dome(lanR * 1.02, ribMaterial, 0, lanY + lanH + 0.05, 0, 12, 8, 0.54));
  grp.add(cone(lanR * 0.24, r * 0.3, 6, mat.gold, 0, lanY + lanH + lanR + r * 0.12, 0));

  g.add(grp);
}

/** Wrought-iron bracket & painted hanging guild trade sign projecting over workshop fronts */
export function addGuildSign(
  g: THREE.Group,
  mat: MaterialPalette,
  x: number,
  y: number,
  z: number,
  plaqueMat: THREE.Material,
  emblemMat: THREE.Material,
  rotY = 0,
): void {
  const s = new THREE.Group();
  s.position.set(x, y, z);
  s.rotation.y = rotY;
  s.add(box(0.05, 0.05, 0.46, mat.ironMetal, 0, 0.24, 0.2));
  s.add(box(0.05, 0.32, 0.34, plaqueMat, 0, 0.04, 0.32));
  s.add(box(0.07, 0.14, 0.16, emblemMat, 0, 0.04, 0.32));
  g.add(s);
}
