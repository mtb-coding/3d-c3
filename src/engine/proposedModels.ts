import * as THREE from 'three';
import type { MaterialPalette } from './materials';
import {
  addBanner,
  addBrazier,
  addColumns,
  addCypress,
  addLeafyTree,
  addPottedPlanter,
  addRibbedDome,
  addRomanStatue,
  addWindowRow,
  box,
  cone,
  cyl,
  pitchedRoof,
  romanArchWall,
  S,
} from './archHelpers';
import {
  COVERED_BRIDGE_DECK_Y,
  LOW_BRIDGE_DECK_Y,
  STONE_BRIDGE_DECK_Y,
} from './bridgeElevation';

/**
 * Proposed 2×1 Roman Promenade & Pergola Garden (Hortus Porticus).
 * Footprint: 2 tiles along X (4.8 world units) × 1 tile along Z (2.4 world units).
 * Pivot: bottom-center (0, 0, 0), flush on terrain y = 0.
 * Features a central turquoise reflecting canal with twin bronze urn jets, an airy
 * 4-column vine-draped marble pergola arch, trimmed blossom parterres, benches, and corner cypresses.
 */
export function buildGarden2x1Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'garden_2x1';

  const spanX = S * 1.94; // 4.656
  const spanZ = S * 0.94; // 2.256

  // Stepped marble garden podium & recessed lush olive turf
  g.add(box(spanX, 0.13, spanZ, mat.marble, 0, 0.065, 0, false));
  g.add(box(spanX - 0.24, 0.06, spanZ - 0.24, mat.foliageOlive, 0, 0.15, 0, false));

  // Warm travertine/sand longitudinal walkway & central cross-path (offset >= 0.02 on Y for zero Z-fighting)
  g.add(box(spanX - 0.20, 0.04, 0.44, mat.sandArena, 0, 0.19, 0, false));
  g.add(box(0.56, 0.04, spanZ - 0.20, mat.sandArena, 0, 0.19, 0, false));
  // Central travertine court apron framing the reflecting canal
  g.add(box(2.44, 0.045, 1.24, mat.travertine, 0, 0.195, 0, false));

  // Elongated turquoise Roman reflecting canal running along the 2×1 spine
  g.add(box(2.08, 0.20, 0.88, mat.marble, 0, 0.30, 0));
  g.add(box(1.86, 0.06, 0.66, mat.waterPool, 0, 0.41, 0, false));
  // Subtle gilded rim lip on canal ends
  g.add(box(0.08, 0.06, 0.92, mat.travertine, -1.02, 0.42, 0));
  g.add(box(0.08, 0.06, 0.92, mat.travertine, 1.02, 0.42, 0));

  // Twin bronze lion-urn fountain spouts at each end of the reflecting basin with animated waterJets
  for (const sx of [-0.74, 0.74]) {
    g.add(cyl(0.11, 0.14, 0.22, 8, mat.marble, sx, 0.46, 0));
    g.add(cyl(0.075, 0.055, 0.12, 8, mat.gold, sx, 0.62, 0));
    const jet = cyl(0.045, 0.11, 0.34, 8, mat.waterPool, sx, 0.84, 0, false);
    jet.name = 'waterJet';
    g.add(jet);
  }

  // Central airy 4-column Roman Marble Pergola Archway spanning over the reflecting pool
  addColumns(
    g,
    [
      [-0.44, -0.52],
      [0.44, -0.52],
      [-0.44, 0.52],
      [0.44, 0.52],
    ],
    1.16,
    0.058,
    0.21,
    mat.marble,
    mat.gold,
  );
  // Pergola longitudinal beams (along Z) & open slatted cedar trellis rafters (along X) so sunlight filters onto the pool!
  for (const px of [-0.44, 0.44]) {
    g.add(box(0.11, 0.10, 1.24, mat.marble, px, 1.42, 0));
  }
  for (const rz of [-0.52, -0.31, -0.10, 0.10, 0.31, 0.52]) {
    g.add(box(1.18, 0.065, 0.068, mat.timber, 0, 1.50, rz));
  }
  // Organic trailing grapevine & rose garlands draped along the pergola edges (keeping center rafters open & airy)
  const vineTuftGeo = new THREE.IcosahedronGeometry(0.125, 1);
  const vineClusters: [number, number, number, number, number, number, THREE.Material][] = [
    [-0.44, 1.57, -0.46, 1.2, 0.65, 1.2, mat.foliageOlive],
    [-0.44, 1.58, -0.14, 1.0, 0.58, 1.1, mat.foliageCypress],
    [-0.44, 1.57, 0.22, 1.1, 0.62, 1.1, mat.foliageOlive],
    [-0.44, 1.56, 0.48, 1.1, 0.60, 1.0, mat.foliageOlive],
    [0.44, 1.57, -0.44, 1.15, 0.62, 1.1, mat.foliageOlive],
    [0.44, 1.58, -0.06, 1.05, 0.58, 1.15, mat.foliageCypress],
    [0.44, 1.57, 0.34, 1.15, 0.64, 1.15, mat.foliageOlive],
    [-0.14, 1.56, -0.50, 1.1, 0.55, 0.9, mat.foliageOlive],
    [0.16, 1.56, 0.50, 1.1, 0.55, 0.9, mat.foliageOlive],
    // Subtle climbing vine sprays hugging the upper column shafts
    [-0.48, 1.18, -0.54, 0.72, 1.15, 0.72, mat.foliageOlive],
    [0.48, 1.18, 0.54, 0.72, 1.15, 0.72, mat.foliageOlive],
  ];
  for (const [vx, vy, vz, sx, sy, sz, vm] of vineClusters) {
    const tuft = new THREE.Mesh(vineTuftGeo, vm);
    tuft.position.set(vx, vy, vz);
    tuft.scale.set(sx, sy, sz);
    tuft.castShadow = true;
    tuft.receiveShadow = true;
    g.add(tuft);
  }
  // Delicate flowering blossoms tucked into the climbing vines
  g.add(box(0.11, 0.08, 0.11, mat.vinePurple, -0.45, 1.63, -0.34, false));
  g.add(box(0.10, 0.08, 0.10, mat.crimson, 0.45, 1.63, 0.24, false));
  g.add(box(0.10, 0.08, 0.10, mat.gold, -0.14, 1.61, -0.50, false));
  g.add(box(0.11, 0.08, 0.11, mat.vinePurple, 0.44, 1.63, -0.28, false));
  g.add(box(0.10, 0.08, 0.10, mat.crimson, -0.44, 1.62, 0.38, false));

  // Flanking marble garden benches facing the reflecting pool at the two ends
  for (const bx of [-1.42, 1.42]) {
    const bench = box(0.24, 0.20, 0.68, mat.marble, bx, 0.30, 0);
    g.add(bench);
    g.add(box(0.28, 0.05, 0.72, mat.travertine, bx, 0.41, 0, false));
  }

  // 4 trimmed corner parterre flowerbeds with blossoms & corner Tuscan cypresses
  for (const [hx, hz] of [
    [-1.74, -0.66],
    [1.74, -0.66],
    [-1.74, 0.66],
    [1.74, 0.66],
  ]) {
    g.add(box(0.84, 0.20, 0.56, mat.foliageOlive, hx, 0.27, hz));
    g.add(box(0.36, 0.11, 0.26, mat.foliageCypress, hx, 0.40, hz));
    g.add(box(0.15, 0.08, 0.15, mat.crimson, hx - 0.22 * Math.sign(hx), 0.40, hz - 0.12 * Math.sign(hz), false));
    g.add(box(0.14, 0.08, 0.14, mat.gold, hx + 0.18 * Math.sign(hx), 0.40, hz + 0.10 * Math.sign(hz), false));
    addCypress(g, mat, hx + 0.26 * Math.sign(hx), 0.18, hz + 0.14 * Math.sign(hz), 0.80);
  }

  // Ornamental terracotta urn planters marking the central north/south walkway entries
  addPottedPlanter(g, mat, -0.46, 0.19, -0.94, 0.72);
  addPottedPlanter(g, mat, 0.46, 0.19, -0.94, 0.72);
  addPottedPlanter(g, mat, -0.46, 0.19, 0.94, 0.72);
  addPottedPlanter(g, mat, 0.46, 0.19, 0.94, 0.72);

  return g;
}

/**
 * Proposed 3×3 Imperial Botanical Garden & Tholos Rotunda (Hortus Imperialis).
 * Footprint: 3×3 tiles (7.2 × 7.2 world units).
 * Pivot: bottom-center (0, 0, 0), flush on terrain y = 0.
 * Features an 8-column domed copper-patina marble tholos pavilion encircled by a
 * turquoise reflecting moat with 4 cardinal fountain jets, gilded hero statue,
 * formal parterre gardens, olive trees, tall cypress avenues, benches, and braziers.
 */
export function buildGarden3x3Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'garden_3x3';

  const span = S * 2.94; // 7.056

  // Monumental stepped marble perimeter podium & lush olive botanical lawn
  g.add(box(span, 0.15, span, mat.marble, 0, 0.075, 0, false));
  g.add(box(span - 0.30, 0.06, span - 0.30, mat.foliageOlive, 0, 0.17, 0, false));

  // Broad travertine/sand cardinal avenues & diagonal walkways
  g.add(box(0.84, 0.045, span - 0.26, mat.sandArena, 0, 0.215, 0, false));
  g.add(box(span - 0.26, 0.045, 0.84, mat.sandArena, 0, 0.215, 0, false));
  for (const diagRot of [Math.PI / 4, -Math.PI / 4]) {
    const diagPath = box(0.46, 0.04, span * 1.12, mat.sandArena, 0, 0.212, 0, false);
    diagPath.rotation.y = diagRot;
    g.add(diagPath);
  }

  // Wide octagonal/circular central travertine plaza court
  g.add(cyl(2.08, 2.18, 0.08, 16, mat.travertine, 0, 0.22, 0, false));

  // Grand circular reflecting moat surrounding the central Tholos pavilion
  g.add(cyl(1.66, 1.74, 0.26, 20, mat.marble, 0, 0.37, 0));
  g.add(cyl(1.48, 1.48, 0.08, 20, mat.waterPool, 0, 0.50, 0, false));
  // Four short marble footbridges crossing the reflecting moat along the cardinal avenues
  for (const [bx, bz, w, d] of [
    [0, -1.32, 0.62, 0.66],
    [0, 1.32, 0.62, 0.66],
    [-1.32, 0, 0.66, 0.62],
    [1.32, 0, 0.66, 0.62],
  ] as [number, number, number, number][]) {
    g.add(box(w, 0.10, d, mat.marble, bx, 0.52, bz));
  }

  // Central raised stepped marble island supporting the 8-column Roman Tholos Rotunda
  g.add(cyl(1.02, 1.08, 0.34, 16, mat.travertine, 0, 0.44, 0));
  g.add(cyl(0.94, 0.98, 0.10, 16, mat.marble, 0, 0.65, 0));

  // 8 Corinthian marble columns arranged in a classical circle
  const tholosCols: [number, number][] = [];
  const colR = 0.80;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    tholosCols.push([Math.cos(a) * colR, Math.sin(a) * colR]);
  }
  addColumns(g, tholosCols, 1.42, 0.068, 0.70, mat.marble, mat.gold);

  // Circular classical entablature ring, gilded frieze & copper-patina ribbed cupola dome
  g.add(cyl(0.96, 0.94, 0.16, 20, mat.marble, 0, 2.20, 0));
  g.add(cyl(1.01, 0.99, 0.07, 20, mat.gold, 0, 2.31, 0));
  addRibbedDome(g, mat, 0.88, 0, 2.35, 0, mat.copperPatina, mat.gold);

  // Gilded Roman hero statue centered heroically beneath the open Tholos rotunda
  addRomanStatue(g, mat, 0, 0.70, 0, 0.80, mat.gold);

  // 4 animated fountain jets spouting into the reflecting moat at the diagonal axes
  for (const [jx, jz] of [
    [-1.18, -1.18],
    [1.18, -1.18],
    [-1.18, 1.18],
    [1.18, 1.18],
  ]) {
    g.add(cyl(0.11, 0.14, 0.18, 8, mat.marble, jx, 0.56, jz));
    g.add(cyl(0.06, 0.08, 0.10, 8, mat.gold, jx, 0.68, jz));
    const jet = cyl(0.055, 0.13, 0.42, 8, mat.waterPool, jx, 0.92, jz, false);
    jet.name = 'waterJet';
    g.add(jet);
  }

  // 4 Monumental Botanical Parterre Quadrants (hedges, colorful flowerbeds, olive trees & outer cypress groves)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const qx = sx * 2.12;
      const qz = sz * 2.12;
      // Stepped formal Roman boxwood parterre borders framing each quadrant
      g.add(box(1.94, 0.22, 1.94, mat.foliageOlive, qx, 0.30, qz));
      g.add(box(1.36, 0.12, 1.36, mat.travertine, qx, 0.36, qz, false));
      g.add(box(1.16, 0.14, 1.16, mat.foliageCypress, qx, 0.42, qz));
      // Vibrant floral blossom clusters (crimson roses, golden marigolds, royal lavender)
      g.add(box(0.32, 0.11, 0.32, mat.crimson, qx - sx * 0.42, 0.48, qz + sz * 0.34, false));
      g.add(box(0.30, 0.11, 0.30, mat.gold, qx + sx * 0.36, 0.48, qz - sz * 0.42, false));
      g.add(box(0.28, 0.11, 0.28, mat.vinePurple, qx - sx * 0.36, 0.48, qz - sz * 0.36, false));
      // Sculpted Mediterranean leafy olive tree anchoring the quadrant center
      addLeafyTree(g, mat, qx, 0.42, qz, 0.86, mat.foliageOlive);
      // Corner tall Tuscan cypress sentinel & outer flank cypresses
      addCypress(g, mat, sx * 3.12, 0.19, sz * 3.12, 1.18);
      addCypress(g, mat, sx * 3.14, 0.19, sz * 1.18, 0.92);
      addCypress(g, mat, sx * 1.18, 0.19, sz * 3.14, 0.92);
    }
  }

  // Carved marble exedra benches & flanking bronze braziers / potted urns at the 4 cardinal avenues
  for (const [bx, bz, rot] of [
    [0, -2.42, 0],
    [0, 2.42, 0],
    [-2.42, 0, Math.PI / 2],
    [2.42, 0, Math.PI / 2],
  ]) {
    const bench = box(0.92, 0.22, 0.28, mat.marble, bx, 0.33, bz);
    bench.rotation.y = rot;
    g.add(bench);
    const seatLip = box(0.98, 0.05, 0.32, mat.travertine, bx, 0.45, bz, false);
    seatLip.rotation.y = rot;
    g.add(seatLip);
  }

  // 4 cardinal entrance stone piers with glowing bronze braziers + potted laurel urns
  for (const [ex, ez] of [
    [-0.64, -3.28],
    [0.64, -3.28],
    [-0.64, 3.28],
    [0.64, 3.28],
    [-3.28, -0.64],
    [-3.28, 0.64],
    [3.28, -0.64],
    [3.28, 0.64],
  ]) {
    g.add(box(0.32, 0.38, 0.32, mat.marble, ex, 0.34, ez));
    if (Math.abs(ex) > 3.0) {
      addPottedPlanter(g, mat, ex, 0.53, ez, 0.72);
    } else {
      addBrazier(g, mat, ex, 0.53, ez, 0.52);
    }
  }

  return g;
}

/**
 * Proposed 2×2 Double-Width Low Timber Bridge (Pons Sublicius Magnus).
 * Footprint: 2×2 tiles (4.8 × 4.8 world units). Default axis: roadway runs N–S along Z.
 * Exact roadway top Y = LOW_BRIDGE_DECK_Y (0.505). Exact longitudinal length = 2*S (4.80).
 * Designed to replace two side-by-side low timber bridges with a unified double-lane military timber span.
 */
export function buildLowBridge2x2Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'low_bridge_2x2';

  const L = S * 2; // 4.80 exact span for flush end-to-end tiling

  // 4 heavy timber pier bents along Z × 4 oak pilings across X anchored into riverbed with stone collars
  // Top of pilings terminates cleanly at y = 0.27 strictly underneath the cross-cap beams (never poking through planks!)
  const bentZs = [-2.04, -0.68, 0.68, 2.04];
  const pileXs = [-1.92, -0.68, 0.68, 1.92];
  for (const pz of bentZs) {
    for (const px of pileXs) {
      g.add(cyl(0.11, 0.135, 1.02, 8, mat.timberDark, px, -0.24, pz));
      g.add(cyl(0.17, 0.20, 0.20, 8, mat.stoneDark, px, -0.24, pz));
    }
    // Transverse heavy timber pier cap beam spanning the full double width
    g.add(box(4.24, 0.14, 0.22, mat.timberDark, 0, 0.34, pz));
    // Diagonal timber sway X-braces between inner pilings
    for (const dir of [-1, 1]) {
      const sway = box(1.28, 0.07, 0.08, mat.timber, 0, 0.02, pz);
      sway.rotation.z = dir * 0.40;
      g.add(sway);
    }
  }

  // Longitudinal diagonal knee-braces supporting the central spans
  for (const px of [-1.92, 0, 1.92]) {
    for (const pz of [-1.36, 0, 1.36]) {
      for (const dir of [-1, 1]) {
        const brace = box(0.08, 0.08, 0.56, mat.timberDark, px, 0.17, pz + dir * 0.34);
        brace.rotation.x = dir * 0.52;
        g.add(brace);
      }
    }
  }

  // 5 continuous heavy longitudinal oak stringer beams (strictly within span L)
  for (const px of [-1.84, -0.92, 0, 0.92, 1.84]) {
    g.add(box(0.13, 0.14, L, mat.timberDark, px, 0.35, 0));
  }

  // Unified double-width cedar planked roadway deck (top strictly at 0.46 + 0.045 = 0.505 = LOW_BRIDGE_DECK_Y)
  const plankCount = 18;
  const plankStep = L / plankCount;
  const plankDepth = plankStep - 0.022;
  for (let i = 0; i < plankCount; i++) {
    const pz = -L / 2 + plankStep * (i + 0.5);
    g.add(box(3.92, 0.09, plankDepth, i % 2 === 0 ? mat.timberPlank : mat.timber, 0, LOW_BRIDGE_DECK_Y - 0.045, pz));
  }

  // Subtle recessed dark-oak center divider strip & outer wheel-guard curbs (non-blocking visual lane guide)
  g.add(box(0.14, 0.025, L, mat.timberDark, 0, LOW_BRIDGE_DECK_Y + 0.0125, 0, false));
  for (const px of [-2.02, 2.02]) {
    // Wheel-guard curb
    g.add(box(0.14, 0.11, L, mat.timber, px * 0.94, LOW_BRIDGE_DECK_Y + 0.055, 0));
    // Double horizontal mortised side railings
    g.add(box(0.11, 0.09, L, mat.timberDark, px, LOW_BRIDGE_DECK_Y + 0.42, 0));
    g.add(box(0.08, 0.07, L, mat.timber, px, LOW_BRIDGE_DECK_Y + 0.21, 0));
    // Vertical stout mortised posts along the full 2-tile span
    for (const pz of [-2.12, -1.41, -0.71, 0, 0.71, 1.41, 2.12]) {
      const isCenter = pz === 0;
      const postH = isCenter ? 0.76 : 0.52;
      g.add(box(0.13, postH, 0.13, mat.timberDark, px, LOW_BRIDGE_DECK_Y + postH * 0.5 - 0.02, pz));
      g.add(box(0.17, 0.05, 0.17, mat.timberPlank, px, LOW_BRIDGE_DECK_Y + postH, pz));
    }
    // Mid-span twin wrought-iron torch standards & crimson military pennants
    g.add(cyl(0.032, 0.038, 0.54, 6, mat.ironMetal, px, LOW_BRIDGE_DECK_Y + 1.04, 0));
    g.add(cone(0.07, 0.16, 6, mat.fireGlow, px, LOW_BRIDGE_DECK_Y + 1.36, 0, false));
    addBanner(g, mat, px * 1.05, LOW_BRIDGE_DECK_Y + 0.44, -1.41, 1.05, mat.crimson, px < 0 ? Math.PI / 2 : -Math.PI / 2);
    addBanner(g, mat, px * 1.05, LOW_BRIDGE_DECK_Y + 0.44, 1.41, 1.05, mat.crimson, px < 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  return g;
}

/**
 * Proposed 2×2 Double-Width High Stone Ship Bridge (Pons Lapideus Maximus).
 * Footprint: 2×2 tiles (4.8 × 4.8 world units). Default axis: roadway runs N–S along Z.
 * Exact roadway top Y = STONE_BRIDGE_DECK_Y (1.03). Exact longitudinal length = 2*S (4.80).
 * Features a sweeping grand vaulted Roman arch with ship clearance, twin cobblestone carriageways
 * flanking an inlaid travertine imperial spine, triangular stone cutwaters, marble balustrades,
 * and mid-span belvedere statue + brazier piers inspired by Rome's Pons Aelius.
 */
export function buildStoneBridge2x2Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridge_2x2';

  const L = S * 2; // 4.80 exact span

  // Structural travertine vault slab (0.81..0.95)
  g.add(box(4.44, 0.14, L, mat.travertine, 0, 0.88, 0));
  // Twin unified basalt carriageways (x = ±1.00, w = 1.66) + flush inlaid travertine spine (x = 0, w = 0.34)
  // Top strictly at 0.95 + 0.08 = 1.03 = STONE_BRIDGE_DECK_Y (zero coplanar overlap!)
  g.add(box(1.66, 0.08, L, mat.roadStone, -1.00, STONE_BRIDGE_DECK_Y - 0.04, 0, false));
  g.add(box(1.66, 0.08, L, mat.roadStone, 1.00, STONE_BRIDGE_DECK_Y - 0.04, 0, false));
  g.add(box(0.34, 0.08, L, mat.travertine, 0, STONE_BRIDGE_DECK_Y - 0.04, 0, false));

  // Sweeping monumental Roman stone vaulted arches spanning the full 2-tile channel (ample ship headroom!)
  g.add(romanArchWall(L, 1.04, 0.34, 3.36, 0.84, mat.travertine, -1.94, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.34, 3.36, 0.84, mat.travertine, 1.94, -0.18, 0, Math.PI / 2));
  // Central structural under-vault rib arch supporting the wide double carriageway
  g.add(romanArchWall(L, 1.04, 0.36, 3.36, 0.84, mat.travertine, 0, -0.18, 0, Math.PI / 2));

  // Carved projecting marble arch crown keystones & spandrel cornice bands on both outer flanks
  for (const sx of [-1, 1]) {
    g.add(box(0.14, 0.30, 0.28, mat.marble, sx * 2.14, 0.74, 0));
    g.add(box(0.12, 0.08, L, mat.marble, sx * 2.18, 0.96, 0));
  }

  // Heavy dressed travertine abutment piers & triangular upstream/downstream stone cutwaters
  for (const pz of [-2.06, 2.06]) {
    g.add(box(4.46, 0.44, 0.66, mat.stoneDark, 0, -0.06, pz));
    g.add(box(4.32, 0.72, 0.60, mat.travertine, 0, 0.46, pz));
    for (const sx of [-1, 1]) {
      const cut = cyl(0.28, 0.36, 0.92, 3, mat.travertine, sx * 2.28, 0.22, pz);
      cut.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cut);
      const cutCap = cone(0.30, 0.22, 3, mat.marble, sx * 2.28, 0.78, pz);
      cutCap.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cutCap);
    }
  }

  // Raised marble pedestrian sidewalks & sculpted marble balustrade parapets along outer edges (x = ±2.04)
  for (const sx of [-1, 1]) {
    const px = sx * 2.04;
    // Curb plinth & continuous molded handrail
    g.add(box(0.36, 0.16, L, mat.marble, px, STONE_BRIDGE_DECK_Y + 0.02, 0));
    g.add(box(0.28, 0.11, L, mat.marble, px + sx * 0.04, STONE_BRIDGE_DECK_Y + 0.44, 0));
    // Turned travertine balusters
    for (let bz = -2.04; bz <= 2.04; bz += 0.34) {
      if (Math.abs(bz) < 0.32 || Math.abs(Math.abs(bz) - 2.06) < 0.24) continue;
      g.add(cyl(0.056, 0.068, 0.30, 8, mat.travertine, px + sx * 0.04, STONE_BRIDGE_DECK_Y + 0.24, bz));
    }
    // Corner marble bollard pedestals with bronze braziers
    for (const pz of [-2.06, 2.06]) {
      g.add(box(0.38, 0.62, 0.40, mat.marble, px + sx * 0.02, STONE_BRIDGE_DECK_Y + 0.25, pz));
      addBrazier(g, mat, px + sx * 0.02, STONE_BRIDGE_DECK_Y + 0.56, pz, 0.55);
    }
    // Mid-span Pons Aelius Belvedere Plinth with Classical Bronze Roman Statue facing across the bridge!
    g.add(box(0.46, 0.68, 0.56, mat.marble, px + sx * 0.05, STONE_BRIDGE_DECK_Y + 0.28, 0));
    addRomanStatue(
      g,
      mat,
      px + sx * 0.05,
      STONE_BRIDGE_DECK_Y + 0.62,
      0,
      0.56,
      mat.bronze,
      sx < 0 ? Math.PI / 2 : -Math.PI / 2,
    );
  }

  return g;
}

/**
 * Proposed 2×2 Double-Width Covered Imperial Viaduct Bridge (Pons Tectus Imperialis).
 * Footprint: 2×2 tiles (4.8 × 4.8 world units). Default axis: roadway runs N–S along Z.
 * Exact roadway top Y = COVERED_BRIDGE_DECK_Y (1.06). Exact longitudinal length = 2*S (4.80).
 * Sculpted as a two-tier Roman Basilica Viaduct: sweeping ship-clearance vaults, open marble
 * balustrades, 4-bay arched Corinthian loggia, sloped terracotta side-aisle eaves, raised
 * windowed clerestory gallery, steep cross-gabled nave roof, and colonnaded copper-patina cupola.
 */
export function buildCoveredBridge2x2Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'covered_bridge_2x2';

  const L = S * 2; // 4.80 exact span

  // Structural inlaid marble promenade deck (0.81..1.03)
  g.add(box(4.56, 0.22, L, mat.marble, 0, 0.92, 0));
  // Twin basalt carriageway strips (x = ±0.98, w = 1.48) flanking a central inlaid travertine runner (top strictly 1.06 = COVERED_BRIDGE_DECK_Y)
  g.add(box(1.48, 0.03, L, mat.roadStone, -0.98, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));
  g.add(box(1.48, 0.03, L, mat.roadStone, 0.98, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));
  g.add(box(0.42, 0.03, L, mat.travertine, 0, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));

  // Sweeping high vaulted travertine arches with full ship clearance underneath
  g.add(romanArchWall(L, 1.04, 0.36, 3.36, 0.84, mat.travertine, -2.02, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.36, 3.36, 0.84, mat.travertine, 2.02, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.36, 3.36, 0.84, mat.travertine, 0, -0.18, 0, Math.PI / 2));

  // Carved arch crown keystones & gilded fascia drip molding
  for (const sx of [-1, 1]) {
    g.add(box(0.14, 0.30, 0.30, mat.marble, sx * 2.24, 0.74, 0));
    g.add(box(0.10, 0.07, L, mat.gold, sx * 2.26, 0.99, 0));
  }

  // Heavy abutment piers & triangular river cutwaters at ends
  for (const pz of [-2.06, 2.06]) {
    g.add(box(4.56, 0.46, 0.66, mat.stoneDark, 0, -0.06, pz));
    g.add(box(4.44, 0.72, 0.60, mat.travertine, 0, 0.46, pz));
    for (const sx of [-1, 1]) {
      const cut = cyl(0.28, 0.36, 0.92, 3, mat.travertine, sx * 2.34, 0.22, pz);
      cut.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cut);
      const cutCap = cone(0.30, 0.22, 3, mat.marble, sx * 2.34, 0.78, pz);
      cutCap.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cutCap);
    }
  }

  // Tier 1: Sculpted open marble balustrades + 10 Corinthian columns + 4-bay Roman arched loggia arcade
  const colZs = [-2.02, -1.01, 0, 1.01, 2.02];
  const bayZs = [-1.515, -0.505, 0.505, 1.515];
  const colPositions: [number, number][] = [];

  for (const sx of [-1, 1]) {
    const px = sx * 2.08;
    // Lower balustrade plinth & molded rail
    g.add(box(0.28, 0.14, L, mat.marble, px, 1.10, 0));
    g.add(box(0.28, 0.08, L, mat.marble, px, 1.44, 0));
    // Turned travertine balusters inside each open bay
    for (const bz of bayZs) {
      for (const dbz of [-0.26, 0, 0.26]) {
        g.add(cyl(0.05, 0.06, 0.25, 8, mat.travertine, px, 1.28, bz + dbz));
      }
      // Sculpted Roman stone loggia arch spanning between columns + gilded crown keystone
      g.add(romanArchWall(1.01, 0.58, 0.22, 0.72, 0.40, mat.marble, px, 2.24, bz, Math.PI / 2));
      g.add(box(0.26, 0.14, 0.13, mat.gold, px + sx * 0.02, 2.66, bz));
    }
    // Stepped column pedestals at each pier
    for (const cz of colZs) {
      g.add(box(0.34, 0.44, 0.34, mat.marble, px, 1.25, cz));
      colPositions.push([px, cz]);
    }
    // Lower loggia entablature & gilded cornice band along each flank
    g.add(box(0.36, 0.14, L, mat.marble, px, 2.86, 0));
    g.add(box(0.44, 0.065, L, mat.gold, px + sx * 0.02, 2.95, 0));
  }
  addColumns(g, colPositions, 1.22, 0.082, 1.47, mat.marble, mat.gold);

  // Exposed interior dark-timber ceiling tie-beams spanning across the open double carriageway
  for (const tz of colZs) {
    g.add(box(4.12, 0.10, 0.12, mat.timberDark, 0, 2.74, tz));
  }

  // Tier 2: Sloped terracotta side-aisle lean-to eaves stepping inward from outer loggia to raised clerestory
  for (const sx of [-1, 1]) {
    const aisleRoof = box(1.18, 0.09, L - 0.02, mat.terracotta, sx * 1.80, 3.10, 0);
    aisleRoof.rotation.z = -sx * 0.34;
    g.add(aisleRoof);
    // Warm marble fascia trim along outer eave lip
    g.add(box(0.10, 0.09, L - 0.02, mat.travertine, sx * 2.34, 2.91, 0));
  }

  // Tier 3: Raised Central Basilica Clerestory Gallery with recessed arched Roman windows
  for (const sx of [-1, 1]) {
    g.add(box(0.20, 0.72, L - 0.04, mat.travertine, sx * 1.28, 3.30, 0));
    addWindowRow(g, mat, 4, 3.24, 3.34, sx * 1.38, sx > 0 ? 'x+' : 'x-', 0.44, 0.34);
  }
  // Upper clerestory architrave beams across front/back ends (open underneath for seamless passage!)
  for (const ez of [-2.26, 2.26]) {
    g.add(box(2.78, 0.22, 0.20, mat.marble, 0, 3.55, ez));
    g.add(box(2.86, 0.08, 0.24, mat.gold, 0, 3.68, ez));
    // Sculpted gilded laurel relief medallion crowning each portal mouth
    const med = cyl(0.18, 0.18, 0.08, 12, mat.gold, 0, 3.55, ez + Math.sign(ez) * 0.11);
    med.rotation.x = Math.PI / 2;
    g.add(med);
  }
  // Upper clerestory marble & gold perimeter cornice
  g.add(box(2.88, 0.10, L - 0.02, mat.marble, 0, 3.69, 0));
  g.add(box(2.98, 0.06, L - 0.02, mat.gold, 0, 3.76, 0));

  // Tier 4: Steep Classical Central Nave Terracotta Gable Roof + Intersecting Cross-Gable Transept Dormer!
  g.add(pitchedRoof(3.08, 0.88, L - 0.16, mat.terracotta, 3.79, 0, 0, 0, mat.gold));
  // Central perpendicular cross-gable transept projecting gracefully left/right over the mid-span bay
  g.add(pitchedRoof(1.76, 0.76, 3.44, mat.terracotta, 3.64, 0, 0, Math.PI / 2, mat.gold));
  // Molded marble transept pediment trims & gilded emblems on left/right cross-gables
  for (const sx of [-1, 1]) {
    g.add(box(0.14, 0.12, 1.84, mat.marble, sx * 1.72, 3.62, 0));
    g.add(box(0.16, 0.06, 1.90, mat.gold, sx * 1.74, 3.70, 0));
    const emblem = cyl(0.16, 0.16, 0.07, 10, mat.gold, sx * 1.78, 3.96, 0);
    emblem.rotation.z = Math.PI / 2;
    g.add(emblem);
  }

  // Tier 5: Open Colonnaded Imperial Belvedere Cupola Lantern crowning the transept crossing
  g.add(cyl(0.68, 0.74, 0.22, 8, mat.marble, 0, 4.54, 0));
  g.add(cyl(0.38, 0.38, 0.46, 8, mat.windowDark, 0, 4.86, 0, false));
  const lanternCols: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    lanternCols.push([Math.cos(a) * 0.56, Math.sin(a) * 0.56]);
  }
  addColumns(g, lanternCols, 0.48, 0.044, 4.64, mat.marble, mat.gold);
  g.add(cyl(0.66, 0.64, 0.10, 8, mat.marble, 0, 5.16, 0));
  g.add(cyl(0.70, 0.68, 0.05, 8, mat.gold, 0, 5.23, 0));
  addRibbedDome(g, mat, 0.60, 0, 5.26, 0, mat.copperPatina, mat.gold);

  // Draped crimson imperial banners with gold trim along outer loggia + mid-span marble corbel braziers
  for (const sx of [-1, 1]) {
    for (const bz of [-1.01, 1.01]) {
      g.add(box(0.06, 0.68, 0.40, mat.crimson, sx * 2.30, 2.48, bz));
      g.add(box(0.07, 0.06, 0.42, mat.gold, sx * 2.30, 2.12, bz));
    }
    // Mid-span exterior marble brazier corbel brackets mounted cleanly outside the middle pier
    g.add(box(0.30, 0.32, 0.38, mat.marble, sx * 2.30, 1.24, 0));
    addBrazier(g, mat, sx * 2.30, 1.40, 0, 0.52);
    // Corner gilded roof-eave acroteria finials
    for (const cz of [-2.22, 2.22]) {
      g.add(cone(0.085, 0.24, 6, mat.gold, sx * 2.28, 3.08, cz));
    }
  }

  return g;
}

/**
 * 2×1 Half-Length Double-Width Low Timber Bridge.
 * Footprint: 2 tiles wide across X (4.80) × 1 tile long along span Z (2.40).
 * Matches buildLowBridge2x2Mesh cross-section and LOW_BRIDGE_DECK_Y (0.505) millimeter-for-millimeter
 * so 2×2 + 2×1 bridges tile seamlessly across odd river widths.
 */
export function buildLowBridge2x1Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'low_bridge_2x1';

  const L = S; // 2.40 exact 1-tile longitudinal span

  // 2 heavy timber pier bents along Z × 4 oak pilings across X (strictly beneath cross-caps, top y = 0.27)
  const bentZs = [-0.68, 0.68];
  const pileXs = [-1.92, -0.68, 0.68, 1.92];
  for (const pz of bentZs) {
    for (const px of pileXs) {
      g.add(cyl(0.11, 0.135, 1.02, 8, mat.timberDark, px, -0.24, pz));
      g.add(cyl(0.17, 0.20, 0.20, 8, mat.stoneDark, px, -0.24, pz));
    }
    g.add(box(4.24, 0.14, 0.22, mat.timberDark, 0, 0.34, pz));
    for (const dir of [-1, 1]) {
      const sway = box(1.28, 0.07, 0.08, mat.timber, 0, 0.02, pz);
      sway.rotation.z = dir * 0.40;
      g.add(sway);
    }
  }

  // Longitudinal diagonal knee-braces supporting the central bay
  for (const px of [-1.92, 0, 1.92]) {
    for (const dir of [-1, 1]) {
      const brace = box(0.08, 0.08, 0.56, mat.timberDark, px, 0.17, dir * 0.34);
      brace.rotation.x = dir * 0.52;
      g.add(brace);
    }
  }

  // 5 continuous longitudinal oak stringers
  for (const px of [-1.84, -0.92, 0, 0.92, 1.84]) {
    g.add(box(0.13, 0.14, L, mat.timberDark, px, 0.35, 0));
  }

  // 9 cedar planks matching exact 2×2 plank pitch & LOW_BRIDGE_DECK_Y (0.505)
  const plankCount = 9;
  const plankStep = L / plankCount;
  const plankDepth = plankStep - 0.022;
  for (let i = 0; i < plankCount; i++) {
    const pz = -L / 2 + plankStep * (i + 0.5);
    g.add(box(3.92, 0.09, plankDepth, i % 2 === 0 ? mat.timberPlank : mat.timber, 0, LOW_BRIDGE_DECK_Y - 0.045, pz));
  }

  // Center dark-oak lane divider & outer wheel-guard curbs + double railings
  g.add(box(0.14, 0.025, L, mat.timberDark, 0, LOW_BRIDGE_DECK_Y + 0.0125, 0, false));
  for (const px of [-2.02, 2.02]) {
    g.add(box(0.14, 0.11, L, mat.timber, px * 0.94, LOW_BRIDGE_DECK_Y + 0.055, 0));
    g.add(box(0.11, 0.09, L, mat.timberDark, px, LOW_BRIDGE_DECK_Y + 0.42, 0));
    g.add(box(0.08, 0.07, L, mat.timber, px, LOW_BRIDGE_DECK_Y + 0.21, 0));
    for (const pz of [-0.90, 0, 0.90]) {
      const isCenter = pz === 0;
      const postH = isCenter ? 0.76 : 0.52;
      g.add(box(0.13, postH, 0.13, mat.timberDark, px, LOW_BRIDGE_DECK_Y + postH * 0.5 - 0.02, pz));
      g.add(box(0.17, 0.05, 0.17, mat.timberPlank, px, LOW_BRIDGE_DECK_Y + postH, pz));
    }
    g.add(cyl(0.032, 0.038, 0.54, 6, mat.ironMetal, px, LOW_BRIDGE_DECK_Y + 1.04, 0));
    g.add(cone(0.07, 0.16, 6, mat.fireGlow, px, LOW_BRIDGE_DECK_Y + 1.36, 0, false));
  }

  return g;
}

/**
 * 2×1 Half-Length Double-Width High Stone Ship Bridge.
 * Footprint: 2 tiles wide across X (4.80) × 1 tile long along span Z (2.40).
 * Matches buildStoneBridge2x2Mesh cross-section and STONE_BRIDGE_DECK_Y (1.03) flush end-to-end.
 */
export function buildStoneBridge2x1Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridge_2x1';

  const L = S; // 2.40 exact 1-tile longitudinal span

  // Structural travertine slab + twin basalt carriageways + central travertine spine (top = 1.03)
  g.add(box(4.44, 0.14, L, mat.travertine, 0, 0.88, 0));
  g.add(box(1.66, 0.08, L, mat.roadStone, -1.00, STONE_BRIDGE_DECK_Y - 0.04, 0, false));
  g.add(box(1.66, 0.08, L, mat.roadStone, 1.00, STONE_BRIDGE_DECK_Y - 0.04, 0, false));
  g.add(box(0.34, 0.08, L, mat.travertine, 0, STONE_BRIDGE_DECK_Y - 0.04, 0, false));

  // 3 vaulted Roman stone arches supporting the double-width carriageway
  g.add(romanArchWall(L, 1.04, 0.34, 1.62, 0.84, mat.travertine, -1.94, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.34, 1.62, 0.84, mat.travertine, 1.94, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.36, 1.62, 0.84, mat.travertine, 0, -0.18, 0, Math.PI / 2));

  // Arch crown keystones & spandrel cornice bands
  for (const sx of [-1, 1]) {
    g.add(box(0.14, 0.30, 0.24, mat.marble, sx * 2.14, 0.74, 0));
    g.add(box(0.12, 0.08, L, mat.marble, sx * 2.18, 0.96, 0));
  }

  // Dressed travertine abutment piers & triangular cutwaters (strictly within ±1.18)
  for (const pz of [-0.96, 0.96]) {
    g.add(box(4.46, 0.44, 0.44, mat.stoneDark, 0, -0.06, pz));
    g.add(box(4.32, 0.72, 0.40, mat.travertine, 0, 0.46, pz));
    for (const sx of [-1, 1]) {
      const cut = cyl(0.24, 0.32, 0.92, 3, mat.travertine, sx * 2.28, 0.22, pz);
      cut.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cut);
      const cutCap = cone(0.26, 0.20, 3, mat.marble, sx * 2.28, 0.78, pz);
      cutCap.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cutCap);
    }
  }

  // Outer marble balustrades matching buildStoneBridge2x2Mesh cross-section
  for (const sx of [-1, 1]) {
    const px = sx * 2.04;
    g.add(box(0.36, 0.16, L, mat.marble, px, STONE_BRIDGE_DECK_Y + 0.02, 0));
    g.add(box(0.28, 0.11, L, mat.marble, px + sx * 0.04, STONE_BRIDGE_DECK_Y + 0.44, 0));
    for (const bz of [-0.88, -0.52, 0.52, 0.88]) {
      g.add(cyl(0.056, 0.068, 0.30, 8, mat.travertine, px + sx * 0.04, STONE_BRIDGE_DECK_Y + 0.24, bz));
    }
    g.add(box(0.38, 0.62, 0.40, mat.marble, px + sx * 0.02, STONE_BRIDGE_DECK_Y + 0.25, 0));
    addBrazier(g, mat, px + sx * 0.02, STONE_BRIDGE_DECK_Y + 0.56, 0, 0.55);
  }

  return g;
}

/**
 * 2×1 Half-Length Double-Width Covered Imperial Viaduct Bridge.
 * Footprint: 2 tiles wide across X (4.80) × 1 tile long along span Z (2.40).
 * Exact half-length basilica cross-section matching buildCoveredBridge2x2Mesh
 * (identical deck Y = 1.06, Corinthian loggia, side-aisle eaves, clerestory, and nave gable roof).
 */
export function buildCoveredBridge2x1Mesh(mat: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  g.name = 'covered_bridge_2x1';

  const L = S; // 2.40 exact 1-tile longitudinal span

  // Structural inlaid marble promenade deck + twin basalt carriageways + travertine runner (top = 1.06)
  g.add(box(4.56, 0.22, L, mat.marble, 0, 0.92, 0));
  g.add(box(1.48, 0.03, L, mat.roadStone, -0.98, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));
  g.add(box(1.48, 0.03, L, mat.roadStone, 0.98, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));
  g.add(box(0.42, 0.03, L, mat.travertine, 0, COVERED_BRIDGE_DECK_Y - 0.015, 0, false));

  // 3 vaulted travertine arches supporting the double-width promenade
  g.add(romanArchWall(L, 1.04, 0.36, 1.62, 0.84, mat.travertine, -2.02, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.36, 1.62, 0.84, mat.travertine, 2.02, -0.18, 0, Math.PI / 2));
  g.add(romanArchWall(L, 1.04, 0.36, 1.62, 0.84, mat.travertine, 0, -0.18, 0, Math.PI / 2));

  // Arch crown keystones & gilded fascia
  for (const sx of [-1, 1]) {
    g.add(box(0.14, 0.30, 0.26, mat.marble, sx * 2.24, 0.74, 0));
    g.add(box(0.10, 0.07, L, mat.gold, sx * 2.26, 0.99, 0));
  }

  // Abutment piers & triangular cutwaters (strictly within ±1.18)
  for (const pz of [-0.96, 0.96]) {
    g.add(box(4.56, 0.46, 0.44, mat.stoneDark, 0, -0.06, pz));
    g.add(box(4.44, 0.72, 0.40, mat.travertine, 0, 0.46, pz));
    for (const sx of [-1, 1]) {
      const cut = cyl(0.24, 0.32, 0.92, 3, mat.travertine, sx * 2.34, 0.22, pz);
      cut.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cut);
      const cutCap = cone(0.26, 0.20, 3, mat.marble, sx * 2.34, 0.78, pz);
      cutCap.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(cutCap);
    }
  }

  // Tier 1: Open marble balustrades + 6 Corinthian columns + 2-bay arched Roman loggia arcade
  const colZs = [-0.96, 0, 0.96];
  const bayZs = [-0.48, 0.48];
  const colPositions: [number, number][] = [];
  for (const sx of [-1, 1]) {
    const px = sx * 2.08;
    g.add(box(0.28, 0.14, L, mat.marble, px, 1.10, 0));
    g.add(box(0.28, 0.08, L, mat.marble, px, 1.44, 0));
    for (const bz of bayZs) {
      for (const dbz of [-0.22, 0, 0.22]) {
        g.add(cyl(0.05, 0.06, 0.25, 8, mat.travertine, px, 1.28, bz + dbz));
      }
      g.add(romanArchWall(0.96, 0.58, 0.22, 0.68, 0.40, mat.marble, px, 2.24, bz, Math.PI / 2));
      g.add(box(0.26, 0.14, 0.13, mat.gold, px + sx * 0.02, 2.66, bz));
    }
    for (const cz of colZs) {
      g.add(box(0.34, 0.44, 0.34, mat.marble, px, 1.25, cz));
      colPositions.push([px, cz]);
    }
    g.add(box(0.36, 0.14, L, mat.marble, px, 2.86, 0));
    g.add(box(0.44, 0.065, L, mat.gold, px + sx * 0.02, 2.95, 0));
  }
  addColumns(g, colPositions, 1.22, 0.082, 1.47, mat.marble, mat.gold);

  // Interior timber cross-tie beams
  for (const tz of colZs) {
    g.add(box(4.12, 0.10, 0.12, mat.timberDark, 0, 2.74, tz));
  }

  // Tier 2: Sloped terracotta side-aisle lean-to eaves flush with 2×2
  for (const sx of [-1, 1]) {
    const aisleRoof = box(1.18, 0.09, L - 0.02, mat.terracotta, sx * 1.80, 3.10, 0);
    aisleRoof.rotation.z = -sx * 0.34;
    g.add(aisleRoof);
    g.add(box(0.10, 0.09, L - 0.02, mat.travertine, sx * 2.34, 2.91, 0));
  }

  // Tier 3: Raised Central Basilica Clerestory Gallery flush with 2×2
  for (const sx of [-1, 1]) {
    g.add(box(0.20, 0.72, L - 0.04, mat.travertine, sx * 1.28, 3.30, 0));
    addWindowRow(g, mat, 2, 1.32, 3.34, sx * 1.38, sx > 0 ? 'x+' : 'x-', 0.42, 0.34);
  }
  for (const ez of [-1.06, 1.06]) {
    g.add(box(2.78, 0.22, 0.20, mat.marble, 0, 3.55, ez));
    g.add(box(2.86, 0.08, 0.24, mat.gold, 0, 3.68, ez));
    const med = cyl(0.18, 0.18, 0.08, 12, mat.gold, 0, 3.55, ez + Math.sign(ez) * 0.11);
    med.rotation.x = Math.PI / 2;
    g.add(med);
  }
  g.add(box(2.88, 0.10, L - 0.02, mat.marble, 0, 3.69, 0));
  g.add(box(2.98, 0.06, L - 0.02, mat.gold, 0, 3.76, 0));

  // Tier 4: Classical Central Nave Terracotta Gable Roof flush with 2×2 (L - 0.16 + 0.16 overhang = L)
  g.add(pitchedRoof(3.08, 0.88, L - 0.16, mat.terracotta, 3.79, 0, 0, 0, mat.gold));

  // Mid-span crimson imperial banners & corner gilded eave finials
  for (const sx of [-1, 1]) {
    g.add(box(0.06, 0.68, 0.40, mat.crimson, sx * 2.30, 2.48, 0));
    g.add(box(0.07, 0.06, 0.42, mat.gold, sx * 2.30, 2.12, 0));
    for (const cz of [-1.04, 1.04]) {
      g.add(cone(0.085, 0.24, 6, mat.gold, sx * 2.28, 3.08, cz));
    }
  }

  return g;
}

