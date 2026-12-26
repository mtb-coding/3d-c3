import * as THREE from 'three';
import type { BuildingType, ResourceId } from '../game/types';
import type { MaterialPalette } from './materials';
import {
  addAmphora,
  addBanner,
  addBrazier,
  addChimneyStack,
  addColumns,
  addCorniceBand,
  addDoorway,
  addGuildSign,
  addLeafyTree,
  addPedimentFront,
  addPottedPlanter,
  addSmokePuff,
  addStripedAwning,
  addTimberCrane,
  addWindowRow,
  box,
  cone,
  cyl,
  dome,
  hipRoof,
  pitchedRoof,
  romanArchWall,
  S,
} from './archHelpers';

export interface IndustryMeshExtra {
  stockLevel?: number;
  inventory?: Partial<Record<ResourceId, number>>;
}

/**
 * Builds rich, role-authentic procedural 3D meshes for all Agriculture, Extraction,
 * Industry Workshop, Storage, and Commerce buildings at their native footprints.
 * Returns null if the building type belongs to the civic/housing/military module.
 */
export function buildIndustryBuildingMesh(
  type: BuildingType,
  mat: MaterialPalette,
  extra?: IndustryMeshExtra,
): THREE.Group | null {
  const g = new THREE.Group();
  const stockLevel = extra?.stockLevel ?? 0;

  switch (type) {
    // ═══════════════════════════════════════════════════════════════════════
    // FARMS (Native 3×3)
    // ═══════════════════════════════════════════════════════════════════════

    case 'wheat_farm': {
      // 3×3 Roman Villa Rustica + stone threshing floor, grain cart, dry-stone wall & animated growing wheat rows
      const span = S * 2.92;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Low dry-stone boundary wall along north & west edges
      g.add(box(span, 0.28, 0.16, mat.travertine, 0, 0.18, -span * 0.48));
      g.add(box(0.16, 0.28, span, mat.travertine, -span * 0.48, 0.18, 0));
      // Corner stone farmhouse with overhanging gabled terracotta roof, shuttered windows & hayloft
      g.add(box(2.05, 0.2, 1.82, mat.stoneDark, -2.1, 0.14, -2.12));
      g.add(box(1.94, 1.06, 1.66, mat.stuccoWarm, -2.1, 0.76, -2.12));
      g.add(pitchedRoof(2.22, 0.54, 1.9, mat.terracotta, 1.29, -2.1, -2.12, 0, mat.terracottaDark));
      addDoorway(g, mat, -2.1, 0.24, -1.29, 0.42, 0.62);
      addWindowRow(g, mat, 2, 0.9, 0.92, -1.29, 'z+', 0.22, 0.24, -2.1);
      // Side hayloft porch & stone chimney
      g.add(box(0.32, 1.65, 0.32, mat.brickRed, -2.86, 1.0, -2.62));
      // Timber harvest wain (wooden grain cart with spoked wheels) & stacked hay bales
      g.add(box(0.95, 0.34, 0.6, mat.timberPlank, -0.45, 0.42, -2.25));
      g.add(box(0.84, 0.28, 0.5, mat.wheatGold, -0.45, 0.68, -2.25));
      for (const [wx, wz] of [[-0.78, -1.92], [-0.12, -1.92], [-0.78, -2.58], [-0.12, -2.58]]) {
        const wh = cyl(0.18, 0.18, 0.06, 8, mat.timberDark, wx, 0.24, wz);
        wh.rotation.x = Math.PI / 2;
        g.add(wh);
      }
      // Circular stone threshing floor pad
      g.add(cyl(0.62, 0.66, 0.08, 12, mat.travertine, -2.2, 0.12, -0.15, false));
      // Animated growing wheat crop rows (anchored at soil level y=0.08)
      const wheatMat = mat.wheatGold.clone();
      const cropGroup = new THREE.Group();
      cropGroup.name = 'cropGrowth';
      cropGroup.position.y = 0.08;
      cropGroup.userData.cropMat = wheatMat;
      for (let r = 0; r < 6; r++) {
        const rz = -0.52 + r * 0.72;
        cropGroup.add(box(span - 0.65, 0.58, 0.42, wheatMat, 0.1, 0.29, rz));
      }
      for (let r = 0; r < 3; r++) {
        const rz = -2.82 + r * 0.72;
        cropGroup.add(box(3.1, 0.58, 0.42, wheatMat, 1.65, 0.29, rz));
      }
      g.add(cropGroup);
      return g;
    }

    case 'olive_grove': {
      // 3×3 Mediterranean Olive Estate: whitewashed stone press house, drying racks, amphorae & lush olive orchard
      const span = S * 2.92;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Corner whitewashed olive-estate house with hipped roof & wooden pergola
      g.add(box(1.96, 0.18, 1.66, mat.travertine, -2.14, 0.13, -2.14));
      g.add(box(1.86, 0.98, 1.54, mat.stuccoCream, -2.14, 0.7, -2.14));
      g.add(hipRoof(2.16, 0.52, 1.84, mat.terracotta, 1.19, -2.14, -2.14));
      addDoorway(g, mat, -2.14, 0.22, -1.37, 0.4, 0.6);
      addWindowRow(g, mat, 2, 0.9, 0.84, -1.37, 'z+', 0.2, 0.22, -2.14);
      // Olive harvest baskets & terracotta oil amphorae beside cottage
      addAmphora(g, mat.terracotta, -0.96, 0.08, -2.45, 0.95);
      addAmphora(g, mat.foliageOlive, -0.64, 0.08, -2.42, 0.9);
      g.add(cyl(0.24, 0.2, 0.26, 8, mat.timberPlank, -0.82, 0.21, -1.82));
      // 10 sculpted multi-lobe olive trees + animated ripening olives
      const treeCoords: [number, number][] = [
        [0.45, -2.25], [2.15, -2.25],
        [-2.25, -0.15], [-0.45, -0.15], [1.35, -0.15], [2.62, 0.35],
        [-2.25, 1.95], [-0.5, 1.95], [1.25, 1.95], [2.52, 2.25],
      ];
      const oliveFruitGroup = new THREE.Group();
      oliveFruitGroup.name = 'cropFruits';
      for (let i = 0; i < treeCoords.length; i++) {
        const [tx, tz] = treeCoords[i];
        addLeafyTree(g, mat, tx, 0.08, tz, 0.96 + (i % 3) * 0.08, mat.foliageOlive);
        oliveFruitGroup.add(box(0.15, 0.15, 0.15, mat.vinePurple, tx + 0.26, 0.96, tz + 0.2));
        oliveFruitGroup.add(box(0.14, 0.14, 0.14, mat.foliageCypress, tx - 0.24, 1.0, tz - 0.16));
      }
      g.add(oliveFruitGroup);
      return g;
    }

    case 'vineyard': {
      // 3×3 Roman Vineyard: ochre vintner villa, grape-treading vat, barrel rack, timber trellises & animated vines
      const span = S * 2.92;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Warm ochre vintner house with timber trellis pergola
      g.add(box(1.9, 1.04, 1.62, mat.plasterOchre, -2.14, 0.58, -2.14));
      g.add(pitchedRoof(2.14, 0.48, 1.84, mat.terracotta, 1.1, -2.14, -2.14, 0, mat.terracottaDark));
      addDoorway(g, mat, -2.14, 0.08, -1.33, 0.4, 0.62);
      // Wooden grape-crushing vat & stacked oak casks outside the villa
      g.add(cyl(0.46, 0.44, 0.42, 10, mat.timberDark, -0.76, 0.29, -2.18));
      g.add(cyl(0.39, 0.39, 0.08, 10, mat.vinePurple, -0.76, 0.48, -2.18, false));
      const cask = cyl(0.2, 0.2, 0.52, 8, mat.timber, -0.76, 0.28, -1.48);
      cask.rotation.z = Math.PI / 2;
      g.add(cask);
      // Trellised rows with vertical timber stakes, cross-rails & animated growing vines + purple grape clusters
      const vineGrowth = new THREE.Group();
      vineGrowth.name = 'cropGrowth';
      vineGrowth.position.y = 0.2;
      const grapeGroup = new THREE.Group();
      grapeGroup.name = 'cropFruits';
      for (let i = 0; i < 5; i++) {
        const rz = -0.52 + i * 0.88;
        g.add(box(span - 0.56, 0.08, 0.08, mat.timber, 0, 0.82, rz));
        for (const px of [-2.8, -0.95, 0.95, 2.8]) {
          g.add(cyl(0.04, 0.05, 0.82, 6, mat.timberDark, px, 0.45, rz));
        }
        vineGrowth.add(box(span - 0.64, 0.54, 0.32, mat.foliageOlive, 0, 0.27, rz));
        for (const gx of [-2.05, 0, 2.05]) {
          grapeGroup.add(box(0.42, 0.26, 0.38, mat.vinePurple, gx + (i % 2) * 0.32, 0.46, rz));
        }
      }
      for (let i = 0; i < 2; i++) {
        const rz = -2.55 + i * 0.92;
        g.add(box(3.15, 0.08, 0.08, mat.timber, 1.55, 0.82, rz));
        g.add(cyl(0.04, 0.05, 0.82, 6, mat.timberDark, 0.15, 0.45, rz));
        g.add(cyl(0.04, 0.05, 0.82, 6, mat.timberDark, 2.95, 0.45, rz));
        vineGrowth.add(box(3.05, 0.54, 0.32, mat.foliageOlive, 1.55, 0.27, rz));
        grapeGroup.add(box(0.48, 0.26, 0.38, mat.vinePurple, 1.55, 0.46, rz));
      }
      g.add(vineGrowth, grapeGroup);
      return g;
    }

    case 'fruit_orchard': {
      // 3×3 Fig & Citrus Orchard: sunny stucco pavilion, harvest baskets, spring blossoms & organic ripening fruit trees
      const span = S * 2.92;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Warm stone garden curb border along the orchard rows
      g.add(box(span - 0.14, 0.06, 0.12, mat.travertine, 0, 0.11, -span * 0.48, false));
      g.add(box(span - 0.14, 0.06, 0.12, mat.travertine, 0, 0.11, span * 0.48, false));

      g.add(box(1.9, 0.98, 1.58, mat.stuccoWarm, -2.14, 0.56, -2.14));
      g.add(hipRoof(2.16, 0.48, 1.84, mat.terracotta, 1.05, -2.14, -2.14));
      addDoorway(g, mat, -2.14, 0.08, -1.35, 0.38, 0.58);
      addStripedAwning(g, mat, -2.14, 0.86, -1.04, 1.24, 0.62, mat.canvasGold, mat.clothCream, 4, 0.22, true, 0.08);

      // Harvest baskets brimming with freshly picked citrus & figs (rises as fruit ripens/stocks)
      const basketFillGroup = new THREE.Group();
      basketFillGroup.name = 'cropBasketFill';
      const fruitGeo = new THREE.SphereGeometry(0.072, 7, 5);
      const basketSpecs: [number, number][] = [
        [-0.9, -2.3],
        [-0.55, -2.1],
        [-0.82, -1.78],
      ];
      for (const [bx, bz] of basketSpecs) {
        g.add(cyl(0.21, 0.16, 0.24, 9, mat.timberPlank, bx, 0.2, bz));
        const mound = new THREE.Mesh(
          new THREE.SphereGeometry(0.155, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6),
          mat.terracotta,
        );
        mound.position.set(bx, 0.28, bz);
        mound.castShadow = true;
        basketFillGroup.add(mound);
      }
      g.add(basketFillGroup);

      const fruitTrees: [number, number][] = [
        [0.45, -2.2], [2.2, -2.2],
        [-2.2, -0.1], [-0.4, -0.1], [1.4, -0.1],
        [-2.2, 1.9], [-0.4, 1.9], [1.4, 1.9], [2.52, 1.05],
      ];

      // Dedicated per-orchard materials so each orchard ripens independently from spring blossom -> green bud -> golden-orange fruit
      const blossomMat = new THREE.MeshStandardMaterial({
        color: 0xf8dce4,
        roughness: 0.72,
        metalness: 0.0,
      });
      const fruitMat = new THREE.MeshStandardMaterial({
        color: 0x82b34c,
        roughness: 0.42,
        metalness: 0.02,
      });
      const blossomGeo = new THREE.IcosahedronGeometry(0.082, 0);

      const blossomGroup = new THREE.Group();
      blossomGroup.name = 'cropBlossoms';
      blossomGroup.userData.blossomMat = blossomMat;

      const fruitGroup = new THREE.Group();
      fruitGroup.name = 'cropFruits';
      fruitGroup.userData.fruitMat = fruitMat;

      // Natural canopy offsets hugging the 5-lobe leafy crown surface (yBottom = 0.08, crown center ~0.86*scale)
      const fruitOffsets: [number, number, number][] = [
        [0.42, 0.88, 0.22],
        [-0.38, 0.94, 0.26],
        [0.18, 1.12, -0.32],
        [-0.24, 0.82, -0.36],
        [0.36, 0.76, -0.24],
        [-0.08, 1.18, 0.30],
      ];
      const blossomOffsets: [number, number, number][] = [
        [0.38, 1.02, 0.28],
        [-0.36, 1.06, -0.18],
        [0.06, 1.24, 0.14],
        [-0.18, 0.92, 0.36],
        [0.28, 0.90, -0.32],
      ];

      for (let i = 0; i < fruitTrees.length; i++) {
        const [tx, tz] = fruitTrees[i];
        const ts = 0.92 + (i % 2) * 0.1;
        addLeafyTree(g, mat, tx, 0.08, tz, ts, mat.foliageOlive);

        for (let bi = 0; bi < blossomOffsets.length; bi++) {
          const [ox, oy, oz] = blossomOffsets[bi];
          const bMesh = new THREE.Mesh(blossomGeo, blossomMat);
          bMesh.position.set(tx + ox * ts, 0.08 + oy * ts, tz + oz * ts);
          bMesh.rotation.set(i * 0.7 + bi, bi * 1.1, 0.4);
          bMesh.userData.phase = ((i * 3 + bi) % 7) / 7;
          blossomGroup.add(bMesh);
        }

        for (let fi = 0; fi < fruitOffsets.length; fi++) {
          const [ox, oy, oz] = fruitOffsets[fi];
          const fMesh = new THREE.Mesh(fruitGeo, fruitMat);
          fMesh.position.set(tx + ox * ts, 0.08 + oy * ts, tz + oz * ts);
          fMesh.castShadow = true;
          fMesh.userData.phase = ((i * 5 + fi) % 9) / 9;
          fruitGroup.add(fMesh);
        }
      }
      g.add(blossomGroup, fruitGroup);
      return g;
    }

    case 'pig_farm': {
      // 3×3 Roman Suile Livestock Ranch: timber barn, double-rail corral fence, mud wallow, trough & sculpted pigs
      const span = S * 2.92;
      const half = span * 0.47;
      g.add(box(span, 0.08, span, mat.clayEarth, 0, 0.04, 0, false));
      // Two-rail wooden corral fence with stout corner & mid posts
      for (const ry of [0.22, 0.42]) {
        g.add(box(span - 0.24, 0.08, 0.08, mat.timber, 0, ry, -half));
        g.add(box(span - 0.24, 0.08, 0.08, mat.timber, 0, ry, half));
        g.add(box(0.08, 0.08, span - 0.24, mat.timber, -half, ry, 0));
        g.add(box(0.08, 0.08, span - 0.24, mat.timber, half, ry, 0));
      }
      for (let i = -2; i <= 2; i++) {
        const p = i * (half * 0.5);
        g.add(box(0.12, 0.54, 0.12, mat.timberDark, p, 0.31, -half));
        g.add(box(0.12, 0.54, 0.12, mat.timberDark, p, 0.31, half));
        g.add(box(0.12, 0.54, 0.12, mat.timberDark, -half, 0.31, p));
        g.add(box(0.12, 0.54, 0.12, mat.timberDark, half, 0.31, p));
      }
      // Timber ranch barn with pitched straw-gold roof, open loft & hay bales
      g.add(box(2.42, 1.12, 1.85, mat.timberDark, -1.85, 0.64, -1.85));
      g.add(pitchedRoof(2.68, 0.58, 2.08, mat.wheatGold, 1.2, -1.85, -1.85, 0, mat.timber));
      addDoorway(g, mat, -1.85, 0.08, -0.92, 0.72, 0.78, 0, mat.timberPlank);
      g.add(box(0.75, 0.46, 0.55, mat.wheatGold, -0.15, 0.31, -2.35));
      g.add(box(0.65, 0.42, 0.48, mat.wheatGold, -0.15, 0.74, -2.38));
      // Stone watering trough & dark mud wallow
      g.add(box(1.36, 0.28, 0.54, mat.stoneDark, 1.55, 0.22, -1.95));
      g.add(box(1.18, 0.1, 0.38, mat.waterPool, 1.55, 0.34, -1.95, false));
      g.add(cyl(0.82, 0.88, 0.06, 10, mat.timberDark, 1.55, 0.1, 1.6, false));
      // Sculpted multi-part pigs (body + snout + ears) inside animated farmLivestock group
      const livestockGroup = new THREE.Group();
      livestockGroup.name = 'farmLivestock';
      const pigs: [number, number, number][] = [
        [-1.8, 0.85, 0.4], [-0.4, 0.45, -0.5], [0.9, 0.9, 1.1],
        [-1.1, 2.0, -0.9], [0.5, 2.1, 0.2], [2.0, 1.6, 1.5], [1.8, -0.25, -0.3],
      ];
      for (const [px, pz, rot] of pigs) {
        const pig = new THREE.Group();
        pig.position.set(px, 0.08, pz);
        pig.rotation.y = rot;
        pig.userData.baseX = px;
        pig.userData.baseZ = pz;
        pig.userData.baseRot = rot;
        pig.add(box(0.46, 0.28, 0.26, mat.stuccoWarm, 0, 0.2, 0));
        pig.add(box(0.16, 0.16, 0.18, mat.terracotta, 0.26, 0.19, 0)); // snout
        pig.add(box(0.08, 0.09, 0.06, mat.timberDark, 0.14, 0.36, -0.09)); // ear
        pig.add(box(0.08, 0.09, 0.06, mat.timberDark, 0.14, 0.36, 0.09));
        livestockGroup.add(pig);
      }
      g.add(livestockGroup);
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // RAW EXTRACTORS (Native 2×2 — 4 Totally Distinct Roles!)
    // ═══════════════════════════════════════════════════════════════════════

    case 'clay_pit': {
      // Native 2×2 Terraced Clay Excavation Pit: stepped clay shelves, muddy water pool, drying racks & winch hoist
      const span = S * 1.92;
      g.add(box(span, 0.16, span, mat.clayEarth, 0, 0.08, 0, false));
      // Raised outer excavation rim walls framing a sunken stepped clay pit on the right/front
      g.add(box(span, 0.36, 0.62, mat.clayEarth, 0, 0.28, -span * 0.38));
      g.add(box(0.68, 0.36, span, mat.clayEarth, -span * 0.36, 0.28, 0));
      // Stepped inner clay ledges & shimmering muddy ground-water basin
      g.add(box(2.55, 0.16, 2.35, mat.terracotta, 0.58, 0.14, 0.52, false));
      g.add(box(1.55, 0.08, 1.38, mat.waterPool, 0.82, 0.22, 0.72, false));
      // Wooden plank haul ramp descending into the clay pit
      const ramp = box(0.62, 0.08, 1.72, mat.timberPlank, -0.25, 0.32, 0.65);
      ramp.rotation.x = 0.2;
      g.add(ramp);
      // Timber worker shelter with reed roof on upper terrace
      g.add(box(1.38, 0.78, 1.12, mat.timber, -1.25, 0.82, -1.2));
      g.add(pitchedRoof(1.56, 0.38, 1.28, mat.wheatGold, 1.21, -1.25, -1.2));
      // Bucket-hoist jib crane overhanging the clay basin
      addTimberCrane(g, mat, 0.6, 0.44, -1.18, 0.92, 0.15, mat.clayEarth);
      // Drying racks loaded with wet terracotta bricks & clay mounds
      g.add(box(1.15, 0.34, 0.56, mat.timberPlank, -1.22, 0.62, 0.75));
      for (let i = 0; i < 4; i++) {
        g.add(box(0.22, 0.12, 0.38, mat.brickRed, -1.56 + i * 0.24, 0.84, 0.75));
      }
      g.add(cone(0.45, 0.42, 7, mat.clayEarth, 1.55, 0.38, -1.3));
      return g;
    }

    case 'iron_mine': {
      // Native 2×2 Mountain Iron Mine: rocky adit tunnel, timber portal, ore cart on iron rails & heavy derrick!
      const span = S * 1.92;
      g.add(box(span, 0.16, span, mat.stoneDark, 0, 0.08, 0));
      // Rear jagged dark iron-stone rock bluff built right into the north side of the mine
      g.add(box(3.85, 1.38, 1.48, mat.stoneDark, 0, 0.82, -1.22));
      g.add(box(2.5, 0.72, 1.15, mat.coalDark, -0.4, 1.72, -1.32));
      g.add(cone(0.95, 0.9, 6, mat.stoneDark, 1.15, 1.88, -1.28));
      // Timber-framed dark mine adit tunnel mouth!
      g.add(box(1.16, 1.05, 0.42, mat.windowDark, -0.35, 0.68, -0.44, false));
      g.add(box(0.18, 1.16, 0.28, mat.timberDark, -0.96, 0.72, -0.36));
      g.add(box(0.18, 1.16, 0.28, mat.timberDark, 0.26, 0.72, -0.36));
      g.add(box(1.48, 0.2, 0.32, mat.timber, -0.35, 1.32, -0.36));
      // Twin iron ore cart rails emerging from tunnel to loading yard
      g.add(box(0.07, 0.06, 2.35, mat.ironMetal, -0.62, 0.19, 0.82, false));
      g.add(box(0.07, 0.06, 2.35, mat.ironMetal, -0.08, 0.19, 0.82, false));
      for (let i = 0; i < 6; i++) {
        g.add(box(0.76, 0.04, 0.1, mat.timberDark, -0.35, 0.17, -0.05 + i * 0.38, false));
      }
      // Loaded wooden & iron ore mine cart on the tracks!
      g.add(box(0.68, 0.42, 0.84, mat.timber, -0.35, 0.48, 0.96));
      g.add(box(0.58, 0.24, 0.68, mat.ironMetal, -0.35, 0.76, 0.96));
      for (const [wx, wz] of [[-0.7, 0.68], [0.0, 0.68], [-0.7, 1.24], [0.0, 1.24]]) {
        const w = cyl(0.14, 0.14, 0.06, 8, mat.ironMetal, wx, 0.3, wz);
        w.rotation.z = Math.PI / 2;
        g.add(w);
      }
      // Heavy hoisting pulley frame + stacked dark iron ore & ingots
      addTimberCrane(g, mat, 1.24, 0.16, 0.45, 1.0, -0.65, mat.ironMetal);
      g.add(cone(0.52, 0.46, 6, mat.coalDark, -1.52, 0.38, 1.18));
      g.add(box(0.62, 0.24, 0.36, mat.ironMetal, 1.28, 0.28, 1.48));
      g.add(box(0.56, 0.24, 0.34, mat.ironMetal, 1.28, 0.52, 1.48));
      return g;
    }

    case 'marble_quarry': {
      // Native 2×2 Carrara Marble Quarry: bright stepped white marble benches, sheer-legs crane & carved columns!
      const span = S * 1.92;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      // Stepped sculpted white marble quarry terraces
      g.add(box(3.9, 0.62, 1.85, mat.marble, 0, 0.46, -1.1));
      g.add(box(3.4, 0.64, 1.05, mat.marble, -0.2, 1.08, -1.48));
      g.add(box(1.55, 0.52, 0.95, mat.travertine, -1.18, 0.42, 0.52));
      // Tall Roman timber sheer-legs derrick lifting a cut marble ashlar block!
      addTimberCrane(g, mat, 0.96, 0.76, -0.58, 1.18, 0.42, mat.marble);
      // Freshly quarried fluted-look marble column drums resting on wooden rollers
      for (const [cx, cz] of [[-1.12, 1.44], [0.1, 1.48]]) {
        const colDrum = cyl(0.24, 0.24, 1.12, 10, mat.marble, cx, 0.44, cz);
        colDrum.rotation.z = Math.PI / 2;
        g.add(colDrum);
        g.add(box(0.1, 0.1, 0.68, mat.timberDark, cx - 0.34, 0.2, cz));
        g.add(box(0.1, 0.1, 0.68, mat.timberDark, cx + 0.34, 0.2, cz));
      }
      // Stacked dressed marble ashlar blocks & mason's workbench
      g.add(box(0.76, 0.56, 0.62, mat.marble, 1.38, 0.44, 1.24));
      g.add(box(0.68, 0.48, 0.54, mat.marble, 1.38, 0.96, 1.24));
      g.add(box(0.84, 0.52, 0.52, mat.timberPlank, -1.35, 0.94, 0.52));
      return g;
    }

    case 'timber_yard': {
      // Native 2×2 Roman Sawmill & Logging Yard: open timber shed, elevated pit-saw trestle, log pyramid & plank stacks
      const span = S * 1.92;
      g.add(box(span, 0.12, span, mat.clayEarth, 0, 0.06, 0, false));
      // Timber-framed open sawmill shed on stone piers
      g.add(box(2.15, 0.14, 1.65, mat.travertine, -0.95, 0.16, -1.05));
      for (const [px, pz] of [[-1.85, -1.72], [-0.05, -1.72], [-1.85, -0.38], [-0.05, -0.38]]) {
        g.add(box(0.15, 1.18, 0.15, mat.timberDark, px, 0.82, pz));
      }
      g.add(pitchedRoof(2.42, 0.54, 1.92, mat.timberDark, 1.36, -0.95, -1.05, 0, mat.timber));
      // Elevated pit-saw trestle with long pine log & gleaming iron pit-saw blade
      g.add(box(0.16, 0.68, 0.8, mat.timberDark, -1.48, 0.56, -1.05));
      g.add(box(0.16, 0.68, 0.8, mat.timberDark, -0.42, 0.56, -1.05));
      const sawLog = cyl(0.2, 0.2, 1.72, 8, mat.timberPlank, -0.95, 0.96, -1.05);
      sawLog.rotation.z = Math.PI / 2;
      g.add(sawLog);
      g.add(box(0.06, 0.88, 0.18, mat.ironMetal, -0.95, 0.96, -1.05));
      // Pyramid of debarked raw pine logs on the east yard
      const logCoords: [number, number][] = [
        [0.42, -1.42], [0.42, -0.92], [0.42, -0.42],
        [0.74, -1.17], [0.74, -0.67],
        [1.06, -0.92],
      ];
      for (const [ly, lz] of logCoords) {
        const l = cyl(0.2, 0.2, 1.65, 8, mat.timberDark, 1.15, ly - 0.12, lz);
        l.rotation.z = Math.PI / 2;
        g.add(l);
      }
      // Neatly stacked milled golden lumber planks in front yard + chopping stump
      for (let i = 0; i < 3; i++) {
        g.add(box(1.56, 0.16, 0.82, i % 2 === 0 ? mat.timberPlank : mat.timber, -0.92, 0.22 + i * 0.2, 1.24));
      }
      g.add(cyl(0.28, 0.34, 0.44, 8, mat.timber, 1.22, 0.32, 1.12));
      g.add(box(0.06, 0.28, 0.22, mat.ironMetal, 1.22, 0.62, 1.12)); // embedded axe head
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // WORKSHOPS (Native 2×2 — ALL 6 COMPLETELY UNIQUE ROMAN CRAFTS!)
    // ═══════════════════════════════════════════════════════════════════════

    case 'bakery': {
      // Native 2×2 Roman Pistrinum: domed brick bread oven with glowing hearth, tall brick chimney,
      // Pompeian hourglass grain mill (mola asinaria), flour sacks & striped bread-shop counter!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.travertine, 0, 0.09, 0));
      // Main stucco bakehouse hall on west side with molded cornice & baker's hanging guild sign
      g.add(box(2.15, 1.22, 2.95, mat.stuccoWarm, -0.95, 0.78, -0.35));
      addCorniceBand(g, mat, 2.15, 2.95, 1.38, -0.95, -0.35, mat.travertine);
      g.add(pitchedRoof(2.38, 0.56, 3.16, mat.terracotta, 1.42, -0.95, -0.35, 0, mat.terracottaDark));
      addWindowRow(g, mat, 2, 1.35, 0.98, -2.03, 'x-', 0.26, 0.28, -0.35);
      addDoorway(g, mat, -0.95, 0.18, 1.13, 0.54, 0.78);
      addGuildSign(g, mat, 0.08, 1.12, 1.16, mat.timberDark, mat.wheatGold, 0);
      // Iconic Roman domed brick bread oven projecting on the east courtyard!
      g.add(box(1.68, 0.72, 1.68, mat.brickRed, 1.05, 0.54, -0.78));
      g.add(dome(0.84, mat.brickRed, 1.05, 0.9, -0.78, 14, 8, 0.55));
      // Glowing arched oven firebox mouth + tall corbeled brick chimney + firewood rack + animated smokePuff
      g.add(box(0.56, 0.44, 0.16, mat.fireGlow, 1.05, 0.54, 0.06, false));
      g.add(box(0.74, 0.12, 0.24, mat.stoneDark, 1.05, 0.8, 0.08));
      g.add(cyl(0.24, 0.34, 2.35, 8, mat.brickRed, 1.38, 1.45, -1.24));
      g.add(cyl(0.32, 0.26, 0.16, 8, mat.travertine, 1.38, 2.66, -1.24));
      addSmokePuff(g, mat, 1.38, 2.92, -1.24, 0.24);
      // Stacked oven firewood logs beside the oven
      for (let i = 0; i < 3; i++) {
        const log = cyl(0.08, 0.08, 0.68, 6, mat.timberDark, 1.72, 0.26 + i * 0.14, 0.12);
        log.rotation.x = Math.PI / 2;
        g.add(log);
      }
      // Pompeian hourglass grain mill (mola asinaria) in the front-east yard!
      const mill = new THREE.Group();
      mill.name = 'spinRotor';
      mill.position.set(1.12, 0.18, 1.08);
      mill.add(cyl(0.32, 0.46, 0.46, 10, mat.stoneDark, 0, 0.23, 0));
      mill.add(cyl(0.44, 0.28, 0.42, 10, mat.stoneDark, 0, 0.66, 0));
      mill.add(box(1.24, 0.1, 0.1, mat.timber, 0, 0.62, 0)); // turning beam
      g.add(mill);
      // Front striped bakery awning + bread display counter with golden loaves & flour sacks
      addStripedAwning(g, mat, -0.95, 1.15, 1.56, 1.86, 0.82, mat.crimson, mat.clothCream, 5, 0.24, true, 0.18);
      g.add(box(1.56, 0.42, 0.48, mat.timberPlank, -0.95, 0.39, 1.62));
      for (const lx of [-1.42, -1.08, -0.74, -0.44]) {
        g.add(cyl(0.13, 0.15, 0.12, 8, mat.wheatGold, lx, 0.66, 1.62));
      }
      g.add(cyl(0.22, 0.26, 0.48, 8, mat.clothCream, 0.12, 0.42, 1.42));
      g.add(cyl(0.2, 0.24, 0.42, 8, mat.clothCream, 0.46, 0.39, 1.66));
      return g;
    }

    case 'pottery_workshop': {
      // Native 2×2 Roman Figlina: tall beehive brick updraft kiln, open wheel shed with spinning potter's wheels,
      // clay soaking vat, and drying shelves stacked with sculpted LatheGeometry amphorae!
      const span = S * 1.9;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      // Massive beehive brick pottery kiln in northeast corner with fire stoke-hole & animated smokePuff
      g.add(cyl(1.06, 1.14, 0.68, 12, mat.brickRed, 1.04, 0.5, -0.96));
      g.add(cyl(0.54, 1.06, 1.38, 12, mat.brickRed, 1.04, 1.5, -0.96));
      g.add(cyl(0.42, 0.54, 0.42, 12, mat.stoneDark, 1.04, 2.38, -0.96));
      g.add(box(0.46, 0.38, 0.22, mat.fireGlow, 1.04, 0.38, 0.12, false));
      addSmokePuff(g, mat, 1.04, 2.8, -0.96, 0.25);
      // Open-sided tiled potter's throwing pavilion on west side + potter's hanging guild sign
      g.add(box(1.92, 1.02, 0.22, mat.stuccoWarm, -1.04, 0.67, -1.78));
      for (const [px, pz] of [[-1.88, -0.22], [-0.2, -0.22], [-1.88, -1.72], [-0.2, -1.72]]) {
        g.add(box(0.14, 1.18, 0.14, mat.timberDark, px, 0.75, pz));
      }
      g.add(pitchedRoof(2.16, 0.48, 1.94, mat.terracotta, 1.32, -1.04, -0.98, 0, mat.terracottaDark));
      addGuildSign(g, mat, -0.2, 1.08, -0.18, mat.timberDark, mat.terracotta, 0);
      // Spinning potter's wheel table inside the open shed!
      const wheelGrp = new THREE.Group();
      wheelGrp.name = 'spinRotor';
      wheelGrp.position.set(-1.04, 0.52, -0.88);
      wheelGrp.add(cyl(0.42, 0.42, 0.08, 12, mat.stoneDark, 0, 0, 0));
      addAmphora(wheelGrp, mat.clayEarth, 0, 0.04, 0, 0.9);
      g.add(wheelGrp);
      g.add(cyl(0.1, 0.14, 0.36, 8, mat.timberDark, -1.04, 0.34, -0.88));
      // Clay levigation soaking vat in front-west yard
      g.add(box(1.24, 0.34, 0.96, mat.travertine, -1.24, 0.33, 1.12));
      g.add(box(1.04, 0.1, 0.76, mat.clayEarth, -1.24, 0.48, 1.12, false));
      // Two-tier wooden amphora drying shelves lined with sculpted terracotta & glazed Roman vessels!
      g.add(box(1.88, 0.1, 0.64, mat.timberPlank, 0.96, 0.56, 1.28));
      g.add(box(1.88, 0.08, 0.48, mat.timberPlank, 0.96, 1.06, 1.28));
      g.add(box(0.1, 0.94, 0.56, mat.timberDark, 0.12, 0.62, 1.28));
      g.add(box(0.1, 0.94, 0.56, mat.timberDark, 1.8, 0.62, 1.28));
      for (let i = 0; i < 4; i++) {
        addAmphora(g, i % 2 === 0 ? mat.terracotta : mat.terracottaDark, 0.28 + i * 0.44, 0.61, 1.26, 0.85);
        addAmphora(g, i % 2 === 0 ? mat.plasterOchre : mat.brickRed, 0.34 + i * 0.42, 1.1, 1.26, 0.68);
      }
      addAmphora(g, mat.terracotta, 0.0, 0.16, 0.55, 1.15);
      addAmphora(g, mat.brickRed, 0.42, 0.16, 0.58, 1.05);
      return g;
    }

    case 'furniture_workshop': {
      // Native 2×2 Fabrica Lignaria: timber-framed joinery hall with clerestory roof, sawhorses,
      // stacked walnut planks, carved inlaid dining couches & ornate Roman furniture display!
      const span = S * 1.9;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      // L-shaped timber-framed joinery hall with exposed dark oak posts, cornice trim & carpenter guild sign
      g.add(box(3.86, 1.18, 1.56, mat.stuccoCream, 0, 0.75, -1.16));
      for (const px of [-1.88, -0.94, 0, 0.94, 1.88]) {
        g.add(box(0.14, 1.24, 1.64, mat.timberDark, px, 0.78, -1.16));
      }
      addCorniceBand(g, mat, 3.86, 1.56, 1.34, 0, -1.16, mat.timber);
      g.add(pitchedRoof(4.12, 0.58, 1.82, mat.terracottaDark, 1.38, 0, -1.16, 0, mat.timber));
      // Clerestory timber dormer skylight above the hall
      g.add(box(1.48, 0.34, 0.78, mat.timber, 0, 1.9, -1.16));
      g.add(pitchedRoof(1.64, 0.26, 0.88, mat.terracotta, 2.06, 0, -1.16));
      addDoorway(g, mat, -0.95, 0.16, -0.38, 0.62, 0.84, 0, mat.timberDark);
      addGuildSign(g, mat, -0.15, 1.08, -0.34, mat.timberDark, mat.gold, 0);
      addWindowRow(g, mat, 2, 1.1, 0.88, -0.38, 'z+', 0.28, 0.28, 0.95);
      // Outdoor joinery workbench with wood-shaving planks & bronze clamps
      g.add(box(1.54, 0.42, 0.64, mat.timberPlank, -1.06, 0.37, 0.72));
      g.add(box(1.36, 0.08, 0.32, mat.timber, -1.06, 0.62, 0.72));
      // Finished luxury Roman furniture pieces in courtyard: inlaid triclinium couch + gilded chest + chairs!
      g.add(box(1.22, 0.3, 0.66, mat.timberDark, 1.05, 0.31, 0.68));
      g.add(box(1.12, 0.14, 0.56, mat.crimson, 1.05, 0.5, 0.68)); // plush crimson cushion
      g.add(box(0.14, 0.26, 0.66, mat.gold, 0.48, 0.52, 0.68)); // gilded armrest
      g.add(box(0.14, 0.26, 0.66, mat.gold, 1.62, 0.52, 0.68));
      // Gilded cedar chest, potted planter & neatly stacked fine lumber boards
      g.add(box(0.76, 0.44, 0.48, mat.timber, 1.12, 0.38, 1.56));
      g.add(box(0.78, 0.08, 0.5, mat.gold, 1.12, 0.54, 1.56));
      addPottedPlanter(g, mat, 0.18, 0.16, 1.56, 0.72);
      for (let i = 0; i < 3; i++) {
        g.add(box(1.38, 0.12, 0.56, i % 2 === 0 ? mat.timberPlank : mat.timberDark, -1.04, 0.22 + i * 0.15, 1.58));
      }
      return g;
    }

    case 'oil_press': {
      // Native 2×2 Roman Torcularium: rustic stone press house, massive rotating stone trapetum olive crusher,
      // heavy timber beam lever press (torculum) with stone counterweight, settling vats & green oil amphorae!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.travertine, 0, 0.09, 0));
      // Rear rustic ashlar press-house with arched entry, molded cornice, olive-press guild sign & hipped terracotta roof
      g.add(box(3.8, 1.12, 1.52, mat.travertine, 0, 0.74, -1.18));
      addCorniceBand(g, mat, 3.8, 1.52, 1.3, 0, -1.18, mat.marble);
      g.add(hipRoof(4.06, 0.54, 1.78, mat.terracotta, 1.34, 0, -1.18));
      g.add(romanArchWall(1.35, 1.12, 0.28, 0.84, 0.86, mat.marble, 0, 0.18, -0.44));
      addGuildSign(g, mat, 0.82, 1.06, -0.4, mat.timberDark, mat.foliageOlive, 0);
      addWindowRow(g, mat, 2, 2.6, 0.86, -0.42, 'z+', 0.26, 0.28, 0);
      // Iconic Roman circular stone Trapetum olive-crushing mill in front-west yard (animated spinRotor!)
      g.add(cyl(0.84, 0.9, 0.44, 14, mat.stoneDark, -0.96, 0.4, 0.86));
      g.add(cyl(0.7, 0.7, 0.12, 12, mat.foliageOlive, -0.96, 0.6, 0.86, false));
      const crusher = new THREE.Group();
      crusher.name = 'spinRotor';
      crusher.position.set(-0.96, 0.72, 0.86);
      crusher.add(cyl(0.14, 0.16, 0.55, 8, mat.timberDark, 0, 0.12, 0));
      crusher.add(box(1.56, 0.12, 0.12, mat.timber, 0, 0.28, 0));
      const wheel1 = cyl(0.28, 0.28, 0.16, 10, mat.stoneDark, -0.38, 0.04, 0);
      wheel1.rotation.x = Math.PI / 2;
      const wheel2 = cyl(0.28, 0.28, 0.16, 10, mat.stoneDark, 0.38, 0.04, 0);
      wheel2.rotation.x = Math.PI / 2;
      crusher.add(wheel1, wheel2);
      g.add(crusher);
      // Massive Roman lever-beam press (Torculum) & stone screw counterweight on east yard!
      g.add(box(0.24, 1.24, 0.24, mat.timberDark, 0.56, 0.8, 0.24));
      g.add(box(0.24, 1.24, 0.24, mat.timberDark, 0.56, 0.8, 0.84));
      const lever = box(1.72, 0.18, 0.2, mat.timber, 1.12, 1.06, 0.54);
      lever.rotation.z = -0.18;
      g.add(lever);
      g.add(cyl(0.32, 0.34, 0.38, 8, mat.stoneDark, 1.72, 0.37, 0.54)); // counterweight stone
      g.add(cyl(0.08, 0.08, 0.72, 8, mat.timberPlank, 1.72, 0.76, 0.54)); // wooden screw
      // Olive-oil decanting vat & rows of green-glazed oil amphorae
      for (let i = 0; i < 4; i++) {
        addAmphora(g, mat.foliageOlive, 0.36 + i * 0.42, 0.18, 1.56, 1.05);
      }
      return g;
    }

    case 'winery': {
      // Native 2×2 Roman Cella Vinaria: vaulted stone wine cellar with vine-draped pergola,
      // raised wooden grape-treading lacus brimming with purple must, oak wine casks & purple-neck amphorae!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.travertine, 0, 0.09, 0));
      // Vaulted stone wine cellar wing on north side with arched cellar portal, cornice trim & vintner guild sign
      g.add(box(3.78, 1.18, 1.62, mat.plasterOchre, 0, 0.77, -1.12));
      addCorniceBand(g, mat, 3.78, 1.62, 1.36, 0, -1.12, mat.travertine);
      g.add(pitchedRoof(4.06, 0.58, 1.88, mat.terracotta, 1.4, 0, -1.12, 0, mat.terracottaDark));
      g.add(romanArchWall(1.42, 1.18, 0.32, 0.88, 0.9, mat.travertine, -0.78, 0.18, -0.32));
      addGuildSign(g, mat, 0.08, 1.08, -0.28, mat.timberDark, mat.vinePurple, 0);
      addWindowRow(g, mat, 2, 1.25, 0.9, -0.31, 'z+', 0.24, 0.28, 0.96);
      // Sunlit vine-draped timber pergola over the front-east barrel terrace
      for (const [px, pz] of [[0.25, 0.12], [1.82, 0.12], [0.25, 1.68], [1.82, 1.68]]) {
        g.add(box(0.12, 1.22, 0.12, mat.timberDark, px, 0.79, pz));
      }
      for (let i = 0; i < 4; i++) {
        g.add(box(1.74, 0.08, 0.1, mat.timber, 1.04, 1.4, 0.18 + i * 0.48));
      }
      g.add(box(1.62, 0.14, 1.48, mat.foliageOlive, 1.04, 1.5, 0.9, false));
      g.add(box(0.32, 0.18, 0.28, mat.vinePurple, 0.62, 1.34, 0.56));
      g.add(box(0.32, 0.18, 0.28, mat.vinePurple, 1.42, 1.34, 1.24));
      // Raised oak grape-treading vat (Lacus) brimming with deep purple crushed grapes!
      g.add(cyl(0.82, 0.78, 0.62, 12, mat.timberDark, -1.04, 0.49, 0.92));
      g.add(cyl(0.84, 0.84, 0.07, 12, mat.ironMetal, -1.04, 0.34, 0.92));
      g.add(cyl(0.84, 0.84, 0.07, 12, mat.ironMetal, -1.04, 0.64, 0.92));
      g.add(cyl(0.71, 0.71, 0.08, 12, mat.vinePurple, -1.04, 0.78, 0.92, false));
      // Stacked oak wine barrels under the pergola + purple-sealed wine amphorae
      for (const [bx, by, bz] of [[0.72, 0.42, 0.84], [1.34, 0.42, 0.84], [1.03, 0.84, 0.84]]) {
        const barrel = cyl(0.26, 0.26, 0.78, 10, mat.timber, bx, by, bz);
        barrel.rotation.x = Math.PI / 2;
        g.add(barrel);
      }
      addAmphora(g, mat.vinePurple, 0.46, 0.18, 1.62, 1.05);
      addAmphora(g, mat.terracotta, 0.86, 0.18, 1.62, 1.0);
      addAmphora(g, mat.vinePurple, 1.26, 0.18, 1.62, 1.05);
      return g;
    }

    case 'weaponsmith': {
      // Native 2×2 Roman Armamentarium Smithy: dark stone & brick military forge, glowing blast furnace + bellows,
      // tall iron-banded chimney (smokePuff), anvil & quenching trough, and racks of bronze shields & steel gladii!
      const span = S * 1.9;
      g.add(box(span, 0.18, span, mat.stoneDark, 0, 0.09, 0));
      // Heavy Roman brick & travertine armory forge hall over stone base plinth + armorer guild sign
      g.add(box(3.86, 0.42, 1.7, mat.stoneDark, 0, 0.39, -1.12));
      g.add(box(3.78, 0.86, 1.62, mat.brickRed, 0, 1.0, -1.12));
      addCorniceBand(g, mat, 3.78, 1.62, 1.44, 0, -1.12, mat.travertine);
      g.add(pitchedRoof(4.08, 0.58, 1.88, mat.terracottaDark, 1.48, 0, -1.12, 0, mat.ironMetal));
      g.add(romanArchWall(1.38, 1.12, 0.24, 0.84, 0.86, mat.travertine, -0.84, 0.18, -0.32, 0));
      addGuildSign(g, mat, -0.05, 1.12, -0.26, mat.ironMetal, mat.crimson, 0);
      // Towering corbeled brick forge chimney with iron reinforcement bands + animated smokePuff
      addChimneyStack(g, mat, 1.32, 0.18, -1.25, 2.52, 0.84);
      g.add(box(0.94, 0.12, 0.94, mat.ironMetal, 1.32, 1.95, -1.25));
      addSmokePuff(g, mat, 1.32, 3.06, -1.25, 0.28);
      // Glowing open-air blacksmith hearth + charcoal pile
      g.add(box(1.16, 0.66, 0.92, mat.brickRed, 1.12, 0.51, 0.44));
      g.add(box(0.84, 0.24, 0.64, mat.fireGlow, 1.12, 0.86, 0.44, false));
      g.add(cone(0.46, 0.4, 6, mat.coalDark, 1.44, 0.38, 1.46));
      // Heavy iron anvil on oak chopping block + water quenching trough
      g.add(cyl(0.24, 0.28, 0.44, 8, mat.timberDark, -0.08, 0.4, 0.68));
      g.add(box(0.56, 0.22, 0.26, mat.ironMetal, -0.08, 0.72, 0.68));
      g.add(box(0.76, 0.34, 0.44, mat.stoneDark, -0.08, 0.35, 1.46));
      g.add(box(0.62, 0.1, 0.3, mat.waterPool, -0.08, 0.49, 1.46, false));
      // Armory display rack with crimson/gold legionary Scuta shields & steel Gladii spears!
      g.add(box(1.42, 0.14, 0.44, mat.timberDark, -1.24, 0.25, 1.18));
      g.add(box(0.1, 0.92, 0.1, mat.timberDark, -1.86, 0.64, 1.18));
      g.add(box(0.1, 0.92, 0.1, mat.timberDark, -0.62, 0.64, 1.18));
      g.add(box(1.42, 0.08, 0.08, mat.timber, -1.24, 1.06, 1.18));
      for (const sx of [-1.58, -1.24, -0.9]) {
        g.add(box(0.26, 0.56, 0.08, mat.crimson, sx, 0.64, 1.24));
        g.add(box(0.1, 0.14, 0.1, mat.gold, sx, 0.64, 1.26));
        g.add(box(0.05, 0.68, 0.05, mat.ironMetal, sx, 0.72, 1.08));
      }
      return g;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // COMMERCE, STORAGE & MARITIME (Native 2×2 / 3×3)
    // ═══════════════════════════════════════════════════════════════════════

    case 'fishing_wharf': {
      // Native 2×2 Coastal Fishing Wharf: stone embankment, fisherman's gable boathouse, plank jetty on pilings,
      // net drying frames, salt-fish barrels & detailed moored Roman fishing skiff!
      const span = S * 1.9;
      g.add(box(span, 0.26, span * 0.62, mat.travertine, 0, 0.13, -span * 0.19));
      // Fisherman's stucco & timber boathouse on land side
      g.add(box(2.05, 1.04, 1.56, mat.stuccoCream, -0.96, 0.78, -1.04));
      g.add(pitchedRoof(2.26, 0.5, 1.76, mat.terracotta, 1.3, -0.96, -1.04, 0, mat.terracottaDark));
      addDoorway(g, mat, -0.96, 0.26, -0.26, 0.46, 0.68);
      // Timber plank jetty projecting over the water on heavy pilings
      g.add(box(1.62, 0.16, 2.58, mat.timberPlank, 0.54, 0.34, 0.82));
      for (const [px, pz] of [[-0.18, 0.1], [1.26, 0.1], [-0.18, 1.1], [1.26, 1.1], [-0.18, 1.98], [1.26, 1.98]]) {
        g.add(cyl(0.09, 0.11, 0.96, 6, mat.timberDark, px, 0.14, pz));
      }
      // Fishing net A-frame drying racks + salted fish barrels & baskets
      g.add(box(0.08, 0.95, 0.08, mat.timberDark, 0.58, 0.72, -1.48));
      g.add(box(0.08, 0.95, 0.08, mat.timberDark, 1.72, 0.72, -1.48));
      g.add(box(1.24, 0.08, 0.08, mat.timber, 1.15, 1.18, -1.48));
      g.add(box(1.06, 0.68, 0.06, mat.clothCream, 1.15, 0.82, -1.48));
      for (const [bx, bz] of [[0.14, 0.38], [0.46, 0.38], [0.28, 0.74]]) {
        g.add(cyl(0.18, 0.16, 0.38, 8, mat.timber, bx, 0.6, bz));
      }
      // Moored Mediterranean fishing skiff bobbing beside the pier
      const skiff = new THREE.Group();
      skiff.position.set(-1.12, 0.06, 1.38);
      skiff.rotation.y = 0.24;
      skiff.add(box(0.76, 0.28, 1.78, mat.timberDark, 0, 0.14, 0));
      skiff.add(box(0.62, 0.1, 1.46, mat.timberPlank, 0, 0.28, 0));
      skiff.add(cyl(0.04, 0.05, 1.36, 6, mat.timber, 0, 0.82, 0.08));
      const sail = box(0.94, 0.74, 0.07, mat.clothCream, 0, 0.96, 0.14);
      sail.rotation.y = 0.28;
      skiff.add(sail);
      g.add(skiff);
      return g;
    }

    case 'granary': {
      // Native 3×3 Monumental Buttressed Roman Horreum on raised pilae ventilation piers,
      // double-tier clerestory tiled roof, arched loading portico, hoist beam & live stock crates!
      const span = S * 2.9;
      g.add(box(span, 0.22, span, mat.stoneDark, 0, 0.11, 0));
      // Raised ventilated sub-floor plinth (pilae arches) keeping grain dry!
      g.add(box(span - 0.56, 0.44, 4.46, mat.travertine, 0, 0.44, -0.45));
      for (const px of [-2.35, -1.41, -0.47, 0.47, 1.41, 2.35]) {
        g.add(box(0.42, 0.34, 0.14, mat.windowDark, px, 0.39, 1.78, false));
        g.add(box(0.42, 0.34, 0.14, mat.windowDark, px, 0.39, -2.68, false));
      }
      // Main grand travertine Horreum body with deep stepped stone buttresses, cornice trim & overhanging tiled roof
      g.add(box(span - 0.68, 1.56, 4.26, mat.stuccoWarm, 0, 1.44, -0.45));
      addCorniceBand(g, mat, span - 0.68, 4.26, 2.2, 0, -0.45, mat.marble);
      // Exposed timber roof rafter tails projecting beneath the overhanging eaves
      for (let rx = -2.85; rx <= 2.85; rx += 0.57) {
        g.add(box(0.11, 0.1, 4.86, mat.timberDark, rx, 2.18, -0.45));
      }
      g.add(pitchedRoof(span - 0.18, 0.88, 4.78, mat.terracotta, 2.24, 0, -0.45, 0, mat.terracottaDark));
      addPedimentFront(g, mat, 2.6, 0.54, 0, 2.1, 1.84, 0, mat.wheatGold);
      // Raised rooftop clerestory ventilation lantern along the ridge
      g.add(box(3.84, 0.38, 1.08, mat.stuccoCream, 0, 3.04, -0.45));
      g.add(pitchedRoof(4.18, 0.36, 1.32, mat.terracottaDark, 3.22, 0, -0.45, 0, mat.terracotta));
      // Deep stepped travertine wall buttresses with sloped stone weatherings
      for (const bx of [-2.58, -1.29, 1.29, 2.58]) {
        for (const side of [-1, 1]) {
          const bz = side > 0 ? 1.76 : -2.66;
          g.add(box(0.38, 1.66, 0.44, mat.travertine, bx, 1.45, bz));
          g.add(box(0.44, 0.12, 0.5, mat.marble, bx, 2.28, bz));
        }
      }
      addWindowRow(g, mat, 4, 4.1, 1.78, 1.69, 'z+', 0.36, 0.24);
      // Covered travertine loading apron, true arched loading bay portal & overhead timber grain hoist!
      g.add(box(4.4, 0.24, 1.48, mat.travertine, 0, 0.34, 2.5));
      g.add(romanArchWall(1.92, 1.48, 0.34, 1.14, 1.18, mat.travertine, 0, 0.64, 1.74, 0));
      g.add(box(1.12, 1.14, 0.1, mat.windowDark, 0, 1.21, 1.62, false));
      g.add(box(0.18, 0.18, 1.32, mat.timberDark, 0, 2.08, 2.18)); // hoist beam
      g.add(cyl(0.025, 0.025, 0.62, 6, mat.clothCream, 0, 1.72, 2.66, false)); // hoist rope
      g.add(cyl(0.24, 0.26, 0.44, 8, mat.wheatGold, 0, 1.26, 2.66)); // suspended grain sack
      // Live food sacks, wheat bundles & baskets reflecting stockLevel (0..4)
      if (stockLevel >= 1) {
        g.add(box(0.88, 0.54, 0.66, mat.wheatGold, -1.48, 0.73, 2.52));
        g.add(cyl(0.24, 0.26, 0.52, 8, mat.clothCream, -0.82, 0.72, 2.56));
      }
      if (stockLevel >= 2) {
        g.add(box(0.88, 0.54, 0.66, mat.clothCream, -0.1, 0.73, 2.52));
        addAmphora(g, mat.terracotta, 0.56, 0.46, 2.58, 1.15);
      }
      if (stockLevel >= 3) {
        g.add(box(0.88, 0.54, 0.66, mat.terracotta, 1.18, 0.73, 2.52));
        g.add(box(0.68, 0.44, 0.52, mat.wheatGold, -1.48, 1.22, 2.5));
      }
      if (stockLevel >= 4) {
        g.add(box(0.82, 0.48, 0.58, mat.wheatGold, -0.1, 1.24, 2.5));
        g.add(box(0.76, 0.46, 0.54, mat.foliageOlive, 1.18, 1.22, 2.5));
      }
      return g;
    }

    case 'warehouse': {
      // Native 3×3 Authentic Caesar 3 8-Bay Goods Yard: stone perimeter parapet with arched cart entry,
      // central 2-story Scriba clerk pavilion with hip roof & timber crane, plus bespoke resource stacks!
      const span = S * 2.92;
      g.add(box(span, 0.16, span, mat.travertine, 0, 0.08, 0));
      // Stone yard walls with corner stone piers & wide arched cartway entrance
      g.add(box(span, 0.44, 0.22, mat.stoneDark, 0, 0.36, -span * 0.48));
      g.add(box(0.22, 0.44, span, mat.stoneDark, -span * 0.48, 0.36, 0));
      g.add(box(0.22, 0.44, span, mat.stoneDark, span * 0.48, 0.36, 0));
      for (const [cx, cz] of [[-span * 0.47, -span * 0.47], [span * 0.47, -span * 0.47], [-span * 0.47, span * 0.47], [span * 0.47, span * 0.47]]) {
        g.add(box(0.42, 0.78, 0.42, mat.travertine, cx, 0.54, cz));
        g.add(box(0.48, 0.1, 0.48, mat.marble, cx, 0.96, cz));
      }
      // Central 2-story Roman Clerk's Office (Horrearius Pavilion) with molded cornice, arched doorway & crane!
      g.add(box(1.98, 1.32, 1.98, mat.stuccoWarm, 0, 0.82, 0));
      addCorniceBand(g, mat, 1.98, 1.98, 1.5, 0, 0, mat.marble);
      g.add(hipRoof(2.3, 0.62, 2.3, mat.terracottaDark, 1.58, 0, 0));
      addDoorway(g, mat, 0, 0.16, 0.99, 0.52, 0.76);
      addWindowRow(g, mat, 2, 0.92, 1.12, 0.99, 'z+', 0.22, 0.22);
      addTimberCrane(g, mat, 1.05, 0.16, 0.85, 0.76, 0.7);
      addPottedPlanter(g, mat, -0.78, 0.16, 1.08, 0.74);
      // 8 paved storage bays around the central office
      const bayCoords: [number, number][] = [
        [-2.16, -2.16], [0, -2.16], [2.16, -2.16],
        [-2.16, 0],                 [2.16, 0],
        [-2.16, 2.16],  [0, 2.16],  [2.16, 2.16],
      ];
      for (const [bx, bz] of bayCoords) {
        g.add(box(1.86, 0.05, 1.86, mat.roadStone, bx, 0.18, bz, false));
      }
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
          g.add(box(0.76, 0.56, 0.76, mat.marble, bx - 0.38, 0.48, bz - 0.26));
          g.add(box(0.76, 0.56, 0.76, mat.marble, bx + 0.36, 0.48, bz + 0.24));
          g.add(box(0.68, 0.48, 0.68, mat.marble, bx, 0.98, bz));
        } else if (res === 'wine' || res === 'olive_oil' || res === 'pottery') {
          const jarMat = res === 'wine' ? mat.vinePurple : res === 'olive_oil' ? mat.foliageOlive : mat.terracotta;
          for (const [ox, oz] of [[-0.4, -0.36], [0.4, -0.36], [-0.4, 0.36], [0.4, 0.36]]) {
            addAmphora(g, jarMat, bx + ox, 0.2, bz + oz, 1.15);
          }
        } else if (res === 'timber' || res === 'furniture') {
          const woodMat = res === 'furniture' ? mat.timberPlank : mat.timberDark;
          g.add(box(1.38, 0.32, 0.44, woodMat, bx, 0.36, bz - 0.34));
          g.add(box(1.38, 0.32, 0.44, woodMat, bx, 0.36, bz + 0.34));
          g.add(box(1.24, 0.3, 0.44, res === 'furniture' ? mat.gold : mat.timber, bx, 0.68, bz));
        } else if (res === 'iron' || res === 'weapons') {
          g.add(box(1.22, 0.44, 0.9, mat.ironMetal, bx, 0.42, bz));
          if (res === 'weapons') g.add(box(1.02, 0.26, 0.6, mat.crimson, bx, 0.76, bz));
        } else {
          const crateMat =
            res === 'wheat' || res === 'bread'
              ? mat.wheatGold
              : res === 'clay'
                ? mat.clayEarth
                : i % 2 === 0
                  ? mat.timberPlank
                  : mat.clothCream;
          g.add(box(0.74, 0.54, 0.74, crateMat, bx - 0.36, 0.47, bz - 0.28));
          g.add(box(0.74, 0.54, 0.74, crateMat, bx + 0.34, 0.47, bz + 0.26));
          g.add(box(0.64, 0.48, 0.64, mat.timberDark, bx, 0.96, bz));
        }
      }
      return g;
    }

    case 'market': {
      // Native 2×2 Bustling Roman Macellum: central octagonal marble tholos rotunda with conical tiled dome,
      // surrounded by 4 vibrant striped merchant stalls (crimson, cobalt blue, saffron gold, cream) with wares!
      const span = S * 1.92;
      g.add(box(span, 0.14, span, mat.travertine, 0, 0.07, 0));
      g.add(box(span - 0.36, 0.05, span - 0.36, mat.marble, 0, 0.15, 0, false));
      // Central Roman Macellum octagonal Tholos pavilion!
      g.add(cyl(0.84, 0.92, 0.22, 8, mat.marble, 0, 0.25, 0));
      const tholosCols: [number, number][] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        tholosCols.push([Math.cos(a) * 0.66, Math.sin(a) * 0.66]);
      }
      addColumns(g, tholosCols, 1.02, 0.06, 0.36, mat.marble, mat.gold);
      g.add(cyl(0.82, 0.82, 0.12, 8, mat.marble, 0, 1.44, 0));
      g.add(cone(0.94, 0.56, 8, mat.terracotta, 0, 1.78, 0));
      g.add(cyl(0.04, 0.08, 0.26, 6, mat.gold, 0, 2.16, 0));
      // 4 vibrant striped merchant stalls at the corners with produce crates, bread, cloth & amphorae
      const stalls: [number, number, THREE.Material, THREE.Material, THREE.Material][] = [
        [-1.34, -1.34, mat.crimson, mat.clothCream, mat.wheatGold],
        [1.34, -1.34, mat.canvasBlue, mat.clothCream, mat.terracotta],
        [-1.34, 1.34, mat.canvasGold, mat.clothCream, mat.foliageOlive],
        [1.34, 1.34, mat.crimson, mat.canvasGold, mat.vinePurple],
      ];
      for (const [sx, sz, colA, colB, wareMat] of stalls) {
        g.add(box(1.26, 0.42, 0.92, mat.timberPlank, sx, 0.35, sz));
        addStripedAwning(g, mat, sx, 1.18, sz, 1.42, 1.12, colA, colB, 5, sz < 0 ? 0.18 : -0.18, true, 0.14);
        // Merchant wares on counter
        g.add(box(0.36, 0.2, 0.32, wareMat, sx - 0.32, 0.66, sz));
        g.add(box(0.34, 0.18, 0.3, mat.clothCream, sx + 0.08, 0.65, sz));
        addAmphora(g, wareMat, sx + 0.44, 0.56, sz, 0.72);
      }
      // Potted laurel urns welcoming citizens at the market cross-aisles
      addPottedPlanter(g, mat, 0, 0.14, 1.88, 0.78);
      addPottedPlanter(g, mat, 0, 0.14, -1.88, 0.78);
      return g;
    }

    case 'harbor': {
      // Native 2×2 Imperial Portus Dock: heavy ashlar quay pier, arched customs warehouse,
      // stone Pharos lighthouse brazier, tall cargo crane & detailed Roman Corbita merchant galley!
      const span = S * 1.94;
      // Heavy stone quay wall & timber fender deck
      g.add(box(span, 0.44, span * 0.74, mat.travertine, 0, 0.22, -span * 0.13));
      g.add(box(span * 0.94, 0.34, 1.45, mat.stoneDark, 0, 0.17, 1.56));
      // Arched Port Customs Warehouse on northwest quay with classical cornice & pediment
      g.add(box(2.15, 1.18, 1.62, mat.stuccoCream, -0.96, 1.03, -1.04));
      addCorniceBand(g, mat, 2.15, 1.62, 1.62, -0.96, -1.04, mat.marble);
      g.add(pitchedRoof(2.38, 0.54, 1.82, mat.terracotta, 1.66, -0.96, -1.04, 0, mat.terracottaDark));
      addPedimentFront(g, mat, 1.9, 0.48, -0.96, 1.62, -0.22, 0, mat.canvasBlue);
      g.add(romanArchWall(1.24, 1.12, 0.24, 0.74, 0.84, mat.travertine, -0.96, 0.44, -0.24));
      // Stone Pharos Harbor Beacon Tower on northeast corner with marble gallery & maritime pennant!
      g.add(box(0.96, 1.48, 0.96, mat.travertine, 1.44, 1.18, -1.24));
      addCorniceBand(g, mat, 0.96, 0.96, 1.92, 1.44, -1.24, mat.marble);
      g.add(cyl(0.42, 0.48, 0.62, 8, mat.marble, 1.44, 2.24, -1.24));
      addBrazier(g, mat, 1.44, 2.54, -1.24, 1.25);
      addBanner(g, mat, 1.88, 0.44, 0.12, 1.54, mat.canvasBlue);
      // Tall dockside timber cargo crane hoisting a merchant crate
      addTimberCrane(g, mat, 1.05, 0.44, 0.92, 1.22, 0.12, mat.timberPlank);
      // Stacked export crates & amphorae on quay
      g.add(box(0.56, 0.46, 0.56, mat.timberPlank, -0.82, 0.67, 0.72));
      g.add(box(0.52, 0.42, 0.52, mat.wheatGold, -0.22, 0.65, 0.86));
      addAmphora(g, mat.terracotta, -1.42, 0.44, 0.82, 1.1);
      addAmphora(g, mat.vinePurple, -1.72, 0.44, 0.96, 1.05);
      // Detailed docked Roman Corbita merchant galley moored alongside the quay!
      const ship = new THREE.Group();
      ship.position.set(-0.22, 0.08, 2.95);
      ship.add(box(2.65, 0.48, 1.04, mat.timber, 0, 0.2, 0));
      ship.add(box(0.56, 0.36, 0.78, mat.crimson, -1.16, 0.46, 0)); // stern cabin
      ship.add(box(0.52, 0.24, 0.32, mat.bronze, 1.48, 0.22, 0)); // bronze prow beak
      ship.add(cyl(0.06, 0.08, 2.08, 6, mat.timberDark, 0.08, 1.24, 0)); // mainmast
      ship.add(box(0.08, 1.24, 1.62, mat.clothCream, 0.16, 1.38, 0)); // square Roman sail
      ship.add(box(0.11, 0.26, 1.64, mat.crimson, 0.18, 1.38, 0)); // crimson imperial stripe
      ship.add(box(0.08, 0.08, 1.78, mat.timberDark, 0.12, 2.02, 0)); // yardarm
      g.add(ship);
      return g;
    }

    default:
      return null;
  }
}
