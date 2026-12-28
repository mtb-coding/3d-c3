import React, { useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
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
import { BUILDINGS, COHORT_SPECS, GOD_TEMPLATES } from '../game/catalog';
import type { BuildingType, CohortType, GameState, GodId, OverlayMode } from '../game/types';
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

type BuildLeafEntry =
  | { kind: 'building'; type: BuildingType }
  | { kind: 'temple_god'; god: GodId };

type BuildMenuEntry =
  | BuildLeafEntry
  | { kind: 'submenu'; id: string; label: string; items: BuildLeafEntry[] };

interface RightCommandBarProps {
  state: GameState;
  viewport: CameraViewportInfo | null;
  activeTool: ActiveTool;
  overlay: OverlayMode;
  selectedTempleGod: GodId;
  dragPreview: DragPreviewSummary | null;
  canUndo: boolean;
  garrisonCohorts: { id: string; name: string; type: CohortType; soldiers: number; maxSoldiers: number }[];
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

const GOD_ACCENT: Record<GodId, { dot: string; tag: string }> = {
  ceres: { dot: '#d9a441', tag: 'Harvest' },
  mercury: { dot: '#4d9fd6', tag: 'Trade' },
  mars: { dot: '#c8423a', tag: 'War' },
  venus: { dot: '#b65b8c', tag: 'Love' },
  jupiter: { dot: '#e8c45a', tag: 'Empire' },
};

const b = (type: BuildingType): BuildLeafEntry => ({ kind: 'building', type });
const t = (god: GodId): BuildLeafEntry => ({ kind: 'temple_god', god });

const BUILD_GROUPS: {
  id: BuildGroupId;
  label: string;
  icon: React.ReactNode;
  entries: BuildMenuEntry[];
}[] = [
  {
    id: 'water',
    label: 'Water',
    icon: <Droplets className="w-4 h-4" />,
    entries: [b('reservoir'), b('aqueduct'), b('fountain'), b('well')],
  },
  {
    id: 'health',
    label: 'Health',
    icon: <HeartPulse className="w-4 h-4" />,
    entries: [b('barber'), b('bathhouse'), b('clinic'), b('hospital')],
  },
  {
    id: 'religion',
    label: 'Religion',
    icon: <Flame className="w-4 h-4" />,
    entries: [
      {
        kind: 'submenu',
        id: 'small_temples',
        label: 'Small Temples',
        items: [t('ceres'), t('mercury'), t('mars'), t('venus'), t('jupiter')],
      },
      b('oracle'),
    ],
  },
  {
    id: 'education',
    label: 'Education',
    icon: <GraduationCap className="w-4 h-4" />,
    entries: [b('school'), b('academy')],
  },
  {
    id: 'entertainment',
    label: 'Amusement',
    icon: <Theater className="w-4 h-4" />,
    entries: [
      {
        kind: 'submenu',
        id: 'venues',
        label: 'Venues',
        items: [b('theater'), b('amphitheater'), b('colosseum'), b('hippodrome')],
      },
      {
        kind: 'submenu',
        id: 'schools_stables',
        label: 'Schools & Stables',
        items: [b('actor_colony'), b('gladiator_school'), b('lion_house'), b('chariot_maker')],
      },
    ],
  },
  {
    id: 'civic',
    label: 'Civic',
    icon: <Landmark className="w-4 h-4" />,
    entries: [
      {
        kind: 'submenu',
        id: 'government',
        label: 'Government',
        items: [b('forum'), b('senate'), b('governor_villa')],
      },
      {
        kind: 'submenu',
        id: 'bridges',
        label: 'Bridges',
        items: [b('low_bridge'), b('bridge'), b('covered_bridge')],
      },
      {
        kind: 'submenu',
        id: 'beautification',
        label: 'Beautification',
        items: [b('plaza'), b('garden'), b('monument'), b('triumphal_arch')],
      },
      b('roadblock'),
    ],
  },
  {
    id: 'industry',
    label: 'Industry',
    icon: <Hammer className="w-4 h-4" />,
    entries: [
      {
        kind: 'submenu',
        id: 'farms',
        label: 'Farms & Fishing',
        items: [
          b('wheat_farm'),
          b('fruit_orchard'),
          b('pig_farm'),
          b('olive_grove'),
          b('vineyard'),
          b('fishing_wharf'),
        ],
      },
      {
        kind: 'submenu',
        id: 'raw_materials',
        label: 'Raw Materials',
        items: [b('clay_pit'), b('iron_mine'), b('marble_quarry'), b('timber_yard')],
      },
      {
        kind: 'submenu',
        id: 'workshops',
        label: 'Workshops',
        items: [
          b('bakery'),
          b('pottery_workshop'),
          b('furniture_workshop'),
          b('oil_press'),
          b('winery'),
          b('weaponsmith'),
        ],
      },
    ],
  },
  {
    id: 'trade',
    label: 'Commerce',
    icon: <Store className="w-4 h-4" />,
    entries: [b('market'), b('granary'), b('warehouse'), b('harbor')],
  },
  {
    id: 'security',
    label: 'Security',
    icon: <Shield className="w-4 h-4" />,
    entries: [
      b('prefecture'),
      b('engineer_post'),
      b('mission_post'),
      {
        kind: 'submenu',
        id: 'fortifications',
        label: 'Fortifications',
        items: [b('wall'), b('gatehouse'), b('watchtower'), b('ballista_tower')],
      },
      {
        kind: 'submenu',
        id: 'legions',
        label: 'Legions',
        items: [b('barracks'), b('fort')],
      },
    ],
  },
];

function entryContainsTool(entry: BuildMenuEntry, tool: ActiveTool): boolean {
  if (entry.kind === 'building') return entry.type === tool;
  if (entry.kind === 'temple_god') return tool === 'temple';
  return entry.items.some((child) => entryContainsTool(child, tool));
}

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
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);

  const triumphalArchesEarned = state.triumphalArchesEarned ?? 0;
  const triumphalArchesPlaced = state.buildings.filter((bldg) => bldg.type === 'triumphal_arch').length;

  const activeOverlayLabel =
    OVERLAY_OPTIONS.find((o) => o.id === overlay)?.label ?? 'Normal View';
  const openGroupDef = BUILD_GROUPS.find((g) => g.id === openGroup) ?? null;
  const activeSubmenu =
    openGroupDef?.entries.find(
      (entry): entry is Extract<BuildMenuEntry, { kind: 'submenu' }> =>
        entry.kind === 'submenu' && entry.id === openSubmenuId,
    ) ?? null;

  const closeBuildMenus = () => {
    setOpenGroup(null);
    setOpenSubmenuId(null);
  };

  const closeMenus = () => {
    closeBuildMenus();
    setOverlayMenuOpen(false);
  };

  const handlePickBuild = (type: BuildingType) => {
    onSelectTool(type);
    closeMenus();
  };

  const handlePickTempleGod = (god: GodId) => {
    onSelectTempleGod(god);
    onSelectTool('temple');
    closeMenus();
  };

  const renderLeafButton = (leaf: BuildLeafEntry) => {
    if (leaf.kind === 'temple_god') {
      const def = BUILDINGS.temple;
      const tmpl = GOD_TEMPLATES[leaf.god];
      const accent = GOD_ACCENT[leaf.god];
      const isSelected = activeTool === 'temple' && selectedTempleGod === leaf.god;
      const affordable = state.denarii >= def.cost;
      const fp = def.footprint ?? 2;
      return (
        <button
          key={`temple-${leaf.god}`}
          type="button"
          data-testid={`build-temple-${leaf.god}`}
          title={`${tmpl.domain} — Blessing: ${tmpl.blessingText}`}
          onClick={() => handlePickTempleGod(leaf.god)}
          className={`w-full px-2.5 py-1.5 rounded-sm text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
            isSelected
              ? 'bg-[#8e2424] text-[#f7ebd4] border border-[#e4bc69]/70'
              : 'text-[#e8dcc7] hover:bg-[#2e251b]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0 border border-black/40"
              style={{ backgroundColor: accent.dot }}
              aria-hidden="true"
            />
            <span className="font-medium truncate">Temple of {tmpl.name}</span>
          </span>
          <span className="font-mono-num text-[11px] shrink-0 flex items-center gap-1.5">
            <span className="text-[#a89a82] text-[10px]">{accent.tag}</span>
            <span className="text-[#a89a82]">{fp}×{fp}</span>
            <span className={affordable ? 'text-[#e4bc69]' : 'text-[#e0665e]'}>{def.cost}</span>
          </span>
        </button>
      );
    }

    const def = BUILDINGS[leaf.type];
    const isSelected = activeTool === leaf.type;
    const archLocked =
      leaf.type === 'triumphal_arch' && triumphalArchesPlaced >= triumphalArchesEarned;
    const affordable = state.denarii >= def.cost && !archLocked;
    const fp = def.footprint ?? 1;
    return (
      <button
        key={leaf.type}
        type="button"
        disabled={archLocked}
        data-testid={`build-item-${leaf.type}`}
        title={def.shortDesc}
        onClick={() => handlePickBuild(leaf.type)}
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
              closeBuildMenus();
              setOverlayMenuOpen((v) => !v);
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
              closeMenus();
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
              closeMenus();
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
              closeMenus();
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
                closeMenus();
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
                closeMenus();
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
              title="Build Road (4 Dn · Drag path)"
              onClick={(e) => {
                closeMenus();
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
              const containsActive = grp.entries.some((entry) =>
                entryContainsTool(entry, activeTool),
              );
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
                    setOpenGroup((prev) => {
                      const next = prev === grp.id ? null : grp.id;
                      setOpenSubmenuId(null);
                      return next;
                    });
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

          {/* Left Flyout Menu for Open Category (with nested Caesar III Submenus) */}
          {openGroupDef && (
            <div
              className="absolute right-[188px] top-0 w-[236px] roman-panel-elevated rounded-sm p-1.5 flex flex-col gap-1 z-40"
              data-testid="build-flyout"
            >
              <div className="px-2 py-1 border-b border-[#c89d4a]/25 font-display text-[11px] font-semibold text-[#e4bc69] tracking-wider uppercase flex items-center justify-between">
                <span>{openGroupDef.label}</span>
                <span className="text-[10px] text-[#a89a82] font-mono-num">
                  {openGroupDef.entries.every((e) => e.kind === 'submenu') ? 'Groups' : 'Size · Dn'}
                </span>
              </div>

              {openGroupDef.entries.map((entry) => {
                if (entry.kind === 'submenu') {
                  const isSubOpen = openSubmenuId === entry.id;
                  const subContainsActive = entryContainsTool(entry, activeTool);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`submenu-${entry.id}`}
                      aria-expanded={isSubOpen}
                      onMouseEnter={() => setOpenSubmenuId(entry.id)}
                      onClick={() => setOpenSubmenuId(entry.id)}
                      className={`w-full px-2.5 py-1.5 rounded-sm text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isSubOpen
                          ? 'bg-[#3b2c1d] text-[#f7ebd4] border border-[#e4bc69]/60'
                          : subContainsActive
                            ? 'bg-[#8e2424]/75 text-[#f7ebd4] border border-[#e4bc69]/50'
                            : 'text-[#e8dcc7] hover:bg-[#2e251b]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronLeft
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                            isSubOpen ? 'text-[#e4bc69] -translate-x-0.5' : 'text-[#b7aa94]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-medium truncate">{entry.label}</span>
                      </span>
                      <span className="font-mono-num text-[10px] text-[#a89a82] shrink-0">
                        {entry.items.length}
                      </span>
                    </button>
                  );
                }

                return (
                  <div
                    key={entry.kind === 'building' ? entry.type : `temple-${entry.god}`}
                    onMouseEnter={() => setOpenSubmenuId(null)}
                  >
                    {renderLeafButton(entry)}
                  </div>
                );
              })}

              {/* Nested Secondary Flyout to the left of the primary flyout */}
              {activeSubmenu && (
                <div
                  className="absolute right-[242px] top-0 w-[252px] roman-panel-elevated rounded-sm p-1.5 flex flex-col gap-1 z-50"
                  data-testid={`submenu-flyout-${activeSubmenu.id}`}
                >
                  <div className="px-2 py-1 border-b border-[#c89d4a]/25 font-display text-[11px] font-semibold text-[#e4bc69] tracking-wider uppercase flex items-center justify-between">
                    <span>{activeSubmenu.label}</span>
                    <span className="text-[10px] text-[#a89a82] font-mono-num">Size · Dn</span>
                  </div>
                  {activeSubmenu.items.map((leaf) => renderLeafButton(leaf))}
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
            {garrisonCohorts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCohort(c.id)}
                className={`w-full text-left px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-num truncate cursor-pointer ${
                  selectedCohortId === c.id ? 'bg-[#8e2424] text-[#f7ebd4]' : 'text-[#d7cab4]'
                }`}
              >
                [{COHORT_SPECS[c.type].shortTag}] {c.name} ({c.soldiers})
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
                {activeTool === 'temple'
                  ? `Temple of ${GOD_TEMPLATES[selectedTempleGod].name}`
                  : BUILDINGS[activeTool].name}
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
