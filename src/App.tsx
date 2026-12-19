import { useCallback, useEffect, useRef, useState } from 'react';
import { AdvisorsModal } from './components/AdvisorsModal';
import { RightCommandBar, type ActiveTool } from './components/RightCommandBar';
import { StatusModal } from './components/StatusModal';
import { TileInspector } from './components/TileInspector';
import { TitleScreen } from './components/TitleScreen';
import { TopRibbon } from './components/TopRibbon';
import {
  RomanSceneController,
  type CameraViewportInfo,
  type DragPreviewSummary,
} from './engine/RomanScene';
import { audioEngine } from './game/audio';
import { BUILDINGS, CAESAR_GIFTS, SCENARIOS } from './game/catalog';
import {
  allocateWorkforce,
  dedicateTemple,
  deleteSaveSlot,
  demolishTile,
  dispatchCampaign,
  donatePersonalFunds,
  fulfillEmperorRequest,
  getNextCareerScenarioId,
  holdFestival,
  isHostileRole,
  listSaveSlots,
  loadCareerProfile,
  loadGameFromSlot,
  openTradeRoute,
  placeBuilding,
  recomputeCityFields,
  recruitCohort,
  requestImperialBailout,
  resolveDilemma,
  saveGameToSlot,
  sendGiftToCaesar,
  setCohortFormation,
  setCohortTarget,
  setRallyPoint,
  setStorageOrder,
  setTradePolicy,
  stepSimulation,
  toggleEdict,
  triggerRaidWave,
  type SaveSlotId,
} from './game/simulation';
import type {
  AdvisorTab,
  BuildingCategory,
  BuildingEntity,
  BuildingType,
  CampaignPosture,
  CareerProfile,
  CohortEntity,
  CohortType,
  EdictId,
  FormationType,
  GameState,
  GodId,
  LightingMood,
  OverlayMode,
  ResourceId,
  SandboxConfig,
  StorageOrder,
  TradePolicyMode,
  WalkerEntity,
} from './game/types';
import { createInitialGameState, tileIndex } from './game/worldGen';

interface UndoSnapshot {
  label: string;
  denariiBefore: number;
  denariiDelta: number;
  buildings: BuildingEntity[];
  cohorts: CohortEntity[];
  walkers: WalkerEntity[];
  stockpile: Record<ResourceId, number>;
  tileBuildingIds: (string | null)[];
  tileHasAqueduct: boolean[];
  nativeHarmony: number;
  triumphalArchesEarned: number;
}

const MAX_UNDO_STEPS = 15;

function captureUndoSnapshot(state: GameState, label: string): UndoSnapshot {
  return {
    label,
    denariiBefore: state.denarii,
    denariiDelta: 0,
    buildings: state.buildings.map((b) => ({
      ...b,
      foodTypes: b.foodTypes ? [...b.foodTypes] : [],
      localInventory: b.localInventory ? { ...b.localInventory } : undefined,
      storageOrders: b.storageOrders ? { ...b.storageOrders } : undefined,
    })),
    cohorts: state.cohorts.map((c) => ({
      ...c,
      targetPos: c.targetPos ? { ...c.targetPos } : null,
    })),
    walkers: state.walkers.map((w) => ({ ...w })),
    stockpile: { ...state.stockpile },
    tileBuildingIds: state.tiles.map((t) => t.buildingId),
    tileHasAqueduct: state.tiles.map((t) => Boolean(t.hasAqueduct)),
    nativeHarmony: state.nativeHarmony ?? 55,
    triumphalArchesEarned: state.triumphalArchesEarned ?? 0,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<RomanSceneController | null>(null);

  const [scenarioId, setScenarioId] = useState<string>('tarraco');
  const stateRef = useRef<GameState>(
    (() => {
      const s = createInitialGameState('tarraco');
      recomputeCityFields(s);
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        s.screen = 'playing';
      }
      return s;
    })(),
  );

  const [, setHudTick] = useState(0);
  const hudTimerRef = useRef(0);

  const [activeTool, setActiveTool] = useState<ActiveTool>('inspect');
  const activeToolRef = useRef<ActiveTool>('inspect');
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);
  const [overlay, setOverlay] = useState<OverlayMode>('none');
  const overlayRef = useRef<OverlayMode>('none');
  const [lightingMood, setLightingMood] = useState<LightingMood>('golden');
  const lightingMoodRef = useRef<LightingMood>('golden');
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(null);
  const orderingCohortIdRef = useRef<string | null>(null);
  const [selectedTile, setSelectedTile] = useState<{ x: number; z: number } | null>(null);
  const [selectedWalkerId, setSelectedWalkerId] = useState<string | null>(null);
  const [selectedTempleGod, setSelectedTempleGod] = useState<GodId>('jupiter');
  const selectedTempleGodRef = useRef<GodId>('jupiter');
  const [advisorsOpen, setAdvisorsOpen] = useState(false);
  const [advisorTab, setAdvisorTab] = useState<AdvisorTab>('chief');
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [savedSlotMessage, setSavedSlotMessage] = useState<string | null>(null);
  const [savedSlotIsError, setSavedSlotIsError] = useState(false);
  const [saveSlots, setSaveSlots] = useState(() => listSaveSlots());
  const [careerProfile, setCareerProfile] = useState<CareerProfile>(() => loadCareerProfile());
  const [dragPreview, setDragPreview] = useState<DragPreviewSummary | null>(null);
  const [viewport, setViewport] = useState<CameraViewportInfo | null>(null);
  const undoStackRef = useRef<UndoSnapshot[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const syncBodyState = useCallback((st: GameState) => {
    const mapped =
      st.screen === 'victory' || st.screen === 'defeat' ? 'gameover' : st.screen;
    document.body.dataset.state = mapped;
  }, []);

  const refreshHud = useCallback(() => {
    syncBodyState(stateRef.current);
    setHudTick((v) => v + 1);
  }, [syncBodyState]);

  const pushUndo = useCallback((snap: UndoSnapshot, currentDenarii?: number) => {
    if (currentDenarii !== undefined) {
      snap.denariiDelta = currentDenarii - snap.denariiBefore;
    }
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setUndoCount(undoStackRef.current.length);
  }, []);

  const clearUndo = useCallback(() => {
    undoStackRef.current = [];
    setUndoCount(0);
  }, []);

  const handleUndo = useCallback(() => {
    const st = stateRef.current;
    if (st.screen !== 'playing' || undoStackRef.current.length === 0) return;
    const snap = undoStackRef.current.pop()!;
    setUndoCount(undoStackRef.current.length);
    // Reverse only this action's treasury delta so taxes/trade/wages since then are preserved
    st.denarii -= snap.denariiDelta;
    st.buildings = snap.buildings;
    st.cohorts = snap.cohorts;
    st.walkers = snap.walkers;
    st.stockpile = { ...snap.stockpile };
    st.nativeHarmony = snap.nativeHarmony;
    st.triumphalArchesEarned = snap.triumphalArchesEarned;
    for (let i = 0; i < st.tiles.length; i++) {
      st.tiles[i].buildingId = snap.tileBuildingIds[i] ?? null;
      st.tiles[i].hasAqueduct = snap.tileHasAqueduct[i] ?? false;
    }
    recomputeCityFields(st);
    allocateWorkforce(st);
    audioEngine.playUndo();
    showToast(`Undid: ${snap.label}`);
    sceneRef.current?.syncBuildings(st);
    refreshHud();
  }, [refreshHud, showToast]);

  const selectCohort = useCallback((cohortId: string | null) => {
    orderingCohortIdRef.current = cohortId;
    setSelectedCohortId(cohortId);
  }, []);

  const selectTool = useCallback((tool: ActiveTool) => {
    activeToolRef.current = tool;
    setActiveTool(tool);
    if (tool !== 'inspect') {
      setSelectedTile(null);
      setSelectedWalkerId(null);
    }
    if (tool !== 'rally') {
      orderingCohortIdRef.current = null;
      setSelectedCohortId(null);
    }
  }, []);

  const handleRightClickDeselect = useCallback(() => {
    if (activeToolRef.current !== 'inspect') {
      selectTool('inspect');
    } else {
      setSelectedTile(null);
      setSelectedWalkerId(null);
    }
  }, [selectTool]);

  const selectTempleGod = useCallback((god: GodId) => {
    selectedTempleGodRef.current = god;
    setSelectedTempleGod(god);
  }, []);

  const rotateTool = useCallback(() => {
    rotationRef.current = (rotationRef.current + 1) % 4;
    setRotation(rotationRef.current);
  }, []);

  const selectOverlay = useCallback((mode: OverlayMode) => {
    overlayRef.current = mode;
    setOverlay(mode);
  }, []);

  const handleWalkerClick = useCallback(
    (walkerId: string) => {
      const st = stateRef.current;
      const w = st.walkers.find((x) => x.id === walkerId);
      if (w && w.role === 'legionary' && w.cohortId) {
        const coh = st.cohorts.find((c) => c.id === w.cohortId && c.status === 'garrison');
        if (coh) {
          selectTool('rally');
          selectCohort(coh.id);
          showToast(`${coh.name} selected`);
          return;
        }
      }
      setSelectedTile(null);
      setSelectedWalkerId(walkerId);
    },
    [selectCohort, selectTool, showToast],
  );

  const handleTileClick = useCallback(
    (x: number, z: number) => {
      const st = stateRef.current;
      if (st.screen !== 'playing') return;
      const tool = activeToolRef.current;

      if (tool === 'inspect') {
        setSelectedWalkerId(null);
        setSelectedTile({ x, z });
        return;
      }

      if (tool === 'pipette') {
        const tile = st.tiles[tileIndex(x, z, st.gridSize)];
        const b = tile?.buildingId ? st.buildings.find((item) => item.id === tile.buildingId) : null;
        if (b && BUILDINGS[b.type].buildable !== false) {
          audioEngine.playPipette();
          if (b.type === 'temple' && b.dedicatedGod) {
            selectTempleGod(b.dedicatedGod);
          }
          selectTool(b.type);
          showToast(`Picked ${BUILDINGS[b.type].name}`);
        }
        return;
      }

      if (tool === 'demolish') {
        const snap = captureUndoSnapshot(st, 'Clear');
        const res = demolishTile(st, x, z);
        if (res.ok) {
          pushUndo(snap, st.denarii);
          audioEngine.playDemolish();
          showToast(`Cleared (+${res.refund} Dn)`);
          sceneRef.current?.syncBuildings(st);
          refreshHud();
        }
        return;
      }

      if (tool === 'rally') {
        if (orderingCohortIdRef.current) {
          const cid = orderingCohortIdRef.current;
          setCohortTarget(st, cid, x, z);
          audioEngine.playHorn();
          const coh = st.cohorts.find((c) => c.id === cid);
          showToast(`${coh?.name ?? 'Cohort'} → (${x}, ${z})`);
        } else {
          setRallyPoint(st, x, z);
          audioEngine.playHorn();
          showToast(`Rally → (${x}, ${z})`);
        }
        sceneRef.current?.syncBuildings(st);
        refreshHud();
        return;
      }

      const snap = captureUndoSnapshot(st, BUILDINGS[tool].name);
      const res = placeBuilding(
        st,
        tool,
        x,
        z,
        rotationRef.current,
        tool === 'temple' ? selectedTempleGodRef.current : undefined,
      );
      if (res.ok) {
        pushUndo(snap, st.denarii);
        audioEngine.playBuild();
        sceneRef.current?.syncBuildings(st);
        refreshHud();
      } else if (res.reason) {
        showToast(res.reason);
      }
    },
    [pushUndo, refreshHud, selectTempleGod, selectTool, showToast],
  );

  const handleBatchPlaceTiles = useCallback(
    (tiles: { x: number; z: number }[]) => {
      const st = stateRef.current;
      const tool = activeToolRef.current;
      if (
        st.screen !== 'playing' ||
        tool === 'inspect' ||
        tool === 'demolish' ||
        tool === 'rally' ||
        tool === 'pipette'
      ) {
        return;
      }
      const snap = captureUndoSnapshot(st, BUILDINGS[tool].name);
      let placed = 0;
      for (const pt of tiles) {
        const res = placeBuilding(
          st,
          tool,
          pt.x,
          pt.z,
          rotationRef.current,
          tool === 'temple' ? selectedTempleGodRef.current : undefined,
        );
        if (res.ok) placed += 1;
      }
      if (placed > 0) {
        pushUndo(snap, st.denarii);
        audioEngine.playBuild();
        showToast(`${placed}× ${BUILDINGS[tool].name}`);
        sceneRef.current?.syncBuildings(st);
        refreshHud();
      }
    },
    [pushUndo, refreshHud, showToast],
  );

  const handleDemolishTiles = useCallback(
    (tiles: { x: number; z: number }[]) => {
      const st = stateRef.current;
      if (st.screen !== 'playing') return;
      const snap = captureUndoSnapshot(st, 'Clear Area');
      let cleared = 0;
      let totalRefund = 0;
      for (const pt of tiles) {
        const res = demolishTile(st, pt.x, pt.z);
        if (res.ok) {
          cleared += 1;
          totalRefund += res.refund;
        }
      }
      if (cleared > 0) {
        pushUndo(snap, st.denarii);
        audioEngine.playDemolish();
        showToast(`Cleared ${cleared} (+${totalRefund} Dn)`);
        sceneRef.current?.syncBuildings(st);
        refreshHud();
      }
    },
    [pushUndo, refreshHud, showToast],
  );

  // Mount Three.js scene ONCE in isolated ref container
  useEffect(() => {
    syncBodyState(stateRef.current);
    if (!canvasMountRef.current) return;
    const ctrl = new RomanSceneController(canvasMountRef.current, {
      getState: () => stateRef.current,
      getTool: () => activeToolRef.current,
      getRotation: () => rotationRef.current,
      getOverlay: () => overlayRef.current,
      getLightingMood: () => lightingMoodRef.current,
      getTempleGod: () => selectedTempleGodRef.current,
      onTileClick: handleTileClick,
      onBatchPlaceTiles: handleBatchPlaceTiles,
      onDemolishTiles: handleDemolishTiles,
      onWalkerClick: handleWalkerClick,
      onRightClick: handleRightClickDeselect,
      onDragPreviewChange: setDragPreview,
      onViewportChange: setViewport,
      onStep: (dt) => {
        const st = stateRef.current;
        const prevScreen = st.screen;
        const prevHostiles = st.walkers.filter((w) => isHostileRole(w.role)).length;
        const prevFires = st.buildings.filter((b) => b.onFire).length;
        stepSimulation(st, dt);
        const nowHostiles = st.walkers.filter((w) => isHostileRole(w.role)).length;
        const nowFires = st.buildings.filter((b) => b.onFire).length;
        if (nowHostiles > prevHostiles) {
          audioEngine.playHorn();
        } else if (nowFires > prevFires) {
          audioEngine.playAlarm();
        }
        if (st.screen !== prevScreen) {
          if (st.screen === 'victory') {
            audioEngine.playFanfare();
            // Victory is already recorded inside stepMonthlyCycle; just refresh the cached profile
            setCareerProfile(loadCareerProfile());
          }
          refreshHud();
          return;
        }
        hudTimerRef.current += dt;
        if (hudTimerRef.current >= 0.25) {
          hudTimerRef.current = 0;
          setHudTick((v) => v + 1);
        }
      },
    });
    sceneRef.current = ctrl;
    return () => {
      ctrl.dispose();
      sceneRef.current = null;
    };
  }, [
    handleBatchPlaceTiles,
    handleDemolishTiles,
    handleRightClickDeselect,
    handleTileClick,
    handleWalkerClick,
    refreshHud,
    syncBodyState,
  ]);

  const startGame = useCallback(() => {
    const st = stateRef.current;
    st.screen = 'playing';
    st.speed = 1;
    audioEngine.startAmbient();
    syncBodyState(st);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    sceneRef.current?.resetCamera();
    refreshHud();
  }, [refreshHud, syncBodyState]);

  const resetScenario = useCallback(
    (scId: string, autoPlay: boolean, sandboxConfig?: SandboxConfig) => {
      setScenarioId(scId);
      const next = createInitialGameState(scId, sandboxConfig);
      recomputeCityFields(next);
      next.screen = autoPlay ? 'playing' : 'title';
      stateRef.current = next;
      clearUndo();
      setSelectedTile(null);
      setSelectedWalkerId(null);
      setAdvisorsOpen(false);
      selectTool('inspect');
      sceneRef.current?.syncBuildings(next);
      sceneRef.current?.resetCamera();
      if (autoPlay) audioEngine.startAmbient();
      refreshHud();
    },
    [clearUndo, refreshHud, selectTool],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = stateRef.current;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (st.screen === 'title') {
        // Enter/Space on the Title Screen is handled inside TitleScreen so it respects the active tab
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        if (st.screen === 'playing') setAdvisorsOpen((v) => !v);
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (advisorsOpen) {
          setAdvisorsOpen(false);
        } else if (selectedTile || selectedWalkerId) {
          setSelectedTile(null);
          setSelectedWalkerId(null);
        } else if (activeToolRef.current !== 'inspect') {
          selectTool('inspect');
        } else if (st.screen === 'playing') {
          st.screen = 'paused';
          refreshHud();
        } else if (st.screen === 'paused') {
          st.screen = 'playing';
          refreshHud();
        }
        return;
      }

      if (st.screen !== 'playing' || advisorsOpen) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        st.speed = st.speed === 0 ? 1 : 0;
        refreshHud();
      } else if (e.code === 'KeyI') {
        selectTool(activeToolRef.current === 'pipette' ? 'inspect' : 'pipette');
      } else if (e.code === 'KeyR') {
        rotateTool();
      } else if (e.code === 'BracketLeft') {
        sceneRef.current?.rotateCameraStep(-1);
      } else if (e.code === 'BracketRight') {
        sceneRef.current?.rotateCameraStep(1);
      } else if (e.code === 'KeyM') {
        audioEngine.setMuted(!audioEngine.muted);
        setMuted(audioEngine.muted);
      } else if (e.code === 'KeyP') {
        st.screen = 'paused';
        refreshHud();
      } else if (e.key >= '1' && e.key <= '9') {
        const match = Object.values(BUILDINGS).find((b) => b.hotkey === e.key && b.buildable !== false);
        if (match) selectTool(match.type as BuildingType);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advisorsOpen, handleUndo, refreshHud, rotateTool, selectTool, selectedTile, selectedWalkerId]);

  // Periodic Imperial Autosave & unload safeguard (only when player has built a real settlement)
  useEffect(() => {
    let warnedQuota = false;
    const performAutosave = () => {
      const cur = stateRef.current;
      if (cur.screen !== 'playing' || cur.simTime < 10) return;
      if (!cur.buildings.some((b) => b.type !== 'road')) return;
      const ok = saveGameToSlot(cur, 'autosave', 'Imperial Autosave');
      if (ok) {
        setSaveSlots(listSaveSlots());
      } else if (!warnedQuota) {
        warnedQuota = true;
        showToast('Autosave failed — browser storage is full');
      }
    };
    const intervalId = window.setInterval(performAutosave, 45000);
    window.addEventListener('beforeunload', performAutosave);
    window.addEventListener('pagehide', performAutosave);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', performAutosave);
      window.removeEventListener('pagehide', performAutosave);
    };
  }, [showToast]);

  const st = stateRef.current;
  const nextScenarioId = getNextCareerScenarioId(st.scenarioId);
  const nextScenarioName = nextScenarioId
    ? SCENARIOS.find((s) => s.id === nextScenarioId)?.name ?? null
    : null;
  const garrisonCohorts = st.cohorts
    .filter((c) => c.status === 'garrison' && c.soldiers > 0)
    .map((c) => ({ id: c.id, name: c.name, soldiers: c.soldiers, maxSoldiers: c.maxSoldiers }));

  // Keep rotation referenced cleanly
  void rotation;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#15120e]">
      {/* Isolated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="roman-webgl-canvas"
        className="absolute inset-0 w-full h-full"
      />

      {/* Title Screen */}
      {st.screen === 'title' && (
        <TitleScreen
          selectedScenarioId={scenarioId}
          onSelectScenario={(id) => resetScenario(id, false)}
          onStart={startGame}
          onStartSandbox={(cfg) => {
            const baseId =
              cfg.biome === 'northern'
                ? 'lutetia'
                : cfg.biome === 'arid'
                  ? 'alexandria_nova'
                  : 'tarraco';
            resetScenario(baseId, true, cfg);
          }}
          careerProfile={careerProfile}
          saveSlots={saveSlots}
          onLoadSlot={(slotId: SaveSlotId) => {
            const loaded = loadGameFromSlot(slotId);
            if (loaded) {
              loaded.screen = 'playing';
              recomputeCityFields(loaded);
              stateRef.current = loaded;
              clearUndo();
              setScenarioId(loaded.scenarioId);
              sceneRef.current?.syncBuildings(loaded);
              sceneRef.current?.resetCamera();
              audioEngine.startAmbient();
              refreshHud();
            }
          }}
        />
      )}

      {/* Active Playing HUD (Authentic Caesar 3 Slim Top Bar + Right Command Sidebar) */}
      {st.screen !== 'title' && (
        <>
          <TopRibbon
            state={st}
            lightingMood={lightingMood}
            muted={muted}
            onSetSpeed={(sp) => {
              st.speed = sp;
              refreshHud();
            }}
            onCycleLighting={() => {
              const order: LightingMood[] = ['golden', 'noon', 'dusk'];
              const next = order[(order.indexOf(lightingMoodRef.current) + 1) % order.length];
              lightingMoodRef.current = next;
              setLightingMood(next);
            }}
            onOpenAdvisors={() => setAdvisorsOpen(true)}
            onOpenTradeMap={() => {
              setAdvisorTab('trade');
              setAdvisorsOpen(true);
            }}
            onToggleMute={() => {
              audioEngine.setMuted(!audioEngine.muted);
              setMuted(audioEngine.muted);
            }}
            onOpenPause={() => {
              st.screen = 'paused';
              refreshHud();
            }}
          />

          {toast && !advisorsOpen && (
            <div className="fixed top-12 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3.5 py-1 rounded-sm roman-panel text-xs font-medium text-[#e4bc69]">
              {toast}
            </div>
          )}

          {!advisorsOpen && st.screen === 'playing' && (
            <TileInspector
              state={st}
              selectedTile={selectedTile}
              selectedWalkerId={selectedWalkerId}
              onClose={() => {
                setSelectedTile(null);
                setSelectedWalkerId(null);
              }}
              onDemolish={(x, z) => {
                const snap = captureUndoSnapshot(st, 'Clear');
                const res = demolishTile(st, x, z);
                if (res.ok) {
                  pushUndo(snap, st.denarii);
                  audioEngine.playDemolish();
                  setSelectedTile(null);
                  showToast(`Cleared (+${res.refund} Dn)`);
                  sceneRef.current?.syncBuildings(st);
                  refreshHud();
                }
              }}
              onDedicateTemple={(buildingId, godId) => {
                if (dedicateTemple(st, buildingId, godId)) {
                  audioEngine.playBuild();
                  sceneRef.current?.syncBuildings(st);
                  showToast(`Temple → ${st.gods[godId].name}`);
                  refreshHud();
                }
              }}
              onSetStorageOrder={(buildingId: string, res: ResourceId, order: StorageOrder) => {
                if (setStorageOrder(st, buildingId, res, order)) {
                  refreshHud();
                }
              }}
            />
          )}

          {!advisorsOpen && st.screen === 'playing' && (
            <RightCommandBar
              state={st}
              viewport={viewport}
              activeTool={activeTool}
              overlay={overlay}
              selectedTempleGod={selectedTempleGod}
              dragPreview={dragPreview}
              canUndo={undoCount > 0}
              garrisonCohorts={garrisonCohorts}
              selectedCohortId={selectedCohortId}
              onSelectTool={selectTool}
              onSetOverlay={selectOverlay}
              onSelectTempleGod={selectTempleGod}
              onSelectCohort={selectCohort}
              onPanTo={(gx, gz) => {
                sceneRef.current?.focusOnWorld(gx, gz);
              }}
              onOpenAdvisors={() => setAdvisorsOpen(true)}
              onOpenTradeMap={() => {
                setAdvisorTab('trade');
                setAdvisorsOpen(true);
              }}
              onUndo={handleUndo}
              onRotate={rotateTool}
              onRotateMapLeft={() => sceneRef.current?.rotateCameraStep(-1)}
              onOrientNorth={() => sceneRef.current?.orientNorth()}
              onRotateMapRight={() => sceneRef.current?.rotateCameraStep(1)}
            />
          )}

          {/* Imperial Curia Advisors Modal */}
          {advisorsOpen && (
            <AdvisorsModal
              state={st}
              activeTab={advisorTab}
              onSelectTab={setAdvisorTab}
              onClose={() => setAdvisorsOpen(false)}
              feedbackMsg={toast}
              onSetTaxRate={(rate) => {
                st.taxRate = rate;
                refreshHud();
              }}
              onSetWageRate={(rate) => {
                st.wageRate = rate;
                refreshHud();
              }}
              onSetSectorPriority={(cat: BuildingCategory, prio: number) => {
                st.sectorPriority[cat] = prio;
                allocateWorkforce(st);
                refreshHud();
              }}
              onOpenTradeRoute={(cityId) => {
                const res = openTradeRoute(st, cityId);
                if (res.ok) {
                  audioEngine.playCoin();
                  showToast('Trade Route Opened');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onSetTradePolicy={(res: ResourceId, mode: TradePolicyMode, threshold?: number) => {
                setTradePolicy(st, res, mode, threshold);
                refreshHud();
              }}
              onRecruitCohort={(fortId: string, type: CohortType) => {
                const res = recruitCohort(st, fortId, type);
                if (res.ok) {
                  audioEngine.playHorn();
                  showToast('Cohort Raised');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onSetCohortFormation={(cohortId: string, formation: FormationType) => {
                setCohortFormation(st, cohortId, formation);
                refreshHud();
              }}
              onOrderCohortTarget={(cohortId: string) => {
                setAdvisorsOpen(false);
                selectTool('rally');
                selectCohort(cohortId);
              }}
              onDispatchCampaign={(campaignId: string, cohortIds: string[], posture: CampaignPosture) => {
                const res = dispatchCampaign(st, campaignId, cohortIds, posture);
                if (res.ok) {
                  audioEngine.playHorn();
                  showToast('Expedition Dispatched');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onFulfillRequest={(requestId: string) => {
                const res = fulfillEmperorRequest(st, requestId);
                if (res.ok) {
                  audioEngine.playFanfare();
                  showToast('Tribute Sent');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onHoldFestival={(godId: GodId) => {
                const res = holdFestival(st, godId);
                if (res.ok) {
                  audioEngine.playFanfare();
                  showToast(`Festival for ${st.gods[godId].name}`);
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onToggleEdict={(edictId: EdictId) => {
                const res = toggleEdict(st, edictId);
                if (res.ok) {
                  audioEngine.playBuild();
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onSetGovernorSalary={(salary: number) => {
                st.governorSalary = salary;
                refreshHud();
              }}
              onSendGift={(giftId: (typeof CAESAR_GIFTS)[number]['id']) => {
                const res = sendGiftToCaesar(st, giftId);
                if (res.ok) {
                  audioEngine.playFanfare();
                  showToast('Gift Sent to Caesar');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onDonatePersonal={(amount: number) => {
                const res = donatePersonalFunds(st, amount);
                if (res.ok) {
                  audioEngine.playCoin();
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onRequestBailout={() => {
                const res = requestImperialBailout(st);
                if (res.ok) {
                  audioEngine.playCoin();
                  showToast('+1,200 Dn Bailout');
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onResolveDilemma={(choiceId: string) => {
                const res = resolveDilemma(st, choiceId);
                if (res.ok) {
                  audioEngine.playBuild();
                } else if (res.reason) {
                  showToast(res.reason);
                }
                refreshHud();
              }}
              onPanToTile={(x: number, z: number) => {
                setAdvisorsOpen(false);
                selectTool('inspect');
                setSelectedWalkerId(null);
                setSelectedTile({ x, z });
                sceneRef.current?.focusOnWorld(x, z);
                refreshHud();
              }}
              onSelectRallyMode={() => {
                setAdvisorsOpen(false);
                selectTool('rally');
                selectCohort(null);
              }}
              onTriggerRaid={() => {
                triggerRaidWave(st);
                audioEngine.playHorn();
                setAdvisorsOpen(false);
                showToast('Raiders Sighted');
                refreshHud();
              }}
            />
          )}

          {/* Pause / Victory / Defeat Status Modal */}
          <StatusModal
            state={st}
            saveSlots={saveSlots}
            careerProfile={careerProfile}
            nextScenarioName={nextScenarioName}
            savedSlotMessage={savedSlotMessage}
            savedSlotIsError={savedSlotIsError}
            onResume={() => {
              st.screen = 'playing';
              setSavedSlotMessage(null);
              setSavedSlotIsError(false);
              refreshHud();
            }}
            onSaveSlot={(slotId: SaveSlotId) => {
              if (saveGameToSlot(st, slotId)) {
                setSaveSlots(listSaveSlots());
                setSavedSlotIsError(false);
                setSavedSlotMessage(`Saved ${slotId.replace('slot_', 'Slot ')}`);
              } else {
                setSavedSlotIsError(true);
                setSavedSlotMessage('Storage full — delete an older save slot');
                showToast('Save failed: browser storage quota exceeded');
              }
            }}
            onLoadSlot={(slotId: SaveSlotId) => {
              const loaded = loadGameFromSlot(slotId);
              if (loaded) {
                loaded.screen = 'playing';
                recomputeCityFields(loaded);
                stateRef.current = loaded;
                clearUndo();
                setScenarioId(loaded.scenarioId);
                setSavedSlotMessage(null);
                setSavedSlotIsError(false);
                sceneRef.current?.syncBuildings(loaded);
                sceneRef.current?.resetCamera();
                refreshHud();
              } else {
                setSavedSlotIsError(true);
                setSavedSlotMessage('Could not load corrupted save');
                showToast('Failed to load save slot');
              }
            }}
            onDeleteSlot={(slotId: SaveSlotId) => {
              deleteSaveSlot(slotId);
              setSaveSlots(listSaveSlots());
              setSavedSlotIsError(false);
              setSavedSlotMessage('Deleted');
            }}
            onRestart={() => resetScenario(scenarioId, true, st.sandboxConfig)}
            onTitle={() => {
              setSaveSlots(listSaveSlots());
              resetScenario(scenarioId, false);
            }}
            onContinueAfterVictory={() => {
              st.victoryAchieved = true;
              st.endSummary = undefined;
              st.screen = 'playing';
              refreshHud();
            }}
            onAdvanceNextProvince={
              nextScenarioId ? () => resetScenario(nextScenarioId, true) : undefined
            }
          />
        </>
      )}
    </div>
  );
}
