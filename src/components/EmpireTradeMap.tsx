import React from 'react';
import empireMapImg from '../assets/images/roman_empire_map_1797702609656.jpg';
import { RESOURCES } from '../game/catalog';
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
function getProvinceHub(scenarioId: string): { id: string; x: number; y: number; label: string } {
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
  return { id: 'tarraco', x: 236, y: 244, label: 'TARRACO' };
}

const CITY_COORDS: Record<string, MapPoint> = {
  tarraco: { x: 236, y: 244, labelDx: 0, labelDy: 14 },
  londinium: { x: 232, y: 38, labelDx: 0, labelDy: 14 },
  massilia: { x: 318, y: 196, labelDx: 0, labelDy: -22 },
  hispalis: { x: 118, y: 298, labelDx: 0, labelDy: 14 },
  rome: { x: 454, y: 232, labelDx: 0, labelDy: -22 },
  carthago: { x: 414, y: 320, labelDx: 0, labelDy: 14 },
  corinthus: { x: 620, y: 294, labelDx: 0, labelDy: -22 },
  alexandria: { x: 764, y: 412, labelDx: 0, labelDy: 14 },
  antiochia: { x: 840, y: 304, labelDx: 0, labelDy: -22 },
};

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

// Maritime and overland waypoint graph so sea routes from EVERY starting province sail through open water
const SEA_WP: Record<string, [number, number]> = {
  channel: [212, 74],
  biscay: [112, 160],
  atlantic_sw: [64, 294],
  gibraltar: [140, 326],
  balearic: [288, 276],
  gulf_lion: [324, 224],
  tyrrhenian: [404, 266],
  sicily_strait: [462, 336],
  ionian: [552, 344],
  crete_south: [646, 378],
  levant: [782, 362],
};

const LAND_WP: Record<string, [number, number]> = {
  pyrenees: [252, 212],
  hispania_mid: [182, 266],
  rhone: [298, 162],
  gaul_north: [258, 108],
  dover: [242, 66],
  alps_coast: [382, 198],
};

type RouteKey = string;

function getWaypoints(hubId: string, cityId: string, routeType: 'sea' | 'land'): [number, number][] {
  const key: RouteKey = `${hubId}->${cityId}`;
  if (routeType === 'sea') {
    // Sea waypoints ordered from hub to destination along true Mediterranean & Atlantic channels
    const map: Record<string, string[]> = {
      // From Tarraco
      'tarraco->rome': ['balearic', 'tyrrhenian'],
      'tarraco->carthago': ['balearic'],
      'tarraco->corinthus': ['balearic', 'sicily_strait', 'ionian'],
      'tarraco->alexandria': ['balearic', 'sicily_strait', 'crete_south'],
      'tarraco->antiochia': ['balearic', 'sicily_strait', 'crete_south', 'levant'],
      'tarraco->londinium': ['gibraltar', 'atlantic_sw', 'biscay', 'channel'],
      // From Massilia
      'massilia->rome': ['gulf_lion', 'tyrrhenian'],
      'massilia->tarraco': ['gulf_lion'],
      'massilia->carthago': ['gulf_lion', 'balearic'],
      'massilia->corinthus': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'ionian'],
      'massilia->alexandria': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'crete_south'],
      'massilia->antiochia': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'crete_south', 'levant'],
      // From Lutetia (via Massilia / Gulf of Lion port corridor or Channel)
      'lutetia->rome': ['gulf_lion', 'tyrrhenian'],
      'lutetia->carthago': ['gulf_lion', 'balearic'],
      'lutetia->corinthus': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'ionian'],
      'lutetia->alexandria': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'crete_south'],
      'lutetia->antiochia': ['gulf_lion', 'tyrrhenian', 'sicily_strait', 'crete_south', 'levant'],
      // From Londinium (English Channel -> Atlantic -> Gibraltar -> Mare Nostrum)
      'londinium->tarraco': ['channel', 'biscay', 'atlantic_sw', 'gibraltar'],
      'londinium->rome': ['channel', 'biscay', 'atlantic_sw', 'gibraltar', 'balearic', 'tyrrhenian'],
      'londinium->carthago': ['channel', 'biscay', 'atlantic_sw', 'gibraltar', 'balearic'],
      'londinium->corinthus': ['channel', 'biscay', 'atlantic_sw', 'gibraltar', 'balearic', 'sicily_strait', 'ionian'],
      'londinium->alexandria': ['channel', 'biscay', 'atlantic_sw', 'gibraltar', 'balearic', 'sicily_strait', 'crete_south'],
      'londinium->antiochia': ['channel', 'biscay', 'atlantic_sw', 'gibraltar', 'balearic', 'sicily_strait', 'crete_south', 'levant'],
      // From Nova Alexandria (Eastern Med hub sailing west or north to Levant)
      'alexandria_nova->antiochia': ['levant'],
      'alexandria_nova->corinthus': ['crete_south', 'ionian'],
      'alexandria_nova->carthago': ['crete_south', 'sicily_strait'],
      'alexandria_nova->rome': ['crete_south', 'sicily_strait', 'tyrrhenian'],
      'alexandria_nova->tarraco': ['crete_south', 'sicily_strait', 'balearic'],
    };
    const ids = map[key];
    if (ids) return ids.map((id) => SEA_WP[id]).filter(Boolean);
  } else {
    const landMap: Record<string, string[]> = {
      'tarraco->massilia': ['pyrenees'],
      'tarraco->hispalis': ['hispania_mid'],
      'tarraco->londinium': ['pyrenees', 'rhone', 'gaul_north', 'dover'],
      'massilia->tarraco': ['pyrenees'],
      'massilia->hispalis': ['pyrenees', 'hispania_mid'],
      'massilia->londinium': ['rhone', 'gaul_north', 'dover'],
      'lutetia->massilia': ['rhone'],
      'lutetia->hispalis': ['rhone', 'pyrenees', 'hispania_mid'],
      'lutetia->londinium': ['dover'],
      'londinium->massilia': ['dover', 'gaul_north', 'rhone'],
      'londinium->hispalis': ['dover', 'gaul_north', 'pyrenees', 'hispania_mid'],
      'alexandria_nova->massilia': ['crete_south', 'sicily_strait', 'tyrrhenian', 'gulf_lion'],
      'alexandria_nova->hispalis': ['crete_south', 'sicily_strait', 'balearic', 'gibraltar'],
      'alexandria_nova->londinium': ['crete_south', 'sicily_strait', 'tyrrhenian', 'gulf_lion', 'rhone', 'gaul_north', 'dover'],
    };
    const ids = landMap[key];
    if (ids) return ids.map((id) => LAND_WP[id] ?? SEA_WP[id]).filter(Boolean);
  }
  return [];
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
  const wps = getWaypoints(hub.id, city.id, city.routeType);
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

export const EmpireTradeMap: React.FC<EmpireTradeMapProps> = ({
  state,
  selectedCityId,
  hasHarbor,
  onSelectCity,
  onOpenTradeRoute,
}) => {
  const selectedCity = state.tradeCities.find((c) => c.id === selectedCityId) ?? state.tradeCities[0];
  const hub = getProvinceHub(state.scenarioId);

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

            {/* Trade Routes (dark casing + crisp inner gold/azure stroke + animated galleys & caravans) */}
            {state.tradeCities.map((c, idx) => {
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
            {state.tradeCities.map((c) => {
              const p = projectCity(c);
              const isSel = c.id === selectedCity.id;
              const labelX = p.x + (p.labelDx ?? 0);
              const labelY = p.y + (p.labelDy ?? -22);
              const boxW = Math.max(72, c.name.length * 7.8 + 14);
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
                    x={labelX - boxW * 0.5}
                    y={labelY}
                    width={boxW}
                    height="16"
                    rx="2"
                    fill="#18120c"
                    fillOpacity={isSel ? 0.96 : 0.88}
                    stroke={isSel ? '#f7d972' : c.isOpen ? '#c89d4a' : '#85745b'}
                    strokeWidth={isSel ? 1.2 : 0.9}
                  />
                  <text
                    x={labelX}
                    y={labelY + 11.2}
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
            <g transform="translate(792, 16)" pointerEvents="none">
              <rect
                x="0"
                y="0"
                width="152"
                height="48"
                rx="2"
                fill="#18120c"
                fillOpacity="0.9"
                stroke="#c89d4a"
                strokeWidth="1"
              />
              <line x1="12" y1="16" x2="38" y2="16" stroke="#f7d972" strokeWidth="2.4" />
              <text x="46" y="19.5" fill="#f5ebd6" fontSize="10.5" fontFamily="sans-serif" fontWeight="600">
                Land Caravan
              </text>
              <line x1="12" y1="34" x2="38" y2="34" stroke="#93e1ff" strokeWidth="2.4" strokeDasharray="5,4" />
              <text x="46" y="37.5" fill="#f5ebd6" fontSize="10.5" fontFamily="sans-serif" fontWeight="600">
                Sea Merchant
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
              {selectedCity.routeType}
            </span>
          </div>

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
        </div>

        <div>
          {selectedCity.isOpen ? (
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
