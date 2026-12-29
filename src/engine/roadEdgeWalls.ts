import * as THREE from 'three';
import type { BuildingEntity, BuildingType, GameState } from '../game/types';
import { inBounds, tileIndex } from '../game/worldGen';
import { box, cyl, S } from './archHelpers';
import type { MaterialPalette } from './materials';

export type EdgeWallKind = 'none' | 'retaining' | 'quay' | 'dropoff';

export interface EdgeWallSpec {
  kind: EdgeWallKind;
  /** Height above road ground Y (used for 'retaining', clamped to [0.76, 1.85]) */
  height?: number;
  /** Depth below road ground Y (used for 'quay' and 'dropoff', clamped to [0.78, 1.85]) */
  depth?: number;
}

export interface RoadEdgeWallsInfo {
  n: EdgeWallSpec;
  e: EdgeWallSpec;
  s: EdgeWallSpec;
  w: EdgeWallSpec;
  /** Optional per-sub-tile specs for 2×2 plazas: [sub0, sub1] (N/S: W→E, E/W: N→S) */
  nSub?: [EdgeWallSpec, EdgeWallSpec];
  eSub?: [EdgeWallSpec, EdgeWallSpec];
  sSub?: [EdgeWallSpec, EdgeWallSpec];
  wSub?: [EdgeWallSpec, EdgeWallSpec];
  /** True for 1×1 / 2×2 plazas (paved all the way to tile edge); false for narrower roads/roadblocks */
  isFullTile?: boolean;
  /** Footprint width in tiles (1 for roads/1×1 plazas, 2 for 2×2 Grand Plaza) */
  spanX?: number;
  /** Footprint depth in tiles (1 for roads/1×1 plazas, 2 for 2×2 Grand Plaza) */
  spanZ?: number;
  /** Optional diagonal cliff/water corner accents when neither adjacent cardinal edge is walled */
  diagNE?: EdgeWallKind;
  diagSE?: EdgeWallKind;
  diagSW?: EdgeWallKind;
  diagNW?: EdgeWallKind;
}

export const DEFAULT_RETAINING_HEIGHT = 1.24;
export const DEFAULT_QUAY_DEPTH = 0.86;
export const DEFAULT_DROPOFF_DEPTH = 1.18;

const NONE_EDGE: EdgeWallSpec = { kind: 'none' };

/** Building types on neighbor tiles that open cleanly onto a road/plaza (no wall across them) */
const EDGE_WALL_SKIP_NEIGHBORS = new Set<BuildingType>([
  'low_bridge',
  'bridge',
  'covered_bridge',
  'fishing_wharf',
  'harbor',
]);

/** True for paved street structures that cut back adjacent cliffs and generate retaining/quay walls */
export function isPavedEdgeWallHost(type: BuildingType): boolean {
  return type === 'road' || type === 'plaza' || type === 'roadblock';
}

export function clampRetainingHeight(raw?: number): number {
  const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_RETAINING_HEIGHT;
  return Math.max(0.76, Math.min(1.85, v));
}

export function clampEmbankmentDepth(raw: number | undefined, fallback: number): number {
  const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  return Math.max(0.78, Math.min(1.85, v));
}

function classifyNeighborEdge(
  state: GameState,
  selfId: string,
  roadElev: number,
  nx: number,
  nz: number,
  byId: Map<string, BuildingEntity>,
): EdgeWallSpec {
  if (!inBounds(nx, nz, state.gridSize)) return NONE_EDGE;
  const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
  if (!nt) return NONE_EDGE;

  if (nt.buildingId) {
    if (nt.buildingId === selfId) return NONE_EDGE;
    const nb = byId.get(nt.buildingId);
    if (nb && EDGE_WALL_SKIP_NEIGHBORS.has(nb.type)) return NONE_EDGE;
  }

  // Natural hillside stair ramps connect smoothly without blocking walls
  if (nt.terrain === 'ramp') return NONE_EDGE;

  // River / sea edge -> Roman waterfront stone quay descending below the waterline
  if (nt.terrain === 'water') {
    const depth = clampEmbankmentDepth(roadElev + 0.85, DEFAULT_QUAY_DEPTH);
    return { kind: 'quay', depth };
  }

  const nbElev = Math.max(0.02, nt.elevation);
  const rise = nbElev - roadElev;
  const drop = roadElev - nbElev;

  // Hilltop plateau rim overlooking lower ground or a lower cliff rim -> deep Roman stone drop-off substruction
  if (drop > 0.25 || (nt.terrain === 'cliff' && drop > 0.12)) {
    const dropDepth = nt.terrain === 'cliff' ? Math.max(drop + 0.45, roadElev + 0.35) : drop + 0.36;
    const depth = clampEmbankmentDepth(dropDepth, DEFAULT_DROPOFF_DEPTH);
    return { kind: 'dropoff', depth };
  }

  // Actual plateau cliff or steep escarpment higher than road -> Roman Opus Quadratum retaining wall
  // (Skip unelevated rock outcrops which sit on flat/low ground without a cliff bank)
  if ((nt.terrain === 'cliff' && drop <= 0.12) || (nt.terrain !== 'rock' && rise > 0.48)) {
    const height = clampRetainingHeight(Math.max(0.95, rise + 0.28));
    return { kind: 'retaining', height };
  }

  return NONE_EDGE;
}

function mergeTwoSubSpecs(a: EdgeWallSpec, b: EdgeWallSpec): EdgeWallSpec {
  if (a.kind === 'none' && b.kind === 'none') return NONE_EDGE;
  if (a.kind === b.kind) {
    if (a.kind === 'retaining') {
      return {
        kind: 'retaining',
        height: Math.max(a.height ?? DEFAULT_RETAINING_HEIGHT, b.height ?? DEFAULT_RETAINING_HEIGHT),
      };
    }
    const fallback = a.kind === 'quay' ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH;
    return {
      kind: a.kind,
      depth: Math.max(a.depth ?? fallback, b.depth ?? fallback),
    };
  }
  return a.kind !== 'none' ? a : b;
}

/**
 * Analyzes all perimeter and diagonal neighbors of a road, plaza (1×1 or 2×2), or roadblock
 * and returns the exact retaining walls, riverfront quays, and drop-off substructions to render,
 * or `null` if no edges require masonry support.
 */
export function computeRoadEdgeWalls(
  state: GameState,
  b: BuildingEntity,
  byId: Map<string, BuildingEntity>,
  hasBridgeRamp: boolean,
): RoadEdgeWallsInfo | null {
  if (!isPavedEdgeWallHost(b.type) || hasBridgeRamp) return null;
  if (!inBounds(b.x, b.z, state.gridSize)) return null;

  const baseTile = state.tiles[tileIndex(b.x, b.z, state.gridSize)];
  if (!baseTile || baseTile.terrain === 'ramp') return null;

  const spanX = b.type === 'plaza' ? Math.max(1, b.size ?? 1) : 1;
  const spanZ = b.type === 'plaza' ? Math.max(1, b.size ?? 1) : 1;
  const roadElev = Math.max(0.02, baseTile.elevation);
  const isFullTile = b.type === 'plaza' || (b.type === 'roadblock' && Boolean(b.onPlaza));

  let n: EdgeWallSpec;
  let e: EdgeWallSpec;
  let s: EdgeWallSpec;
  let w: EdgeWallSpec;
  let nSub: [EdgeWallSpec, EdgeWallSpec] | undefined;
  let eSub: [EdgeWallSpec, EdgeWallSpec] | undefined;
  let sSub: [EdgeWallSpec, EdgeWallSpec] | undefined;
  let wSub: [EdgeWallSpec, EdgeWallSpec] | undefined;

  if (spanX === 2 && spanZ === 2) {
    nSub = [
      classifyNeighborEdge(state, b.id, roadElev, b.x, b.z - 1, byId),
      classifyNeighborEdge(state, b.id, roadElev, b.x + 1, b.z - 1, byId),
    ];
    eSub = [
      classifyNeighborEdge(state, b.id, roadElev, b.x + 2, b.z, byId),
      classifyNeighborEdge(state, b.id, roadElev, b.x + 2, b.z + 1, byId),
    ];
    sSub = [
      classifyNeighborEdge(state, b.id, roadElev, b.x, b.z + 2, byId),
      classifyNeighborEdge(state, b.id, roadElev, b.x + 1, b.z + 2, byId),
    ];
    wSub = [
      classifyNeighborEdge(state, b.id, roadElev, b.x - 1, b.z, byId),
      classifyNeighborEdge(state, b.id, roadElev, b.x - 1, b.z + 1, byId),
    ];
    n = mergeTwoSubSpecs(nSub[0], nSub[1]);
    e = mergeTwoSubSpecs(eSub[0], eSub[1]);
    s = mergeTwoSubSpecs(sSub[0], sSub[1]);
    w = mergeTwoSubSpecs(wSub[0], wSub[1]);
  } else {
    n = classifyNeighborEdge(state, b.id, roadElev, b.x, b.z - 1, byId);
    e = classifyNeighborEdge(state, b.id, roadElev, b.x + 1, b.z, byId);
    s = classifyNeighborEdge(state, b.id, roadElev, b.x, b.z + 1, byId);
    w = classifyNeighborEdge(state, b.id, roadElev, b.x - 1, b.z, byId);
  }

  // Diagonal corner pilasters stitch outer L-bends cleanly around cliff corners & river bends
  const neEdgeN = nSub ? nSub[1] : n;
  const neEdgeE = eSub ? eSub[0] : e;
  const seEdgeS = sSub ? sSub[1] : s;
  const seEdgeE = eSub ? eSub[1] : e;
  const swEdgeS = sSub ? sSub[0] : s;
  const swEdgeW = wSub ? wSub[1] : w;
  const nwEdgeN = nSub ? nSub[0] : n;
  const nwEdgeW = wSub ? wSub[0] : w;

  const diagNE =
    neEdgeN.kind === 'none' && neEdgeE.kind === 'none'
      ? classifyNeighborEdge(state, b.id, roadElev, b.x + spanX, b.z - 1, byId).kind
      : 'none';
  const diagSE =
    seEdgeS.kind === 'none' && seEdgeE.kind === 'none'
      ? classifyNeighborEdge(state, b.id, roadElev, b.x + spanX, b.z + spanZ, byId).kind
      : 'none';
  const diagSW =
    swEdgeS.kind === 'none' && swEdgeW.kind === 'none'
      ? classifyNeighborEdge(state, b.id, roadElev, b.x - 1, b.z + spanZ, byId).kind
      : 'none';
  const diagNW =
    nwEdgeN.kind === 'none' && nwEdgeW.kind === 'none'
      ? classifyNeighborEdge(state, b.id, roadElev, b.x - 1, b.z - 1, byId).kind
      : 'none';

  const hasAny =
    n.kind !== 'none' ||
    e.kind !== 'none' ||
    s.kind !== 'none' ||
    w.kind !== 'none' ||
    diagNE !== 'none' ||
    diagSE !== 'none' ||
    diagSW !== 'none' ||
    diagNW !== 'none';

  if (!hasAny) return null;

  return {
    n,
    e,
    s,
    w,
    nSub,
    eSub,
    sSub,
    wSub,
    isFullTile,
    spanX,
    spanZ,
    diagNE: diagNE !== 'none' ? diagNE : undefined,
    diagSE: diagSE !== 'none' ? diagSE : undefined,
    diagSW: diagSW !== 'none' ? diagSW : undefined,
    diagNW: diagNW !== 'none' ? diagNW : undefined,
  };
}

function formatEdgeSig(spec: EdgeWallSpec): string {
  if (spec.kind === 'none') return '0';
  if (spec.kind === 'retaining') return `r${Math.round((spec.height ?? DEFAULT_RETAINING_HEIGHT) * 20)}`;
  if (spec.kind === 'quay') return `q${Math.round((spec.depth ?? DEFAULT_QUAY_DEPTH) * 20)}`;
  return `d${Math.round((spec.depth ?? DEFAULT_DROPOFF_DEPTH) * 20)}`;
}

/** Compact deterministic dirty-check key for RomanScene building mesh caching */
export function getRoadEdgeWallsSignature(info: RoadEdgeWallsInfo | null): string {
  if (!info) return '';
  const sides = info.nSub
    ? `${formatEdgeSig(info.nSub[0])},${formatEdgeSig(info.nSub[1])}|${formatEdgeSig(info.eSub![0])},${formatEdgeSig(info.eSub![1])}|${formatEdgeSig(info.sSub![0])},${formatEdgeSig(info.sSub![1])}|${formatEdgeSig(info.wSub![0])},${formatEdgeSig(info.wSub![1])}`
    : `${formatEdgeSig(info.n)}|${formatEdgeSig(info.e)}|${formatEdgeSig(info.s)}|${formatEdgeSig(info.w)}`;
  const diags = `${info.diagNE?.[0] ?? '0'}${info.diagSE?.[0] ?? '0'}${info.diagSW?.[0] ?? '0'}${info.diagNW?.[0] ?? '0'}`;
  return `${info.isFullTile ? 'F' : 'R'}:${info.spanX ?? 1}x${info.spanZ ?? 1}:${sides}:${diags}`;
}

/**
 * Builds one canonical Roman Opus Quadratum retaining wall along the North (-Z) edge
 * of a road, plaza, or roadblock tile (facing +Z toward the pavement).
 */
function buildRetainingEdgeSegment(
  mat: MaterialPalette,
  spanTiles: number,
  edgeOutDist: number,
  height: number,
  isFullTile: boolean,
): THREE.Group {
  const seg = new THREE.Group();
  const H = clampRetainingHeight(height);
  const spanLen = S * spanTiles;
  const zEdge = -edgeOutDist;

  // 1. Roadside stone gutter & shoulder apron (bridges narrower road curb ±0.72 cleanly to wall plinth)
  if (!isFullTile) {
    const apronDepth = 0.46;
    const apronZ = zEdge + 0.04 + apronDepth * 0.5;
    seg.add(box(spanLen, 0.072, apronDepth, mat.travertine, 0, 0.036, apronZ, false));
    // Subtle dark basalt drainage gutter running along the road footing
    seg.add(box(spanLen, 0.018, 0.11, mat.stoneDark, 0, 0.074, zEdge + 0.36, false));
  }

  // 2. Deep stepped quarry-stone foundation plinth (extends below ground so it never floats on slopes)
  const plinthBottom = -0.26;
  const plinthTop = 0.21;
  const plinthH = plinthTop - plinthBottom;
  seg.add(box(spanLen + 0.02, plinthH, 0.36, mat.stoneDark, 0, plinthBottom + plinthH * 0.5, zEdge - 0.04));

  // 3. Two-tier battered Opus Quadratum ashlar retaining wall core
  const bodyH = Math.max(0.42, H - plinthTop - 0.1);
  const lowerH = bodyH * 0.55;
  const upperH = bodyH - lowerH;
  const lowerMidY = plinthTop + lowerH * 0.5;
  const beltY = plinthTop + lowerH;
  const upperMidY = beltY + upperH * 0.5;

  // Lower battered ashlar course
  seg.add(box(spanLen + 0.02, lowerH, 0.32, mat.travertine, 0, lowerMidY, zEdge - 0.06));
  // Molded intermediate string-course band
  seg.add(box(spanLen + 0.03, 0.055, 0.36, mat.marble, 0, beltY, zEdge - 0.055));
  // Upper dressed limestone course (recessed slightly for authentic stepped batter)
  seg.add(box(spanLen + 0.02, upperH + 0.04, 0.28, mat.travertine, 0, upperMidY, zEdge - 0.08));

  // Rear earth-seal stone backing extending back into the cut hillside (prevents hollow top-down gaps)
  const backH = H - 0.08;
  seg.add(box(spanLen + 0.02, backH + 0.22, 0.36, mat.stoneDark, 0, (backH - 0.22) * 0.5, zEdge - 0.26, false));

  // 4. Battered Roman vertical buttress piers (2 per tile span) + recessed weep-hole drainage slots
  const buttressH = Math.max(0.36, H - 0.28);
  for (let t = 0; t < spanTiles; t++) {
    const tileCenterX = (t - (spanTiles - 1) * 0.5) * S;

    // Two battered buttresses per tile (spaced wide enough to cleanly frame roadblocks & weep-holes)
    for (const bxOff of [-0.76, 0.76]) {
      const bx = tileCenterX + bxOff;
      // Stepped stone buttress plinth footing
      seg.add(box(0.32, 0.28, 0.22, mat.stoneDark, bx, 0.12, zEdge + 0.14));
      // Battered marble/ashlar vertical pier leaning gently into the retaining wall
      const pier = box(0.25, buttressH, 0.19, mat.marble, bx, 0.22 + buttressH * 0.5, zEdge + 0.09);
      pier.rotation.x = -0.075;
      seg.add(pier);
      // Sloped beveled weather-cap stone crowning the buttress under the cornice
      const cap = box(0.29, 0.085, 0.23, mat.travertine, bx, 0.21 + buttressH, zEdge + 0.07);
      cap.rotation.x = 0.22;
      seg.add(cap);
    }

    // Authentic Roman drainage weep-hole aperture centered between buttresses
    seg.add(box(0.11, 0.1, 0.06, mat.windowDark, tileCenterX, 0.31, zEdge + 0.1, false));
    seg.add(box(0.16, 0.04, 0.12, mat.marble, tileCenterX, 0.25, zEdge + 0.11, false));
  }

  // 5. Overhanging molded travertine & marble coping cornice crowning the wall crest
  seg.add(box(spanLen + 0.03, 0.06, 0.38, mat.travertine, 0, H - 0.06, zEdge - 0.05));
  seg.add(box(spanLen + 0.04, 0.075, 0.44, mat.marble, 0, H + 0.005, zEdge - 0.04));

  return seg;
}

/**
 * Builds one canonical Roman waterfront quay or cliff-top drop-off embankment along
 * the North (-Z) edge (descending deep into the riverbed/lower slope so the road never floats).
 */
function buildEmbankmentEdgeSegment(
  mat: MaterialPalette,
  spanTiles: number,
  edgeOutDist: number,
  depth: number,
  isWaterQuay: boolean,
  isFullTile: boolean,
): THREE.Group {
  const seg = new THREE.Group();
  const D = clampEmbankmentDepth(depth, isWaterQuay ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH);
  const spanLen = S * spanTiles;
  const zEdge = -edgeOutDist;

  // 1. Solid quay promenade deck bridging narrower road curb (±0.72) cleanly to waterfront face
  if (!isFullTile) {
    const apronDepth = 0.52;
    const apronZ = zEdge + apronDepth * 0.5;
    seg.add(box(spanLen, 0.095, apronDepth, mat.travertine, 0, 0.0475, apronZ, false));
    // Subtle stone paving seam strip along road edge
    seg.add(box(spanLen, 0.014, 0.08, mat.marble, 0, 0.096, zEdge + 0.44, false));
  }

  // 2. Deep stone sub-foundation skirt beneath the outer road shoulder (eliminates any under-slab gap!)
  const subFoundationDepth = isFullTile ? 0.46 : 0.64;
  seg.add(
    box(
      spanLen + 0.02,
      D,
      subFoundationDepth,
      mat.stoneDark,
      0,
      0.04 - D * 0.5,
      zEdge + subFoundationDepth * 0.5 - 0.02,
      false,
    ),
  );

  // 3. Dressed ashlar quay face + darker stepped waterline footing (or deep drop-off substruction)
  if (isWaterQuay) {
    // Dry upper dressed travertine quay wall above waterline
    const upperH = 0.24;
    seg.add(box(spanLen + 0.02, upperH, 0.28, mat.travertine, 0, 0.09 - upperH * 0.5, zEdge + 0.02));
    // Darker damp wet-stone stepped plinth descending well below river/sea surface (-0.10) & riverbed (-0.35)
    const wetH = Math.max(0.45, D - 0.14);
    seg.add(box(spanLen + 0.03, wetH, 0.36, mat.stoneDark, 0, -0.11 - wetH * 0.5, zEdge - 0.02));
    // Subtle horizontal dressed quay fender ledge right above waterline
    seg.add(box(spanLen + 0.03, 0.055, 0.33, mat.marble, 0, 0.04, zEdge));
  } else {
    // Cliff-top drop-off Roman stone substruction wall (2-step battered ashlar face)
    const upperH = D * 0.48;
    const lowerH = D - upperH;
    seg.add(box(spanLen + 0.02, upperH, 0.3, mat.travertine, 0, 0.08 - upperH * 0.5, zEdge + 0.02));
    seg.add(box(spanLen + 0.03, 0.055, 0.34, mat.marble, 0, 0.08 - upperH, zEdge));
    seg.add(box(spanLen + 0.03, lowerH, 0.36, mat.stoneDark, 0, 0.08 - upperH - lowerH * 0.5, zEdge - 0.01));
  }

  // 4. Low waterfront / overlook travertine parapet coping rail (open sightlines, never fortress-tall!)
  const parapetH = isWaterQuay ? 0.13 : 0.18;
  seg.add(box(spanLen + 0.02, parapetH, 0.2, mat.marble, 0, 0.09 + parapetH * 0.5, zEdge + 0.07));
  seg.add(box(spanLen + 0.03, 0.042, 0.24, mat.travertine, 0, 0.09 + parapetH + 0.015, zEdge + 0.07));

  // 5. Rhythmic exterior quay cutwater piers & top mooring bollards / overlook cap posts
  for (let t = 0; t < spanTiles; t++) {
    const tileCenterX = (t - (spanTiles - 1) * 0.5) * S;
    for (const bxOff of [-0.72, 0.72]) {
      const bx = tileCenterX + bxOff;
      // Exterior battered masonry pier supporting the embankment
      seg.add(box(0.24, D * 0.78, 0.16, mat.travertine, bx, 0.06 - D * 0.39, zEdge - 0.12));
      seg.add(box(0.28, D * 0.38, 0.2, mat.stoneDark, bx, 0.08 - D + D * 0.19, zEdge - 0.14));

      if (isWaterQuay) {
        // Sculpted Roman cylindrical stone mooring bollard with bronze collar ring
        const bollardBaseY = 0.09 + parapetH;
        seg.add(cyl(0.068, 0.082, 0.16, 8, mat.marble, bx, bollardBaseY + 0.08, zEdge + 0.07));
        seg.add(cyl(0.078, 0.078, 0.028, 8, mat.bronze, bx, bollardBaseY + 0.11, zEdge + 0.07, false));
        seg.add(cyl(0.052, 0.07, 0.045, 8, mat.travertine, bx, bollardBaseY + 0.18, zEdge + 0.07));
      } else {
        // Low square travertine overlook balustrade post
        const postBaseY = 0.09 + parapetH;
        seg.add(box(0.22, 0.15, 0.22, mat.marble, bx, postBaseY + 0.075, zEdge + 0.07));
        seg.add(box(0.26, 0.045, 0.26, mat.travertine, bx, postBaseY + 0.165, zEdge + 0.07));
      }
    }
  }

  return seg;
}

/**
 * Adds a solid dressed-stone corner pilaster / bastion pier where two walled edges meet
 * (or a compact diagonal accent pier where a cliff/water tip meets an unwalled corner).
 */
function addCornerJunctionPier(
  g: THREE.Group,
  mat: MaterialPalette,
  cx: number,
  cz: number,
  edgeA: EdgeWallSpec,
  edgeB: EdgeWallSpec,
  diagKind: EdgeWallKind | undefined,
  isFullTile: boolean,
): void {
  const aActive = edgeA.kind !== 'none';
  const bActive = edgeB.kind !== 'none';

  // Case 1: Inside/outside L-corner where TWO adjacent cardinal edges are walled
  if (aActive && bActive) {
    const hasRetaining = edgeA.kind === 'retaining' || edgeB.kind === 'retaining';
    const hasEmbankment =
      edgeA.kind === 'quay' || edgeA.kind === 'dropoff' || edgeB.kind === 'quay' || edgeB.kind === 'dropoff';

    const topH = hasRetaining
      ? Math.max(
          edgeA.kind === 'retaining' ? clampRetainingHeight(edgeA.height) : 0,
          edgeB.kind === 'retaining' ? clampRetainingHeight(edgeB.height) : 0,
        ) + 0.05
      : 0.27;
    const botD = hasEmbankment
      ? Math.max(
          edgeA.kind === 'quay' || edgeA.kind === 'dropoff'
            ? clampEmbankmentDepth(edgeA.depth, edgeA.kind === 'quay' ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH)
            : 0.28,
          edgeB.kind === 'quay' || edgeB.kind === 'dropoff'
            ? clampEmbankmentDepth(edgeB.depth, edgeB.kind === 'quay' ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH)
            : 0.28,
        )
      : 0.28;

    // Corner apron fill bridging the two roadside aprons cleanly on road tiles
    if (!isFullTile) {
      const sx = Math.sign(cx);
      const sz = Math.sign(cz);
      g.add(box(0.5, 0.09, 0.5, mat.travertine, cx - sx * 0.24, 0.045, cz - sz * 0.24, false));
    }

    // Solid foundation plinth descending cleanly below ground/waterline
    const baseTop = hasRetaining ? 0.22 : 0.08;
    const baseH = baseTop + botD;
    g.add(box(0.5, baseH, 0.5, mat.stoneDark, cx, baseTop - baseH * 0.5, cz));

    // Dressed corner pilaster shaft + overhanging Roman cornice cap
    if (hasRetaining) {
      const shaftH = Math.max(0.3, topH - baseTop);
      g.add(box(0.42, shaftH, 0.42, mat.marble, cx, baseTop + shaftH * 0.5, cz));
      g.add(box(0.5, 0.07, 0.5, mat.travertine, cx, topH - 0.02, cz));
      g.add(box(0.54, 0.08, 0.54, mat.marble, cx, topH + 0.045, cz));
    } else {
      // Quay/dropoff corner bollard bastion
      const isWater = edgeA.kind === 'quay' || edgeB.kind === 'quay';
      g.add(box(0.36, 0.22, 0.36, mat.marble, cx, 0.16, cz));
      g.add(box(0.4, 0.05, 0.4, mat.travertine, cx, 0.28, cz));
      if (isWater) {
        g.add(cyl(0.085, 0.1, 0.18, 8, mat.marble, cx, 0.39, cz));
        g.add(cyl(0.095, 0.095, 0.032, 8, mat.bronze, cx, 0.42, cz, false));
      } else {
        g.add(box(0.24, 0.12, 0.24, mat.marble, cx, 0.36, cz));
      }
    }
    return;
  }

  // Case 2: Diagonal-only cliff/water tip touching an otherwise unwalled corner
  if (!aActive && !bActive && diagKind && diagKind !== 'none') {
    const sx = Math.sign(cx);
    const sz = Math.sign(cz);
    if (!isFullTile) {
      g.add(box(0.44, 0.085, 0.44, mat.travertine, cx - sx * 0.22, 0.042, cz - sz * 0.22, false));
    }
    if (diagKind === 'retaining') {
      const h = 0.88;
      g.add(box(0.42, 0.46, 0.42, mat.stoneDark, cx, -0.02, cz));
      g.add(box(0.36, h - 0.22, 0.36, mat.travertine, cx, 0.2 + (h - 0.22) * 0.5, cz));
      g.add(box(0.44, 0.075, 0.44, mat.marble, cx, h + 0.02, cz));
    } else {
      const d = diagKind === 'quay' ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH;
      g.add(box(0.42, d + 0.08, 0.42, mat.stoneDark, cx, 0.08 - (d + 0.08) * 0.5, cz));
      g.add(box(0.32, 0.16, 0.32, mat.marble, cx, 0.16, cz));
      g.add(box(0.36, 0.045, 0.36, mat.travertine, cx, 0.26, cz));
    }
  }
}

/**
 * Attaches all active hillside retaining walls, waterfront quay embankments, cliff-top drop-offs,
 * and corner pilasters onto a road, plaza (1×1 or 2×2), or roadblock mesh group.
 */
export function addRoadEdgeWalls(
  g: THREE.Group,
  mat: MaterialPalette,
  info: RoadEdgeWallsInfo,
): void {
  const spanX = info.spanX ?? 1;
  const spanZ = info.spanZ ?? 1;
  const halfX = (S * spanX) * 0.5;
  const halfZ = (S * spanZ) * 0.5;
  const isFullTile = Boolean(info.isFullTile);

  const buildUnit = (spec: EdgeWallSpec, spanTiles: number, outDist: number): THREE.Group => {
    if (spec.kind === 'retaining') {
      return buildRetainingEdgeSegment(
        mat,
        spanTiles,
        outDist,
        spec.height ?? DEFAULT_RETAINING_HEIGHT,
        isFullTile,
      );
    }
    return buildEmbankmentEdgeSegment(
      mat,
      spanTiles,
      outDist,
      spec.depth ?? (spec.kind === 'quay' ? DEFAULT_QUAY_DEPTH : DEFAULT_DROPOFF_DEPTH),
      spec.kind === 'quay',
      isFullTile,
    );
  };

  const buildSide = (
    spec: EdgeWallSpec,
    subSpecs: [EdgeWallSpec, EdgeWallSpec] | undefined,
    spanTiles: number,
    outDist: number,
    rotY: number,
    subAxisDir: 1 | -1,
  ) => {
    if (subSpecs && spanTiles === 2) {
      const [s0, s1] = subSpecs;
      if (s0.kind === 'none' && s1.kind === 'none') return;
      if (s0.kind === s1.kind) {
        const merged = mergeTwoSubSpecs(s0, s1);
        const seg = buildUnit(merged, 2, outDist);
        seg.rotation.y = rotY;
        g.add(seg);
        return;
      }
      // Mixed or partial 2×2 edge (e.g. half river quay, half open bridge/road)
      for (let i = 0; i < 2; i++) {
        const sub = subSpecs[i];
        if (sub.kind === 'none') continue;
        const holder = new THREE.Group();
        const seg = buildUnit(sub, 1, outDist);
        // Canonical segment sits on North (-Z) with +X to the right; shift along local X before rotating
        seg.position.x = (i === 0 ? -S * 0.5 : S * 0.5) * subAxisDir;
        holder.add(seg);
        holder.rotation.y = rotY;
        g.add(holder);
      }
      return;
    }

    if (spec.kind === 'none') return;
    const seg = buildUnit(spec, spanTiles, outDist);
    seg.rotation.y = rotY;
    g.add(seg);
  };

  // Canonical segment sits on North (-Z) with +X pointing East:
  //   N (rotY = 0):       local +X -> world +X (W->E, subAxisDir = +1)
  //   E (rotY = -PI/2):   local +X -> world +Z (N->S, subAxisDir = +1)
  //   S (rotY = PI):      local +X -> world -X (E->W, so W->E needs subAxisDir = -1)
  //   W (rotY = +PI/2):   local +X -> world -Z (S->N, so N->S needs subAxisDir = -1)
  buildSide(info.n, info.nSub, spanX, halfZ, 0, 1);
  buildSide(info.e, info.eSub, spanZ, halfX, -Math.PI / 2, 1);
  buildSide(info.s, info.sSub, spanX, halfZ, Math.PI, -1);
  buildSide(info.w, info.wSub, spanZ, halfX, Math.PI / 2, -1);

  // Corner pilasters where two walled sides meet (or diagonal cliff/water meets corner)
  const neN = info.nSub ? info.nSub[1] : info.n;
  const neE = info.eSub ? info.eSub[0] : info.e;
  const seS = info.sSub ? info.sSub[1] : info.s;
  const seE = info.eSub ? info.eSub[1] : info.e;
  const swS = info.sSub ? info.sSub[0] : info.s;
  const swW = info.wSub ? info.wSub[1] : info.w;
  const nwN = info.nSub ? info.nSub[0] : info.n;
  const nwW = info.wSub ? info.wSub[0] : info.w;

  addCornerJunctionPier(g, mat, halfX, -halfZ, neN, neE, info.diagNE, isFullTile);
  addCornerJunctionPier(g, mat, halfX, halfZ, seS, seE, info.diagSE, isFullTile);
  addCornerJunctionPier(g, mat, -halfX, halfZ, swS, swW, info.diagSW, isFullTile);
  addCornerJunctionPier(g, mat, -halfX, -halfZ, nwN, nwW, info.diagNW, isFullTile);
}

