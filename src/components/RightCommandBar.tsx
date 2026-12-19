import React, { useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Compass,
  Droplets,
  Eraser,
  Flag,
  Flame,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  Landmark,
  MousePointer2,
  Pipette,
  RotateCcw,
  RotateCw,
  Shield,
  Store,
  Theater,
  Undo2,
  Waypoints,
} from 'lucide-react';
import type { CameraViewportInfo, DragPreviewSummary } from '../engine/RomanScene';
import { BUILDINGS, GOD_TEMPLATES } from '../game/catalog';
import type { BuildingType, GameState, GodId, OverlayMode } from '../game/types';
import { Minimap } from './Minimap';

export type ActiveTool = BuildingType | 'inspect' | 'demolish' | 'rally' | 'pipette';

type BuildGroupId =
  | 'water'
  | 'health'
  | 'religion'
  | 'education'
  | 'entertainment'
  | 'civic'
  | 'industry'
  | 'trade'
  | 'security';

interface RightCommandBarProps {
  state: GameState;
  viewport: CameraViewportInfo | null;
  activeTool: ActiveTool;
  overlay: OverlayMode;
  selectedTempleGod: GodId;
  dragPreview: DragPreviewSummary | null;
  canUndo: boolean;
  garrisonCohorts: { id: string; name: string; soldiers: number; maxSoldiers: number }[];
  selectedCohortId: string | null;
  onSelectTool: (tool: ActiveTool) => void;
  onSetOverlay: (mode: OverlayMode) => void;
  onSelectTempleGod: (god: GodId) => void;
  onSelectCohort: (cohortId: string | null) => void;
  onPanTo: (gx: number, gz: number) => void;
  onOpenAdvisors: () => void;
  onOpenTradeMap: () => void;
  onUndo: () => void;
  onRotate: () => void;
  onRotateMapLeft: () => void;
  onOrientNorth: () => void;
  onRotateMapRight: () => void;
}

const OVERLAY_OPTIONS: { id: OverlayMode; label: string }[] = [
  { id: 'none', label: 'Normal View' },
  { id: 'water', label: 'Water Supply' },
  { id: 'desirability', label: 'Desirability' },
  { id: 'labor', label: 'Employment' },
  { id: 'culture', label: 'Culture' },
  { id: 'risk', label: 'Fire & Damage' },
  { id: 'crime', label: 'Crime' },
  { id: 'tax', label: 'Tax & Wealth' },
];

const BUILD_GROUPS: {
  id: BuildGroupId;
  label: string;
  icon: React.ReactNode;
  items: BuildingType[];
}[] = [
  {
    id: 'water',
    label: 'Water',
    icon: <Droplets className="w-4 h-4" />,
    items: ['reservoir', 'aqueduct', 'fountain', 'well'],
  },
  {
    id: 'health',
    label: 'Health',
    icon: <HeartPulse className="w-4 h-4" />,
    items: ['barber', 'bathhouse', 'clinic', 'hospital'],
  },
  {
    id: 'religion',
    label: 'Religion',
    icon: <Flame className="w-4 h-4" />,
    items: ['temple', 'oracle'],
  },
  {
    id: 'education',
    label: 'Education',
    icon: <GraduationCap className="w-4 h-4" />,
    items: ['school', 'academy'],
  },
  {
    id: 'entertainment',
    label: 'Amusement',
    icon: <Theater className="w-4 h-4" />,
    items: [
      'theater',
      'actor_colony',
      'amphitheater',
      'gladiator_school',
      'lion_house',
      'colosseum',
      'chariot_maker',
      'hippodrome',
    ],
  },
  {
    id: 'civic',
    label: 'Civic',
    icon: <Landmark className="w-4 h-4" />,
    items: [
      'forum',
      'senate',
      'governor_villa',
      'plaza',
      'garden',
      'bridge',
      'roadblock',
      'monument',
      'triumphal_arch',
    ],
  },
  {
    id: 'industry',
    label: 'Industry',
    icon: <Hammer className="w-4 h-4" />,
    items: [
      'wheat_farm',
      'fruit_orchard',
      'pig_farm',
      'olive_grove',
      'vineyard',
      'fishing_wharf',
      'clay_pit',
      'iron_mine',
      'marble_quarry',
      'timber_yard',
      'bakery',
      'pottery_workshop',
      'furniture_workshop',
      'oil_press',
      'winery',
      'weaponsmith',
    ],
  },
  {
    id: 'trade',
    label: 'Commerce',
    icon: <Store className="w-4 h-4" />,
    items: ['market', 'granary', 'warehouse', 'harbor'],
  },
  {
    id: 'security',
    label: 'Security',
    icon: <Shield className="w-4 h-4" />,
    items: ['prefecture', 'engineer_post', 'mission_post', 'wall', 'gatehouse', 'watchtower', 'barracks', 'fort'],
  },
];

const GOD_IDS: GodId[] = ['jupiter', 'ceres', 'mars', 'mercury', 'venus'];

export const RightCommandBar: React.FC<RightCommandBarProps> = ({
  state,
  viewport,
  activeTool,
  overlay,
  selectedTempleGod,
  dragPreview,
  canUndo,
  garrisonCohorts,
  selectedCohortId,
  onSelectTool,
  onSetOverlay,
  onSelectTempleGod,
  onSelectCohort,
  onPanTo,
  onOpenAdvisors,
  onOpenTradeMap,
  onUndo,
  onRotate,
  onRotateMapLeft,
  onOrientNorth,
  onRotateMapRight,
}) => {
  const [overlayMenuOpen, setOverlayMenuOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<BuildGroupId | null>(null);

  const triumphalArchesEarned = state.triumphalArchesEarned ?? 0;
  const triumphalArchesPlaced = state.buildings.filter((b) => b.type === 'triumphal_arch').length;

  const activeOverlayLabel =
    OVERLAY_OPTIONS.find((o) => o.id === overlay)?.label ?? 'Normal View';
  const openGroupDef = BUILD_GROUPS.find((g) => g.id === openGroup) ?? null;

  const handlePickBuild = (type: BuildingType) => {
    onSelectTool(type);
    if (type !== 'temple') {
      setOpenGroup(null);
    }
  };

  return (
    <aside
      className="fixed top-9 right-0 bottom-0 z-20 w-[196px] c3-stone-sidebar flex flex-col justify-between p-2 gap-1.5 select-none pointer-events-auto"
      data-testid="right-command-bar"
    >
      {/* Top Block: Overlays Button + Top-Right Minimap + Utility Strip */}
      <div className="flex flex-col gap-1.5">
        {/* Overlays Toggle (Classic Caesar 3 top-right bar) */}
        <div className="relative">
          <button
            type="button"
            tabIndex={-1}
            data-testid="overlays-toggle-btn"
            onClick={(e) => {
              setOverlayMenuOpen((v) => !v);
              setOpenGroup(null);
              e.currentTarget.blur();
            }}
            className={`w-full px-2.5 py-1 rounded-[2px] text-xs font-display font-bold tracking-wide flex items-center justify-between cursor-pointer ${
              overlay !== 'none' ? 'c3-stone-btn-active' : 'c3-stone-btn'
            }`}
          >
            <span className="truncate">{overlay === 'none' ? 'Overlays' : activeOverlayLabel}</span>
            <ChevronRight
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${overlayMenuOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {overlayMenuOpen && (
            <div
              className="absolute right-[188px] top-0 w-[164px] roman-panel-elevated rounded-sm p-1 flex flex-col gap-0.5 z-40"
              data-testid="overlays-menu"
            >
              {OVERLAY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSetOverlay(opt.id);
                    setOverlayMenuOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-sm text-xs font-medium cursor-pointer transition-colors ${
                    overlay === opt.id
                      ? 'bg-[#c89d4a] text-[#17120c] font-semibold'
                      : 'text-[#e5d8c3] hover:bg-[#2d241a]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Top-Right Province Minimap */}
        <Minimap state={state} viewport={viewport} onPanTo={onPanTo} />

        {/* Classic Caesar 3 Map Orientation Row: Rotate 90° Left · Orient North · Rotate 90° Right */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Rotate map left 90 degrees"
            title="Rotate Map Left 90° ([)"
            data-testid="rotate-map-left"
            onClick={(e) => {
              onRotateMapLeft();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-0.5 rounded-[2px] flex items-center justify-center gap-0.5 text-[10px] font-mono-num font-bold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>90°</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Orient map North"
            title="Orient Map North"
            data-testid="orient-map-north"
            onClick={(e) => {
              onOrientNorth();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-0.5 rounded-[2px] flex items-center justify-center text-[10px] font-display font-bold cursor-pointer"
          >
            N
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Rotate map right 90 degrees"
            title="Rotate Map Right 90° (])"
            data-testid="rotate-map-right"
            onClick={(e) => {
              onRotateMapRight();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-0.5 rounded-[2px] flex items-center justify-center gap-0.5 text-[10px] font-mono-num font-bold cursor-pointer"
          >
            <span>90°</span>
            <RotateCw className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        {/* Classic Utility Strip: Advisors · Empire Map · Rally */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            tabIndex={-1}
            title="Advisors (Tab)"
            onClick={(e) => {
              onOpenAdvisors();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-1 rounded-[2px] flex items-center justify-center gap-1 text-[10px] font-display font-bold cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Curia</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Empire Trade Map"
            data-testid="empire-map-shortcut"
            onClick={(e) => {
              onOpenTradeMap();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-1 rounded-[2px] flex items-center justify-center gap-1 text-[10px] font-display font-bold cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Empire</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Legion Rally Banner"
            onClick={(e) => {
              setOpenGroup(null);
              onSelectTool(activeTool === 'rally' ? 'inspect' : 'rally');
              e.currentTarget.blur();
            }}
            className={`py-1 rounded-[2px] flex items-center justify-center gap-1 text-[10px] font-display font-bold cursor-pointer ${
              activeTool === 'rally' ? 'c3-stone-btn-active' : 'c3-stone-btn'
            }`}
          >
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rally</span>
          </button>
        </div>

        {/* Secondary Tool Strip: Inspect · Pipette · Rotate · Undo */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            tabIndex={-1}
            title="Inspect (Right-click cancels tool)"
            onClick={(e) => {
              setOpenGroup(null);
              onSelectTool('inspect');
              e.currentTarget.blur();
            }}
            className={`py-1 rounded-[2px] flex items-center justify-center cursor-pointer ${
              activeTool === 'inspect' ? 'c3-stone-btn-active' : 'c3-stone-btn'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Copy Building (I)"
            onClick={(e) => {
              setOpenGroup(null);
              onSelectTool(activeTool === 'pipette' ? 'inspect' : 'pipette');
              e.currentTarget.blur();
            }}
            className={`py-1 rounded-[2px] flex items-center justify-center cursor-pointer ${
              activeTool === 'pipette' ? 'c3-stone-btn-active' : 'c3-stone-btn'
            }`}
          >
            <Pipette className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Rotate (R)"
            onClick={(e) => {
              onRotate();
              e.currentTarget.blur();
            }}
            className="c3-stone-btn py-1 rounded-[2px] flex items-center justify-center cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            onClick={(e) => {
              onUndo();
              e.currentTarget.blur();
            }}
            className={`py-1 rounded-[2px] flex items-center justify-center ${
              canUndo ? 'c3-stone-btn cursor-pointer' : 'c3-stone-btn opacity-45 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Carved Roman Frieze Divider */}
        <svg viewBox="0 0 180 14" className="w-full h-3.5 block opacity-80" aria-hidden="true">
          <rect x="0" y="0" width="180" height="14" fill="#9c8968" stroke="#66553d" strokeWidth="1" />
          <path
            d="M4 7 H176 M14 2 L19 7 L14 12 M34 2 L39 7 L34 12 M54 2 L59 7 L54 12 M74 2 L79 7 L74 12 M90 3 L94 7 L90 11 L86 7 Z M106 2 L101 7 L106 12 M126 2 L121 7 L126 12 M146 2 L141 7 L146 12 M166 2 L161 7 L166 12"
            stroke="#4d3e2a"
            strokeWidth="1.2"
            fill="none"
          />
        </svg>

        {/* Classic Caesar 3 3-Column Build Pad */}
        <div className="relative">
          <div className="grid grid-cols-3 gap-1">
            {/* Row 1: Direct Caesar 3 Core Tools — Housing Lots · Clear · Road */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="tool-house"
              title="Zone Housing Lots (10 Dn · Drag up to 2 tiles from road)"
              onClick={(e) => {
                setOpenGroup(null);
                setOverlayMenuOpen(false);
                onSelectTool('house');
                e.currentTarget.blur();
              }}
              className={`h-11 rounded-[2px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTool === 'house' ? 'c3-stone-btn-active' : 'c3-stone-btn'
              }`}
            >
              <Home className="w-4 h-4" aria-hidden="true" />
              <span className="text-[9px] font-bold leading-none">Lots</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="tool-demolish"
              title="Clear Land (Drag rectangle)"
              onClick={(e) => {
                setOpenGroup(null);
                setOverlayMenuOpen(false);
                onSelectTool('demolish');
                e.currentTarget.blur();
              }}
              className={`h-11 rounded-[2px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTool === 'demolish' ? 'c3-stone-btn-active' : 'c3-stone-btn'
              }`}
            >
              <Eraser className="w-4 h-4" aria-hidden="true" />
              <span className="text-[9px] font-bold leading-none">Clear</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="tool-road"
              title="Build Road (5 Dn · Drag path)"
              onClick={(e) => {
                setOpenGroup(null);
                setOverlayMenuOpen(false);
                onSelectTool('road');
                e.currentTarget.blur();
              }}
              className={`h-11 rounded-[2px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTool === 'road' ? 'c3-stone-btn-active' : 'c3-stone-btn'
              }`}
            >
              <Waypoints className="w-4 h-4" aria-hidden="true" />
              <span className="text-[9px] font-bold leading-none">Road</span>
            </button>

            {/* Rows 2-4: 9 Caesar 3 Category Buttons */}
            {BUILD_GROUPS.map((grp) => {
              const containsActive =
                activeTool !== 'inspect' &&
                activeTool !== 'demolish' &&
                activeTool !== 'rally' &&
                activeTool !== 'pipette' &&
                grp.items.includes(activeTool);
              const isOpen = openGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  tabIndex={-1}
                  data-testid={`cat-${grp.id}`}
                  title={grp.label}
                  onClick={(e) => {
                    setOverlayMenuOpen(false);
                    setOpenGroup((prev) => (prev === grp.id ? null : grp.id));
                    e.currentTarget.blur();
                  }}
                  className={`h-11 rounded-[2px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    containsActive
                      ? 'c3-stone-btn-active'
                      : isOpen
                        ? 'c3-stone-btn ring-2 ring-[#7a2018] bg-[#d6be96]'
                        : 'c3-stone-btn'
                  }`}
                >
                  {grp.icon}
                  <span className="text-[9px] font-bold leading-none truncate max-w-[54px]">
                    {grp.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Left Flyout Submenu for Open Category */}
          {openGroupDef && (
            <div
              className="absolute right-[188px] top-0 w-[238px] max-h-[64vh] overflow-y-auto roman-scroll roman-panel-elevated rounded-sm p-1.5 flex flex-col gap-1 z-40"
              data-testid="build-flyout"
            >
              <div className="px-2 py-1 border-b border-[#c89d4a]/25 font-display text-[11px] font-semibold text-[#e4bc69] tracking-wider uppercase flex items-center justify-between">
                <span>{openGroupDef.label}</span>
                <span className="text-[10px] text-[#a89a82] font-mono-num">Size · Dn</span>
              </div>

              {openGroupDef.items.map((type) => {
                const def = BUILDINGS[type];
                const isSelected = activeTool === type;
                const archLocked =
                  type === 'triumphal_arch' && triumphalArchesPlaced >= triumphalArchesEarned;
                const affordable = state.denarii >= def.cost && !archLocked;
                const fp = def.footprint ?? 1;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={archLocked}
                    data-testid={`build-item-${type}`}
                    onClick={() => handlePickBuild(type)}
                    className={`w-full px-2.5 py-1.5 rounded-sm text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                      archLocked
                        ? 'opacity-40 cursor-not-allowed text-[#a89a82]'
                        : isSelected
                          ? 'bg-[#8e2424] text-[#f7ebd4] border border-[#e4bc69]/70 cursor-pointer'
                          : 'text-[#e8dcc7] hover:bg-[#2e251b] cursor-pointer'
                    }`}
                  >
                    <span className="font-medium truncate">{def.name}</span>
                    <span className="font-mono-num text-[11px] shrink-0 flex items-center gap-1.5">
                      <span className="text-[#a89a82]">{fp}×{fp}</span>
                      <span className={affordable ? 'text-[#e4bc69]' : 'text-[#e0665e]'}>
                        {archLocked ? 'Locked' : def.cost}
                      </span>
                    </span>
                  </button>
                );
              })}

              {/* Compact Deity selector inside Religion flyout */}
              {openGroupDef.id === 'religion' && (
                <div className="mt-1 pt-1.5 border-t border-[#c89d4a]/25 px-1 flex flex-col gap-1">
                  <div className="text-[10px] text-[#b7aa94] uppercase tracking-wider">Deity</div>
                  <div className="grid grid-cols-5 gap-1">
                    {GOD_IDS.map((gid) => (
                      <button
                        key={gid}
                        type="button"
                        onClick={() => {
                          onSelectTempleGod(gid);
                          onSelectTool('temple');
                        }}
                        className={`py-1 rounded-sm text-[10px] font-medium cursor-pointer ${
                          selectedTempleGod === gid
                            ? 'bg-[#c89d4a] text-[#17120c] font-bold'
                            : 'bg-[#261f17] text-[#d7cab4] hover:bg-[#352b20]'
                        }`}
                      >
                        {GOD_TEMPLATES[gid].name.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Classic Caesar 3 Carved Travertine Stone Relief Column */}
      <div
        className="flex-1 min-h-[72px] my-1.5 border border-[#806e54] bg-gradient-to-b from-[#cbb893] via-[#bda77f] to-[#a9936d] shadow-[inset_0_1px_0_rgba(255,248,230,0.45),inset_0_-1px_0_rgba(52,38,22,0.45)] overflow-hidden flex items-center justify-center"
        aria-hidden="true"
      >
        <svg viewBox="0 0 180 220" className="w-full h-full opacity-55" preserveAspectRatio="xMidYMid slice">
          {/* Fluted marble pilasters */}
          <rect x="6" y="6" width="168" height="208" fill="none" stroke="#6c593e" strokeWidth="1.6" />
          <rect x="11" y="11" width="158" height="198" fill="none" stroke="#efe2c4" strokeWidth="0.9" />
          <g stroke="#7a6648" strokeWidth="1.2" opacity="0.65">
            <line x1="20" y1="16" x2="20" y2="204" />
            <line x1="26" y1="16" x2="26" y2="204" />
            <line x1="154" y1="16" x2="154" y2="204" />
            <line x1="160" y1="16" x2="160" y2="204" />
          </g>
          {/* Sculpted Roman Laurel Wreath & Imperial Eagle Medallion */}
          <circle cx="90" cy="108" r="46" fill="none" stroke="#6d583c" strokeWidth="2.2" />
          <circle cx="90" cy="108" r="40" fill="none" stroke="#eee0c2" strokeWidth="1" strokeDasharray="4,3" />
          {/* Wings */}
          <path d="M90 88 C74 84 58 76 48 64 C52 84 64 96 80 100 Z" fill="#8b7454" stroke="#5f4c33" strokeWidth="1" />
          <path d="M90 88 C106 84 122 76 132 64 C128 84 116 96 100 100 Z" fill="#8b7454" stroke="#5f4c33" strokeWidth="1" />
          {/* Aquila body & shield */}
          <path d="M84 86 L96 86 L99 114 L90 124 L81 114 Z" fill="#7d6748" stroke="#53422b" strokeWidth="1" />
          <circle cx="90" cy="80" r="5" fill="#7d6748" stroke="#53422b" strokeWidth="1" />
          {/* Pediment architrave accents */}
          <path d="M36 32 L90 18 L144 32 Z" fill="none" stroke="#6e5a3e" strokeWidth="1.6" />
          <path d="M36 188 L90 202 L144 188 Z" fill="none" stroke="#6e5a3e" strokeWidth="1.6" />
          {/* SPQR chiselled engraving */}
          <text
            x="90"
            y="142"
            textAnchor="middle"
            fontFamily="Cinzel, Georgia, serif"
            fontSize="11"
            fontWeight="700"
            letterSpacing="3"
            fill="#5e4b31"
          >
            S · P · Q · R
          </text>
        </svg>
      </div>

      {/* Bottom Compact Active Tool Readout (No verbose AI copy!) */}
      <div className="flex flex-col gap-1.5">
        {activeTool === 'rally' && garrisonCohorts.length > 0 && (
          <div className="c3-recess p-1.5 rounded-[2px] flex flex-col gap-1">
            <button
              type="button"
              onClick={() => onSelectCohort(null)}
              className={`w-full text-left px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-num cursor-pointer ${
                selectedCohortId === null ? 'bg-[#c89d4a] text-[#17120c] font-bold' : 'text-[#d7cab4]'
              }`}
            >
              All Legions
            </button>
            {garrisonCohorts.slice(0, 3).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCohort(c.id)}
                className={`w-full text-left px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-num truncate cursor-pointer ${
                  selectedCohortId === c.id ? 'bg-[#8e2424] text-[#f7ebd4]' : 'text-[#d7cab4]'
                }`}
              >
                {c.name} ({c.soldiers})
              </button>
            ))}
          </div>
        )}

        <div className="c3-recess px-2 py-1.5 rounded-[2px] text-[11px] leading-tight">
          {dragPreview && dragPreview.count > 1 ? (
            <div className="flex items-center justify-between font-mono-num">
              <span className="text-[#e4bc69]">
                {dragPreview.tool === 'demolish' ? 'Clear' : BUILDINGS[dragPreview.tool].name} ×{dragPreview.validCount}
              </span>
              {dragPreview.tool !== 'demolish' && (
                <span className={state.denarii >= dragPreview.totalCost ? 'text-[#7ac479]' : 'text-[#f06e65]'}>
                  {dragPreview.totalCost} Dn
                </span>
              )}
            </div>
          ) : activeTool === 'inspect' ? (
            <div className="flex items-center justify-between text-[#c9bba3]">
              <span className="font-display text-[10px] uppercase tracking-wider text-[#e4bc69]">
                Inspect
              </span>
              <span className="font-mono-num text-[10px]">
                Jobs {state.totalWorkforce}/{state.totalJobsRequired}
              </span>
            </div>
          ) : activeTool === 'demolish' || activeTool === 'rally' || activeTool === 'pipette' ? (
            <div className="flex items-center justify-between">
              <span className="font-display text-[10px] uppercase tracking-wider text-[#e4bc69]">
                {activeTool === 'demolish' ? 'Clear' : activeTool === 'rally' ? 'Rally' : 'Copy'}
              </span>
              <span className="text-[10px] text-[#a89a82]">RMB cancel</span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1">
              <span className="text-[#f5ebd6] font-medium truncate">
                {BUILDINGS[activeTool].name}
              </span>
              <span className="font-mono-num text-[10px] text-[#e4bc69] shrink-0">
                {BUILDINGS[activeTool].footprint ?? 1}×{BUILDINGS[activeTool].footprint ?? 1} ·{' '}
                {BUILDINGS[activeTool].cost} Dn
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
