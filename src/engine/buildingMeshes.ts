import * as THREE from 'three';
import { TILE_SIZE } from '../game/catalog';
import type { BuildingType, ResourceId } from '../game/types';
import type { MaterialPalette } from './materials';

export interface BuildingMeshExtra {
  watered?: boolean;
  hasAqueduct?: boolean;
  inventory?: Partial<Record<ResourceId, number>>;
}

const S = TILE_SIZE; // 2.4 world units per tile

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

function pitchedRoof(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  yBottom: number,
  x = 0,
  z = 0,
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, yBottom, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function addColumns(
  group: THREE.Group,
  positions: [number, number][],
  height: number,
  radius: number,
  yBase: number,
  mat: THREE.Material,
  capMat: THREE.Material,
): void {
  const colGeo = new THREE.CylinderGeometry(radius * 0.9, radius, height, 8);
  const capGeo = new THREE.BoxGeometry(radius * 2.6, 0.08, radius * 2.6);
  for (const [cx, cz] of positions) {
    const c = new THREE.Mesh(colGeo, mat);
    c.position.set(cx, yBase + height / 2, cz);
    c.castShadow = true;
    c.receiveShadow = true;
    group.add(c);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(cx, yBase + height + 0.04, cz);
    group.add(cap);
  }
}

// Base authored footprint (before any remaining multi-tile scaling)
const AUTHORED_BASE_SIZE: Partial<Record<BuildingType, number>> = {
  hospital: 2,
  oracle: 2,
  colosseum: 2,
  hippodrome: 2,
  governor_villa: 2,
  chariot_maker: 2,
  reservoir: 3,
  granary: 3,
  warehouse: 3,
  wheat_farm: 3,
  olive_grove: 3,
  vineyard: 3,
  fruit_orchard: 3,
  pig_farm: 3,
  fort: 4,
  senate: 5,
};

function addAqueductArchOverRoad(
  g: THREE.Group,
  mat: MaterialPalette,
  watered: boolean,
  connMask: number,
): void {
  // Elevated stone aqueduct bridge spanning cleanly over a paved road or plaza!
  const hasN = (connMask & 1) !== 0;
  const hasE = (connMask & 2) !== 0;
  const hasS = (connMask & 4) !== 0;
  const hasW = (connMask & 8) !== 0;
  // Determine aqueduct crossing axis (perpendicular to road direction if straight road)
  const runEW = (hasN || hasS) && !(hasE || hasW);
  const arch = new THREE.Group();
  // Two tall stone piers positioned neatly outside the road traffic lane
  arch.add(box(0.46, 1.56, 0.42, mat.travertine, -0.96, 0.78, 0));
  arch.add(box(0.46, 1.56, 0.42, mat.travertine, 0.96, 0.78, 0));
  arch.add(box(0.54, 0.16, 0.48, mat.stoneDark, -0.96, 0.08, 0));
  arch.add(box(0.54, 0.16, 0.48, mat.stoneDark, 0.96, 0.08, 0));
  // Overhead stone arch span & parapets
  arch.add(box(S * 1.04, 0.34, 0.44, mat.travertine, 0, 1.56, 0));
  arch.add(box(S * 1.04, 0.14, 0.1, mat.marble, 0, 1.79, -0.18));
  arch.add(box(S * 1.04, 0.14, 0.1, mat.marble, 0, 1.79, 0.18));
  arch.add(
    box(S * 1.04, 0.08, 0.24, watered ? mat.waterPool : mat.stoneDark, 0, 1.77, 0, false),
  );
  if (!runEW) arch.rotation.y = Math.PI / 2;
  g.add(arch);
}

function buildRawBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  houseTier = 1,
  dedicatedGod?: string,
  connMask = 0,
  stockLevel = 0,
  size = 1,
  governorRank = 0,
  extra?: BuildingMeshExtra,
): THREE.Group {
  const g = new THREE.Group();
  const isWatered = extra?.watered !== false;
  g.userData.buildingType = type;
  g.userData.houseTier = houseTier;
  g.userData.dedicatedGod = dedicatedGod;
  g.userData.connMask = connMask;
  g.userData.stockLevel = stockLevel;
  g.userData.size = size;
  g.userData.governorRank = governorRank;

  const hasN = (connMask & 1) !== 0;
  const hasE = (connMask & 2) !== 0;
  const hasS = (connMask & 4) !== 0;
  const hasW = (connMask & 8) !== 0;

  switch (type) {
    case 'road': {
      // Auto-tiling Roman stone highway: seamless joints across corners, T-junctions & crossroads!
      g.add(box(S * 1.0, 0.08, S * 1.0, mat.roadStone, 0, 0.04, 0, false));
      if (!hasN) g.add(box(S * 1.0, 0.11, 0.14, mat.travertine, 0, 0.055, -S * 0.43, false));
      if (!hasS) g.add(box(S * 1.0, 0.11, 0.14, mat.travertine, 0, 0.055, S * 0.43, false));
      if (!hasW) g.add(box(0.14, 0.11, S * 1.0, mat.travertine, -S * 0.43, 0.055, 0, false));
      if (!hasE) g.add(box(0.14, 0.11, S * 1.0, mat.travertine, S * 0.43, 0.055, 0, false));
      if ((hasN || hasS) && (hasE || hasW)) {
        g.add(box(0.42, 0.09, 0.42, mat.travertine, 0, 0.046, 0, false));
      }
      if (extra?.hasAqueduct) {
        addAqueductArchOverRoad(g, mat, isWatered, connMask);
      }
      return g;
    }

    case 'plaza': {
      // Auto-tiling Marble Forum Piazza: merges into continuous imperial squares with bollards on open corners
      g.add(box(S * 1.0, 0.1, S * 1.0, mat.travertine, 0, 0.05, 0, false));
      g.add(box(S * 0.78, 0.12, S * 0.78, mat.marble, 0, 0.06, 0, false));
      g.add(box(0.56, 0.13, 0.56, mat.terracotta, 0, 0.065, 0, false));
      if (!hasN && !hasW) g.add(cyl(0.06, 0.08, 0.28, 6, mat.bronze, -0.96, 0.18, -0.96));
      if (!hasN && !hasE) g.add(cyl(0.06, 0.08, 0.28, 6, mat.bronze, 0.96, 0.18, -0.96));
      if (!hasS && !hasW) g.add(cyl(0.06, 0.08, 0.28, 6, mat.bronze, -0.96, 0.18, 0.96));
      if (!hasS && !hasE) g.add(cyl(0.06, 0.08, 0.28, 6, mat.bronze, 0.96, 0.18, 0.96));
      if (extra?.hasAqueduct) {
        addAqueductArchOverRoad(g, mat, isWatered, connMask);
      }
      return g;
    }

    case 'bridge': {
      // Classic arched Roman Pons Lapideus spanning rivers! Auto-orients N–S or E–W.
      const runNS = (hasN || hasS) && !(hasE || hasW);
      const bridgeGrp = new THREE.Group();
      // Submerged stone abutment piers
      bridgeGrp.add(box(0.42, 0.92, 1.96, mat.stoneDark, -0.96, -0.1, 0));
      bridgeGrp.add(box(0.42, 0.92, 1.96, mat.stoneDark, 0.96, -0.1, 0));
      // Raised arched stone deck & roadbed
      bridgeGrp.add(box(S * 1.04, 0.22, 1.88, mat.travertine, 0, 0.34, 0));
      bridgeGrp.add(box(S * 1.04, 0.09, 1.48, mat.roadStone, 0, 0.47, 0, false));
      // Side marble balustrades & central keystone
      bridgeGrp.add(box(S * 1.02, 0.26, 0.16, mat.marble, 0, 0.56, -0.84));
      bridgeGrp.add(box(S * 1.02, 0.26, 0.16, mat.marble, 0, 0.56, 0.84));
      bridgeGrp.add(box(0.28, 0.34, 0.2, mat.travertine, 0, 0.58, -0.84));
      bridgeGrp.add(box(0.28, 0.34, 0.2, mat.travertine, 0, 0.58, 0.84));
      if (runNS) bridgeGrp.rotation.y = Math.PI / 2;
      g.add(bridgeGrp);
      return g;
    }

    case 'roadblock': {
      // Road slab with Roman wooden traffic barrier & crimson pennant marker
      g.add(box(S * 0.98, 0.08, S * 0.98, mat.roadStone, 0, 0.04, 0, false));
      g.add(box(0.24, 0.58, 0.24, mat.travertine, -0.78, 0.34, 0));
      g.add(box(0.24, 0.58, 0.24, mat.travertine, 0.78, 0.34, 0));
      g.add(box(1.56, 0.12, 0.12, mat.timber, 0, 0.44, 0));
      g.add(box(1.56, 0.09, 0.09, mat.crimson, 0, 0.26, 0));
      g.add(cyl(0.025, 0.025, 0.7, 6, mat.gold, -0.78, 0.85, 0));
      g.add(box(0.32, 0.18, 0.04, mat.crimson, -0.62, 1.08, 0));
      return g;
    }

    case 'garden': {
      // Manicured Roman Hortus with marble curb, cypresses, olive hedges, and central water urn
      g.add(box(S * 0.92, 0.12, S * 0.92, mat.travertine, 0, 0.06, 0));
      g.add(box(S * 0.78, 0.08, S * 0.78, mat.foliageOlive, 0, 0.13, 0, false));
      g.add(cyl(0.34, 0.4, 0.22, 8, mat.marble, 0, 0.24, 0));
      g.add(cyl(0.26, 0.26, 0.08, 8, mat.waterPool, 0, 0.34, 0, false));
      g.add(cyl(0.08, 0.12, 0.32, 8, mat.bronze, 0, 0.48, 0));
      for (const [cx, cz] of [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.92, 7), mat.foliageCypress);
        cone.position.set(cx, 0.62, cz);
        cone.castShadow = true;
        g.add(cone);
      }
      return g;
    }

    case 'house': {
      // Merged 2x2 Grand Patrician Estate / Imperial Palace compound!
      if (size === 2) {
        const span = S * 1.9;
        g.add(box(span, 0.22, span, mat.travertine, 0, 0.11, 0));
        g.add(box(span - 0.26, 0.14, span - 0.26, mat.marble, 0, 0.28, 0));
        // Rear grand main wing
        g.add(box(span - 0.44, 1.42, 1.32, mat.marble, 0, 1.06, -1.22));
        g.add(pitchedRoof(span - 0.3, 0.52, 1.46, mat.terracotta, 1.77, 0, -1.22));
        // Flanking east & west peristyle wings
        g.add(box(0.95, 1.08, 2.2, mat.stuccoCream, -1.52, 0.88, 0.55));
        g.add(box(0.95, 1.08, 2.2, mat.stuccoCream, 1.52, 0.88, 0.55));
        g.add(box(1.06, 0.14, 2.32, mat.terracotta, -1.52, 1.48, 0.55));
        g.add(box(1.06, 0.14, 2.32, mat.terracotta, 1.52, 1.48, 0.55));
        // Central marble atrium reflecting pool + gilded fountain statue
        g.add(box(1.72, 0.18, 1.58, mat.marble, 0, 0.42, 0.58));
        g.add(box(1.42, 0.08, 1.28, mat.waterPool, 0, 0.5, 0.58, false));
        g.add(cyl(0.12, 0.18, 0.68, 8, mat.gold, 0, 0.84, 0.58));
        // Colonnade & gilded dome for Tier 6 Imperial Palace
        addColumns(
          g,
          [
            [-1.32, -0.45],
            [-0.66, -0.45],
            [0, -0.45],
            [0.66, -0.45],
            [1.32, -0.45],
          ],
          1.34,
          0.085,
          0.35,
          mat.marble,
          mat.gold,
        );
        if (houseTier >= 6) {
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.68, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
            mat.gold,
          );
          dome.position.set(0, 2.18, -1.22);
          g.add(dome);
        }
        // Courtyard cypresses & crimson patrician banners
        for (const sx of [-1.72, 1.72]) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.25, 7), mat.foliageCypress);
          c.position.set(sx, 0.96, 1.76);
          g.add(c);
          g.add(box(0.24, 0.58, 0.06, mat.crimson, sx * 0.65, 1.42, -0.42));
        }
        return g;
      }

      if (houseTier === 0) {
        // Tier 0: Vacant Housing Lot — cleared Roman surveyor pad with corner wooden stakes & rope
        g.add(box(S * 0.86, 0.05, S * 0.86, mat.clayEarth, 0, 0.025, 0, false));
        const stakePos: [number, number][] = [
          [-0.86, -0.86],
          [0.86, -0.86],
          [-0.86, 0.86],
          [0.86, 0.86],
        ];
        for (const [sx, sz] of stakePos) {
          g.add(cyl(0.04, 0.045, 0.34, 6, mat.timberDark, sx, 0.18, sz));
        }
        // Taut surveyor rope lines connecting the 4 corner stakes
        g.add(box(1.72, 0.025, 0.025, mat.clothCream, 0, 0.26, -0.86, false));
        g.add(box(1.72, 0.025, 0.025, mat.clothCream, 0, 0.26, 0.86, false));
        g.add(box(0.025, 0.025, 1.72, mat.clothCream, -0.86, 0.26, 0, false));
        g.add(box(0.025, 0.025, 1.72, mat.clothCream, 0.86, 0.26, 0, false));
        // Small carved boundary stone
        g.add(box(0.24, 0.16, 0.18, mat.travertine, -0.48, 0.1, 0.46));
        return g;
      }

      if (houseTier === 1) {
        // Tier 1: Small Tent — authentic Caesar 3 Roman canvas A-frame tent with ridge pole & campfire stones
        g.add(box(S * 0.86, 0.06, S * 0.86, mat.clayEarth, 0, 0.03, 0, false));
        g.add(pitchedRoof(1.38, 0.84, 1.44, mat.clothCream, 0.06, -0.1, -0.08));
        // Darker tent doorway flap & wooden ridge pole
        g.add(box(0.36, 0.44, 0.06, mat.timberDark, -0.1, 0.28, 0.64));
        g.add(box(0.08, 0.08, 1.56, mat.timber, -0.1, 0.9, -0.08));
        g.add(cyl(0.035, 0.035, 0.92, 6, mat.timberDark, -0.1, 0.46, 0.66));
        g.add(cyl(0.035, 0.035, 0.92, 6, mat.timberDark, -0.1, 0.46, -0.82));
        // Campfire stone ring & warm ember beside the tent
        g.add(cyl(0.2, 0.24, 0.09, 8, mat.stoneDark, 0.66, 0.08, 0.44));
        g.add(cyl(0.09, 0.03, 0.16, 6, mat.fireGlow, 0.66, 0.18, 0.44));
        return g;
      }

      // Base foundation plinth for Tier 2+ permanent Roman homes
      g.add(box(S * 0.86, 0.12, S * 0.86, mat.travertine, 0, 0.06, 0));

      if (houseTier === 2) {
        // Tier 2: Casa / Small Shanty-Domus (stucco & terracotta roof)
        g.add(box(1.56, 0.82, 1.44, mat.stuccoWarm, 0, 0.52, 0));
        g.add(pitchedRoof(1.74, 0.46, 1.6, mat.terracotta, 0.93));
        g.add(box(0.3, 0.46, 0.08, mat.timberDark, 0, 0.35, 0.73));
        g.add(box(0.22, 0.2, 0.08, mat.timber, -0.44, 0.56, 0.73));
        g.add(box(0.22, 0.2, 0.08, mat.timber, 0.44, 0.56, 0.73));
      } else if (houseTier === 3) {
        // Tier 3: Insula (two-story Roman apartment with colonnade)
        g.add(box(1.8, 0.76, 1.72, mat.travertine, 0, 0.5, 0));
        g.add(box(1.9, 0.09, 1.82, mat.marble, 0, 0.92, 0));
        g.add(box(1.72, 0.78, 1.62, mat.stuccoWarm, 0, 1.35, 0));
        g.add(pitchedRoof(1.92, 0.46, 1.8, mat.terracotta, 1.74));
        addColumns(g, [[-0.74, 0.84], [-0.25, 0.84], [0.25, 0.84], [0.74, 0.84]], 0.72, 0.06, 0.12, mat.marble, mat.travertine);
      } else if (houseTier === 4) {
        // Tier 4: Grand Domus (peristyle courtyard villa with impluvium)
        g.add(box(1.96, 0.16, 1.96, mat.marble, 0, 0.14, 0));
        g.add(box(1.88, 0.95, 0.62, mat.stuccoCream, 0, 0.68, -0.6));
        g.add(pitchedRoof(1.98, 0.38, 0.74, mat.terracotta, 1.15, 0, -0.6));
        g.add(box(0.5, 0.82, 1.25, mat.stuccoCream, -0.68, 0.62, 0.25));
        g.add(box(0.5, 0.82, 1.25, mat.stuccoCream, 0.68, 0.62, 0.25));
        g.add(box(0.58, 0.12, 1.32, mat.terracotta, -0.68, 1.07, 0.25));
        g.add(box(0.58, 0.12, 1.32, mat.terracotta, 0.68, 1.07, 0.25));
        g.add(box(0.68, 0.14, 0.68, mat.marble, 0, 0.25, 0.28));
        g.add(box(0.54, 0.06, 0.54, mat.waterPool, 0, 0.31, 0.28, false));
      } else if (houseTier === 5) {
        // Tier 5: Patrician Villa (marble colonnade, gilded trim, cypresses & pool)
        g.add(box(2.08, 0.22, 2.08, mat.marble, 0, 0.14, 0));
        g.add(box(1.92, 1.22, 0.85, mat.marble, 0, 0.84, -0.52));
        g.add(pitchedRoof(2.05, 0.45, 0.98, mat.terracotta, 1.45, 0, -0.52));
        g.add(box(0.42, 0.18, 0.12, mat.gold, 0, 1.56, -0.02));
        addColumns(
          g,
          [[-0.78, 0.02], [-0.26, 0.02], [0.26, 0.02], [0.78, 0.02]],
          1.12,
          0.075,
          0.25,
          mat.marble,
          mat.gold,
        );
        g.add(box(0.92, 0.14, 0.72, mat.marble, 0, 0.3, 0.52));
        g.add(box(0.76, 0.06, 0.56, mat.waterPool, 0, 0.36, 0.52, false));
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.75, 7), mat.foliageCypress);
        c1.position.set(-0.78, 0.62, 0.66);
        const c2 = c1.clone();
        c2.position.set(0.78, 0.62, 0.66);
        g.add(c1, c2);
      } else {
        // Tier 6: Imperial Palace (monumental double-tier marble estate with gilded dome, crimson banners & pools)
        g.add(box(2.2, 0.24, 2.2, mat.travertine, 0, 0.12, 0));
        g.add(box(2.06, 0.14, 2.06, mat.marble, 0, 0.3, 0));
        g.add(box(1.96, 1.36, 0.92, mat.marble, 0, 1.02, -0.48));
        g.add(pitchedRoof(2.08, 0.44, 1.04, mat.terracotta, 1.7, 0, -0.48));
        const palaceDome = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
          mat.gold,
        );
        palaceDome.position.set(0, 1.98, -0.48);
        g.add(palaceDome);
        addColumns(
          g,
          [[-0.82, 0.08], [-0.41, 0.08], [0, 0.08], [0.41, 0.08], [0.82, 0.08]],
          1.26,
          0.075,
          0.36,
          mat.marble,
          mat.gold,
        );
        // Side marble balustrades & turquoise courtyard basin
        g.add(box(1.1, 0.16, 0.78, mat.marble, 0, 0.42, 0.58));
        g.add(box(0.92, 0.06, 0.6, mat.waterPool, 0, 0.49, 0.58, false));
        g.add(cyl(0.08, 0.12, 0.52, 8, mat.gold, 0, 0.7, 0.58));
        for (const sx of [-0.88, 0.88]) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.88, 7), mat.foliageCypress);
          c.position.set(sx, 0.76, 0.72);
          g.add(c);
          g.add(box(0.18, 0.45, 0.06, mat.crimson, sx, 1.32, 0.06));
        }
      }
      return g;
    }

    case 'reservoir': {
      // Dedicated 3×3 Castellum Aquae cistern: thick stepped travertine basin, corner bastions, bronze sluices, dry vs. filled water!
      const span = S * 2.86;
      const wallT = 0.72;
      g.add(box(span + 0.2, 0.26, span + 0.2, mat.stoneDark, 0, 0.13, 0));
      // 4 perimeter cistern walls forming a true sunken reservoir pool
      const half = span * 0.5 - wallT * 0.5;
      g.add(box(span, 1.56, wallT, mat.travertine, 0, 1.02, -half));
      g.add(box(span, 1.56, wallT, mat.travertine, 0, 1.02, half));
      g.add(box(wallT, 1.56, span - wallT * 2, mat.travertine, -half, 1.02, 0));
      g.add(box(wallT, 1.56, span - wallT * 2, mat.travertine, half, 1.02, 0));
      // Inner dry stone floor + shimmering water sheet when watered
      const innerSpan = span - wallT * 2 + 0.04;
      g.add(box(innerSpan, 0.18, innerSpan, mat.stoneDark, 0, 0.44, 0, false));
      if (isWatered) {
        g.add(box(innerSpan, 0.16, innerSpan, mat.waterPool, 0, 1.48, 0, false));
      }
      // Corner heavy stone buttress piers + decorative marble coping
      for (const [bx, bz] of [[-half - 0.12, -half - 0.12], [half + 0.12, -half - 0.12], [-half - 0.12, half + 0.12], [half + 0.12, half + 0.12]]) {
        g.add(box(0.84, 1.88, 0.84, mat.stoneDark, bx, 1.12, bz));
        g.add(box(0.92, 0.14, 0.92, mat.marble, bx, 2.08, bz));
      }
      // Four cardinal aqueduct sluice intakes/outlets
      const outEdge = span * 0.5 + 0.08;
      g.add(box(0.76, 0.68, 0.24, mat.bronze, 0, 1.46, outEdge));
      g.add(box(0.76, 0.68, 0.24, mat.bronze, 0, 1.46, -outEdge));
      g.add(box(0.24, 0.68, 0.76, mat.bronze, outEdge, 1.46, 0));
      g.add(box(0.24, 0.68, 0.76, mat.bronze, -outEdge, 1.46, 0));
      // Stone inspection catwalk across center with central valve turret
      g.add(box(innerSpan, 0.14, 0.46, mat.marble, 0, 1.66, 0));
      g.add(cyl(0.32, 0.38, 0.44, 8, mat.bronze, 0, 1.9, 0));
      return g;
    }

    case 'well': {
      // Classic Roman Puteus: cylindrical stone wellhead, cool dark water disc, timber uprights & hanging bucket
      g.add(box(S * 0.78, 0.08, S * 0.78, mat.roadStone, 0, 0.04, 0, false));
      g.add(cyl(0.56, 0.62, 0.58, 12, mat.travertine, 0, 0.34, 0));
      g.add(cyl(0.42, 0.42, 0.08, 10, mat.waterPool, 0, 0.61, 0, false));
      g.add(box(0.12, 1.05, 0.12, mat.timberDark, -0.5, 0.88, 0));
      g.add(box(0.12, 1.05, 0.12, mat.timberDark, 0.5, 0.88, 0));
      g.add(box(1.18, 0.1, 0.12, mat.timber, 0, 1.38, 0));
      g.add(pitchedRoof(1.26, 0.24, 0.62, mat.terracotta, 1.42));
      g.add(cyl(0.03, 0.03, 0.44, 6, mat.clothCream, 0, 1.12, 0, false));
      g.add(cyl(0.12, 0.1, 0.2, 8, mat.timber, 0, 0.86, 0));
      return g;
    }

    case 'aqueduct': {
      // Auto-tiling towering Roman stone aqueduct arch carrying turquoise water (or dry trough if unpowered)
      const nConn = hasN || connMask === 0;
      const sConn = hasS || connMask === 0;
      const eConn = hasE;
      const wConn = hasW;
      const channelMat = isWatered ? mat.waterPool : mat.stoneDark;
      g.add(box(0.48, 1.46, 0.48, mat.travertine, 0, 0.73, 0));
      g.add(box(0.56, 0.18, 0.56, mat.stoneDark, 0, 0.09, 0));
      g.add(box(0.5, 0.34, 0.5, mat.travertine, 0, 1.54, 0));
      g.add(box(0.28, 0.09, 0.28, channelMat, 0, 1.76, 0, false));
      const halfSpan = S * 0.52;
      if (nConn) {
        g.add(box(0.44, 0.34, halfSpan, mat.travertine, 0, 1.54, -halfSpan * 0.5));
        g.add(box(0.11, 0.15, halfSpan, mat.marble, -0.18, 1.77, -halfSpan * 0.5));
        g.add(box(0.11, 0.15, halfSpan, mat.marble, 0.18, 1.77, -halfSpan * 0.5));
        g.add(box(0.26, 0.09, halfSpan, channelMat, 0, 1.76, -halfSpan * 0.5, false));
      }
      if (sConn) {
        g.add(box(0.44, 0.34, halfSpan, mat.travertine, 0, 1.54, halfSpan * 0.5));
        g.add(box(0.11, 0.15, halfSpan, mat.marble, -0.18, 1.77, halfSpan * 0.5));
        g.add(box(0.11, 0.15, halfSpan, mat.marble, 0.18, 1.77, halfSpan * 0.5));
        g.add(box(0.26, 0.09, halfSpan, channelMat, 0, 1.76, halfSpan * 0.5, false));
      }
      if (eConn) {
        g.add(box(halfSpan, 0.34, 0.44, mat.travertine, halfSpan * 0.5, 1.54, 0));
        g.add(box(halfSpan, 0.15, 0.11, mat.marble, halfSpan * 0.5, 1.77, -0.18));
        g.add(box(halfSpan, 0.15, 0.11, mat.marble, halfSpan * 0.5, 1.77, 0.18));
        g.add(box(halfSpan, 0.09, 0.26, channelMat, halfSpan * 0.5, 1.76, 0, false));
      }
      if (wConn) {
        g.add(box(halfSpan, 0.34, 0.44, mat.travertine, -halfSpan * 0.5, 1.54, 0));
        g.add(box(halfSpan, 0.15, 0.11, mat.marble, -halfSpan * 0.5, 1.77, -0.18));
        g.add(box(halfSpan, 0.15, 0.11, mat.marble, -halfSpan * 0.5, 1.77, 0.18));
        g.add(box(halfSpan, 0.09, 0.26, channelMat, -halfSpan * 0.5, 1.76, 0, false));
      }
      return g;
    }

    case 'fountain': {
      // Aqueduct Nymphaeum: flowing turquoise water + animated jet ONLY when connected to a watered Reservoir!
      g.add(box(S * 0.88, 0.14, S * 0.88, mat.travertine, 0, 0.07, 0));
      g.add(cyl(0.72, 0.78, 0.34, 8, mat.marble, 0, 0.3, 0));
      g.add(cyl(0.6, 0.6, 0.1, 8, isWatered ? mat.waterPool : mat.stoneDark, 0, 0.46, 0, false));
      g.add(cyl(0.16, 0.22, 0.68, 8, mat.marble, 0, 0.64, 0));
      g.add(cyl(0.28, 0.12, 0.14, 8, mat.bronze, 0, 0.98, 0));
      if (isWatered) {
        const jet = cyl(0.06, 0.14, 0.48, 8, mat.waterPool, 0, 1.24, 0, false);
        jet.name = 'waterJet';
        g.add(jet);
      }
      // Mini aqueduct arch backdrop
      g.add(box(0.32, 1.35, 0.34, mat.travertine, -0.68, 0.78, -0.64));
      g.add(box(0.32, 1.35, 0.34, mat.travertine, 0.68, 0.78, -0.64));
      g.add(box(1.72, 0.28, 0.38, mat.travertine, 0, 1.48, -0.64));
      g.add(box(1.74, 0.08, 0.2, isWatered ? mat.waterPool : mat.stoneDark, 0, 1.64, -0.64, false));
      return g;
    }

    case 'wheat_farm': {
      // Native 3×3 Roman Wheat Farm: corner villa-rustica cottage + expansive furrowed growing wheat rows!
      const span = S * 2.9;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Corner Roman stone farmhouse + wooden grain wain
      g.add(box(1.9, 1.0, 1.65, mat.stuccoWarm, -2.15, 0.56, -2.15));
      g.add(pitchedRoof(2.08, 0.48, 1.8, mat.terracotta, 1.06, -2.15, -2.15));
      g.add(box(0.82, 0.45, 0.56, mat.timber, -0.55, 0.3, -2.4));
      // Animated crop rows anchored at ground level (y = 0.08) so scale.y grows upward from the soil!
      const wheatMat = mat.wheatGold.clone();
      const cropGroup = new THREE.Group();
      cropGroup.name = 'cropGrowth';
      cropGroup.position.y = 0.08;
      cropGroup.userData.cropMat = wheatMat;
      for (let r = 0; r < 6; r++) {
        const rz = -0.55 + r * 0.72;
        cropGroup.add(box(span - 0.52, 0.56, 0.44, wheatMat, 0, 0.28, rz));
      }
      for (let r = 0; r < 3; r++) {
        const rz = -2.85 + r * 0.72;
        cropGroup.add(box(3.3, 0.56, 0.44, wheatMat, 1.5, 0.28, rz));
      }
      g.add(cropGroup);
      return g;
    }

    case 'olive_grove': {
      // Native 3×3 Mediterranean Olive Grove: corner press cottage + 10 olive trees with growing fruiting crowns
      const span = S * 2.9;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      g.add(box(1.85, 0.96, 1.55, mat.stuccoCream, -2.15, 0.54, -2.15));
      g.add(pitchedRoof(2.02, 0.44, 1.72, mat.terracotta, 1.02, -2.15, -2.15));
      const treeCoords: [number, number][] = [
        [0.4, -2.2], [2.1, -2.2],
        [-2.2, -0.2], [-0.4, -0.2], [1.4, -0.2], [2.6, 0.3],
        [-2.2, 1.9], [-0.5, 1.9], [1.2, 1.9], [2.5, 2.2],
      ];
      const oliveFruitGroup = new THREE.Group();
      oliveFruitGroup.name = 'cropFruits';
      for (const [tx, tz] of treeCoords) {
        g.add(cyl(0.11, 0.15, 0.76, 6, mat.timberDark, tx, 0.42, tz));
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(0.58, 0), mat.foliageOlive);
        canopy.position.set(tx, 1.0, tz);
        canopy.scale.set(1.2, 0.78, 1.2);
        canopy.castShadow = true;
        g.add(canopy);
        const berry1 = box(0.14, 0.14, 0.14, mat.vinePurple, tx + 0.25, 0.92, tz + 0.2);
        const berry2 = box(0.13, 0.13, 0.13, mat.foliageCypress, tx - 0.22, 0.98, tz - 0.18);
        oliveFruitGroup.add(berry1, berry2);
      }
      g.add(oliveFruitGroup);
      return g;
    }

    case 'vineyard': {
      // Native 3×3 Roman Vineyard: corner vintner villa + trellised vine rows with growing green foliage & grapes
      const span = S * 2.9;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      g.add(box(1.82, 0.98, 1.6, mat.stuccoWarm, -2.15, 0.55, -2.15));
      g.add(pitchedRoof(2.0, 0.44, 1.76, mat.terracotta, 1.04, -2.15, -2.15));
      const vineGrowth = new THREE.Group();
      vineGrowth.name = 'cropGrowth';
      vineGrowth.position.y = 0.2;
      const grapeGroup = new THREE.Group();
      grapeGroup.name = 'cropFruits';
      for (let i = 0; i < 5; i++) {
        const rz = -0.55 + i * 0.88;
        g.add(box(span - 0.56, 0.1, 0.1, mat.timber, 0, 0.76, rz));
        vineGrowth.add(box(span - 0.62, 0.52, 0.3, mat.foliageOlive, 0, 0.26, rz));
        for (const gx of [-2.0, 0, 2.0]) {
          grapeGroup.add(box(0.45, 0.26, 0.36, mat.vinePurple, gx + (i % 2) * 0.35, 0.45, rz));
        }
      }
      for (let i = 0; i < 2; i++) {
        const rz = -2.55 + i * 0.92;
        g.add(box(3.2, 0.1, 0.1, mat.timber, 1.5, 0.76, rz));
        vineGrowth.add(box(3.15, 0.52, 0.3, mat.foliageOlive, 1.5, 0.26, rz));
        grapeGroup.add(box(0.5, 0.26, 0.36, mat.vinePurple, 1.5, 0.45, rz));
      }
      g.add(vineGrowth, grapeGroup);
      return g;
    }

    case 'fruit_orchard': {
      // Native 3×3 Mediterranean Fig & Citrus Orchard with blossoming/ripening fruit animation
      const span = S * 2.9;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      g.add(box(1.82, 0.96, 1.56, mat.stuccoWarm, -2.15, 0.54, -2.15));
      g.add(pitchedRoof(2.0, 0.44, 1.72, mat.terracotta, 1.02, -2.15, -2.15));
      const fruitTrees: [number, number][] = [
        [0.4, -2.2], [2.2, -2.2],
        [-2.2, -0.1], [-0.4, -0.1], [1.4, -0.1],
        [-2.2, 1.9], [-0.4, 1.9], [1.4, 1.9], [2.5, 1.1],
      ];
      const fruitGroup = new THREE.Group();
      fruitGroup.name = 'cropFruits';
      for (const [tx, tz] of fruitTrees) {
        g.add(cyl(0.1, 0.14, 0.72, 6, mat.timberDark, tx, 0.4, tz));
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.54, 0), mat.foliageOlive);
        crown.position.set(tx, 0.96, tz);
        crown.castShadow = true;
        g.add(crown);
        fruitGroup.add(box(0.18, 0.18, 0.18, mat.wheatGold, tx + 0.26, 0.88, tz + 0.22));
        fruitGroup.add(box(0.18, 0.18, 0.18, mat.terracotta, tx - 0.24, 0.96, tz + 0.2));
      }
      g.add(fruitGroup);
      return g;
    }

    case 'pig_farm': {
      // Native 3×3 Roman Suile Livestock Ranch with timber corral, barn, watering trough & lively animated herd
      const span = S * 2.9;
      const half = span * 0.47;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Corral fencing around the entire 3×3 yard
      g.add(box(span - 0.2, 0.3, 0.1, mat.timber, 0, 0.24, -half));
      g.add(box(span - 0.2, 0.3, 0.1, mat.timber, 0, 0.24, half));
      g.add(box(0.1, 0.3, span - 0.2, mat.timber, -half, 0.24, 0));
      g.add(box(0.1, 0.3, span - 0.2, mat.timber, half, 0.24, 0));
      // Timber barn shelter in corner
      g.add(box(2.3, 1.05, 1.75, mat.timberDark, -1.9, 0.6, -1.9));
      g.add(pitchedRoof(2.5, 0.5, 1.92, mat.wheatGold, 1.12, -1.9, -1.9));
      // Stone watering trough
      g.add(box(1.3, 0.26, 0.52, mat.stoneDark, 1.5, 0.2, -1.8));
      g.add(box(1.12, 0.12, 0.36, mat.waterPool, 1.5, 0.3, -1.8, false));
      // Livestock herd grazing across the corral (animated while employed!)
      const livestockGroup = new THREE.Group();
      livestockGroup.name = 'farmLivestock';
      const pigs: [number, number, number][] = [
        [-1.8, 0.8, 0.4], [-0.4, 0.4, -0.5], [0.9, 0.9, 1.1],
        [-1.1, 2.0, -0.9], [0.5, 2.1, 0.2], [2.0, 1.6, 1.5], [1.8, -0.2, -0.3],
      ];
      for (const [px, pz, rot] of pigs) {
        const pig = box(0.46, 0.3, 0.28, mat.stuccoWarm, px, 0.24, pz);
        pig.rotation.y = rot;
        pig.userData.baseX = px;
        pig.userData.baseZ = pz;
        pig.userData.baseRot = rot;
        livestockGroup.add(pig);
      }
      g.add(livestockGroup);
      return g;
    }

    case 'fishing_wharf': {
      // Riverbank/coastal wooden pier with drying racks, fish baskets & docked fishing skiff!
      g.add(box(S * 0.9, 0.18, S * 0.9, mat.travertine, 0, 0.09, 0));
      g.add(box(0.84, 0.6, 0.72, mat.stuccoCream, -0.46, 0.48, -0.42));
      g.add(pitchedRoof(0.96, 0.3, 0.82, mat.terracotta, 0.78, -0.46, -0.42));
      // Wooden jetty planks extending out
      g.add(box(1.1, 0.16, 1.35, mat.timber, 0.24, 0.2, 0.65));
      g.add(cyl(0.06, 0.06, 0.65, 6, mat.timberDark, -0.22, 0.26, 1.24));
      g.add(cyl(0.06, 0.06, 0.65, 6, mat.timberDark, 0.7, 0.26, 1.24));
      // Drying rack & baskets
      g.add(box(0.56, 0.45, 0.08, mat.clothCream, 0.52, 0.44, -0.48));
      g.add(cyl(0.14, 0.11, 0.26, 8, mat.wheatGold, -0.52, 0.31, 0.46));
      // Moored small fishing skiff
      const skiff = new THREE.Group();
      skiff.position.set(0.32, 0.06, 1.62);
      skiff.add(box(0.92, 0.2, 0.42, mat.timberDark, 0, 0.1, 0));
      skiff.add(cyl(0.03, 0.04, 0.85, 6, mat.timber, 0, 0.48, 0));
      skiff.add(box(0.05, 0.52, 0.62, mat.clothCream, 0.04, 0.56, 0));
      g.add(skiff);
      return g;
    }

    case 'clay_pit':
    case 'iron_mine':
    case 'marble_quarry': {
      const rockMat =
        type === 'clay_pit' ? mat.clayEarth : type === 'iron_mine' ? mat.ironMetal : mat.marble;
      g.add(box(S * 0.92, 0.14, S * 0.92, mat.stoneDark, 0, 0.07, 0));
      g.add(box(1.5, 0.22, 1.4, rockMat, 0.1, 0.2, 0.1));
      // Timber A-frame crane hoist
      g.add(box(0.12, 1.3, 0.12, mat.timberDark, -0.65, 0.72, -0.55));
      g.add(box(0.12, 1.3, 0.12, mat.timberDark, -0.65, 0.72, 0.25));
      const boom = box(1.35, 0.11, 0.11, mat.timber, -0.12, 1.24, -0.15);
      boom.rotation.z = 0.22;
      g.add(boom);
      // Stacked extracted material blocks
      g.add(box(0.45, 0.38, 0.45, rockMat, 0.52, 0.44, -0.42));
      g.add(box(0.42, 0.34, 0.42, rockMat, 0.48, 0.42, 0.46));
      return g;
    }

    case 'timber_yard': {
      // Roman Sawmill & Logging Camp: timber shed, stacked pine logs & saw frame
      g.add(box(S * 0.92, 0.12, S * 0.92, mat.clayEarth, 0, 0.06, 0, false));
      g.add(box(1.15, 0.72, 0.96, mat.timber, -0.42, 0.48, -0.44));
      g.add(pitchedRoof(1.28, 0.34, 1.08, mat.timberDark, 0.84, -0.42, -0.44));
      // Stacked timber logs
      for (let i = 0; i < 3; i++) {
        const log = cyl(0.14, 0.14, 1.15, 8, mat.timberDark, 0.54, 0.24 + (i === 2 ? 0.22 : 0), i === 2 ? 0.36 : 0.22 + i * 0.28);
        log.rotation.z = Math.PI / 2;
        g.add(log);
      }
      g.add(box(0.12, 0.88, 0.12, mat.timberDark, -0.52, 0.54, 0.55));
      g.add(box(0.84, 0.08, 0.14, mat.ironMetal, -0.18, 0.62, 0.55));
      return g;
    }

    case 'bakery':
    case 'oil_press':
    case 'winery':
    case 'pottery_workshop':
    case 'furniture_workshop':
    case 'weaponsmith': {
      g.add(box(S * 0.88, 0.14, S * 0.88, mat.travertine, 0, 0.07, 0));
      g.add(box(1.66, 0.86, 1.48, mat.stuccoWarm, -0.08, 0.56, -0.08));
      g.add(pitchedRoof(1.82, 0.42, 1.62, mat.terracottaDark, 0.99, -0.08, -0.08));
      // Chimney / Kiln / Forge distinctive silhouette + animated smoke puff
      const chimney = cyl(0.16, 0.24, 1.65, 8, mat.stoneDark, 0.56, 0.9, -0.48);
      g.add(chimney);
      if (type === 'bakery' || type === 'pottery_workshop' || type === 'weaponsmith') {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 7, 6),
          mat.clothCream,
        );
        puff.name = 'smokePuff';
        puff.position.set(0.56, 1.92, -0.48);
        g.add(puff);
      }
      if (type === 'weaponsmith') {
        g.add(box(0.48, 0.26, 0.48, mat.fireGlow, 0.64, 0.28, 0.52));
        g.add(box(0.32, 0.24, 0.18, mat.ironMetal, -0.45, 0.26, 0.76));
      } else if (type === 'furniture_workshop') {
        // Carved cedar table & joiner workbench outside
        g.add(box(0.68, 0.28, 0.4, mat.timber, 0.42, 0.28, 0.68));
        g.add(box(0.34, 0.42, 0.34, mat.timberDark, -0.46, 0.34, 0.7));
        g.add(box(0.58, 0.1, 0.2, mat.gold, 0.42, 0.46, 0.68));
      } else if (type === 'winery') {
        g.add(cyl(0.16, 0.16, 0.38, 8, mat.timberDark, 0.55, 0.32, 0.62));
        g.add(cyl(0.16, 0.16, 0.38, 8, mat.vinePurple, 0.18, 0.32, 0.68));
      } else if (type === 'oil_press') {
        g.add(cyl(0.28, 0.28, 0.26, 10, mat.stoneDark, 0.52, 0.28, 0.6));
        g.add(box(0.6, 0.1, 0.1, mat.timber, 0.52, 0.45, 0.6));
      } else {
        // Bakery / Pottery amphorae outside
        g.add(cyl(0.14, 0.11, 0.36, 8, mat.terracotta, 0.55, 0.3, 0.65));
        g.add(cyl(0.14, 0.11, 0.36, 8, mat.terracotta, 0.22, 0.3, 0.68));
      }
      return g;
    }

    case 'granary': {
      // Native 3×3 Monumental Buttressed Roman Horreum with twin vaulted roof bays & live grain/food crates!
      const span = S * 2.86;
      g.add(box(span, 0.32, span, mat.stoneDark, 0, 0.16, 0));
      // Raised stone pilae arcade foundation + main twin-wing granary hall
      g.add(box(span - 0.7, 1.52, 4.4, mat.travertine, 0, 1.08, -0.4));
      g.add(pitchedRoof(span - 0.4, 0.78, 4.64, mat.terracotta, 1.84, 0, -0.4));
      // Masonry buttresses along perimeter
      for (const bx of [-2.4, -1.2, 0, 1.2, 2.4]) {
        g.add(box(0.28, 1.46, 0.34, mat.marble, bx, 1.04, 1.86));
        g.add(box(0.28, 1.46, 0.34, mat.marble, bx, 1.04, -2.66));
      }
      // Front covered loading dock & live food sacks/baskets reflecting stockLevel (0..4)
      g.add(box(3.4, 0.18, 1.2, mat.travertine, 0, 0.4, 2.45));
      if (stockLevel >= 1) g.add(box(0.86, 0.52, 0.62, mat.wheatGold, -1.2, 0.74, 2.48));
      if (stockLevel >= 2) g.add(box(0.86, 0.52, 0.62, mat.clothCream, -0.2, 0.74, 2.48));
      if (stockLevel >= 3) g.add(box(0.86, 0.52, 0.62, mat.terracotta, 0.8, 0.74, 2.48));
      if (stockLevel >= 4) {
        g.add(box(0.76, 0.46, 0.54, mat.wheatGold, -0.7, 1.22, 2.46));
        g.add(box(0.76, 0.46, 0.54, mat.foliageOlive, 0.35, 1.22, 2.46));
      }
      return g;
    }

    case 'warehouse': {
      // Authentic Caesar 3 Native 3×3 8-Bay Open-Air Goods Yard displaying REAL stacked goods from localInventory!
      const span = S * 2.9;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      // Low stone yard border walls with wide front cart entrance
      g.add(box(span, 0.36, 0.18, mat.stoneDark, 0, 0.32, -span * 0.48));
      g.add(box(0.18, 0.36, span, mat.stoneDark, -span * 0.48, 0.32, 0));
      g.add(box(0.18, 0.36, span, mat.stoneDark, span * 0.48, 0.32, 0));
      // Central Clerk's Office pavilion (classic Caesar 3 center bay!)
      g.add(box(1.9, 1.16, 1.9, mat.stuccoWarm, 0, 0.74, 0));
      g.add(pitchedRoof(2.12, 0.5, 2.12, mat.terracottaDark, 1.32, 0, 0));
      // 8 perimeter storage bays around the central office
      const bayCoords: [number, number][] = [
        [-2.15, -2.15], [0, -2.15], [2.15, -2.15],
        [-2.15, 0],                 [2.15, 0],
        [-2.15, 2.15],  [0, 2.15],  [2.15, 2.15],
      ];
      for (const [bx, bz] of bayCoords) {
        g.add(box(1.82, 0.05, 1.82, mat.roadStone, bx, 0.18, bz, false));
      }
      // Build list of up to 8 visible stacks from actual localInventory (or fallback to stockLevel)
      const invEntries: { res: ResourceId; qty: number }[] = [];
      if (extra?.inventory) {
        for (const [k, v] of Object.entries(extra.inventory) as [ResourceId, number][]) {
          if (v && v >= 1) {
            const stacks = Math.min(3, Math.ceil(v / 10));
            for (let s = 0; s < stacks; s++) invEntries.push({ res: k, qty: v });
          }
        }
      }
      const fallbackCount = invEntries.length > 0 ? Math.min(8, invEntries.length) : stockLevel * 2;
      for (let i = 0; i < Math.min(8, fallbackCount); i++) {
        const [bx, bz] = bayCoords[i];
        const res = invEntries[i]?.res;
        if (res === 'marble') {
          g.add(box(0.74, 0.56, 0.74, mat.marble, bx - 0.38, 0.48, bz - 0.26));
          g.add(box(0.74, 0.56, 0.74, mat.marble, bx + 0.36, 0.48, bz + 0.24));
          g.add(box(0.66, 0.48, 0.66, mat.marble, bx, 0.98, bz));
        } else if (res === 'wine' || res === 'olive_oil' || res === 'pottery') {
          const jarMat = res === 'wine' ? mat.vinePurple : res === 'olive_oil' ? mat.foliageOlive : mat.terracotta;
          for (const [ox, oz] of [[-0.4, -0.36], [0.4, -0.36], [-0.4, 0.36], [0.4, 0.36]]) {
            g.add(cyl(0.22, 0.18, 0.68, 8, jarMat, bx + ox, 0.54, bz + oz));
          }
        } else if (res === 'timber' || res === 'furniture') {
          const woodMat = res === 'furniture' ? mat.timber : mat.timberDark;
          g.add(box(1.36, 0.32, 0.44, woodMat, bx, 0.36, bz - 0.34));
          g.add(box(1.36, 0.32, 0.44, woodMat, bx, 0.36, bz + 0.34));
          g.add(box(1.24, 0.3, 0.44, res === 'furniture' ? mat.gold : mat.timber, bx, 0.68, bz));
        } else if (res === 'iron' || res === 'weapons') {
          g.add(box(1.2, 0.44, 0.9, mat.ironMetal, bx, 0.42, bz));
          if (res === 'weapons') g.add(box(1.0, 0.26, 0.6, mat.crimson, bx, 0.76, bz));
        } else {
          // Wheat / bread / fruit / clay / generic Roman timber crates
          const crateMat =
            res === 'wheat' || res === 'bread'
              ? mat.wheatGold
              : res === 'clay'
                ? mat.clayEarth
                : i % 2 === 0
                  ? mat.timber
                  : mat.clothCream;
          g.add(box(0.72, 0.54, 0.72, crateMat, bx - 0.36, 0.47, bz - 0.28));
          g.add(box(0.72, 0.54, 0.72, crateMat, bx + 0.34, 0.47, bz + 0.26));
          g.add(box(0.64, 0.48, 0.64, mat.timberDark, bx, 0.96, bz));
        }
      }
      return g;
    }

    case 'market': {
      // Bustling Roman Macellum with crimson & cream awnings around a central column
      g.add(box(S * 0.92, 0.12, S * 0.92, mat.travertine, 0, 0.06, 0));
      const stalls: [number, number, THREE.Material][] = [
        [-0.54, -0.54, mat.crimson],
        [0.54, -0.54, mat.clothCream],
        [-0.54, 0.54, mat.clothCream],
        [0.54, 0.54, mat.crimson],
      ];
      for (const [sx, sz, canopyMat] of stalls) {
        g.add(box(0.68, 0.34, 0.54, mat.timber, sx, 0.28, sz));
        const roof = box(0.78, 0.1, 0.68, canopyMat, sx, 0.78, sz);
        roof.rotation.z = sx < 0 ? 0.14 : -0.14;
        g.add(roof);
        g.add(cyl(0.04, 0.04, 0.68, 6, mat.timberDark, sx - 0.28, 0.44, sz - 0.22));
        g.add(cyl(0.04, 0.04, 0.68, 6, mat.timberDark, sx + 0.28, 0.44, sz + 0.22));
      }
      // Central market obelisk & golden finial
      g.add(cyl(0.11, 0.16, 1.05, 6, mat.marble, 0, 0.64, 0));
      g.add(cyl(0.02, 0.14, 0.24, 6, mat.gold, 0, 1.28, 0));
      return g;
    }

    case 'harbor': {
      // Stone quay pier extending over Mediterranean sea + crane + docked Roman merchant ship!
      g.add(box(S * 0.96, 0.36, S * 0.96, mat.travertine, 0, 0.18, 0));
      g.add(box(1.5, 0.32, 1.5, mat.stoneDark, 0, 0.12, 1.4));
      g.add(box(0.88, 0.68, 0.76, mat.stuccoCream, -0.45, 0.68, -0.45));
      g.add(pitchedRoof(0.98, 0.34, 0.86, mat.terracotta, 1.02, -0.45, -0.45));
      // Dockside wooden crane
      g.add(box(0.12, 1.15, 0.12, mat.timberDark, 0.55, 0.9, 0.55));
      const arm = box(0.95, 0.1, 0.1, mat.timber, 0.55, 1.38, 0.95);
      arm.rotation.y = Math.PI / 2;
      g.add(arm);
      // Docked Roman Corbita merchant vessel in the water!
      const ship = new THREE.Group();
      ship.position.set(0.15, 0.08, 2.35);
      ship.add(box(1.65, 0.34, 0.68, mat.timber, 0, 0.12, 0));
      ship.add(box(0.35, 0.28, 0.48, mat.crimson, -0.78, 0.28, 0));
      ship.add(cyl(0.05, 0.06, 1.45, 6, mat.timberDark, 0, 0.82, 0));
      ship.add(box(0.08, 0.88, 1.15, mat.clothCream, 0.06, 0.96, 0));
      ship.add(box(0.1, 0.18, 1.16, mat.crimson, 0.08, 0.96, 0));
      g.add(ship);
      return g;
    }

    case 'prefecture': {
      g.add(box(S * 0.86, 0.14, S * 0.86, mat.travertine, 0, 0.07, 0));
      g.add(box(1.5, 0.78, 1.35, mat.stuccoCream, -0.1, 0.52, 0.1));
      g.add(pitchedRoof(1.64, 0.36, 1.46, mat.terracotta, 0.91, -0.1, 0.1));
      // Vigil watchtower with crimson flag & brazier
      g.add(box(0.68, 1.75, 0.68, mat.travertine, 0.52, 1.0, -0.48));
      g.add(box(0.78, 0.14, 0.78, mat.stoneDark, 0.52, 1.9, -0.48));
      g.add(cyl(0.03, 0.03, 0.7, 6, mat.bronze, 0.52, 2.28, -0.48));
      g.add(box(0.45, 0.26, 0.05, mat.crimson, 0.76, 2.46, -0.48));
      return g;
    }

    case 'engineer_post': {
      g.add(box(S * 0.86, 0.14, S * 0.86, mat.travertine, 0, 0.07, 0));
      g.add(box(1.55, 0.82, 1.4, mat.travertine, 0, 0.54, 0));
      g.add(pitchedRoof(1.7, 0.4, 1.54, mat.terracottaDark, 0.95));
      g.add(box(0.12, 1.15, 0.12, mat.timber, 0.65, 0.7, 0.65));
      g.add(box(0.72, 0.1, 0.1, mat.bronze, 0.38, 1.24, 0.65));
      return g;
    }

    case 'clinic': {
      // Valetudinarium: crisp white stucco Roman clinic with marble portico & bronze healing emblem
      g.add(box(S * 0.88, 0.14, S * 0.88, mat.marble, 0, 0.07, 0));
      g.add(box(1.66, 0.84, 1.38, mat.clothCream, 0, 0.56, -0.1));
      g.add(pitchedRoof(1.78, 0.38, 1.5, mat.terracotta, 0.98, 0, -0.1));
      addColumns(g, [[-0.64, 0.72], [-0.21, 0.72], [0.21, 0.72], [0.64, 0.72]], 0.78, 0.055, 0.14, mat.marble, mat.gold);
      // Crimson healing cross/banner emblem over entrance
      g.add(box(0.36, 0.1, 0.06, mat.crimson, 0, 1.12, 0.68));
      g.add(box(0.1, 0.32, 0.06, mat.crimson, 0, 1.12, 0.68));
      return g;
    }

    case 'barber': {
      // Tonstrina: Roman Barber Shop with striped crimson & cream awning and bronze basin
      g.add(box(S * 0.84, 0.12, S * 0.84, mat.travertine, 0, 0.06, 0));
      g.add(box(1.52, 0.78, 1.24, mat.stuccoCream, 0, 0.5, -0.14));
      g.add(pitchedRoof(1.64, 0.34, 1.34, mat.terracotta, 0.89, 0, -0.14));
      // Striped shopfront awning
      g.add(box(0.42, 0.08, 0.6, mat.crimson, -0.44, 0.78, 0.62));
      g.add(box(0.42, 0.08, 0.6, mat.clothCream, 0, 0.78, 0.62));
      g.add(box(0.42, 0.08, 0.6, mat.crimson, 0.44, 0.78, 0.62));
      g.add(cyl(0.18, 0.14, 0.36, 8, mat.bronze, 0.52, 0.3, 0.68));
      return g;
    }

    case 'hospital': {
      // 2x2 Grand Imperial Valetudinarium Courtyard Hospital
      const span = S * 1.92;
      g.add(box(span, 0.2, span, mat.travertine, 0, 0.1, 0));
      g.add(box(span - 0.3, 1.05, 0.96, mat.clothCream, 0, 0.72, -1.42));
      g.add(pitchedRoof(span - 0.18, 0.44, 1.08, mat.terracotta, 1.24, 0, -1.42));
      g.add(box(span - 0.3, 0.96, 0.88, mat.clothCream, 0, 0.68, 1.44));
      g.add(pitchedRoof(span - 0.18, 0.38, 0.98, mat.terracotta, 1.16, 0, 1.44));
      g.add(box(0.88, 0.96, 2.0, mat.marble, -1.56, 0.68, 0));
      g.add(box(0.88, 0.96, 2.0, mat.marble, 1.56, 0.68, 0));
      g.add(box(0.96, 0.12, 2.1, mat.terracotta, -1.56, 1.22, 0));
      g.add(box(0.96, 0.12, 2.1, mat.terracotta, 1.56, 1.22, 0));
      // Central herb garden & healing basin
      g.add(box(1.9, 0.1, 1.7, mat.foliageOlive, 0, 0.24, 0, false));
      g.add(cyl(0.48, 0.54, 0.28, 10, mat.marble, 0, 0.38, 0));
      g.add(cyl(0.36, 0.36, 0.08, 10, mat.waterPool, 0, 0.5, 0, false));
      // Bold crimson medical cross emblem atop front portico
      g.add(box(0.72, 0.18, 0.1, mat.crimson, 0, 1.48, 1.94));
      g.add(box(0.18, 0.64, 0.1, mat.crimson, 0, 1.48, 1.94));
      return g;
    }

    case 'school': {
      // Civic Ludus Schoolhouse with warm stucco wing, portico & open yard
      g.add(box(S * 0.9, 0.14, S * 0.9, mat.travertine, 0, 0.07, 0));
      g.add(box(1.74, 0.82, 1.18, mat.stuccoWarm, 0, 0.54, -0.26));
      g.add(pitchedRoof(1.86, 0.36, 1.3, mat.terracotta, 0.95, 0, -0.26));
      addColumns(g, [[-0.64, 0.46], [-0.21, 0.46], [0.21, 0.46], [0.64, 0.46]], 0.78, 0.055, 0.14, mat.marble, mat.travertine);
      g.add(box(0.55, 0.22, 0.32, mat.marble, 0, 0.25, 0.76));
      return g;
    }

    case 'oracle': {
      // 2x2 Imperial Oracle Tholos Sanctuary honoring all 5 Roman deities
      const span = S * 1.9;
      g.add(cyl(2.15, 2.28, 0.22, 20, mat.travertine, 0, 0.11, 0));
      g.add(cyl(1.86, 1.98, 0.22, 20, mat.marble, 0, 0.32, 0));
      g.add(cyl(1.18, 1.22, 1.56, 18, mat.marble, 0, 1.2, 0));
      const cols: [number, number][] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        cols.push([Math.cos(a) * 1.62, Math.sin(a) * 1.62]);
      }
      addColumns(g, cols, 1.56, 0.09, 0.42, mat.marble, mat.gold);
      g.add(cyl(1.76, 1.76, 0.22, 20, mat.marble, 0, 2.08, 0));
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.48, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat.gold,
      );
      dome.position.set(0, 2.15, 0);
      dome.castShadow = true;
      g.add(dome);
      g.add(cyl(0.08, 0.16, 0.58, 8, mat.bronze, 0, 3.82, 0));
      // Eternal flame brazier at entrance
      g.add(cyl(0.24, 0.18, 0.56, 8, mat.bronze, 0, 0.68, 1.98));
      g.add(cyl(0.16, 0.04, 0.36, 6, mat.fireGlow, 0, 1.12, 1.98));
      return g;
    }

    case 'temple': {
      // Iconic Hexastyle Roman Temple with stepped podium, marble columns, pediment, golden Aquila & deity banners
      g.add(box(S * 0.94, 0.18, S * 0.94, mat.travertine, 0, 0.09, 0));
      g.add(box(S * 0.86, 0.16, S * 0.86, mat.marble, 0, 0.26, 0));
      g.add(box(1.25, 1.15, 1.15, mat.marble, 0, 0.9, -0.22));
      addColumns(
        g,
        [
          [-0.78, 0.74],
          [-0.39, 0.74],
          [0, 0.74],
          [0.39, 0.74],
          [0.78, 0.74],
          [-0.78, 0.18],
          [0.78, 0.18],
        ],
        1.15,
        0.075,
        0.34,
        mat.marble,
        mat.gold,
      );
      g.add(box(1.86, 0.16, 1.82, mat.marble, 0, 1.58, 0));
      g.add(pitchedRoof(1.94, 0.54, 1.88, mat.terracotta, 1.66));
      g.add(cyl(0.06, 0.1, 0.28, 6, mat.gold, 0, 2.32, 0.88));
      g.add(box(0.32, 0.08, 0.08, mat.gold, 0, 2.38, 0.88));
      // Deity-specific temple accent banners
      const godBannerMat =
        dedicatedGod === 'ceres'
          ? mat.wheatGold
          : dedicatedGod === 'mercury'
            ? mat.waterPool
            : dedicatedGod === 'venus'
              ? mat.vinePurple
              : dedicatedGod === 'mars'
                ? mat.crimson
                : mat.gold;
      g.add(box(0.18, 0.44, 0.06, godBannerMat, -0.62, 1.15, 0.82));
      g.add(box(0.18, 0.44, 0.06, godBannerMat, 0.62, 1.15, 0.82));
      return g;
    }

    case 'bathhouse': {
      // Domed Roman Thermae — gleaming azure dome when watered, muted dry terracotta dome when dry!
      g.add(box(S * 0.94, 0.2, S * 0.94, mat.marble, 0, 0.1, 0));
      g.add(box(1.92, 0.86, 1.66, mat.travertine, 0, 0.62, 0));
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        isWatered ? mat.waterPool : mat.stoneDark,
      );
      dome.position.set(0, 1.04, -0.05);
      dome.castShadow = true;
      g.add(dome);
      g.add(cyl(0.72, 0.74, 0.18, 14, mat.marble, 0, 1.02, -0.05));
      g.add(cyl(0.1, 0.14, 0.22, 8, mat.gold, 0, 1.76, -0.05));
      addColumns(g, [[-0.65, 0.88], [-0.22, 0.88], [0.22, 0.88], [0.65, 0.88]], 0.78, 0.065, 0.2, mat.marble, mat.travertine);
      return g;
    }

    case 'academy': {
      // Classical Bibliotheca & Stoa Academy with twin wings, colonnade, and bronze philosopher bust
      g.add(box(S * 0.94, 0.18, S * 0.94, mat.travertine, 0, 0.09, 0));
      g.add(box(1.94, 0.96, 0.76, mat.marble, 0, 0.66, -0.54));
      g.add(pitchedRoof(2.04, 0.4, 0.88, mat.terracotta, 1.14, 0, -0.54));
      g.add(box(0.46, 0.78, 1.1, mat.stuccoCream, -0.74, 0.56, 0.32));
      g.add(box(0.46, 0.78, 1.1, mat.stuccoCream, 0.74, 0.56, 0.32));
      g.add(box(0.52, 0.1, 1.16, mat.terracotta, -0.74, 1.0, 0.32));
      g.add(box(0.52, 0.1, 1.16, mat.terracotta, 0.74, 1.0, 0.32));
      addColumns(g, [[-0.4, -0.08], [0, -0.08], [0.4, -0.08]], 0.9, 0.06, 0.18, mat.marble, mat.gold);
      // Courtyard plinth & bronze scholar bust
      g.add(cyl(0.18, 0.22, 0.46, 8, mat.marble, 0, 0.4, 0.44));
      g.add(cyl(0.1, 0.12, 0.26, 8, mat.bronze, 0, 0.76, 0.44));
      return g;
    }

    case 'theater': {
      // Semicircular Roman Odeon Theater with stepped seating & scaenae frons stage
      g.add(box(S * 0.94, 0.16, S * 0.94, mat.travertine, 0, 0.08, 0));
      // Stage wall (Scaenae Frons) with crimson curtain
      g.add(box(1.96, 1.12, 0.32, mat.marble, 0, 0.72, -0.78));
      g.add(box(1.1, 0.62, 0.08, mat.crimson, 0, 0.62, -0.6));
      g.add(box(2.02, 0.14, 0.42, mat.terracotta, 0, 1.32, -0.78));
      // Stepped semicircular cavea tiers
      const tier1 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.02, 0.42, 14, 1, false, 0, Math.PI),
        mat.travertine,
      );
      tier1.rotation.y = Math.PI;
      tier1.position.set(0, 0.36, -0.35);
      tier1.castShadow = true;
      const tier2 = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.74, 0.28, 12, 1, false, 0, Math.PI),
        mat.marble,
      );
      tier2.rotation.y = Math.PI;
      tier2.position.set(0, 0.28, -0.35);
      g.add(tier1, tier2);
      g.add(box(1.3, 0.08, 0.68, mat.sandArena, 0, 0.19, -0.32, false));
      return g;
    }

    case 'amphitheater': {
      // Grand Oval Roman Colosseum Ring
      g.add(cyl(1.12, 1.15, 0.18, 18, mat.travertine, 0, 0.09, 0));
      g.add(cyl(0.74, 0.74, 0.1, 16, mat.sandArena, 0, 0.18, 0, false));
      const outerRing = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.1, 1.18, 18, 1, true),
        mat.travertine,
      );
      outerRing.position.y = 0.76;
      outerRing.castShadow = true;
      outerRing.receiveShadow = true;
      g.add(outerRing);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.16, 8, 18), mat.marble);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.32;
      g.add(rim);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const bx = Math.cos(ang) * 1.04;
        const bz = Math.sin(ang) * 1.04;
        g.add(box(0.16, 1.25, 0.16, mat.marble, bx, 0.76, bz));
        g.add(box(0.12, 0.22, 0.32, mat.crimson, Math.cos(ang) * 0.82, 1.48, Math.sin(ang) * 0.82));
      }
      return g;
    }

    case 'gladiator_school': {
      // Roman Ludus Gladiatorius: walled barracks courtyard with sandy sparring ring & training posts
      g.add(box(S * 0.94, 0.16, S * 0.94, mat.travertine, 0, 0.08, 0));
      g.add(box(1.92, 0.82, 0.56, mat.stuccoWarm, 0, 0.56, -0.68));
      g.add(pitchedRoof(2.02, 0.32, 0.66, mat.terracottaDark, 0.97, 0, -0.68));
      // Courtyard perimeter walls & crimson ludus banners
      g.add(box(0.16, 0.62, 1.32, mat.travertine, -0.92, 0.44, 0.25));
      g.add(box(0.16, 0.62, 1.32, mat.travertine, 0.92, 0.44, 0.25));
      g.add(box(0.24, 0.38, 0.05, mat.crimson, -0.62, 0.68, -0.36));
      g.add(box(0.24, 0.38, 0.05, mat.crimson, 0.62, 0.68, -0.36));
      // Sand training ring & wooden palus sparring posts
      g.add(cyl(0.62, 0.64, 0.08, 14, mat.sandArena, 0, 0.18, 0.32, false));
      g.add(cyl(0.06, 0.06, 0.56, 6, mat.timberDark, -0.24, 0.46, 0.32));
      g.add(cyl(0.06, 0.06, 0.56, 6, mat.timberDark, 0.24, 0.46, 0.32));
      g.add(box(0.32, 0.18, 0.08, mat.bronze, 0, 0.36, 0.82));
      return g;
    }

    case 'actor_colony': {
      // Collegium Histrionum: terracotta rehearsal courtyard with arched loggia & crimson stage banners
      g.add(box(S * 0.92, 0.16, S * 0.92, mat.travertine, 0, 0.08, 0));
      g.add(box(1.86, 0.86, 0.72, mat.stuccoCream, 0, 0.56, -0.56));
      g.add(pitchedRoof(1.96, 0.36, 0.84, mat.terracotta, 0.99, 0, -0.56));
      addColumns(g, [[-0.64, 0.12], [-0.21, 0.12], [0.21, 0.12], [0.64, 0.12]], 0.78, 0.055, 0.16, mat.marble, mat.gold);
      g.add(box(0.24, 0.44, 0.05, mat.crimson, -0.42, 0.68, -0.18));
      g.add(box(0.24, 0.44, 0.05, mat.gold, 0.42, 0.68, -0.18));
      g.add(box(0.9, 0.12, 0.66, mat.timber, 0, 0.22, 0.52));
      return g;
    }

    case 'lion_house': {
      // Vivarium Leonum: stone menagerie enclosure with wrought-iron cage bars & sculpted golden lion
      g.add(box(S * 0.94, 0.16, S * 0.94, mat.stoneDark, 0, 0.08, 0));
      g.add(box(1.9, 0.78, 0.6, mat.travertine, 0, 0.54, -0.64));
      g.add(pitchedRoof(2.0, 0.3, 0.72, mat.terracottaDark, 0.93, 0, -0.64));
      // Sandy paddock + iron enclosure bars
      g.add(box(1.66, 0.08, 1.12, mat.sandArena, 0, 0.18, 0.32, false));
      for (let i = -3; i <= 3; i++) {
        g.add(cyl(0.025, 0.025, 0.72, 6, mat.ironMetal, i * 0.26, 0.52, 0.86));
      }
      g.add(box(1.68, 0.07, 0.07, mat.ironMetal, 0, 0.86, 0.86));
      // Sculpted golden lion in paddock
      g.add(box(0.46, 0.28, 0.22, mat.gold, 0, 0.36, 0.34));
      g.add(cyl(0.15, 0.16, 0.24, 8, mat.terracotta, 0.24, 0.42, 0.34));
      return g;
    }

    case 'colosseum': {
      // 2x2 Monumental Flavian Colosseum: 3-tiered travertine arcades, sunken sand arena & crimson velarium!
      g.add(cyl(2.18, 2.26, 0.24, 24, mat.travertine, 0, 0.12, 0));
      g.add(cyl(1.42, 1.42, 0.1, 20, mat.sandArena, 0, 0.25, 0, false));
      // Tier 1, Tier 2, Tier 3 concentric arched walls
      const wall1 = new THREE.Mesh(new THREE.CylinderGeometry(2.08, 2.14, 0.78, 24, 1, true), mat.travertine);
      wall1.position.y = 0.62;
      wall1.castShadow = true;
      wall1.receiveShadow = true;
      const wall2 = new THREE.Mesh(new THREE.CylinderGeometry(2.02, 2.08, 0.74, 24, 1, true), mat.marble);
      wall2.position.y = 1.38;
      wall2.castShadow = true;
      const wall3 = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 2.02, 0.62, 24, 1, true), mat.travertine);
      wall3.position.y = 2.04;
      wall3.castShadow = true;
      g.add(wall1, wall2, wall3);

      // Stepped interior seating rim & crimson velarium sun-awning
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.26, 8, 24), mat.marble);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 2.34;
      g.add(rim);

      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const px = Math.cos(ang) * 2.06;
        const pz = Math.sin(ang) * 2.06;
        g.add(box(0.18, 2.2, 0.18, mat.marble, px, 1.28, pz));
        g.add(cyl(0.03, 0.03, 0.72, 6, mat.timberDark, Math.cos(ang) * 1.94, 2.66, Math.sin(ang) * 1.94));
        g.add(box(0.32, 0.08, 0.56, mat.crimson, Math.cos(ang) * 1.68, 2.54, Math.sin(ang) * 1.68));
      }
      return g;
    }

    case 'chariot_maker': {
      // Native 2×2 Officina Quadrigaria: wheelwright hall + open courtyard with two gilded racing chariots
      const span = S * 1.9;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      g.add(box(span - 0.38, 1.15, 1.56, mat.stuccoCream, 0, 0.72, -1.24));
      g.add(pitchedRoof(span - 0.2, 0.48, 1.72, mat.terracotta, 1.3, 0, -1.24));
      // Two gilded quadriga racing chariots staged in the yard
      for (const cx of [-0.95, 0.85]) {
        g.add(box(0.74, 0.52, 0.64, cx < 0 ? mat.gold : mat.crimson, cx, 0.5, 0.78));
        g.add(cyl(0.3, 0.3, 0.08, 10, mat.bronze, cx - 0.44, 0.38, 0.78));
        g.add(cyl(0.3, 0.3, 0.08, 10, mat.bronze, cx + 0.44, 0.38, 0.78));
        g.add(box(0.1, 0.1, 0.92, mat.timber, cx, 0.34, 1.34));
      }
      g.add(cyl(0.28, 0.28, 0.12, 10, mat.timberDark, 1.72, 0.44, 0.24));
      g.add(cyl(0.28, 0.28, 0.12, 10, mat.timberDark, -1.72, 0.44, 0.24));
      return g;
    }

    case 'hippodrome': {
      // Monumental 2x2 Roman Circus Maximus Hippodrome with oval sand track, marble spina & golden obelisk!
      const spanX = S * 1.94;
      const spanZ = S * 1.88;
      g.add(box(spanX, 0.24, spanZ, mat.travertine, 0, 0.12, 0));
      // Grand stepped outer stands
      g.add(box(spanX - 0.18, 1.18, 0.66, mat.marble, 0, 0.8, -1.78));
      g.add(box(spanX - 0.18, 1.18, 0.66, mat.marble, 0, 0.8, 1.78));
      g.add(box(0.62, 1.05, spanZ - 1.2, mat.travertine, -1.96, 0.74, 0));
      g.add(box(0.62, 1.05, spanZ - 1.2, mat.travertine, 1.96, 0.74, 0));
      // Imperial crimson & gold canopies along the stands
      g.add(box(spanX - 0.3, 0.14, 0.78, mat.crimson, 0, 1.46, -1.78));
      g.add(box(spanX - 0.3, 0.14, 0.78, mat.crimson, 0, 1.46, 1.78));
      g.add(box(1.18, 0.2, 0.84, mat.gold, 0, 1.54, -1.78));
      // Chariot racing sand track
      g.add(box(3.32, 0.1, 2.86, mat.sandArena, 0, 0.26, 0, false));
      // Central marble spina barrier + soaring golden obelisk + twin turning posts (metae)
      g.add(box(2.24, 0.32, 0.34, mat.marble, 0, 0.42, 0));
      g.add(cyl(0.08, 0.18, 2.25, 4, mat.gold, 0, 1.65, 0));
      g.add(cyl(0.07, 0.12, 0.72, 6, mat.bronze, -1.04, 0.74, 0));
      g.add(cyl(0.07, 0.12, 0.72, 6, mat.bronze, 1.04, 0.74, 0));
      return g;
    }

    case 'monument': {
      // Imperial Obelisk: stepped marble plaza, tall gilded obelisk & 4 bronze braziers
      g.add(box(S * 0.94, 0.2, S * 0.94, mat.travertine, 0, 0.1, 0));
      g.add(box(1.42, 0.28, 1.42, mat.marble, 0, 0.34, 0));
      g.add(box(0.92, 0.48, 0.92, mat.marble, 0, 0.72, 0));
      g.add(cyl(0.12, 0.28, 2.25, 4, mat.travertine, 0, 2.08, 0));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), mat.gold);
      tip.position.y = 3.36;
      g.add(tip);
      for (const [bx, bz] of [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]]) {
        g.add(cyl(0.11, 0.08, 0.42, 6, mat.bronze, bx, 0.42, bz));
        g.add(cyl(0.08, 0.02, 0.2, 6, mat.fireGlow, bx, 0.7, bz));
      }
      return g;
    }

    case 'triumphal_arch': {
      // Campaign-Earned Imperial Triumphal Arch with gilded bronze quadriga crowning the attic
      g.add(box(S * 0.96, 0.18, S * 0.96, mat.travertine, 0, 0.09, 0));
      g.add(box(0.56, 1.56, 0.86, mat.marble, -0.68, 0.96, 0));
      g.add(box(0.56, 1.56, 0.86, mat.marble, 0.68, 0.96, 0));
      g.add(box(1.98, 0.56, 0.92, mat.marble, 0, 2.02, 0));
      g.add(box(2.06, 0.14, 0.98, mat.gold, 0, 2.34, 0));
      g.add(box(1.2, 0.24, 0.96, mat.bronze, 0, 2.02, 0));
      g.add(box(0.68, 0.36, 0.42, mat.gold, 0, 2.58, 0));
      g.add(cyl(0.08, 0.12, 0.5, 8, mat.gold, -0.42, 2.66, 0.16));
      g.add(cyl(0.08, 0.12, 0.5, 8, mat.gold, 0.42, 2.66, 0.16));
      g.add(box(0.22, 0.65, 0.06, mat.crimson, -0.68, 1.22, 0.46));
      g.add(box(0.22, 0.65, 0.06, mat.crimson, 0.68, 1.22, 0.46));
      return g;
    }

    case 'governor_villa': {
      // 2x2 Governor's Personal Estate — visually evolves with Imperial Governor Rank!
      const span = S * 1.9;
      g.add(box(span, 0.24, span, mat.travertine, 0, 0.12, 0));
      g.add(box(span - 0.24, 0.16, span - 0.24, mat.marble, 0, 0.3, 0));
      // Main residence wing
      const mainH = governorRank >= 4 ? 1.55 : governorRank >= 2 ? 1.28 : 1.04;
      g.add(box(span - 0.5, mainH, 1.38, governorRank >= 2 ? mat.marble : mat.stuccoCream, 0, 0.38 + mainH / 2, -1.12));
      g.add(pitchedRoof(span - 0.34, 0.5, 1.52, mat.terracotta, 0.38 + mainH, 0, -1.12));
      // Side wings appear at higher ranks
      if (governorRank >= 1) {
        g.add(box(0.88, 0.98, 2.05, mat.stuccoCream, -1.52, 0.86, 0.56));
        g.add(box(0.88, 0.98, 2.05, mat.stuccoCream, 1.52, 0.86, 0.56));
        g.add(box(0.98, 0.14, 2.16, mat.terracotta, -1.52, 1.42, 0.56));
        g.add(box(0.98, 0.14, 2.16, mat.terracotta, 1.52, 1.42, 0.56));
      }
      // Courtyard garden & reflecting pool
      g.add(box(1.7, 0.18, 1.45, mat.marble, 0, 0.46, 0.62));
      g.add(box(1.4, 0.08, 1.15, mat.waterPool, 0, 0.54, 0.62, false));
      addColumns(
        g,
        [[-1.2, -0.35], [-0.6, -0.35], [0, -0.35], [0.6, -0.35], [1.2, -0.35]],
        mainH - 0.05,
        0.08,
        0.38,
        mat.marble,
        mat.gold,
      );
      if (governorRank >= 3) {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
          governorRank >= 5 ? mat.gold : mat.bronze,
        );
        dome.position.set(0, 0.72 + mainH, -1.12);
        g.add(dome);
      }
      // Imperial banners & cypresses
      for (const sx of [-1.72, 1.72]) {
        g.add(cyl(0.03, 0.03, 1.45, 6, mat.gold, sx, 1.1, 1.76));
        g.add(box(0.28, 0.48, 0.06, mat.crimson, sx, 1.56, 1.76));
      }
      return g;
    }

    case 'senate': {
      // Native 5×5 Monumental Curia Senatus Civic Forum: stepped marble terrace, grand basilica, flanking wings, bronze dome & statue!
      const span = S * 4.86;
      g.add(box(span, 0.28, span, mat.travertine, 0, 0.14, 0));
      g.add(box(span - 0.6, 0.22, span - 0.6, mat.marble, 0, 0.39, 0));
      // Grand rear Curia hall
      g.add(box(6.4, 2.5, 4.2, mat.marble, 0, 1.72, -2.4));
      g.add(pitchedRoof(6.8, 1.25, 4.5, mat.terracotta, 2.97, 0, -2.4));
      // Soaring bronze cupola + golden Aquila finial
      const cupola = new THREE.Mesh(
        new THREE.SphereGeometry(1.48, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat.bronze,
      );
      cupola.position.set(0, 3.6, -2.4);
      cupola.castShadow = true;
      g.add(cupola);
      g.add(cyl(0.1, 0.16, 0.72, 8, mat.gold, 0, 5.2, -2.4));
      // 8-column monumental portico
      addColumns(
        g,
        [[-2.8, 0.25], [-2.0, 0.25], [-1.2, 0.25], [-0.4, 0.25], [0.4, 0.25], [1.2, 0.25], [2.0, 0.25], [2.8, 0.25]],
        2.42,
        0.14,
        0.5,
        mat.marble,
        mat.gold,
      );
      // Flanking east & west Senate colonnade wings
      for (const sx of [-4.1, 4.1]) {
        g.add(box(1.9, 1.56, 6.2, mat.stuccoCream, sx, 1.26, 0.8));
        g.add(pitchedRoof(2.15, 0.52, 6.5, mat.terracotta, 2.04, sx, 0.8));
        g.add(cyl(0.05, 0.05, 2.1, 6, mat.gold, sx * 0.85, 1.55, 4.4));
        g.add(box(0.54, 0.82, 0.08, mat.crimson, sx * 0.85, 2.18, 4.4));
      }
      // Front marble reflecting pool & bronze equestrian monument
      g.add(box(3.4, 0.24, 2.4, mat.marble, 0, 0.62, 2.75));
      g.add(box(2.9, 0.09, 1.9, mat.waterPool, 0, 0.74, 2.75, false));
      g.add(box(0.84, 0.72, 0.84, mat.marble, 0, 1.05, 2.75));
      g.add(cyl(0.18, 0.24, 1.05, 8, mat.gold, 0, 1.88, 2.75));
      return g;
    }

    case 'wall': {
      // Auto-tiling crenellated Roman Stone Curtain Wall joining corners, T-junctions & bastions!
      const eArm = hasE || connMask === 0;
      const wArm = hasW || connMask === 0;
      const nArm = hasN;
      const sArm = hasS;
      const half = S * 0.5;
      // Central stone pier
      g.add(box(0.84, 1.38, 0.84, mat.travertine, 0, 0.69, 0));
      g.add(box(0.92, 0.14, 0.92, mat.stoneDark, 0, 0.07, 0));
      g.add(box(0.54, 0.08, 0.54, mat.timberDark, 0, 1.4, 0));
      if (eArm) {
        g.add(box(half, 1.35, 0.78, mat.travertine, half * 0.5, 0.675, 0));
        g.add(box(half, 0.08, 0.52, mat.timberDark, half * 0.5, 1.38, 0));
        g.add(box(0.32, 0.26, 0.15, mat.travertine, 0.72, 1.5, -0.32));
        g.add(box(0.32, 0.26, 0.15, mat.travertine, 0.72, 1.5, 0.32));
      }
      if (wArm) {
        g.add(box(half, 1.35, 0.78, mat.travertine, -half * 0.5, 0.675, 0));
        g.add(box(half, 0.08, 0.52, mat.timberDark, -half * 0.5, 1.38, 0));
        g.add(box(0.32, 0.26, 0.15, mat.travertine, -0.72, 1.5, -0.32));
        g.add(box(0.32, 0.26, 0.15, mat.travertine, -0.72, 1.5, 0.32));
      }
      if (nArm) {
        g.add(box(0.78, 1.35, half, mat.travertine, 0, 0.675, -half * 0.5));
        g.add(box(0.52, 0.08, half, mat.timberDark, 0, 1.38, -half * 0.5));
        g.add(box(0.15, 0.26, 0.32, mat.travertine, -0.32, 1.5, -0.72));
        g.add(box(0.15, 0.26, 0.32, mat.travertine, 0.32, 1.5, -0.72));
      }
      if (sArm) {
        g.add(box(0.78, 1.35, half, mat.travertine, 0, 0.675, half * 0.5));
        g.add(box(0.52, 0.08, half, mat.timberDark, 0, 1.38, half * 0.5));
        g.add(box(0.15, 0.26, 0.32, mat.travertine, -0.32, 1.5, 0.72));
        g.add(box(0.15, 0.26, 0.32, mat.travertine, 0.32, 1.5, 0.72));
      }
      // Corner merlons on pier
      for (const [mx, mz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
        g.add(box(0.22, 0.26, 0.22, mat.travertine, mx, 1.52, mz));
      }
      return g;
    }

    case 'gatehouse': {
      // Fortified Roman Porta Praetoria bridging over a paved road with twin towers & iron portcullis
      g.add(box(S * 0.98, 0.08, S * 0.98, mat.roadStone, 0, 0.04, 0, false));
      // Twin flanking bastion towers
      g.add(box(0.66, 2.05, 1.18, mat.travertine, -0.86, 1.02, 0));
      g.add(box(0.66, 2.05, 1.18, mat.travertine, 0.86, 1.02, 0));
      g.add(box(0.74, 0.18, 1.26, mat.stoneDark, -0.86, 2.1, 0));
      g.add(box(0.74, 0.18, 1.26, mat.stoneDark, 0.86, 2.1, 0));
      // Overhead stone bridge gallery & iron portcullis teeth
      g.add(box(1.16, 0.62, 1.02, mat.travertine, 0, 1.66, 0));
      g.add(box(1.1, 0.28, 0.08, mat.ironMetal, 0, 1.22, -0.35));
      // Twin crimson Imperial banners
      for (const sx of [-0.86, 0.86]) {
        g.add(cyl(0.03, 0.03, 0.72, 6, mat.gold, sx, 2.52, 0));
        g.add(box(0.34, 0.22, 0.05, mat.crimson, sx + 0.18, 2.72, 0));
      }
      return g;
    }

    case 'barracks': {
      g.add(box(S * 0.92, 0.16, S * 0.92, mat.stoneDark, 0, 0.08, 0));
      g.add(box(1.85, 0.82, 0.65, mat.travertine, 0, 0.56, -0.58));
      g.add(pitchedRoof(1.94, 0.34, 0.76, mat.terracottaDark, 0.97, 0, -0.58));
      g.add(box(0.56, 0.68, 1.05, mat.travertine, -0.64, 0.5, 0.3));
      g.add(box(0.56, 0.68, 1.05, mat.travertine, 0.64, 0.5, 0.3));
      g.add(box(0.42, 0.42, 0.14, mat.ironMetal, 0, 0.36, 0.42));
      return g;
    }

    case 'fort': {
      // Native 4×4 Roman Castellum Fortress: 4 corner watchtowers, crenellated stone walls, parade ground & Praetorium HQ!
      const span = S * 3.88;
      const half = span * 0.46;
      g.add(box(span, 0.22, span, mat.stoneDark, 0, 0.11, 0));
      g.add(box(span - 0.8, 0.08, span - 0.8, mat.sandArena, 0, 0.24, 0, false));
      // Perimeter crenellated curtain walls (with front gate gap)
      g.add(box(span - 0.4, 1.35, 0.42, mat.travertine, 0, 0.86, -half));
      g.add(box(span * 0.34, 1.35, 0.42, mat.travertine, -span * 0.31, 0.86, half));
      g.add(box(span * 0.34, 1.35, 0.42, mat.travertine, span * 0.31, 0.86, half));
      g.add(box(0.42, 1.35, span - 0.4, mat.travertine, -half, 0.86, 0));
      g.add(box(0.42, 1.35, span - 0.4, mat.travertine, half, 0.86, 0));
      // Four stout corner bastion towers
      for (const [bx, bz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
        g.add(box(1.18, 2.25, 1.18, mat.stoneDark, bx, 1.24, bz));
        g.add(box(1.32, 0.22, 1.32, mat.travertine, bx, 2.42, bz));
      }
      // Flanking troop barracks tents along east/west inner walls
      for (const sx of [-2.8, 2.8]) {
        g.add(box(1.3, 0.86, 4.4, mat.stuccoWarm, sx, 0.68, -0.4));
        g.add(pitchedRoof(1.46, 0.42, 4.6, mat.terracottaDark, 1.11, sx, -0.4));
      }
      // Central Crimson Praetorium Command Pavilion + Golden Legion Aquila
      g.add(box(2.1, 1.12, 1.9, mat.crimson, 0, 0.8, -1.6));
      g.add(pitchedRoof(2.3, 0.65, 2.1, mat.clothCream, 1.36, 0, -1.6));
      g.add(cyl(0.06, 0.06, 2.65, 6, mat.gold, 0, 1.65, 1.2));
      g.add(box(0.86, 0.54, 0.07, mat.crimson, 0.46, 2.62, 1.2));
      return g;
    }

    case 'forum': {
      // 1x1 Repeatable District Tax Forum: marble podium, colonnaded portico & gilded treasury emblem
      g.add(box(S * 0.94, 0.18, S * 0.94, mat.travertine, 0, 0.09, 0));
      g.add(box(1.74, 0.94, 1.18, mat.marble, 0, 0.64, -0.22));
      g.add(pitchedRoof(1.86, 0.44, 1.3, mat.terracotta, 1.12, 0, -0.22));
      addColumns(g, [[-0.64, 0.54], [-0.21, 0.54], [0.21, 0.54], [0.64, 0.54]], 0.9, 0.06, 0.18, mat.marble, mat.gold);
      g.add(box(1.56, 0.12, 0.4, mat.marble, 0, 1.12, 0.54));
      g.add(box(0.38, 0.26, 0.12, mat.gold, 0, 1.32, 0.66));
      return g;
    }

    case 'mission_post': {
      // Frontier Peace Mission: timber pavilion, olive-green diplomacy banner & courtyard wellspring
      g.add(box(S * 0.9, 0.14, S * 0.9, mat.travertine, 0, 0.07, 0));
      g.add(box(1.48, 0.78, 1.16, mat.stuccoCream, 0, 0.52, -0.18));
      g.add(pitchedRoof(1.62, 0.38, 1.28, mat.timber, 0.91, 0, -0.18));
      g.add(cyl(0.04, 0.04, 1.38, 6, mat.timberDark, 0.68, 0.82, 0.56));
      g.add(box(0.42, 0.28, 0.05, mat.foliageOlive, 0.9, 1.32, 0.56));
      g.add(box(0.18, 0.16, 0.07, mat.clothCream, 0.9, 1.32, 0.57));
      return g;
    }

    case 'native_hut': {
      // Indigenous Frontier Village: conical woven thatch huts + hearth fire + timber totem
      g.add(cyl(0.95, 1.0, 0.1, 10, mat.sandArena, 0, 0.05, 0, false));
      // Main circular hut
      g.add(cyl(0.56, 0.6, 0.58, 10, mat.timber, -0.26, 0.36, -0.18));
      g.add(cyl(0.05, 0.72, 0.64, 10, mat.wheatGold, -0.26, 0.96, -0.18));
      // Secondary smaller hut
      g.add(cyl(0.36, 0.38, 0.42, 8, mat.timberDark, 0.48, 0.28, 0.34));
      g.add(cyl(0.04, 0.48, 0.46, 8, mat.wheatGold, 0.48, 0.7, 0.34));
      // Tribal hearth ember
      g.add(cyl(0.16, 0.2, 0.12, 8, mat.stoneDark, 0.42, 0.14, -0.34));
      g.add(cyl(0.08, 0.03, 0.18, 6, mat.fireGlow, 0.42, 0.28, -0.34));
      return g;
    }

    case 'ruins': {
      // Smoldering Wreckage: charred timber beams, broken marble column stubs & ash mound
      g.add(box(S * 0.88, 0.14, S * 0.88, mat.stoneDark, 0, 0.07, 0));
      g.add(box(0.72, 0.34, 0.58, mat.stoneDark, -0.38, 0.24, -0.26));
      g.add(cyl(0.14, 0.16, 0.62, 8, mat.travertine, 0.42, 0.4, -0.36));
      const fallen = cyl(0.12, 0.12, 0.88, 8, mat.travertine, -0.12, 0.22, 0.42);
      fallen.rotation.z = Math.PI / 2.2;
      g.add(fallen);
      const beam = box(0.12, 0.12, 1.15, mat.timberDark, 0.24, 0.26, 0.2);
      beam.rotation.y = 0.55;
      beam.rotation.x = 0.22;
      g.add(beam);
      g.add(cyl(0.14, 0.04, 0.22, 6, mat.fireGlow, -0.18, 0.42, -0.14));
      return g;
    }

    case 'watchtower': {
      g.add(box(S * 0.8, 0.18, S * 0.8, mat.stoneDark, 0, 0.09, 0));
      g.add(box(1.12, 2.05, 1.12, mat.travertine, 0, 1.18, 0));
      g.add(box(1.36, 0.28, 1.36, mat.timberDark, 0, 2.28, 0));
      g.add(box(0.24, 0.22, 0.68, mat.timber, 0, 2.52, 0));
      g.add(box(0.76, 0.09, 0.12, mat.bronze, 0, 2.56, 0.18));
      return g;
    }
  }
}

export function createBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  houseTier = 1,
  dedicatedGod?: string,
  connMask = 0,
  stockLevel = 0,
  size = 1,
  governorRank = 0,
  extra?: BuildingMeshExtra,
): THREE.Group {
  const inner = buildRawBuildingMesh(
    type,
    mat,
    houseTier,
    dedicatedGod,
    connMask,
    stockLevel,
    size,
    governorRank,
    extra,
  );
  // House already handles 1x1 and merged 2x2 natively without extra scaling
  if (type === 'house') return inner;

  const authored = AUTHORED_BASE_SIZE[type] ?? 1;
  if (size <= authored) return inner;

  const wrapper = new THREE.Group();
  wrapper.userData = { ...inner.userData };
  const ratioXZ = size / authored;
  const isFlatField =
    type === 'clay_pit' ||
    type === 'iron_mine' ||
    type === 'marble_quarry' ||
    type === 'timber_yard';
  const ratioY = isFlatField
    ? 1 + (ratioXZ - 1) * 0.24
    : type === 'colosseum' || type === 'hippodrome'
      ? 1 + (ratioXZ - 1) * 0.42
      : 1 + (ratioXZ - 1) * 0.38;

  inner.scale.set(ratioXZ, ratioY, ratioXZ);
  wrapper.add(inner);
  return wrapper;
}

export function createFireIndicator(mat: MaterialPalette, size = 1): THREE.Group {
  const f = new THREE.Group();
  f.name = 'fire_fx';
  const sc = 1 + (size - 1) * 0.35;
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.32 * sc, 0.9 * sc, 6), mat.fireGlow);
  c1.position.y = 1.45 + (size - 1) * 0.4;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.22 * sc, 0.68 * sc, 6), mat.gold);
  c2.position.set(0.2 * sc, 1.32 + (size - 1) * 0.4, 0.15 * sc);
  f.add(c1, c2);
  return f;
}

export function createAlertBeacon(kind: 'crime' | 'workers' | 'plague', mat: MaterialPalette, size = 1): THREE.Group {
  const g = new THREE.Group();
  g.name = 'alert_beacon';
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22 + (size - 1) * 0.06, 0),
    kind === 'crime' ? mat.crimson : kind === 'plague' ? mat.vinePurple : mat.gold,
  );
  diamond.position.y = 2.45 + (size - 1) * 0.55;
  g.add(diamond);
  return g;
}

export function createShipMesh(
  kind: 'galley' | 'fishing_boat' | 'pirate_galley',
  mat: MaterialPalette,
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'galley') {
    // Roman Merchant Corbita / Galley facing +Z
    g.add(box(0.76, 0.36, 1.95, mat.timber, 0, 0.16, 0));
    g.add(box(0.46, 0.28, 0.52, mat.crimson, 0, 0.34, -0.78));
    // Bronze prow ram
    g.add(box(0.22, 0.16, 0.42, mat.bronze, 0, 0.16, 1.12));
    // Mast & billowing Roman square sail with crimson stripe
    g.add(cyl(0.05, 0.06, 1.68, 6, mat.timberDark, 0, 0.96, 0.08));
    g.add(box(1.38, 0.96, 0.09, mat.clothCream, 0, 1.12, 0.16));
    g.add(box(1.4, 0.2, 0.11, mat.crimson, 0, 1.12, 0.17));
    // Oar banks
    g.add(box(1.22, 0.06, 0.08, mat.timberDark, 0, 0.18, 0.32));
    g.add(box(1.22, 0.06, 0.08, mat.timberDark, 0, 0.18, -0.22));
  } else if (kind === 'pirate_galley') {
    // Hostile Cilician Pirate War Galley: charcoal hull, spiked iron prow & black/crimson war sail
    g.add(box(0.8, 0.38, 2.08, mat.stoneDark, 0, 0.17, 0));
    g.add(box(0.28, 0.18, 0.56, mat.ironMetal, 0, 0.18, 1.2));
    g.add(cyl(0.05, 0.06, 1.76, 6, mat.timberDark, 0, 1.0, 0.08));
    g.add(box(1.42, 0.98, 0.1, mat.stoneDark, 0, 1.16, 0.16));
    g.add(box(0.95, 0.24, 0.12, mat.crimson, 0, 1.16, 0.18));
    g.add(box(1.36, 0.06, 0.08, mat.timberDark, 0, 0.18, 0.36));
    g.add(box(1.36, 0.06, 0.08, mat.timberDark, 0, 0.18, -0.26));
  } else {
    // Nimble Mediterranean fishing skiff facing +Z
    g.add(box(0.48, 0.22, 1.16, mat.timberDark, 0, 0.11, 0));
    g.add(cyl(0.03, 0.04, 1.05, 6, mat.timber, 0, 0.58, 0.05));
    const sail = box(0.76, 0.62, 0.06, mat.clothCream, 0, 0.68, 0.1);
    sail.rotation.z = 0.18;
    g.add(sail);
    g.add(cyl(0.14, 0.11, 0.2, 6, mat.wheatGold, 0, 0.24, -0.28));
  }
  return g;
}

