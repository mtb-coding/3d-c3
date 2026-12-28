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
import {
  audioEngine,
  computeNextCityAmbienceDelayMs,
  getBuildingAmbienceVoice,
  pickAmbientCityCue,
  type BuildingAmbienceVoice,
} from './game/audio';
import { BUILDINGS, CAESAR_GIFTS, SCENARIOS } from './game/catalog';
import {
  allocateWorkforce,
  dedicateTemple,
  deleteSaveSlotAsync,
  demolishTile,
  dispatchCampaign,
  donatePersonalFunds,
  exportSaveFileJson,
  fulfillEmperorRequest,
  getNextCareerScenarioId,
  holdFestival,
  importSaveFileJson,
  isCohortSoldierRole,
  isHostileRole,
  listSaveSlots,
  listSaveSlotsAsync,
  loadCareerProfile,
  loadGameFromSlotAsync,
  openTradeRoute,
  placeBuilding,
  recomputeCityFields,
  recruitCohort,
  requestImperialBailout,
  resolveDilemma,
  saveGameToSlot,
  saveGameToSlotAsync,
  sendGiftToCaesar,
  setCohortFormation,
  setCohortTarget,
  setRallyPoint,
  setStorageOrder,
  setTradePolicy,
  stepSimulation,
  toggleEdict,
  toggleRoadblock,
  triggerRaidWave,
  type SaveSlotId,
} from './game/simulation';
import { triggerSaveFileDownload } from './game/saveStorage';
import type {
  AdvisorTab,
  BuildingCategory,
  BuildingType,
  CampaignPosture,
  CareerProfile,
  CohortType,
  EdictId,
  FestivalSize,
  FormationType,
  GameState,
  GodId,
  LightingMood,
  OverlayMode,
  ResourceId,
  SandboxConfig,
  StorageOrder,
  TradePolicyMode,
} from './game/types';
import {
  applyUndoSnapshot,
  captureUndoSnapshot,
  finalizeUndoSnapshot,
  type UndoSnapshot,
} from './game/undo';
import { createInitialGameState, tileIndex } from './game/worldGen';

const MAX_UNDO_STEPS = 15;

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
  const manualRotationRef = useRef(false);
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
  const [muted, setMuted] = useState(() => audioEngine.muted);
  const [volume, setVolume] = useState(() => audioEngine.getVolume());
  const [musicVolume, setMusicVolume] = useState(() => audioEngine.getMusicVolume());
  const [musicTrackIndex, setMusicTrackIndex] = useState(() => audioEngine.getCurrentMusicTrackIndex());
  const [musicTrack, setMusicTrack] = useState(() => audioEngine.getCurrentMusicTrack());
  const lastMusicVolumeRef = useRef(audioEngine.getMusicVolume() > 0 ? audioEngine.getMusicVolume() : 0.75);
  const lastClashMsRef = useRef(0);
  const viewportRef = useRef<CameraViewportInfo | null>(null);
  const cityAmbienceRef = useRef<{
    nextCueAtMs: number;
    lastPlayedByVoice: Map<BuildingAmbienceVoice, number>;
  }>({ nextCueAtMs: 0, lastPlayedByVoice: new Map() });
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

  useEffect(() => {
    const onGestureUnlock = () => {
      audioEngine.unlock();
    };
    const unsubscribeTrack = audioEngine.subscribeMusicTrack((track, index) => {
      setMusicTrack(track);
      setMusicTrackIndex(index);
    });
    window.addEventListener('pointerdown', onGestureUnlock, { passive: true });
    window.addEventListener('keydown', onGestureUnlock, { passive: true });
    return () => {
      unsubscribeTrack();
      window.removeEventListener('pointerdown', onGestureUnlock);
      window.removeEventListener('keydown', onGestureUnlock);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      audioEngine.stopAmbient();
    };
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

  const pushUndo = useCallback((snap: UndoSnapshot, stateAfter: GameState) => {
    finalizeUndoSnapshot(snap, stateAfter);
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
    applyUndoSnapshot(st, snap);
    allocateWorkforce(st);
    recomputeCityFields(st);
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
    if (stateRef.current.screen === 'playing' && activeToolRef.current !== tool) {
      audioEngine.playClick();
    }
    activeToolRef.current = tool;
    setActiveTool(tool);
    manualRotationRef.current = false;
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
    manualRotationRef.current = true;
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
      if (w && isCohortSoldierRole(w.role) && w.cohortId) {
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
        const tile = st.tiles[tileIndex(x, z, st.gridSize)];
        const b = tile?.buildingId ? st.buildings.find((item) => item.id === tile.buildingId) : null;
        if (b) {
          audioEngine.unlock();
          const voice = getBuildingAmbienceVoice(b);
          if (voice && !audioEngine.muted) {
            audioEngine.playBuildingAmbience(voice, { intensity: 0.95, pan: 0 });
            cityAmbienceRef.current.lastPlayedByVoice.set(voice, Date.now());
          }
        }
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
          pushUndo(snap, st);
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
        manualRotationRef.current ? rotationRef.current : undefined,
        tool === 'temple' ? selectedTempleGodRef.current : undefined,
      );
      if (res.ok) {
        pushUndo(snap, st);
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
          manualRotationRef.current ? rotationRef.current : undefined,
          tool === 'temple' ? selectedTempleGodRef.current : undefined,
        );
        if (res.ok) placed += 1;
      }
      if (placed > 0) {
        pushUndo(snap, st);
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
      const isRoadTile = (pt: { x: number; z: number }): boolean => {
        const bid = st.tiles[pt.z * st.gridSize + pt.x]?.buildingId;
        if (!bid) return false;
        const b = st.buildings.find((item) => item.id === bid);
        return Boolean(b && (b.type === 'road' || b.type === 'plaza' || b.type === 'bridge' || b.type === 'roadblock'));
      };
      const orderedTiles = [...tiles].sort((a, b) => Number(isRoadTile(a)) - Number(isRoadTile(b)));
      for (const pt of orderedTiles) {
        const res = demolishTile(st, pt.x, pt.z);
        if (res.ok) {
          cleared += 1;
          totalRefund += res.refund;
        }
      }
      if (cleared > 0) {
        pushUndo(snap, st);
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
      getManualRotation: () => manualRotationRef.current,
      getOverlay: () => overlayRef.current,
      getLightingMood: () => lightingMoodRef.current,
      getTempleGod: () => selectedTempleGodRef.current,
      onTileClick: handleTileClick,
      onBatchPlaceTiles: handleBatchPlaceTiles,
      onDemolishTiles: handleDemolishTiles,
      onWalkerClick: handleWalkerClick,
      onRightClick: handleRightClickDeselect,
      onDragPreviewChange: setDragPreview,
      onViewportChange: (view) => {
        viewportRef.current = view;
        setViewport(view);
      },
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
        } else if (st.screen === 'playing' && st.walkers.some((w) => w.state === 'fighting' && !w.koTimer)) {
          const nowMs = performance.now();
          if (nowMs - lastClashMsRef.current >= 900) {
            lastClashMsRef.current = nowMs;
            audioEngine.playClash();
          }
        }
        if (
          st.screen === 'playing' &&
          st.speed > 0 &&
          !audioEngine.muted &&
          audioEngine.isUnlocked() &&
          !document.hidden
        ) {
          const wallMs = Date.now();
          const amb = cityAmbienceRef.current;
          if (amb.nextCueAtMs === 0) {
            amb.nextCueAtMs = wallMs + 1800 + Math.random() * 1600;
          } else if (wallMs >= amb.nextCueAtMs) {
            if (!audioEngine.canPlayCityAmbience(wallMs)) {
              amb.nextCueAtMs = wallMs + 1400;
            } else {
              const vp = viewportRef.current ?? {
                cx: st.gridSize * 0.5,
                cz: st.gridSize * 0.5,
                span: 28,
              };
              const { cue, visibleEligibleCount } = pickAmbientCityCue(
                st.buildings,
                vp,
                amb.lastPlayedByVoice,
                wallMs,
              );
              if (cue) {
                audioEngine.playBuildingAmbience(cue.voice, {
                  intensity: cue.proximityGain,
                  pan: cue.pan,
                });
                amb.lastPlayedByVoice.set(cue.voice, wallMs);
              }
              amb.nextCueAtMs = wallMs + computeNextCityAmbienceDelayMs(visibleEligibleCount);
            }
          }
        }
        if (st.screen !== prevScreen) {
          if (st.screen === 'victory') {
            audioEngine.playFanfare();
            setAdvisorsOpen(false);
            // Victory is already recorded inside stepMonthlyCycle; just refresh the cached profile
            setCareerProfile(loadCareerProfile());
          } else if (st.screen === 'defeat') {
            setAdvisorsOpen(false);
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
    setSavedSlotMessage(null);
    setSavedSlotIsError(false);
    audioEngine.unlock();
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
      cityAmbienceRef.current.nextCueAtMs = 0;
      cityAmbienceRef.current.lastPlayedByVoice.clear();
      setSelectedTile(null);
      setSelectedWalkerId(null);
      setAdvisorsOpen(false);
      setSavedSlotMessage(null);
      setSavedSlotIsError(false);
      selectTool('inspect');
      sceneRef.current?.syncBuildings(next);
      sceneRef.current?.resetCamera();
      if (autoPlay) {
        audioEngine.unlock();
        audioEngine.startAmbient();
      } else {
        audioEngine.stopAmbient();
      }
      refreshHud();
    },
    [clearUndo, refreshHud, selectTool],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = stateRef.current;

      if (st.screen === 'title') {
        // Enter/Space on the Title Screen is handled inside TitleScreen so it respects the active tab
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (advisorsOpen) {
          setAdvisorsOpen(false);
        } else {
          const hasLiveWalker = Boolean(
            selectedWalkerId && st.walkers.some((w) => w.id === selectedWalkerId && !w.koTimer),
          );
          if (selectedTile || hasLiveWalker) {
            setSelectedTile(null);
            setSelectedWalkerId(null);
          } else {
            if (selectedWalkerId) setSelectedWalkerId(null);
            if (activeToolRef.current !== 'inspect') {
              selectTool('inspect');
            } else if (st.screen === 'playing') {
              st.screen = 'paused';
              refreshHud();
            } else if (st.screen === 'paused') {
              st.screen = 'playing';
              setSavedSlotMessage(null);
              setSavedSlotIsError(false);
              refreshHud();
            }
          }
        }
        return;
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Tab' && st.screen === 'playing') {
        e.preventDefault();
        setAdvisorsOpen((v) => !v);
        return;
      }

      if (st.screen !== 'playing' || advisorsOpen) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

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
        setVolume(audioEngine.getVolume());
        setMusicVolume(audioEngine.getMusicVolume());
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

  // Hydrate save slots from large-quota IndexedDB archive on mount
  useEffect(() => {
    let active = true;
    listSaveSlotsAsync().then((slots) => {
      if (active) setSaveSlots(slots);
    });
    return () => {
      active = false;
    };
  }, []);

  const applyLoadedState = useCallback(
    (loaded: GameState, toastMsg?: string) => {
      loaded.screen = 'playing';
      recomputeCityFields(loaded);
      stateRef.current = loaded;
      clearUndo();
      cityAmbienceRef.current.nextCueAtMs = 0;
      cityAmbienceRef.current.lastPlayedByVoice.clear();
      setScenarioId(loaded.scenarioId);
      selectTool('inspect');
      selectCohort(null);
      setSelectedTile(null);
      setSelectedWalkerId(null);
      setAdvisorsOpen(false);
      setSavedSlotMessage(null);
      setSavedSlotIsError(false);
      sceneRef.current?.syncBuildings(loaded);
      sceneRef.current?.resetCamera();
      audioEngine.startAmbient();
      if (toastMsg) showToast(toastMsg);
      refreshHud();
    },
    [clearUndo, refreshHud, selectCohort, selectTool, showToast],
  );

  const handleLoadSlot = useCallback(
    (slotId: SaveSlotId) => {
      audioEngine.unlock();
      loadGameFromSlotAsync(slotId).then((loaded) => {
        if (loaded) {
          applyLoadedState(loaded);
        } else {
          setSavedSlotIsError(true);
          setSavedSlotMessage('Could not load saved charter');
          showToast('Failed to load save slot');
        }
      });
    },
    [applyLoadedState, showToast],
  );

  const handleExportSaveFile = useCallback(() => {
    const cur = stateRef.current;
    const { filename, json } = exportSaveFileJson(cur);
    try {
      triggerSaveFileDownload(json, filename);
      setSavedSlotIsError(false);
      setSavedSlotMessage(`Exported ${filename}`);
      showToast('Save file downloaded');
    } catch {
      setSavedSlotIsError(true);
      setSavedSlotMessage('File export unavailable');
    }
  }, [showToast]);

  const handleImportSaveFile = useCallback(
    (file: File) => {
      audioEngine.unlock();
      file
        .text()
        .then((text) => {
          const loaded = importSaveFileJson(text);
          if (loaded) {
            applyLoadedState(loaded, `Imported ${file.name}`);
          } else {
            setSavedSlotIsError(true);
            setSavedSlotMessage('Invalid or corrupted save file');
            showToast('Could not import save file');
          }
        })
        .catch(() => {
          setSavedSlotIsError(true);
          setSavedSlotMessage('Could not read save file');
          showToast('Failed to read save file');
        });
    },
    [applyLoadedState, showToast],
  );

  // Periodic Imperial Autosave (IndexedDB) & unload safeguard (compact localStorage fallback)
  useEffect(() => {
    let warnedQuota = false;
    let lastUnloadSaveAt = 0;
    const hasPlayerStructures = (cur: GameState) =>
      cur.buildings.some((b) => b.type !== 'road' && b.type !== 'bridge' && b.type !== 'native_hut');
    const performAsyncAutosave = () => {
      const cur = stateRef.current;
      if (cur.screen !== 'playing' || cur.simTime < 10) return;
      if (!hasPlayerStructures(cur)) return;
      saveGameToSlotAsync(cur, 'autosave', 'Imperial Autosave').then((ok) => {
        if (ok) {
          listSaveSlotsAsync().then(setSaveSlots);
        } else if (!warnedQuota) {
          warnedQuota = true;
          showToast('Autosave failed — use Export Save File for backup');
        }
      });
    };
    const performSyncUnloadSave = () => {
      const now = Date.now();
      if (now - lastUnloadSaveAt < 1500) return;
      const cur = stateRef.current;
      if ((cur.screen !== 'playing' && cur.screen !== 'paused') || cur.simTime < 10) return;
      if (!hasPlayerStructures(cur)) return;
      lastUnloadSaveAt = now;
      saveGameToSlot(cur, 'autosave', 'Imperial Autosave');
    };
    const intervalId = window.setInterval(performAsyncAutosave, 45000);
    window.addEventListener('beforeunload', performSyncUnloadSave);
    window.addEventListener('pagehide', performSyncUnloadSave);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', performSyncUnloadSave);
      window.removeEventListener('pagehide', performSyncUnloadSave);
    };
  }, [showToast]);

  const st = stateRef.current;
  const nextScenarioId = getNextCareerScenarioId(st.scenarioId);
  const nextScenarioName = nextScenarioId
    ? SCENARIOS.find((s) => s.id === nextScenarioId)?.name ?? null
    : null;
  const garrisonCohorts = st.cohorts
    .filter((c) => c.status === 'garrison' && c.soldiers > 0)
    .map((c) => ({ id: c.id, name: c.name, type: c.type, soldiers: c.soldiers, maxSoldiers: c.maxSoldiers }));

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
          onLoadSlot={handleLoadSlot}
          onImportSaveFile={handleImportSaveFile}
        />
      )}

      {toast && !advisorsOpen && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3.5 py-1 rounded-sm roman-panel text-xs font-medium text-[#e4bc69]">
          {toast}
        </div>
      )}

      {/* Active Playing HUD (Authentic Caesar 3 Slim Top Bar + Right Command Sidebar) */}
      {st.screen !== 'title' && (
        <>
          <TopRibbon
            state={st}
            lightingMood={lightingMood}
            muted={muted}
            volume={volume}
            musicVolume={musicVolume}
            musicTrackTitle={musicTrack.title}
            onSetSpeed={(sp) => {
              audioEngine.playClick();
              st.speed = sp;
              refreshHud();
            }}
            onCycleLighting={() => {
              audioEngine.playClick();
              const order: LightingMood[] = ['golden', 'noon', 'dusk'];
              const next = order[(order.indexOf(lightingMoodRef.current) + 1) % order.length];
              lightingMoodRef.current = next;
              setLightingMood(next);
            }}
            onOpenAdvisors={() => {
              audioEngine.playClick();
              setAdvisorsOpen(true);
            }}
            onOpenTradeMap={() => {
              audioEngine.playClick();
              setAdvisorTab('trade');
              setAdvisorsOpen(true);
            }}
            onToggleMute={() => {
              audioEngine.setMuted(!audioEngine.muted);
              setMuted(audioEngine.muted);
              setVolume(audioEngine.getVolume());
              setMusicVolume(audioEngine.getMusicVolume());
            }}
            onChangeVolume={(v) => {
              audioEngine.setVolume(v);
              setVolume(audioEngine.getVolume());
              setMuted(audioEngine.muted);
            }}
            onToggleMusicMute={() => {
              if (audioEngine.muted || audioEngine.getMusicVolume() <= 0) {
                const restored = lastMusicVolumeRef.current > 0 ? lastMusicVolumeRef.current : 0.75;
                audioEngine.setMusicVolume(restored);
              } else {
                lastMusicVolumeRef.current = audioEngine.getMusicVolume();
                audioEngine.setMusicVolume(0);
              }
              setMusicVolume(audioEngine.getMusicVolume());
              setMuted(audioEngine.muted);
            }}
            onChangeMusicVolume={(v) => {
              if (v > 0) lastMusicVolumeRef.current = v;
              audioEngine.setMusicVolume(v);
              setMusicVolume(audioEngine.getMusicVolume());
              setMuted(audioEngine.muted);
            }}
            onNextMusicTrack={() => {
              audioEngine.unlock();
              const next = audioEngine.nextMusicTrack();
              showToast(`Now playing: ${next.title}`);
            }}
            onOpenPause={() => {
              st.screen = 'paused';
              refreshHud();
            }}
          />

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
                  pushUndo(snap, st);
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
              onToggleRoadblock={(buildingId) => {
                const nextOpen = toggleRoadblock(st, buildingId);
                if (nextOpen !== null) {
                  audioEngine.playRoadblockToggle(nextOpen);
                  showToast(nextOpen ? 'Roadblock opened' : 'Roadblock closed');
                  refreshHud();
                }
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
                setSelectedTile(null);
                setSelectedWalkerId(null);
                selectTool('rally');
                selectCohort(cohortId);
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
              onOpenAdvisors={() => {
                audioEngine.playClick();
                setAdvisorsOpen(true);
              }}
              onOpenTradeMap={() => {
                audioEngine.playClick();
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
              onHoldFestival={(godId: GodId, size: FestivalSize) => {
                const res = holdFestival(st, godId, size);
                if (res.ok) {
                  audioEngine.playFanfare();
                  const label = size === 'grand' ? 'Grand Festival' : size === 'large' ? 'Large Festival' : 'Small Festival';
                  showToast(`${label} for ${st.gods[godId].name}`);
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
            muted={muted}
            volume={volume}
            musicVolume={musicVolume}
            musicTrackTitle={musicTrack.title}
            musicTrackSubtitle={musicTrack.subtitle}
            musicTrackIndex={musicTrackIndex}
            musicTrackCount={audioEngine.getMusicTracks().length}
            onToggleMute={() => {
              audioEngine.setMuted(!audioEngine.muted);
              setMuted(audioEngine.muted);
              setVolume(audioEngine.getVolume());
              setMusicVolume(audioEngine.getMusicVolume());
            }}
            onChangeVolume={(v) => {
              audioEngine.setVolume(v);
              setVolume(audioEngine.getVolume());
              setMuted(audioEngine.muted);
            }}
            onToggleMusicMute={() => {
              if (audioEngine.muted || audioEngine.getMusicVolume() <= 0) {
                const restored = lastMusicVolumeRef.current > 0 ? lastMusicVolumeRef.current : 0.75;
                audioEngine.setMusicVolume(restored);
              } else {
                lastMusicVolumeRef.current = audioEngine.getMusicVolume();
                audioEngine.setMusicVolume(0);
              }
              setMusicVolume(audioEngine.getMusicVolume());
              setMuted(audioEngine.muted);
            }}
            onChangeMusicVolume={(v) => {
              if (v > 0) lastMusicVolumeRef.current = v;
              audioEngine.setMusicVolume(v);
              setMusicVolume(audioEngine.getMusicVolume());
              setMuted(audioEngine.muted);
            }}
            onNextMusicTrack={() => {
              audioEngine.unlock();
              audioEngine.nextMusicTrack();
            }}
            savedSlotMessage={savedSlotMessage}
            savedSlotIsError={savedSlotIsError}
            onResume={() => {
              st.screen = 'playing';
              setSavedSlotMessage(null);
              setSavedSlotIsError(false);
              refreshHud();
            }}
            onSaveSlot={(slotId: SaveSlotId) => {
              saveGameToSlotAsync(st, slotId).then((ok) => {
                if (ok) {
                  listSaveSlotsAsync().then(setSaveSlots);
                  setSavedSlotIsError(false);
                  setSavedSlotMessage(`Saved ${slotId.replace('slot_', 'Slot ')}`);
                } else {
                  setSavedSlotIsError(true);
                  setSavedSlotMessage('Storage full — use Export Save File');
                  showToast('Save failed: use Export Save File');
                }
              });
            }}
            onLoadSlot={handleLoadSlot}
            onDeleteSlot={(slotId: SaveSlotId) => {
              deleteSaveSlotAsync(slotId).then(() => {
                listSaveSlotsAsync().then(setSaveSlots);
                setSavedSlotIsError(false);
                setSavedSlotMessage('Deleted');
              });
            }}
            onExportSaveFile={handleExportSaveFile}
            onImportSaveFile={handleImportSaveFile}
            onRestart={() => resetScenario(scenarioId, true, st.sandboxConfig)}
            onTitle={() => {
              listSaveSlotsAsync().then(setSaveSlots);
              audioEngine.stopAmbient();
              const targetScen = SCENARIOS.some((s) => s.id === scenarioId) ? scenarioId : 'tarraco';
              resetScenario(targetScen, false);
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
