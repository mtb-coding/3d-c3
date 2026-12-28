import React from 'react';
import empireMapImg from '../assets/images/roman_empire_map_1797702609656.jpg';
import { RESOURCES, ROMAN_CITIES, ROMAN_CITY_BY_ID } from '../game/catalog';
import type { GameState, TradeCity } from '../game/types';

interface EmpireTradeMapProps {
  state: GameState;
  selectedCityId: string;
  hasHarbor: boolean;
  onSelectCity: (cityId: string) => void;
  onOpenTradeRoute: (cityId: string) => void;
}

interface MapPoint {
  x: number;
  y: number;
  labelDx?: number;
  labelDy?: number;
}

// Calibrated 16:9 (960x540) coordinates matching the painted Mediterranean Empire cartography
function getProvinceHub(state: GameState): { id: string; x: number; y: number; label: string } {
  const scenarioId = state.scenarioId;
  if (scenarioId === 'sandbox' && state.provinceCityId) {
    const def = ROMAN_CITY_BY_ID[state.provinceCityId];
    if (def) {
      return { id: def.id, x: def.svgX, y: def.svgY, label: def.name.toUpperCase() };
    }
  }
  if (scenarioId === 'massilia') {
    return { id: 'massilia', x: 318, y: 196, label: 'MASSILIA' };
  }
  if (scenarioId === 'lutetia') {
    return { id: 'lutetia', x: 266, y: 108, label: 'LUTETIA' };
  }
  if (scenarioId === 'londinium') {
    return { id: 'londinium', x: 232, y: 38, label: 'LONDINIUM' };
  }
  if (scenarioId === 'alexandria_nova') {
    return { id: 'alexandria_nova', x: 758, y: 412, label: 'NOVA ALEXANDRIA' };
  }
  if (scenarioId === 'sandbox' && state.provinceName) {
    return { id: 'tarraco', x: 236, y: 244, label: state.provinceName.toUpperCase() };
  }
  return { id: 'tarraco', x: 236, y: 244, label: 'TARRACO' };
}

const CITY_LABEL_OFFSETS: Record<string, [number, number]> = {
  tarraco: [0, 14],
  londinium: [0, 14],
  massilia: [0, -22],
  hispalis: [0, 14],
  rome: [0, -22],
  carthago: [0, 14],
  corinthus: [0, -22],
  alexandria: [0, 14],
  antiochia: [0, -22],
};

const CITY_COORDS: Record<string, MapPoint> = Object.fromEntries(
  ROMAN_CITIES.map((c) => {
    const off = CITY_LABEL_OFFSETS[c.id];
    const dy = off ? off[1] : c.svgY > 290 ? 14 : -22;
    return [c.id, { x: c.svgX, y: c.svgY, labelDx: off ? off[0] : 0, labelDy: dy }];
  }),
);

function projectCity(c: TradeCity): MapPoint {
  return (
    CITY_COORDS[c.id] ?? {
      x: (c.mapX / 100) * 900 + 30,
      y: (c.mapY / 84) * 480 + 30,
      labelDx: 0,
      labelDy: -22,
    }
  );
}

// Weighted sea & land waypoint graph so all 27 Roman cities route naturally around coasts, straits & mountain passes
const SEA_WP: Record<string, [number, number]> = {
  channel: [212, 74],
  biscay: [112, 160],
  atlantic_sw: [64, 294],
  gibraltar: [140, 326],
  alboran: [198, 326],
  balearic: [288, 276],
  gulf_lion: [324, 224],
  ligurian: [378, 214],
  tyrrhenian: [404, 266],
  sicily_strait: [462, 336],
  adriatic_n: [498, 178],
  adriatic_s: [534, 244],
  ionian: [552, 344],
  aegean: [660, 296],
  crete_south: [646, 378],
  levant: [782, 362],
  cyprus_north: [776, 324],
};

const SEA_EDGES: readonly [string, string][] = [
  ['channel', 'biscay'],
  ['biscay', 'atlantic_sw'],
  ['atlantic_sw', 'gibraltar'],
  ['gibraltar', 'alboran'],
  ['alboran', 'balearic'],
  ['balearic', 'gulf_lion'],
  ['balearic', 'tyrrhenian'],
  ['balearic', 'sicily_strait'],
  ['gulf_lion', 'ligurian'],
  ['ligurian', 'tyrrhenian'],
  ['tyrrhenian', 'sicily_strait'],
  ['sicily_strait', 'ionian'],
  ['sicily_strait', 'crete_south'],
  ['ionian', 'adriatic_s'],
  ['adriatic_s', 'adriatic_n'],
  ['ionian', 'aegean'],
  ['ionian', 'crete_south'],
  ['aegean', 'crete_south'],
  ['aegean', 'cyprus_north'],
  ['crete_south', 'levant'],
  ['cyprus_north', 'levant'],
];

const LAND_WP: Record<string, [number, number]> = {
  dover: [242, 66],
  gaul_north: [258, 108],
  aquitania: [216, 174],
  rhone: [298, 162],
  pyrenees: [252, 212],
  hispania_mid: [182, 266],
  iberia_west: [118, 252],
  alps_west: [358, 174],
  alps_coast: [382, 198],
  po_valley: [436, 152],
  italy_mid: [458, 206],
  italy_south: [498, 264],
  noricum_pass: [506, 128],
  pannonia_pass: [576, 148],
  balkans: [604, 224],
  anatolia: [754, 256],
  levant_coast: [824, 344],
  maghreb_west: [252, 342],
  maghreb_mid: [336, 338],
  maghreb_east: [380, 344],
  tripolitania: [508, 396],
  cyrenaica: [626, 412],
  nile_delta: [748, 416],
  nile_upper: [778, 474],
};

const LAND_EDGES: readonly [string, string][] = [
  ['dover', 'gaul_north'],
  ['gaul_north', 'aquitania'],
  ['aquitania', 'pyrenees'],
  ['aquitania', 'rhone'],
  ['gaul_north', 'rhone'],
  ['rhone', 'pyrenees'],
  ['pyrenees', 'hispania_mid'],
  ['hispania_mid', 'iberia_west'],
  ['rhone', 'alps_west'],
  ['rhone', 'alps_coast'],
  ['alps_west', 'po_valley'],
  ['alps_coast', 'po_valley'],
  ['po_valley', 'italy_mid'],
  ['italy_mid', 'italy_south'],
  ['po_valley', 'noricum_pass'],
  ['noricum_pass', 'pannonia_pass'],
  ['pannonia_pass', 'balkans'],
  ['balkans', 'anatolia'],
  ['anatolia', 'levant_coast'],
  ['levant_coast', 'nile_delta'],
  ['nile_delta', 'nile_upper'],
  ['maghreb_west', 'maghreb_mid'],
  ['maghreb_mid', 'maghreb_east'],
  ['maghreb_east', 'tripolitania'],
  ['tripolitania', 'cyrenaica'],
  ['cyrenaica', 'nile_delta'],
];

// Fallback bridge links when a cross-sea pair is labeled 'land' in legacy saves
const CROSS_WATER_BRIDGES: readonly [string, string][] = [
  ['alps_coast', 'gulf_lion'],
  ['pyrenees', 'balearic'],
  ['hispania_mid', 'gibraltar'],
  ['italy_mid', 'tyrrhenian'],
  ['italy_south', 'sicily_strait'],
  ['maghreb_east', 'sicily_strait'],
  ['maghreb_west', 'alboran'],
  ['nile_delta', 'crete_south'],
  ['nile_delta', 'levant'],
  ['levant_coast', 'levant'],
  ['balkans', 'aegean'],
];

function dijkstraWaypoints(
  startPt: [number, number],
  endPt: [number, number],
  nodes: Record<string, [number, number]>,
  edges: readonly [string, string, number][],
  preferDirectDist: number,
  attachCount = 2,
): [number, number][] {
  if (Math.hypot(endPt[0] - startPt[0], endPt[1] - startPt[1]) < preferDirectDist) {
    return [];
  }
  const adj = new Map<string, { to: string; w: number }[]>();
  const addEdge = (a: string, b: string, w: number) => {
    let la = adj.get(a);
    if (!la) {
      la = [];
      adj.set(a, la);
    }
    la.push({ to: b, w });
    let lb = adj.get(b);
    if (!lb) {
      lb = [];
      adj.set(b, lb);
    }
    lb.push({ to: a, w });
  };
  for (const [a, b, mult] of edges) {
    const pa = nodes[a];
    const pb = nodes[b];
    if (!pa || !pb) continue;
    addEdge(a, b, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * mult);
  }
  const attach = (tag: string, pt: [number, number]) => {
    const ranked = Object.entries(nodes)
      .map(([id, p]) => ({ id, d: Math.hypot(p[0] - pt[0], p[1] - pt[1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, attachCount);
    for (const r of ranked) {
      addEdge(tag, r.id, r.d);
    }
  };
  attach('__START__', startPt);
  attach('__END__', endPt);

  const dist = new Map<string, number>([['__START__', 0]]);
  const prev = new Map<string, string>();
  const visited = new Set<string>();
  const queue: string[] = ['__START__'];

  while (queue.length > 0) {
    let bestIdx = 0;
    let bestD = dist.get(queue[0]) ?? Infinity;
    for (let i = 1; i < queue.length; i++) {
      const d = dist.get(queue[i]) ?? Infinity;
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    const cur = queue.splice(bestIdx, 1)[0];
    if (visited.has(cur)) continue;
    visited.add(cur);
    if (cur === '__END__') break;
    const neighbors = adj.get(cur) ?? [];
    for (const { to, w } of neighbors) {
      if (visited.has(to)) continue;
      const nd = bestD + w;
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        prev.set(to, cur);
        queue.push(to);
      }
    }
  }

  const out: [number, number][] = [];
  let cur = prev.get('__END__');
  while (cur && cur !== '__START__') {
    if (nodes[cur]) out.push(nodes[cur]);
    cur = prev.get(cur);
  }
  out.reverse();
  return out;
}

function getWaypoints(
  hubPt: [number, number],
  destPt: [number, number],
  routeType: 'sea' | 'land',
): [number, number][] {
  if (routeType === 'sea') {
    return dijkstraWaypoints(
      hubPt,
      destPt,
      SEA_WP,
      SEA_EDGES.map(([a, b]) => [a, b, 1.0]),
      70,
      2,
    );
  }
  const combinedNodes: Record<string, [number, number]> = { ...LAND_WP, ...SEA_WP };
  const combinedEdges: [string, string, number][] = [
    ...LAND_EDGES.map(([a, b]): [string, string, number] => [a, b, 1.0]),
    ...SEA_EDGES.map(([a, b]): [string, string, number] => [a, b, 2.6]),
    ...CROSS_WATER_BRIDGES.map(([a, b]): [string, string, number] => [a, b, 2.6]),
  ];
  return dijkstraWaypoints(hubPt, destPt, combinedNodes, combinedEdges, 68, 2);
}

function pointsToSmoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[1];
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5 - 14;
    return `M ${x0} ${y0} Q ${mx} ${my} ${x1} ${y1}`;
  }
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const mx = (cx + nx) * 0.5;
    const my = (cy + ny) * 0.5;
    d += ` Q ${cx} ${cy} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` T ${last[0]} ${last[1]}`;
  return d;
}

function buildRoutePath(
  hub: { id: string; x: number; y: number },
  city: TradeCity,
  dest: MapPoint,
): string {
  const wps = getWaypoints([hub.x, hub.y], [dest.x, dest.y], city.routeType);
  if (wps.length > 0) {
    return pointsToSmoothPath([[hub.x, hub.y], ...wps, [dest.x, dest.y]]);
  }
  const sx = hub.x;
  const sy = hub.y;
  const ex = dest.x;
  const ey = dest.y;
  const mx = (sx + ex) * 0.5;
  const my = (sy + ey) * 0.5 + (city.routeType === 'sea' ? 26 : -16);
  return `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;
}

interface LabelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
}

function overlapArea(a: LabelRect, b: LabelRect): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function computeLabelLayouts(
  hub: { x: number; y: number; label: string },
  tradeable: TradeCity[],
  decorative: TradeCity[],
): Map<string, LabelRect> {
  const placed: LabelRect[] = [];
  const out = new Map<string, LabelRect>();
  const hubW = Math.max(88, hub.label.length * 8.8);
  placed.push({ x: hub.x - hubW * 0.5, y: hub.y + 12, w: hubW, h: 17, cx: hub.x });
  // Also reserve a small box right over the hub dot
  placed.push({ x: hub.x - 10, y: hub.y - 10, w: 20, h: 20, cx: hub.x });
  // Reserve legend top-right area
  placed.push({ x: 786, y: 12, w: 162, h: 74, cx: 867 });

  const placeOne = (c: TradeCity, isDeco: boolean) => {
    const p = projectCity(c);
    const h = isDeco && c.id !== 'rome' ? 14 : 16;
    const w = isDeco && c.id !== 'rome'
      ? Math.max(58, c.name.length * 6.4 + 12)
      : Math.max(72, c.name.length * 7.8 + 14);
    const preferBelow = (p.labelDy ?? -22) > 0;
    const baseCandidates: [number, number][] = preferBelow
      ? [
          [p.x - w * 0.5, p.y + 12],
          [p.x - w * 0.5, p.y - h - 9],
          [p.x + 12, p.y - h * 0.5],
          [p.x - w - 12, p.y - h * 0.5],
        ]
      : [
          [p.x - w * 0.5, p.y - h - 9],
          [p.x - w * 0.5, p.y + 12],
          [p.x + 12, p.y - h * 0.5],
          [p.x - w - 12, p.y - h * 0.5],
        ];
    let bestRect: LabelRect | null = null;
    let bestOverlap = Infinity;
    for (const [rx, ry] of baseCandidates) {
      const clampedX = Math.max(18, Math.min(942 - w, rx));
      const clampedY = Math.max(18, Math.min(522 - h, ry));
      const rect: LabelRect = { x: clampedX, y: clampedY, w, h, cx: clampedX + w * 0.5 };
      let ov = 0;
      for (const pl of placed) ov += overlapArea(rect, pl);
      if (ov < bestOverlap) {
        bestOverlap = ov;
        bestRect = rect;
        if (ov === 0) break;
      }
    }
    const finalRect = bestRect ?? { x: Math.max(18, Math.min(942 - w, p.x - w * 0.5)), y: Math.max(18, Math.min(522 - h, p.y - h - 9)), w, h, cx: p.x };
    placed.push(finalRect);
    out.set(c.id, finalRect);
  };

  for (const c of tradeable) placeOne(c, false);
  for (const c of decorative) placeOne(c, true);
  return out;
}

export const EmpireTradeMap: React.FC<EmpireTradeMapProps> = ({
  state,
  selectedCityId,
  hasHarbor,
  onSelectCity,
  onOpenTradeRoute,
}) => {
  const tradeableCities = state.tradeCities.filter((c) => c.tradeable !== false);
  const decorativeCities = state.tradeCities.filter((c) => c.tradeable === false);
  const selectedCity =
    state.tradeCities.find((c) => c.id === selectedCityId) ??
    tradeableCities.find((c) => c.isOpen) ??
    tradeableCities[0] ??
    state.tradeCities[0];
  const hub = getProvinceHub(state);
  const labelLayouts = computeLabelLayouts(hub, tradeableCities, decorativeCities);
  const isSelectedTradeable = selectedCity.tradeable !== false;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch" data-testid="empire-trade-map">
      {/* Painted Roman Empire Cartography Viewport */}
      <div className="lg:col-span-8 c3-stone-ledger rounded-[2px] overflow-hidden flex flex-col">
        <div className="px-3.5 py-2 bg-[#18130d] border-b border-[#6b5940] flex items-center justify-between text-xs">
          <span className="font-display font-bold uppercase tracking-wider text-[#e4bc69]">
            Imperium Romanum · Mare Nostrum
          </span>
          <span className="text-[11px] font-mono-num text-[#93c5fd]">
            {hasHarbor ? 'Harbor Active (Sea & Land)' : 'Land Only · Build Harbor for Sea'}
          </span>
        </div>

        {/* Edge-to-Edge Painted Map + Pinpoint Interactive Cartography & Animated Trade Overlay */}
        <div className="relative w-full aspect-[16/9] bg-[#142d40] select-none overflow-hidden">
          <img
            src={empireMapImg}
            alt="Painted cartographic map of the Roman Empire and Mediterranean Sea"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover block pointer-events-none"
          />

          {/* Subtle antique vignette framing */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              boxShadow: 'inset 0 0 42px rgba(14, 10, 6, 0.56)',
            }}
          />

          <svg
            viewBox="0 0 960 540"
            className="relative z-10 w-full h-full block"
            role="img"
            aria-label="Interactive Roman Empire trade routes and cities"
          >
            <defs>
              <filter id="c3MapLabelShadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="1.2" stdDeviation="1.6" floodColor="#0e0a06" floodOpacity="0.88" />
              </filter>
              <filter id="c3RouteGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="2.1" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Antique Nautical Rhumb Lines & Coastal Shelf Cartography Accents */}
            <g pointerEvents="none" opacity="0.22">
              {[0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const cx = 500;
                const cy = 340;
                const len = 620;
                return (
                  <line
                    key={`rhumb_${deg}`}
                    x1={cx - Math.cos(rad) * len}
                    y1={cy - Math.sin(rad) * len}
                    x2={cx + Math.cos(rad) * len}
                    y2={cy + Math.sin(rad) * len}
                    stroke="#cfeaff"
                    strokeWidth="0.55"
                    strokeDasharray={deg % 45 === 0 ? undefined : '4,6'}
                  />
                );
              })}
              {/* Subtle coastal shelf highlights framing key Mediterranean shorelines */}
              <path
                d="M 142 325 C 205 316, 250 282, 275 232 C 304 202, 344 198, 392 184 C 425 212, 466 244, 514 294 C 538 282, 504 238, 464 198"
                fill="none"
                stroke="#9ce2ff"
                strokeWidth="1.2"
                strokeDasharray="3,5"
                opacity="0.65"
              />
              <path
                d="M 556 266 C 588 308, 632 332, 682 326 C 724 320, 774 328, 836 310 C 836 355, 818 400, 766 414"
                fill="none"
                stroke="#9ce2ff"
                strokeWidth="1.2"
                strokeDasharray="3,5"
                opacity="0.65"
              />
            </g>

            {/* Engraved Brass Cartographer Border & Latitude/Longitude Ticks */}
            <g pointerEvents="none">
              <rect
                x="7"
                y="7"
                width="946"
                height="526"
                fill="none"
                stroke="#d4af64"
                strokeOpacity="0.48"
                strokeWidth="1.4"
              />
              <rect
                x="11"
                y="11"
                width="938"
                height="518"
                fill="none"
                stroke="#d4af64"
                strokeOpacity="0.24"
                strokeWidth="0.7"
              />
              {[120, 240, 360, 480, 600, 720, 840].map((tx) => (
                <g key={`tick_x_${tx}`} stroke="#e4bc69" strokeOpacity="0.45" strokeWidth="1">
                  <line x1={tx} y1="7" x2={tx} y2="14" />
                  <line x1={tx} y1="526" x2={tx} y2="533" />
                </g>
              ))}
              {[108, 216, 324, 432].map((ty) => (
                <g key={`tick_y_${ty}`} stroke="#e4bc69" strokeOpacity="0.45" strokeWidth="1">
                  <line x1="7" y1={ty} x2="14" y2={ty} />
                  <line x1="946" y1={ty} x2="953" y2={ty} />
                </g>
              ))}
            </g>

            {/* Subtle Engraved Province Titles */}
            <g
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              letterSpacing="3.2"
              textAnchor="middle"
              pointerEvents="none"
              filter="url(#c3MapLabelShadow)"
            >
              <text x="195" y="22" fontSize="10.5" fill="#f5e6c8" opacity="0.76">
                BRITANNIA
              </text>
              <text x="155" y="252" fontSize="13" fill="#f5e6c8" opacity="0.82">
                HISPANIA
              </text>
              <text x="275" y="154" fontSize="13" fill="#f5e6c8" opacity="0.82">
                GALLIA
              </text>
              <text x="458" y="96" fontSize="13" fill="#f5e6c8" opacity="0.76">
                GERMANIA
              </text>
              <text x="505" y="256" fontSize="10.5" fill="#f5e6c8" opacity="0.78">
                ITALIA
              </text>
              <text x="642" y="210" fontSize="12" fill="#f5e6c8" opacity="0.76">
                THRACIA
              </text>
              <text x="790" y="256" fontSize="13" fill="#f5e6c8" opacity="0.82">
                ASIA
              </text>
              <text x="292" y="424" fontSize="14" fill="#3a2813" opacity="0.74">
                AFRICA
              </text>
              <text x="716" y="476" fontSize="13" fill="#3a2813" opacity="0.76">
                AEGYPTUS
              </text>
              <text
                x="568"
                y="386"
                fontSize="14"
                fontStyle="italic"
                letterSpacing="5.5"
                fill="#dbeafe"
                opacity="0.62"
              >
                MARE NOSTRUM
              </text>
            </g>

            {/* Trade Routes (only for tradeable partners: dark casing + crisp inner gold/azure stroke + animated galleys & caravans) */}
            {tradeableCities.map((c, idx) => {
              const p = projectCity(c);
              const d = buildRoutePath(hub, c, p);
              const isSel = c.id === selectedCity.id;
              const routePathId = `trade-route-path-${c.id}`;
              const isSea = c.routeType === 'sea';
              const animDur = `${Math.max(7, 9 + (idx % 4) * 2.2)}s`;
              return (
                <g key={`route_${c.id}`} pointerEvents="none">
                  <path
                    d={d}
                    fill="none"
                    stroke="#120d08"
                    strokeWidth={isSel ? 5.6 : c.isOpen ? 4.0 : 2.2}
                    strokeOpacity={isSel ? 0.72 : c.isOpen ? 0.56 : 0.28}
                    strokeLinecap="round"
                  />
                  <path
                    id={routePathId}
                    d={d}
                    fill="none"
                    stroke={
                      c.isOpen
                        ? isSea
                          ? '#93e1ff'
                          : '#f7d972'
                        : '#d4c4a6'
                    }
                    strokeWidth={isSel ? 3.1 : c.isOpen ? 2.15 : 1.15}
                    strokeDasharray={isSea ? '7,5' : c.isOpen ? undefined : '3,4'}
                    strokeLinecap="round"
                    opacity={isSel ? 1 : c.isOpen ? 0.94 : 0.44}
                    filter={isSel ? 'url(#c3RouteGlow)' : undefined}
                  >
                    {c.isOpen && isSea && (
                      <animate
                        attributeName="stroke-dashoffset"
                        from="24"
                        to="0"
                        dur="2.4s"
                        repeatCount="indefinite"
                      />
                    )}
                  </path>

                  {/* Animated Sea Merchant Galley or Land Trade Caravan traveling open routes */}
                  {c.isOpen && (
                    <g data-testid={`route-mover-${c.id}`}>
                      {isSea ? (
                        <g>
                          {/* Roman Corbita Galley silhouette + crimson-striped square sail */}
                          <ellipse cx="-2" cy="0" rx="8.5" ry="3.2" fill="#e0f2fe" fillOpacity="0.28" />
                          <path
                            d="M -6.5 1.5 L 6.5 1.5 L 8.5 -0.8 L 4.5 -1.6 L -5.5 -1.6 Z"
                            fill="#5c361a"
                            stroke="#1a0f07"
                            strokeWidth="0.7"
                          />
                          <path
                            d="M -2.5 -1.6 C -1.5 -7.5, 3.5 -7.5, 4.2 -1.6 Z"
                            fill="#fff6df"
                            stroke="#9e2a2b"
                            strokeWidth="0.85"
                          />
                          <line x1="-1.5" y1="-4.2" x2="3.5" y2="-4.2" stroke="#9e2a2b" strokeWidth="1.2" />
                        </g>
                      ) : (
                        <g>
                          {/* Roman Overland Supply Cart marker */}
                          <circle cx="0" cy="0" r="5.2" fill="#18120c" fillOpacity="0.78" stroke="#f7d972" strokeWidth="1.2" />
                          <rect x="-2.8" y="-2.2" width="5.6" height="4.4" rx="0.8" fill="#f7d972" />
                        </g>
                      )}
                      <animateMotion
                        dur={animDur}
                        repeatCount="indefinite"
                        rotate={isSea ? 'auto' : '0'}
                        keyPoints="0;1;0"
                        keyTimes="0;0.5;1"
                        calcMode="linear"
                      >
                        <mpath href={`#${routePathId}`} />
                      </animateMotion>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Distant Decorative Cities (rendered beneath hub & tradeable pins) */}
            {decorativeCities.map((c) => {
              const p = projectCity(c);
              const isSel = c.id === selectedCity.id;
              const isRome = c.id === 'rome';
              const box = labelLayouts.get(c.id) ?? {
                x: p.x - 36,
                y: p.y - 22,
                w: 72,
                h: 14,
                cx: p.x,
              };
              return (
                <g
                  key={`deco_${c.id}`}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect distant city ${c.name}`}
                  data-testid={`deco-city-${c.id}`}
                  onClick={() => onSelectCity(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCity(c.id);
                    }
                  }}
                >
                  <circle cx={p.x} cy={p.y} r="15" fill="transparent" />
                  {isSel && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isRome ? 13.5 : 10.5}
                      fill="#e4bc69"
                      fillOpacity="0.14"
                      stroke="#e4bc69"
                      strokeWidth="1.6"
                      strokeDasharray="3,2.5"
                    />
                  )}
                  {isRome ? (
                    <g>
                      <circle cx={p.x} cy={p.y} r="9.5" fill="none" stroke="#e4bc69" strokeWidth="1.4" strokeOpacity="0.85" />
                      <circle cx={p.x} cy={p.y} r="6.8" fill="#6f2222" stroke="#f3dfb0" strokeWidth="1.6" />
                      <circle cx={p.x} cy={p.y} r="2.1" fill="#f7d972" />
                    </g>
                  ) : (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSel ? 5.6 : 4.6}
                      fill="#5c5040"
                      stroke={isSel ? '#f5e6c8' : '#cbb896'}
                      strokeWidth={isSel ? 1.5 : 1.15}
                      opacity="0.86"
                    />
                  )}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx="2"
                    fill="#18120c"
                    fillOpacity={isSel ? 0.92 : isRome ? 0.88 : 0.72}
                    stroke={isSel ? '#e4bc69' : isRome ? '#c89d4a' : '#7a6a55'}
                    strokeWidth={isRome ? 1 : 0.8}
                  />
                  <text
                    x={box.cx}
                    y={box.y + (isRome ? 11.2 : 10)}
                    textAnchor="middle"
                    fill={isSel ? '#fff3d4' : isRome ? '#f0dcac' : '#c2b49a'}
                    fontFamily="Cinzel, Georgia, serif"
                    fontSize={isRome ? '9' : '8'}
                    fontWeight="700"
                    letterSpacing={isRome ? '0.8' : '0.45'}
                  >
                    {isRome ? 'ROMA' : c.name}
                  </text>
                </g>
              );
            })}

            {/* Player Province Capital Hub */}
            <g pointerEvents="none" data-testid="empire-hub-pin">
              <circle cx={hub.x} cy={hub.y} r="13.5" fill="#7d1b1b" fillOpacity="0.34" />
              <circle cx={hub.x} cy={hub.y} r="8.5" fill="#8e2424" stroke="#f7ebd2" strokeWidth="2.2" />
              <circle cx={hub.x} cy={hub.y} r="3" fill="#f7d972" />
              <rect
                x={hub.x - Math.max(44, hub.label.length * 4.4)}
                y={hub.y + 12}
                width={Math.max(88, hub.label.length * 8.8)}
                height="17"
                rx="2"
                fill="#1a130c"
                fillOpacity="0.94"
                stroke="#e4bc69"
                strokeWidth="1.15"
              />
              <text
                x={hub.x}
                y={hub.y + 23.8}
                textAnchor="middle"
                fill="#f8ecd4"
                fontFamily="Cinzel, Georgia, serif"
                fontSize="9.2"
                fontWeight="700"
                letterSpacing="0.9"
              >
                {hub.label}
              </text>
            </g>

            {/* Clickable Imperial Trade Cities */}
            {tradeableCities.map((c) => {
              const p = projectCity(c);
              const isSel = c.id === selectedCity.id;
              const box = labelLayouts.get(c.id) ?? {
                x: p.x - 36,
                y: p.y - 22,
                w: 72,
                h: 16,
                cx: p.x,
              };
              return (
                <g
                  key={c.id}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Select trade city ${c.name}`}
                  onClick={() => onSelectCity(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCity(c.id);
                    }
                  }}
                >
                  {/* Generous invisible hit area for effortless clicking */}
                  <circle cx={p.x} cy={p.y} r="18" fill="transparent" />

                  {isSel && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="13.5"
                      fill="#facc15"
                      fillOpacity="0.16"
                      stroke="#facc15"
                      strokeWidth="2"
                      strokeDasharray="3.5,2.5"
                    />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isSel ? 8 : 6.5}
                    fill={c.isOpen ? '#d9a441' : '#3d3328'}
                    stroke={isSel ? '#ffffff' : '#f3e5c8'}
                    strokeWidth={isSel ? 2.2 : 1.5}
                  />
                  {c.routeType === 'sea' && (
                    <circle cx={p.x} cy={p.y} r="2.4" fill="#e0f2fe" />
                  )}

                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx="2"
                    fill="#18120c"
                    fillOpacity={isSel ? 0.96 : 0.88}
                    stroke={isSel ? '#f7d972' : c.isOpen ? '#c89d4a' : '#85745b'}
                    strokeWidth={isSel ? 1.2 : 0.9}
                  />
                  <text
                    x={box.cx}
                    y={box.y + 11.2}
                    textAnchor="middle"
                    fill={isSel ? '#fff7e0' : c.isOpen ? '#f5e6c8' : '#d6cab4'}
                    fontFamily="Cinzel, Georgia, serif"
                    fontSize="9"
                    fontWeight="700"
                    letterSpacing="0.6"
                  >
                    {c.name}
                  </text>
                </g>
              );
            })}

            {/* Antique Compass Rose (Bottom-Left) */}
            <g transform="translate(54, 484)" pointerEvents="none">
              <circle cx="0" cy="0" r="24" fill="#18120c" fillOpacity="0.76" stroke="#d4af64" strokeWidth="1.2" />
              <circle cx="0" cy="0" r="19" fill="none" stroke="#d4af64" strokeOpacity="0.35" strokeWidth="0.7" />
              <polygon points="0,-19 4,-4 0,-8 -4,-4" fill="#f5d76e" />
              <polygon points="0,19 4,4 0,8 -4,4" fill="#a8926d" />
              <polygon points="19,0 4,4 8,0 4,-4" fill="#a8926d" />
              <polygon points="-19,0 -4,4 -8,0 -4,-4" fill="#a8926d" />
              <circle cx="0" cy="0" r="2.8" fill="#f5d76e" />
              <text
                x="0"
                y="-28"
                textAnchor="middle"
                fill="#f5e6c8"
                fontSize="9.5"
                fontFamily="Cinzel, serif"
                fontWeight="700"
                filter="url(#c3MapLabelShadow)"
              >
                N
              </text>
            </g>

            {/* Compact Map Legend (Top-Right) */}
            <g transform="translate(788, 16)" pointerEvents="none">
              <rect
                x="0"
                y="0"
                width="156"
                height="66"
                rx="2"
                fill="#18120c"
                fillOpacity="0.9"
                stroke="#c89d4a"
                strokeWidth="1"
              />
              <line x1="12" y1="16" x2="38" y2="16" stroke="#f7d972" strokeWidth="2.4" />
              <text x="46" y="19.5" fill="#f5ebd6" fontSize="10.2" fontFamily="sans-serif" fontWeight="600">
                Land Caravan
              </text>
              <line x1="12" y1="34" x2="38" y2="34" stroke="#93e1ff" strokeWidth="2.4" strokeDasharray="5,4" />
              <text x="46" y="37.5" fill="#f5ebd6" fontSize="10.2" fontFamily="sans-serif" fontWeight="600">
                Sea Merchant
              </text>
              <circle cx="25" cy="52" r="4.2" fill="#5c5040" stroke="#cbb896" strokeWidth="1.15" />
              <text x="46" y="55.5" fill="#c2b49a" fontSize="10" fontFamily="sans-serif" fontWeight="500">
                Distant City (No Trade)
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Selected Trade City Charter Tablet */}
      <div className="lg:col-span-4 c3-stone-inset rounded-[2px] p-3.5 flex flex-col justify-between gap-3">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between border-b border-[#7a684e] pb-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#1f160d]">{selectedCity.name}</h3>
              <div className="text-xs font-medium text-[#4e3e29]">{selectedCity.region}</div>
            </div>
            <span className="c3-recess px-2 py-0.5 rounded-[2px] text-[10px] font-mono-num uppercase text-[#e4bc69]">
              {isSelectedTradeable
                ? selectedCity.routeType
                : selectedCity.id === 'rome'
                  ? 'IMPERIAL CAPITAL'
                  : 'DISTANT CITY'}
            </span>
          </div>

          {isSelectedTradeable ? (
            <>
              <div className="grid grid-cols-2 gap-2 font-mono-num text-xs">
                <div className="c3-recess p-2 rounded-[2px]">
                  <div className="text-[10px] text-[#b7aa94] uppercase">Price Mod</div>
                  <div className="text-sm font-semibold text-[#e4bc69]">
                    {Math.round(selectedCity.priceModifier * 100)}%
                  </div>
                </div>
                <div className="c3-recess p-2 rounded-[2px]">
                  <div className="text-[10px] text-[#b7aa94] uppercase">Charter</div>
                  <div className={`text-sm font-semibold ${selectedCity.isOpen ? 'text-[#7ac479]' : 'text-[#d7cab4]'}`}>
                    {selectedCity.isOpen ? 'Open' : 'Closed'}
                  </div>
                </div>
              </div>

              <div className="c3-stone-ledger rounded-[2px] p-2.5 flex flex-col gap-2 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#84cf83] font-bold mb-1">
                    Buys (Your Exports)
                  </div>
                  <div className="text-[#f5ebd6] font-medium leading-snug">
                    {selectedCity.buys.map((r) => RESOURCES[r].name).join(' · ')}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-[#4a3c2a]">
                  <div className="text-[10px] uppercase tracking-wider text-[#93e1ff] font-bold mb-1">
                    Sells (Your Imports)
                  </div>
                  <div className="text-[#f5ebd6] font-medium leading-snug">
                    {selectedCity.sells.map((r) => RESOURCES[r].name).join(' · ')}
                  </div>
                </div>

                {selectedCity.isOpen && (
                  <div className="pt-1.5 border-t border-[#4a3c2a] font-mono-num text-[11px] text-[#c2b298] flex justify-between">
                    <span>Next Arrival: {Math.ceil(selectedCity.nextCaravanTimer)}s</span>
                    <span>Volume: {selectedCity.tradeVolumeTotal} Dn</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="c3-stone-ledger rounded-[2px] p-3 flex flex-col gap-2 text-xs leading-relaxed text-[#e5dac4]">
              <div className="text-[10px] uppercase tracking-wider text-[#e4bc69] font-bold">
                {selectedCity.id === 'rome' ? 'Seat of the Emperor' : 'Outside Trade Network'}
              </div>
              <p>
                {selectedCity.id === 'rome'
                  ? 'Roma lies beyond this province’s direct caravan or sea charter reach. Imperial requests, favor, and tribute are still dispatched to the Senate.'
                  : `${selectedCity.name} lies too far from ${hub.label} — or lacks a navigable route — for regular merchant caravans or galleys to establish a trade charter.`}
              </p>
            </div>
          )}
        </div>

        <div>
          {!isSelectedTradeable ? (
            <div className="py-2 text-center rounded-[2px] bg-[#2a241d] border border-[#6b5c48] text-xs text-[#b7aa94] font-semibold">
              No Trade Route Available
            </div>
          ) : selectedCity.isOpen ? (
            <div className="py-2 text-center rounded-[2px] bg-[#244029] border border-[#5ea862] text-xs text-[#b5f2ba] font-bold">
              Trade Charter Active
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenTradeRoute(selectedCity.id)}
              className="w-full py-2 rounded-[2px] c3-stone-btn-active text-xs font-display font-bold tracking-wider cursor-pointer"
            >
              Open Route ({selectedCity.openCost} Dn)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
