import * as THREE from 'three';
import { BUILDINGS, getBuildingFootprint, GRID_SIZE, TILE_SIZE } from '../game/catalog';
import {
  canPlaceBuilding,
  computeRoadFacingRotation,
  getGovernorRankIndex,
  getWarehouseTotalUnits,
  isNearRoad,
} from '../game/simulation';
import type {
  AlpineSubtype,
  BuildingEntity,
  BuildingType,
  GameState,
  GodId,
  LightingMood,
  OverlayMode,
  ProvinceBiome,
  WeatherType,
} from '../game/types';
import { inBounds, tileIndex } from '../game/worldGen';
import { createAnimalMesh } from './animalMeshes';
import {
  getBridgeSpanAxis,
  getRoadBehindPairedRampInfo,
  getRoadBridgeRampInfo,
  sampleOffsetWalkableElevation,
  sampleRampartElevation,
  sampleWalkableElevation,
  WALL_RAMPART_Y,
} from './bridgeElevation';
import { createAlertBeacon, createBuildingMesh, createFireIndicator, createShipMesh } from './buildingMeshes';
import { createMaterialPalette, type MaterialPalette } from './materials';
import {
  buildMergedChunkGroup,
  disposeStaticBuckets,
  extractBuildingRenderData,
  type StaticGeometryBucket,
} from './meshOptimizer';
import {
  computeRoadEdgeWalls,
  getRoadEdgeWallsSignature,
  isPavedEdgeWallHost,
} from './roadEdgeWalls';
import {
  paintBlendedTerrainPixels,
  paintBlendedTerrainRegion,
  prepareTerrainGridBuffers,
  updateTerrainGridBufferTile,
  type TerrainGridBuffers,
} from './terrainBlending';
import {
  computeBorderRockVariant,
  computeBorderTreeVariant,
  computeRockVariant,
  computeTreeVariant,
  type RockVariant,
  type TreeVariant,
} from './terrainProps';
import { createWalkerMesh, getWalkerColorHex } from './walkerMeshes';
import {
  type BoundaryTerrainConfig,
  fbm2D,
  mapUnifiedAxisCoord,
  sampleUnifiedWorldElevation,
} from './worldBoundary';

export interface DragPreviewSummary {
  tool: BuildingType | 'demolish';
  count: number;
  validCount: number;
  totalCost: number;
}

export interface CameraViewportInfo {
  cx: number;
  cz: number;
  span: number;
}

export interface SceneCallbacks {
  getState: () => GameState;
  getTool: () => BuildingType | 'inspect' | 'demolish' | 'rally' | 'pipette';
  getRotation: () => number;
  getManualRotation?: () => boolean;
  getOverlay: () => OverlayMode;
  getLightingMood?: () => LightingMood;
  getTempleGod?: () => GodId | undefined;
  onTileClick: (x: number, z: number) => void;
  onBatchPlaceTiles?: (tiles: { x: number; z: number }[]) => void;
  onDemolishTiles?: (tiles: { x: number; z: number }[]) => void;
  onWalkerClick?: (walkerId: string) => void;
  onRightClick?: () => void;
  onDragPreviewChange?: (preview: DragPreviewSummary | null) => void;
  onViewportChange?: (view: CameraViewportInfo) => void;
  onStep: (dt: number) => void;
}

export function gridToWorld(gx: number, gz: number, gridSize = GRID_SIZE): { x: number; z: number } {
  const half = (gridSize * TILE_SIZE) / 2;
  return {
    x: (gx + 0.5) * TILE_SIZE - half,
    z: (gz + 0.5) * TILE_SIZE - half,
  };
}

export function worldToGrid(wx: number, wz: number, gridSize = GRID_SIZE): { x: number; z: number } {
  const half = (gridSize * TILE_SIZE) / 2;
  return {
    x: Math.floor((wx + half) / TILE_SIZE),
    z: Math.floor((wz + half) / TILE_SIZE),
  };
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Generates an outdoor Mediterranean Sky + Warm Horizon + Golden Sun + Tuscan Earth PMREM environment map.
 * Replaces indoor white-box studio reflections so bronze, gold, verdigris copper, marble, and water
 * reflect authentic azure sky and sunlit Tuscan ground bounce.
 */
function buildMediterraneanEnvMap(renderer: THREE.WebGLRenderer): {
  texture: THREE.Texture;
  renderTarget: THREE.WebGLRenderTarget;
} {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(40, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(vec3(56.0, 36.0, -34.0));
        vec3 zenith = vec3(0.18, 0.44, 0.78);
        vec3 midSky = vec3(0.56, 0.74, 0.88);
        vec3 horizon = vec3(0.95, 0.85, 0.68);
        vec3 ground = vec3(0.42, 0.36, 0.25);
        vec3 col;
        if (d.y >= 0.0) {
          col = mix(horizon, midSky, smoothstep(0.0, 0.28, d.y));
          col = mix(col, zenith, smoothstep(0.22, 0.82, d.y));
        } else {
          col = mix(horizon * 0.72, ground, smoothstep(0.0, 0.35, -d.y));
        }
        float sunDot = max(0.0, dot(d, sunDir));
        col += vec3(1.0, 0.88, 0.65) * (pow(sunDot, 10.0) * 0.45 + pow(sunDot, 72.0) * 1.4);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envMesh = new THREE.Mesh(skyGeo, skyMat);
  envScene.add(envMesh);
  const rt = pmrem.fromScene(envScene, 0.035);
  skyGeo.dispose();
  skyMat.dispose();
  pmrem.dispose();
  return { texture: rt.texture, renderTarget: rt };
}

// Pre-allocated scratch helpers (zero GC inside render loop)
const _v2 = new THREE.Vector2();
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _seasonColor = new THREE.Color();
const _cropSproutColor = new THREE.Color(0x5d8c34);
const _cropGoldColor = new THREE.Color(0xe0b748);
const _cropDormantColor = new THREE.Color(0x6e7645);
const _fruitUnripeColor = new THREE.Color(0x7eb044);
const _fruitMidColor = new THREE.Color(0xe8b638);
const _fruitRipeColor = new THREE.Color(0xe46d22);
const _skyTarget = new THREE.Color();
const _zenithTarget = new THREE.Color();
const _midSkyTarget = new THREE.Color();
const _hemiSkyTarget = new THREE.Color();
const _hemiGroundTarget = new THREE.Color();
const _rimTarget = new THREE.Color();
const _sunPosTarget = new THREE.Vector3();
const _sunDirNorm = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export const DRAG_LINE_TOOLS: ReadonlySet<string> = new Set([
  'road',
  'plaza',
  'low_bridge',
  'bridge',
  'covered_bridge',
  'aqueduct',
]);
export const DRAG_RECT_TOOLS: ReadonlySet<string> = new Set(['house', 'garden', 'wall', 'demolish']);

const BRIDGE_SET: ReadonlySet<BuildingType> = new Set(['low_bridge', 'bridge', 'covered_bridge']);
const ROAD_CONNECT_SET: ReadonlySet<BuildingType> = new Set([
  'road',
  'plaza',
  'low_bridge',
  'bridge',
  'covered_bridge',
  'gatehouse',
  'roadblock',
]);
const WALL_CONNECT_SET: ReadonlySet<BuildingType> = new Set([
  'wall',
  'gatehouse',
  'watchtower',
  'ballista_tower',
]);
export const AQUEDUCT_CONNECT_SET: ReadonlySet<BuildingType> = new Set(['aqueduct', 'reservoir']);

const AQUEDUCT_LINK_SET: ReadonlySet<BuildingType> = new Set(['aqueduct', 'reservoir']);

function hasAqueductLinkAt(state: GameState, nx: number, nz: number, byId: Map<string, BuildingEntity>): boolean {
  if (!inBounds(nx, nz, state.gridSize)) return false;
  const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
  if (nt.hasAqueduct) return true;
  if (!nt.buildingId) return false;
  const nb = byId.get(nt.buildingId);
  return Boolean(nb && AQUEDUCT_LINK_SET.has(nb.type));
}

function computeAqueductNeighborMask(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): number {
  let mask = 0;
  if (hasAqueductLinkAt(state, x, z - 1, byId)) mask |= 1; // N
  if (hasAqueductLinkAt(state, x + 1, z, byId)) mask |= 2; // E
  if (hasAqueductLinkAt(state, x, z + 1, byId)) mask |= 4; // S
  if (hasAqueductLinkAt(state, x - 1, z, byId)) mask |= 8; // W
  return mask;
}

export function computeConnMask(state: GameState, b: BuildingEntity, byId: Map<string, BuildingEntity>): number {
  let set: ReadonlySet<BuildingType> | null = null;
  const isBridge = BRIDGE_SET.has(b.type);
  if (isBridge) {
    return getBridgeSpanAxis(state, b, byId) === 'EW' ? 10 : 5;
  }

  // 2×2 Thick Wall Bastion & 2×2 Ballista Tower: 8-bit perimeter mask (bits 0..1 N, 2..3 E, 4..5 S, 6..7 W)
  const sz = b.size ?? BUILDINGS[b.type].footprint ?? 1;
  if ((b.type === 'wall' || b.type === 'ballista_tower') && sz === 2) {
    const hasWallAt = (nx: number, nz: number): boolean => {
      if (!inBounds(nx, nz, state.gridSize)) return false;
      const bid = state.tiles[tileIndex(nx, nz, state.gridSize)].buildingId;
      if (!bid) return false;
      const nb = byId.get(bid);
      return Boolean(nb && WALL_CONNECT_SET.has(nb.type));
    };
    let mask = 0;
    if (hasWallAt(b.x, b.z - 1)) mask |= 1; // NW
    if (hasWallAt(b.x + 1, b.z - 1)) mask |= 2; // NE
    if (hasWallAt(b.x + 2, b.z)) mask |= 4; // EN
    if (hasWallAt(b.x + 2, b.z + 1)) mask |= 8; // ES
    if (hasWallAt(b.x, b.z + 2)) mask |= 16; // SW
    if (hasWallAt(b.x + 1, b.z + 2)) mask |= 32; // SE
    if (hasWallAt(b.x - 1, b.z)) mask |= 64; // WN
    if (hasWallAt(b.x - 1, b.z + 1)) mask |= 128; // WS
    return mask;
  }

  // 3x3 Reservoir: 12-bit sluice mask (bits 0..2 N, 3..5 E, 6..8 S, 9..11 W)
  if (b.type === 'reservoir') {
    const rSz = b.size ?? 3;
    let mask = 0;
    for (let i = 0; i < rSz; i++) {
      if (hasAqueductLinkAt(state, b.x + i, b.z - 1, byId)) mask |= 1 << i;
      if (hasAqueductLinkAt(state, b.x + rSz, b.z + i, byId)) mask |= 1 << (3 + i);
      if (hasAqueductLinkAt(state, b.x + i, b.z + rSz, byId)) mask |= 1 << (6 + i);
      if (hasAqueductLinkAt(state, b.x - 1, b.z + i, byId)) mask |= 1 << (9 + i);
    }
    return mask;
  }

  if (b.type === 'road' || b.type === 'plaza' || b.type === 'gatehouse' || b.type === 'roadblock') set = ROAD_CONNECT_SET;
  else if (b.type === 'wall') set = WALL_CONNECT_SET;
  else if (b.type === 'aqueduct') set = AQUEDUCT_CONNECT_SET;
  if (!set) return 0;

  let mask = 0;
  const check = (nx: number, nz: number, bit: number) => {
    if (!inBounds(nx, nz, state.gridSize)) return;
    const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
    if (b.type === 'aqueduct' && nt.hasAqueduct) {
      mask |= bit;
      return;
    }
    const bid = nt.buildingId;
    if (bid) {
      const nb = byId.get(bid);
      if (nb && set!.has(nb.type)) {
        mask |= bit;
      }
    }
  };
  check(b.x, b.z - 1, 1); // N
  check(b.x + 1, b.z, 2); // E
  check(b.x, b.z + 1, 4); // S
  check(b.x - 1, b.z, 8); // W
  return mask;
}

const ROADBLOCK_OPEN_ANGLE = Math.PI * 0.44;

function easeCubicInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class RomanSceneController {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private palette: MaterialPalette;
  private raycaster = new THREE.Raycaster();
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private skyDome!: THREE.Mesh;
  private skyUniforms!: {
    uZenithColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
  private waterUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  } | null = null;
  private terrainBorderUniforms: { uBorderCueOpacity: { value: number } } | null = null;
  private terrainAtmosphereUniforms: {
    uTime: { value: number };
    uCloudStrength: { value: number };
    uSunDir: { value: THREE.Vector3 };
  } | null = null;
  private sunOffset = new THREE.Vector3(56, 36, -34);
  private boundaryBuffers: TerrainGridBuffers | null = null;
  private boundaryCfg: BoundaryTerrainConfig | null = null;

  private gridSize = GRID_SIZE;
  private worldSpan = GRID_SIZE * TILE_SIZE;
  private halfWorld = (GRID_SIZE * TILE_SIZE) / 2;

  private buildingRecords = new Map<
    string,
    {
      chunkKey: string;
      staticBuckets: StaticGeometryBucket[];
      worldMatrix: THREE.Matrix4;
      dynamicGroup: THREE.Group | null;
      animRefs: {
        waterJet: THREE.Object3D | null;
        smokePuff: THREE.Object3D | null;
        alertBeacon: THREE.Object3D | null;
        spinRotor: THREE.Object3D | null;
        cropGrowth: THREE.Object3D | null;
        cropBlossoms: THREE.Object3D | null;
        cropFruits: THREE.Object3D | null;
        cropBasketFill: THREE.Object3D | null;
        farmLivestock: THREE.Object3D | null;
        venueShow: THREE.Object3D | null;
        venueActors: { obj: THREE.Object3D; armL: THREE.Object3D | null; armR: THREE.Object3D | null }[];
        venueGladiators: { obj: THREE.Object3D; weapon: THREE.Object3D | null; armR: THREE.Object3D | null }[];
        venueLions: {
          obj: THREE.Object3D;
          legFL: THREE.Object3D | null;
          legFR: THREE.Object3D | null;
          legBL: THREE.Object3D | null;
          legBR: THREE.Object3D | null;
          head: THREE.Object3D | null;
          tail: THREE.Object3D | null;
        }[];
        venueChariots: THREE.Object3D[];
        venueCrowd: THREE.Object3D[];
        roadblockArms: THREE.Object3D[];
        ballistaTurret: THREE.Object3D | null;
      };
      type: BuildingType;
      x: number;
      z: number;
      rotation: number;
      tier: number;
      size: number;
      sizeX: number;
      sizeZ: number;
      governorRank: number;
      onFire: boolean;
      god?: string;
      connMask: number;
      stockLevel: number;
      watered: boolean;
      hasAqueduct: boolean;
      aqueductConnMask: number;
      onPlaza: boolean;
      invSig: string;
      rampSig: string;
      edgeWallSig: string;
      alertKind: 'none' | 'crime' | 'workers' | 'plague' | 'blocked';
    }
  >();
  private animatedBuildings = new Set<string>();
  private staticChunks = new Map<string, { group: THREE.Group; buildingIds: Set<string> }>();
  private dirtyChunks = new Set<string>();
  private buildingStateMap = new Map<string, BuildingEntity>();
  private walkerDetailGroup: THREE.Group;
  private animalDetailGroup: THREE.Group;
  private walkerLodBody: THREE.InstancedMesh;
  private walkerLodHead: THREE.InstancedMesh;
  private walkerMeshes = new Map<
    string,
    {
      group: THREE.Group;
      contactShadow: THREE.Object3D | null;
      body: THREE.Object3D | null;
      leftLeg: THREE.Object3D | null;
      rightLeg: THREE.Object3D | null;
      leftArm: THREE.Object3D | null;
      rightArm: THREE.Object3D | null;
      walkerCart: THREE.Object3D | null;
      cartWheelL: THREE.Object3D | null;
      cartWheelR: THREE.Object3D | null;
      horseMount: THREE.Object3D | null;
      horseLegFL: THREE.Object3D | null;
      horseLegFR: THREE.Object3D | null;
      horseLegBL: THREE.Object3D | null;
      horseLegBR: THREE.Object3D | null;
      horseHead: THREE.Object3D | null;
      horseTail: THREE.Object3D | null;
      lionCompanion: THREE.Object3D | null;
      lionLegFL: THREE.Object3D | null;
      lionLegFR: THREE.Object3D | null;
      lionLegBL: THREE.Object3D | null;
      lionLegBR: THREE.Object3D | null;
      lionHead: THREE.Object3D | null;
      lionTail: THREE.Object3D | null;
      marketHelpers: {
        root: THREE.Object3D;
        leftLeg: THREE.Object3D | null;
        rightLeg: THREE.Object3D | null;
        leftArm: THREE.Object3D | null;
        rightArm: THREE.Object3D | null;
        basket: THREE.Object3D | null;
        carryMode: 'arms' | 'head';
        phaseOffset: number;
      }[];
    }
  >();
  private animalMeshes = new Map<
    string,
    {
      group: THREE.Group;
      body: THREE.Object3D | null;
      legFL: THREE.Object3D | null;
      legFR: THREE.Object3D | null;
      legBL: THREE.Object3D | null;
      legBR: THREE.Object3D | null;
      head: THREE.Object3D | null;
      tail: THREE.Object3D | null;
    }
  >();
  private shipMeshes = new Map<string, THREE.Group>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private shadowDirty = true;
  private lastShadowUpdateMs = 0;
  private lastShadowCamSig = '';
  private lastLightingMood: LightingMood = 'golden';
  private lastSyncBuildingsMs = -1000;
  private overlayFullMatrices: Float32Array | null = null;
  private overlayFullMatricesReady = false;
  private overlayLastUsedLotMode = false;
  private lastOverlayUpdateMs = -1000;
  private lastOverlayKey = '';
  private lastViewportCx = -1;
  private lastViewportCz = -1;
  private lastViewportSpan = -1;
  private boltGeo: THREE.CylinderGeometry;
  private heavyBoltGeo: THREE.CylinderGeometry;
  private arrowGeo: THREE.CylinderGeometry;
  private javelinGeo: THREE.CylinderGeometry;
  private paletteMaterials = new Set<THREE.Material>();
  private boltMat: THREE.MeshBasicMaterial;
  private heavyBoltMat: THREE.MeshBasicMaterial;
  private arrowMat: THREE.MeshBasicMaterial;
  private javelinMat: THREE.MeshBasicMaterial;
  private terrainGroup: THREE.Group;
  private staticPropsGroup: THREE.Group | null = null;
  private propsGroup: THREE.Group | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainMeshSegs = 260;
  private terrainBorderRatio = 0.2;
  private terrainBlendCanvas: HTMLCanvasElement | null = null;
  private terrainBlendImageData: ImageData | null = null;
  private terrainBlendTex: THREE.CanvasTexture | null = null;
  private tilePropState: Uint8Array | null = null;
  private interiorTreeMeshes: {
    trunkInst: THREE.InstancedMesh;
    lowerInst: THREE.InstancedMesh;
    upperInst: THREE.InstancedMesh;
    crownInst: THREE.InstancedMesh;
    shadowInst: THREE.InstancedMesh;
  } | null = null;
  private interiorTreeTileSlots = new Map<number, number[]>();
  private interiorTreeMatrices: {
    trunk: Float32Array;
    lower: Float32Array;
    upper: Float32Array;
    crown: Float32Array;
    shadow: Float32Array;
  } | null = null;
  private interiorRockMeshes: {
    rInst: THREE.InstancedMesh;
    shInst: THREE.InstancedMesh;
  } | null = null;
  private interiorRockTileSlots = new Map<number, number>();
  private interiorRockMatrices: {
    r: Float32Array;
    sh: Float32Array;
  } | null = null;
  private interiorCliffMeshes: {
    cInst: THREE.InstancedMesh;
    rimInst: THREE.InstancedMesh;
    screeInst: THREE.InstancedMesh;
  } | null = null;
  private interiorCliffTileSlots = new Map<number, number>();
  private interiorCliffMatrices: {
    c: Float32Array;
    rim: Float32Array;
    scree: Float32Array;
  } | null = null;
  private interiorCliffBaseMeta: { x: number; y: number; z: number; s: number; yaw: number }[] = [];
  private interiorMaquisMeshes: {
    shrubInst: THREE.InstancedMesh;
    tuftInst: THREE.InstancedMesh;
    stoneInst: THREE.InstancedMesh;
  } | null = null;
  private interiorMaquisTileSlots = new Map<number, { shrubs: number[]; tufts: number[]; stone?: number }>();
  private interiorMaquisMatrices: {
    shrub: Float32Array;
    tuft: Float32Array;
    stone: Float32Array;
  } | null = null;
  private borderTreeShadowInst: THREE.InstancedMesh | null = null;
  private waterDepthTex: THREE.DataTexture | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private gridHelper: THREE.GridHelper | null = null;
  private currentBiome: ProvinceBiome = 'mediterranean';
  private currentAlpineSubtype: AlpineSubtype = 'temperate';
  private currentMapSignature = '';
  private overlayMesh: THREE.InstancedMesh;
  private dragPreviewMesh: THREE.InstancedMesh;
  private hoverRing: THREE.Mesh;
  private coverageRing: THREE.Group;
  private coverageRingMat!: THREE.MeshBasicMaterial;
  private coverageFillMat!: THREE.MeshBasicMaterial;
  private weatherPoints!: THREE.Points;
  private weatherPositions!: Float32Array;
  private weatherMat!: THREE.PointsMaterial;
  private currentWeatherVisual: WeatherType = 'clear';
  private rallyBanner: THREE.Group;
  private seaMesh!: THREE.Mesh;
  private mapWaterMesh: THREE.Mesh | null = null;
  private ghostGroup: THREE.Group | null = null;
  private ghostType: BuildingType | null = null;
  private ghostGod: GodId | undefined = undefined;

  // Camera state
  private targetPos = new THREE.Vector3(0, 0, 0);
  private currentTarget = new THREE.Vector3(0, 0, 0);
  private yaw = Math.PI * 0.25;
  private targetYaw = Math.PI * 0.25;
  private pitch = 0.72;
  private targetPitch = 0.72;
  private zoomDist = 42;
  private targetZoom = 42;
  private orbitAngleTitle = 0.58;
  private lastViewportEmitMs = 0;

  // Input state
  private keys = new Set<string>();
  private hoveredTile: { x: number; z: number } | null = null;
  private dragStartTile: { x: number; z: number } | null = null;
  private dragPathTiles: { x: number; z: number }[] = [];
  private isRightDragging = false;
  private rightDownX = 0;
  private rightDownY = 0;
  private isLeftPainting = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastRaycastMs = 0;

  private frameId = 0;
  private lastTimeMs = performance.now();
  private disposed = false;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    const initState = callbacks.getState();
    this.updateGridMetrics(initState.gridSize);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyHorizon = new THREE.Color(0xdfd0b6);
    this.scene.background = skyHorizon;
    this.scene.fog = new THREE.FogExp2(0xdfd0b6, 0.0018);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 760);
    this.centerCameraOnProvince(initState, true);
    this.renderer.setSize(w, h, false);

    // Outdoor Mediterranean sky & Tuscan earth IBL reflections (no white studio-box glare!)
    const env = buildMediterraneanEnvMap(this.renderer);
    this.envRenderTarget = env.renderTarget;
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = 0.58;

    this.palette = createMaterialPalette(this.renderer);
    for (const val of Object.values(this.palette)) {
      if (val instanceof THREE.Material) this.paletteMaterials.add(val);
    }
    this.boltGeo = new THREE.CylinderGeometry(0.035, 0.055, 0.95, 5);
    this.boltGeo.rotateX(Math.PI / 2);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    this.heavyBoltGeo = new THREE.CylinderGeometry(0.05, 0.075, 1.35, 6);
    this.heavyBoltGeo.rotateX(Math.PI / 2);
    this.heavyBoltMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    this.arrowGeo = new THREE.CylinderGeometry(0.015, 0.022, 0.62, 5);
    this.arrowGeo.rotateX(Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xf4dfba });
    this.javelinGeo = new THREE.CylinderGeometry(0.022, 0.03, 0.86, 5);
    this.javelinGeo.rotateX(Math.PI / 2);
    this.javelinMat = new THREE.MeshBasicMaterial({ color: 0xd0a26a });

    this.walkerDetailGroup = new THREE.Group();
    this.scene.add(this.walkerDetailGroup);
    this.animalDetailGroup = new THREE.Group();
    this.scene.add(this.animalDetailGroup);

    const lodBodyGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.56, 6);
    const lodBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    this.walkerLodBody = new THREE.InstancedMesh(lodBodyGeo, lodBodyMat, 256);
    this.walkerLodBody.count = 0;
    this.walkerLodBody.castShadow = false;
    this.walkerLodBody.receiveShadow = false;
    this.walkerLodBody.frustumCulled = false;
    this.walkerLodBody.visible = false;
    this.scene.add(this.walkerLodBody);

    const lodHeadGeo = new THREE.SphereGeometry(0.14, 6, 5);
    const lodHeadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    this.walkerLodHead = new THREE.InstancedMesh(lodHeadGeo, lodHeadMat, 256);
    this.walkerLodHead.count = 0;
    this.walkerLodHead.castShadow = false;
    this.walkerLodHead.receiveShadow = false;
    this.walkerLodHead.frustumCulled = false;
    this.walkerLodHead.visible = false;
    this.scene.add(this.walkerLodHead);

    this.setupLighting();
    this.skyDome = this.buildSkyDome();
    this.scene.add(this.skyDome);
    this.terrainGroup = new THREE.Group();
    this.scene.add(this.terrainGroup);
    this.rebuildTerrain(initState);
    this.overlayMesh = this.buildOverlayLayer(initState.gridSize);
    this.dragPreviewMesh = this.buildDragPreviewLayer();
    this.hoverRing = this.buildHoverRing();
    this.coverageRing = this.buildCoverageRing();
    this.weatherPoints = this.buildWeatherSystem();
    this.rallyBanner = this.buildRallyBanner();

    this.syncBuildings(initState);
    this.syncWalkers(initState, 0);
    this.syncAnimals(initState, 0);
    this.syncMaritime(initState, 0);
    this.syncProjectiles(initState);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private updateGridMetrics(gridSize: number): void {
    this.gridSize = gridSize;
    this.worldSpan = gridSize * TILE_SIZE;
    this.halfWorld = this.worldSpan / 2;
  }

  private centerCameraOnProvince(state: GameState, immediate = false): void {
    // Center near the scenic Imperial Highway crossing / province center
    const ep = state.entryPoint ?? { x: Math.floor(state.gridSize * 0.25), z: Math.floor(state.gridSize * 0.5) };
    const xp = state.exitPoint ?? { x: Math.floor(state.gridSize * 0.75), z: Math.floor(state.gridSize * 0.5) };
    const midX = (ep.x + xp.x) * 0.5;
    const midZ = (ep.z + xp.z) * 0.5;
    const wp = gridToWorld(midX, midZ, state.gridSize);
    this.targetPos.set(wp.x, 0, wp.z);
    this.targetYaw = Math.PI * 0.25;
    this.targetPitch = 0.72;
    this.targetZoom = state.gridSize >= 60 ? 50 : 42;
    if (immediate) {
      this.currentTarget.copy(this.targetPos);
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
      this.zoomDist = this.targetZoom;
      this.camera.position.set(
        this.currentTarget.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.zoomDist,
        Math.sin(this.pitch) * this.zoomDist,
        this.currentTarget.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.zoomDist,
      );
      this.camera.lookAt(this.currentTarget.x, 0.5, this.currentTarget.z);
    }
  }

  private setupLighting(): void {
    // Dramatic raking Mediterranean golden sun (~84° cross-lighting across camera for crisp sunlit-vs-shadow sculpting!)
    const sun = new THREE.DirectionalLight(0xffda96, 3.45);
    sun.position.copy(this.sunOffset);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 210;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.radius = 2.6;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.028;
    this.sunLight = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Cool azure sky / warm Tuscan earth hemisphere fill (calibrated so shadowed facades keep rich cool depth)
    const hemi = new THREE.HemisphereLight(0x6aa6e6, 0x6e4e34, 0.44);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    // Subtle cool sky rim opposite the sun so shadow-side masonry & arches stay readable without flattening contrast
    const rim = new THREE.DirectionalLight(0x6ca4e2, 0.24);
    rim.position.set(-56, 26, 40);
    this.rimLight = rim;
    this.scene.add(rim);
  }

  private buildSkyDome(): THREE.Mesh {
    const skyGeo = new THREE.SphereGeometry(520, 32, 18);
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x4a7fb5) },
      uMidColor: { value: new THREE.Color(0x95bad6) },
      uHorizonColor: { value: new THREE.Color(0xd9caa9) },
      uSunColor: { value: new THREE.Color(0xffe8b8) },
      uSunDir: { value: this.sunOffset.clone().normalize() },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vSkyDir;
        void main() {
          vSkyDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vSkyDir;

        void main() {
          vec3 dir = normalize(vSkyDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
          sky = mix(sky, uZenithColor, smoothstep(0.18, 0.72, h));

          // Soft atmospheric Mie scattering solar glow near horizon and sun
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float halo = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 110.0) * 0.55;
          float horizonBand = exp(-abs(dir.y) * 9.5) * 0.22;
          sky += uSunColor * (halo + horizonBand * pow(sunDot, 2.5));

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(skyGeo, skyMat);
    dome.renderOrder = -10;
    return dome;
  }

  private buildSignpost(isEntry: boolean): THREE.Group {
    const g = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.68), this.palette.travertine);
    plinth.position.y = 0.12;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.55, 8), this.palette.marble);
    pillar.position.y = 0.96;
    pillar.castShadow = true;
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.34, 0.1),
      isEntry ? this.palette.crimson : this.palette.timberDark,
    );
    signBoard.position.set(0.32, 1.46, 0);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), this.palette.gold);
    finial.position.y = 1.84;
    g.add(plinth, pillar, signBoard, finial);
    return g;
  }

  private rebuildTerrain(state: GameState): void {
    while (this.terrainGroup.children.length > 0) {
      const child = this.terrainGroup.children[0];
      this.disposeGroupResources(child);
      this.terrainGroup.remove(child);
    }
    this.terrainMesh = null;
    this.staticPropsGroup = null;
    this.propsGroup = null;
    this.interiorTreeMeshes = null;
    this.interiorTreeTileSlots.clear();
    this.interiorTreeMatrices = null;
    this.interiorRockMeshes = null;
    this.interiorRockTileSlots.clear();
    this.interiorRockMatrices = null;
    this.interiorCliffMeshes = null;
    this.interiorCliffTileSlots.clear();
    this.interiorCliffMatrices = null;
    this.interiorCliffBaseMeta = [];
    this.interiorMaquisMeshes = null;
    this.interiorMaquisTileSlots.clear();
    this.interiorMaquisMatrices = null;
    this.borderTreeShadowInst = null;
    this.tilePropState = null;
    this.terrainBlendImageData = null;
    this.seaMesh = null!;
    if (this.terrainBlendTex) {
      this.terrainBlendTex.dispose();
      this.terrainBlendTex = null;
    }
    if (this.waterDepthTex) {
      this.waterDepthTex.dispose();
      this.waterDepthTex = null;
    }
    this.mapWaterMesh = null;
    this.waterUniforms = null;
    this.terrainBorderUniforms = null;
    this.terrainAtmosphereUniforms = null;
    this.gridHelper = null;
    this.updateGridMetrics(state.gridSize);
    this.currentBiome = state.biome ?? 'mediterranean';
    const alpineSubtype: AlpineSubtype =
      this.currentBiome === 'northern' && state.alpineSubtype === 'icy' ? 'icy' : 'temperate';
    this.currentAlpineSubtype = alpineSubtype;
    const isIcyAlpine = this.currentBiome === 'northern' && alpineSubtype === 'icy';
    this.currentMapSignature = `${state.scenarioId}_${state.gridSize}_${this.currentBiome}_${alpineSubtype}_${state.provinceCityId ?? ''}_${state.sandboxConfig?.seed ?? 0}`;

    const biome = this.currentBiome;
    this.buildingStateMap.clear();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      this.buildingStateMap.set(b.id, b);
    }
    const pavedPadMask = new Uint8Array(state.tiles.length);
    for (let i = 0; i < state.tiles.length; i++) {
      const bid = state.tiles[i].buildingId;
      if (!bid) continue;
      const b = this.buildingStateMap.get(bid);
      if (b && isPavedEdgeWallHost(b.type)) {
        pavedPadMask[i] = 1;
      }
    }
    const buffers = prepareTerrainGridBuffers(state.tiles, this.gridSize, biome, alpineSubtype, pavedPadMask);
    const borderSpan = Math.max(82, this.worldSpan * 0.62);
    const totalSpan = this.worldSpan + borderSpan * 2;
    let southWaterCount = 0;
    const southRowOff = (this.gridSize - 1) * this.gridSize;
    for (let x = 0; x < this.gridSize; x++) {
      if (state.tiles[southRowOff + x].terrain === 'water') southWaterCount++;
    }
    const hasSouthSea = southWaterCount >= Math.floor(this.gridSize * 0.4);
    const seedOffset =
      state.boundarySeedOffset ??
      (state.sandboxConfig?.seed ?? 0) * 0.037 +
        (state.scenarioId === 'lutetia' ? 31.4 : state.scenarioId === 'alexandria_nova' ? 67.2 : 13.7);
    const boundaryCfg: BoundaryTerrainConfig = {
      gridSize: this.gridSize,
      borderSpan,
      entryZ: state.entryPoint?.z,
      exitZ: state.exitPoint?.z,
      seedOffset,
      hasSouthSea,
    };
    this.boundaryBuffers = buffers;
    this.boundaryCfg = boundaryCfg;

    // ONE seamless continuous high-resolution unified terrain mesh (playable map + rolling foothills + alpine mountains)
    // Shared edge vertices guarantee zero seams, zero color step, and zero water gaps at the map border!
    const segs = 260;
    const borderRatio = 0.2; // 52 border segs per side + 156 uniform segs across playable map
    this.terrainMeshSegs = segs;
    this.terrainBorderRatio = borderRatio;
    const terrainGeo = new THREE.PlaneGeometry(1, 1, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = terrainGeo.attributes.uv as THREE.BufferAttribute;
    const stride = segs + 1;
    for (let iz = 0; iz <= segs; iz++) {
      const v = iz / segs;
      const wz = mapUnifiedAxisCoord(v, this.halfWorld, borderSpan, borderRatio);
      const uvY = 1.0 - (wz + this.halfWorld) / this.worldSpan;
      for (let ix = 0; ix <= segs; ix++) {
        const u = ix / segs;
        const wx = mapUnifiedAxisCoord(u, this.halfWorld, borderSpan, borderRatio);
        const wy = sampleUnifiedWorldElevation(buffers, wx, wz, boundaryCfg);
        const idx = iz * stride + ix;
        posAttr.setXYZ(idx, wx, wy, wz);
        uvAttr.setXY(idx, (wx + this.halfWorld) / this.worldSpan, uvY);
      }
    }
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    terrainGeo.computeVertexNormals();
    terrainGeo.computeBoundingSphere();

    const texSize = 768;
    const canvas = this.terrainBlendCanvas ?? document.createElement('canvas');
    canvas.width = texSize;
    canvas.height = texSize;
    this.terrainBlendCanvas = canvas;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(texSize, texSize);
    this.terrainBlendImageData = imgData;
    paintBlendedTerrainPixels(buffers, biome, texSize, imgData.data, alpineSubtype);
    ctx.putImageData(imgData, 0, 0);

    const blendTex = new THREE.CanvasTexture(canvas);
    blendTex.colorSpace = THREE.SRGBColorSpace;
    blendTex.wrapS = THREE.ClampToEdgeWrapping;
    blendTex.wrapT = THREE.ClampToEdgeWrapping;
    blendTex.minFilter = THREE.LinearMipmapLinearFilter;
    blendTex.magFilter = THREE.LinearFilter;
    blendTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    blendTex.needsUpdate = true;
    this.terrainBlendTex = blendTex;

    // Biome-harmonized border foothill meadow, weathered mountain rock strata, alpine summit, and sandy bank colors
    const meadowCol = new THREE.Color(
      biome === 'arid'
        ? 0xc9a366
        : isIcyAlpine
          ? 0xb8ccd6
          : biome === 'northern'
            ? 0x567144
            : 0x678343,
    );
    const foothillCol = new THREE.Color(
      biome === 'arid'
        ? 0xb48850
        : isIcyAlpine
          ? 0x9ab0be
          : biome === 'northern'
            ? 0x455b39
            : 0x556e39,
    );
    const rockCol = new THREE.Color(
      biome === 'arid'
        ? 0x9f6e44
        : isIcyAlpine
          ? 0x728496
          : biome === 'northern'
            ? 0x66707a
            : 0x807768,
    );
    const peakCol = new THREE.Color(
      biome === 'arid'
        ? 0xd9be94
        : isIcyAlpine
          ? 0xf0f6fa
          : biome === 'northern'
            ? 0xe6eff6
            : 0xc8bfb0,
    );
    const bankCol = new THREE.Color(
      biome === 'arid'
        ? 0xd4b272
        : isIcyAlpine
          ? 0xb8c6d0
          : biome === 'northern'
            ? 0x8a8474
            : 0xb8a276,
    );
    const peakStart = isIcyAlpine ? 3.2 : biome === 'northern' ? 8.0 : biome === 'arid' ? 12.5 : 10.5;

    const borderCueUniform = { value: 0.1 };
    const terrainTimeUniform = { value: 0 };
    const cloudStrengthUniform = { value: 0.18 };
    const terrainSunDirUniform = { value: this.sunOffset.clone().normalize() };
    this.terrainBorderUniforms = { uBorderCueOpacity: borderCueUniform };
    this.terrainAtmosphereUniforms = {
      uTime: terrainTimeUniform,
      uCloudStrength: cloudStrengthUniform,
      uSunDir: terrainSunDirUniform,
    };

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: blendTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    const detailTex = this.palette.terrainGrainTex;
    const halfW = this.halfWorld;
    terrainMat.customProgramCacheKey = () => `aurelia_unified_terrain_v4_${biome}_${alpineSubtype}`;
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uDetailMap = { value: detailTex };
      shader.uniforms.uHalfWorld = { value: halfW };
      shader.uniforms.uMeadowCol = { value: meadowCol };
      shader.uniforms.uFoothillCol = { value: foothillCol };
      shader.uniforms.uRockCol = { value: rockCol };
      shader.uniforms.uPeakCol = { value: peakCol };
      shader.uniforms.uBankCol = { value: bankCol };
      shader.uniforms.uPeakStart = { value: peakStart };
      shader.uniforms.uBorderCueOpacity = borderCueUniform;
      shader.uniforms.uTime = terrainTimeUniform;
      shader.uniforms.uCloudStrength = cloudStrengthUniform;
      shader.uniforms.uSunDir = terrainSunDirUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTerrWorldPos;
          varying vec3 vTerrWorldNorm;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTerrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vTerrWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_pars_fragment>',
          `#include <map_pars_fragment>
          uniform sampler2D uDetailMap;
          uniform float uHalfWorld;
          uniform vec3 uMeadowCol;
          uniform vec3 uFoothillCol;
          uniform vec3 uRockCol;
          uniform vec3 uPeakCol;
          uniform vec3 uBankCol;
          uniform float uPeakStart;
          uniform float uBorderCueOpacity;
          uniform float uTime;
          uniform float uCloudStrength;
          uniform vec3 uSunDir;
          varying vec3 vTerrWorldPos;
          varying vec3 vTerrWorldNorm;

          float terrHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float terrNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(terrHash(i), terrHash(i + vec2(1.0, 0.0)), u.x),
              mix(terrHash(i + vec2(0.0, 1.0)), terrHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef USE_MAP
            vec2 wp = vTerrWorldPos.xz;
            float dxOut = max(0.0, abs(wp.x) - uHalfWorld);
            float dzOut = max(0.0, abs(wp.y) - uHalfWorld);
            float borderDist = length(vec2(dxOut, dzOut));

            if (borderDist > 0.01) {
              // Seamless edge continuation into world-space painterly meadows, foothills, rocky cliffs & alpine summits
              float nMacro = terrNoise(wp * 0.042 + vec2(3.1, 7.4));
              float nMid = terrNoise(wp * 0.13 + vec2(19.7, 11.2));
              float nFine = terrNoise(wp * 0.36 + vec2(5.8, 28.3));
              float meadowFade = smoothstep(0.6, 13.0, borderDist);

              vec3 lushMeadow = mix(uMeadowCol, uFoothillCol, smoothstep(0.25, 0.8, nMacro * 0.65 + nMid * 0.35));
              lushMeadow *= (0.91 + nFine * 0.18);

              // Riverbanks & sandy coastal shelves outside map match interior shoreline quality
              float dryMask = smoothstep(-0.08, 0.22, vTerrWorldPos.y);
              vec3 borderBase = mix(uBankCol * (0.85 + nFine * 0.2), lushMeadow, dryMask);

              // Smoothly transition from exact clamped map-edge color so there is ZERO seam
              vec3 outCol = mix(diffuseColor.rgb, borderBase, meadowFade);

              // Slope-driven stratified limestone/granite rock walls & ridges
              float slope = 1.0 - clamp(vTerrWorldNorm.y, 0.0, 1.0);
              float strata = sin(vTerrWorldPos.y * 2.1 + nMid * 4.2 + nFine * 1.4) * 0.5 + 0.5;
              float rockMask = smoothstep(0.13, 0.38, slope + max(0.0, (vTerrWorldPos.y - 3.6) * 0.042));
              vec3 strataRock = uRockCol * (0.82 + strata * 0.26 + (nFine - 0.5) * 0.12);
              outCol = mix(outCol, strataRock, rockMask * smoothstep(2.0, 10.0, borderDist));

              // High alpine sunlit limestone / snow-dusted peaks
              float peakMask = smoothstep(uPeakStart, uPeakStart + 6.5, vTerrWorldPos.y + (nMacro - 0.5) * 3.8)
                * (1.0 - slope * 0.5);
              outCol = mix(outCol, uPeakCol * (0.94 + nFine * 0.1), peakMask);

              // Subtle sculptural valley/crevice ambient depth on hills & mountains
              float aoShade = mix(0.84, 1.07, clamp(vTerrWorldNorm.y * 0.65 + smoothstep(0.0, 14.0, vTerrWorldPos.y) * 0.35, 0.0, 1.0));
              diffuseColor.rgb = outCol * aoShade;
            }

            // Unified world-space dual-scale painterly surface grain + warm meadow variation across map & hills
            vec3 dHi = texture2D(uDetailMap, wp * 0.28).rgb;
            vec3 dLo = texture2D(uDetailMap, wp * 0.082 + vec2(0.31, 0.59)).rgb;
            vec3 detailMul = mix(vec3(1.0), dHi * dLo * 1.28, 0.92);
            float meadowPatch = terrNoise(wp * 0.055 + vec2(11.3, 4.7));
            float fineClover = terrNoise(wp * 0.42 + vec2(2.1, 17.9));
            vec3 warmTint = mix(vec3(0.95, 0.98, 0.92), vec3(1.06, 1.02, 0.90), meadowPatch);
            diffuseColor.rgb *= detailMul * warmTint * (0.94 + fineClover * 0.12);

            // Gentle drifting cloud shadows across valley & foothills + directional sunlit ridge warmth
            vec2 cUv = wp * 0.015 + vec2(uTime * 0.012, uTime * 0.007);
            float c1 = terrNoise(cUv);
            float c2 = terrNoise(cUv * 2.1 + vec2(4.2, 1.7));
            float cloudMask = smoothstep(0.42, 0.82, c1 * 0.66 + c2 * 0.34);
            diffuseColor.rgb *= mix(1.0, 0.78, cloudMask * uCloudStrength);
            float sunSlope = clamp(dot(normalize(vTerrWorldNorm), normalize(uSunDir)), -0.3, 1.0);
            diffuseColor.rgb *= mix(0.88, 1.09, smoothstep(-0.2, 0.85, sunSlope));

            // Whisper-subtle Roman surveyor boundary marker along the playable province edge (brighter when placing)
            float edgeMetric = max(abs(wp.x), abs(wp.y));
            float borderLine = smoothstep(0.36, 0.0, abs(edgeMetric - uHalfWorld));
            float dryEdge = smoothstep(-0.04, 0.06, vTerrWorldPos.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.80, 0.60), borderLine * dryEdge * uBorderCueOpacity);
          #endif`,
        );
    };

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.terrainMesh = terrainMesh;
    this.terrainGroup.add(terrainMesh);

    // Subtle Roman centuriation grid (shown only while placing buildings/lots/roads)
    const gridHelper = new THREE.GridHelper(this.worldSpan, this.gridSize, 0x3b3022, 0x3b3022);
    gridHelper.position.set(0, 0.145, 0);
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.075;
    gridHelper.visible = false;
    this.gridHelper = gridHelper;
    this.terrainGroup.add(gridHelper);

    // Imperial Highway Entry & Exit Roman milestones + continuing off-map cobbled highway into mountain passes
    if (state.entryPoint) {
      const ep = gridToWorld(state.entryPoint.x, Math.max(0, state.entryPoint.z - 1), this.gridSize);
      const entrySign = this.buildSignpost(true);
      entrySign.position.set(ep.x, 0.05, ep.z);
      this.terrainGroup.add(entrySign);
      this.buildOffMapHighway(state.entryPoint.z, -1, buffers, boundaryCfg);
    }
    if (state.exitPoint) {
      const xp = gridToWorld(state.exitPoint.x, Math.max(0, state.exitPoint.z - 1), this.gridSize);
      const exitSign = this.buildSignpost(false);
      exitSign.position.set(xp.x, 0.05, xp.z);
      exitSign.rotation.y = Math.PI;
      this.terrainGroup.add(exitSign);
      this.buildOffMapHighway(state.exitPoint.z, 1, buffers, boundaryCfg);
    }

    // Split static props (cliffs, natural stairs, off-map border groves) from dynamic interior trees & rocks
    this.staticPropsGroup = new THREE.Group();
    this.terrainGroup.add(this.staticPropsGroup);
    this.propsGroup = new THREE.Group();
    this.terrainGroup.add(this.propsGroup);
    this.buildStaticTerrainProps(state);
    this.rebuildDynamicTerrainProps(state);

    // ONE seamless continuous depth-aware shimmering Mediterranean water sheet
    // Computes a blurred shoreline depth field directly from buffers.water so every lake, river & sea coast
    // renders translucent turquoise shallows, deep sapphire centers, gentle animated shore foam & sky reflections!
    const gs = this.gridSize;
    const depthGrid = new Float32Array(gs * gs);
    const depthTmp = new Float32Array(gs * gs);
    for (let i = 0; i < gs * gs; i++) {
      depthGrid[i] = buffers.water[i];
    }
    // 3-pass separable box blur produces a smooth shore-to-deep distance gradient
    for (let pass = 0; pass < 3; pass++) {
      for (let z = 0; z < gs; z++) {
        for (let x = 0; x < gs; x++) {
          let sum = 0;
          let cnt = 0;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.max(0, Math.min(gs - 1, x + dx));
            sum += depthGrid[z * gs + nx];
            cnt++;
          }
          depthTmp[z * gs + x] = sum / cnt;
        }
      }
      for (let z = 0; z < gs; z++) {
        for (let x = 0; x < gs; x++) {
          let sum = 0;
          let cnt = 0;
          for (let dz = -1; dz <= 1; dz++) {
            const nz = Math.max(0, Math.min(gs - 1, z + dz));
            sum += depthTmp[nz * gs + x];
            cnt++;
          }
          depthGrid[z * gs + x] = sum / cnt;
        }
      }
    }
    const depthBytes = new Uint8Array(gs * gs * 4);
    for (let i = 0; i < gs * gs; i++) {
      const v = Math.max(0, Math.min(255, Math.round(depthGrid[i] * 255)));
      depthBytes[i * 4] = v;
      depthBytes[i * 4 + 1] = v;
      depthBytes[i * 4 + 2] = v;
      depthBytes[i * 4 + 3] = 255;
    }
    const waterDepthTex = new THREE.DataTexture(depthBytes, gs, gs, THREE.RGBAFormat);
    waterDepthTex.wrapS = THREE.ClampToEdgeWrapping;
    waterDepthTex.wrapT = THREE.ClampToEdgeWrapping;
    waterDepthTex.magFilter = THREE.LinearFilter;
    waterDepthTex.minFilter = THREE.LinearFilter;
    waterDepthTex.needsUpdate = true;
    this.waterDepthTex = waterDepthTex;

    const shallowCol = new THREE.Color(
      biome === 'arid'
        ? 0x38b3b0
        : isIcyAlpine
          ? 0x4b94b4
          : biome === 'northern'
            ? 0x3b8698
            : 0x38a6ad,
    );
    const deepCol = new THREE.Color(
      biome === 'arid'
        ? 0x0e5e78
        : isIcyAlpine
          ? 0x133b60
          : biome === 'northern'
            ? 0x164462
            : 0x14527a,
    );
    const skyReflCol = new THREE.Color(
      biome === 'arid'
        ? 0xd9cfa8
        : isIcyAlpine
          ? 0xbcd4e6
          : biome === 'northern'
            ? 0x9cb4c9
            : 0xa5cde6,
    );
    const waterTimeUniform = { value: 0 };
    const waterSunDirUniform = { value: this.sunOffset.clone().normalize() };
    const waterSunColUniform = { value: new THREE.Color(0xffe0a8) };
    this.waterUniforms = {
      uTime: waterTimeUniform,
      uSunDir: waterSunDirUniform,
      uSunColor: waterSunColUniform,
    };

    const seaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.65,
      transparent: true,
      opacity: 0.93,
    });
    const worldSpanVal = this.worldSpan;
    seaMat.customProgramCacheKey = () => `aurelia_shimmer_water_v4_${biome}_${alpineSubtype}`;
    seaMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waterTimeUniform;
      shader.uniforms.uSunDir = waterSunDirUniform;
      shader.uniforms.uSunColor = waterSunColUniform;
      shader.uniforms.uDepthMap = { value: waterDepthTex };
      shader.uniforms.uHalfWorld = { value: halfW };
      shader.uniforms.uWorldSpan = { value: worldSpanVal };
      shader.uniforms.uHasSouthSea = { value: hasSouthSea ? 1.0 : 0.0 };
      shader.uniforms.uShallowCol = { value: shallowCol };
      shader.uniforms.uDeepCol = { value: deepCol };
      shader.uniforms.uSkyReflCol = { value: skyReflCol };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWaterWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform sampler2D uDepthMap;
          uniform float uHalfWorld;
          uniform float uWorldSpan;
          uniform float uHasSouthSea;
          uniform vec3 uShallowCol;
          uniform vec3 uDeepCol;
          uniform vec3 uSkyReflCol;
          varying vec3 vWaterWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 wp = vWaterWorldPos.xz;
          vec2 mapUv = (wp + vec2(uHalfWorld)) / uWorldSpan;
          float inMap = step(0.0, mapUv.x) * step(mapUv.x, 1.0) * step(0.0, mapUv.y) * step(mapUv.y, 1.0);
          float depthSample = texture2D(uDepthMap, clamp(mapUv, 0.0, 1.0)).r;
          float shoreDepth = mix(mix(0.55, 0.95, uHasSouthSea), depthSample, inMap);

          // Multi-layered Mediterranean capillary waves & gentle river current
          float w1 = sin(wp.x * 0.92 + wp.y * 0.56 + uTime * 1.45);
          float w2 = cos(wp.x * 0.62 - wp.y * 1.08 + uTime * 1.12);
          float w3 = sin((wp.x - wp.y) * 1.85 - uTime * 2.05);
          float w4 = cos((wp.x * 1.4 + wp.y * 2.1) + uTime * 1.65);
          float ripple = w1 * 0.35 + w2 * 0.3 + w3 * 0.2 + w4 * 0.15;

          // Translucent turquoise shallows near banks blending into deep sapphire centers
          float deepT = smoothstep(0.24, 0.88, shoreDepth + ripple * 0.06);
          vec3 waterBase = mix(uShallowCol, uDeepCol, deepT);

          // Subtle luminous submerged caustic lattice in shallow turquoise water
          float caustic = pow(max(0.0, sin(wp.x * 2.4 + w2 * 1.2 + uTime) * sin(wp.y * 2.4 + w1 * 1.2 - uTime * 0.8)), 2.0);
          waterBase += vec3(0.09, 0.16, 0.15) * caustic * (1.0 - deepT) * 0.85;

          // Soft animated shoreline foam laps kissing riverbanks and lakeshores
          float foamBand = smoothstep(0.54, 0.22, shoreDepth + ripple * 0.075) * smoothstep(0.05, 0.22, shoreDepth);
          float foamLace = smoothstep(0.05, 0.72, sin(shoreDepth * 26.0 - uTime * 2.2 + ripple * 2.8) * 0.5 + 0.5);
          waterBase = mix(waterBase, vec3(0.92, 0.95, 0.96), foamBand * (0.36 + foamLace * 0.42));

          // Fresnel Mediterranean sky reflection + crisp sunlit wave sparkles
          vec3 wNorm = normalize(vec3(w1 * 0.14 + w3 * 0.09, 1.0, w2 * 0.14 - w4 * 0.09));
          vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
          float fresnel = pow(1.0 - max(0.0, dot(wNorm, viewDirW)), 3.2);
          waterBase = mix(waterBase, uSkyReflCol, clamp(fresnel * 0.52, 0.0, 0.45));

          vec3 halfV = normalize(normalize(uSunDir) + viewDirW);
          float glint = pow(max(0.0, dot(wNorm, halfV)), 84.0);
          float broadSheen = pow(max(0.0, dot(wNorm, halfV)), 18.0);
          waterBase += uSunColor * (glint * 0.72 + broadSheen * 0.14);

          diffuseColor.rgb = waterBase;
          diffuseColor.a = mix(0.62, 0.96, smoothstep(0.10, 0.48, shoreDepth));`,
        );
    };

    const seaGeo = new THREE.PlaneGeometry(totalSpan, totalSpan, 32, 32);
    seaGeo.rotateX(-Math.PI / 2);
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.position.set(0, -0.1, 0);
    sea.receiveShadow = true;
    this.terrainGroup.add(sea);
    this.seaMesh = sea;
    this.mapWaterMesh = null;
  }

  private buildOffMapHighway(
    roadGridZ: number,
    side: -1 | 1,
    buffers: TerrainGridBuffers,
    cfg: BoundaryTerrainConfig,
  ): void {
    const roadWz = (roadGridZ + 0.5) * TILE_SIZE - this.halfWorld;
    const segments = 18;
    const stepLen = 2.0;
    const segGeo = new THREE.BoxGeometry(stepLen + 0.08, 0.14, TILE_SIZE * 0.86);
    const roadInst = new THREE.InstancedMesh(segGeo, this.palette.roadStone, segments);
    roadInst.receiveShadow = true;
    const curbW = 0.13;
    const curbGeo = new THREE.BoxGeometry(stepLen + 0.08, 0.19, curbW);
    const curbNInst = new THREE.InstancedMesh(curbGeo, this.palette.travertine, segments);
    const curbSInst = new THREE.InstancedMesh(curbGeo, this.palette.travertine, segments);
    curbNInst.receiveShadow = true;
    curbSInst.receiveShadow = true;
    const curbHalfOffset = TILE_SIZE * 0.43 + curbW * 0.5;
    for (let i = 0; i < segments; i++) {
      const dist = (i + 0.5) * stepLen;
      const wx = side * (this.halfWorld + dist);
      const wy = sampleUnifiedWorldElevation(buffers, wx, roadWz, cfg);
      const nextWx = side * (this.halfWorld + dist + stepLen * 0.5);
      const prevWx = side * (this.halfWorld + Math.max(0, dist - stepLen * 0.5));
      const nextY = sampleUnifiedWorldElevation(buffers, nextWx, roadWz, cfg);
      const prevY = sampleUnifiedWorldElevation(buffers, prevWx, roadWz, cfg);
      const pitchZ = Math.atan2(nextY - prevY, stepLen) * side;
      const taper = i >= segments - 4 ? Math.max(0.15, (segments - i) / 4) : 1.0;
      const sinkOffset = i >= segments - 4 ? -0.14 * (1 - taper) : 0;
      _dummy.position.set(wx, wy + 0.02 + sinkOffset, roadWz);
      _dummy.scale.set(1, 1, taper);
      _dummy.rotation.set(0, 0, pitchZ);
      _dummy.updateMatrix();
      roadInst.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(wx, wy + 0.045 + sinkOffset, roadWz - curbHalfOffset * taper);
      _dummy.scale.set(1, 1, taper);
      _dummy.rotation.set(0, 0, pitchZ);
      _dummy.updateMatrix();
      curbNInst.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(wx, wy + 0.045 + sinkOffset, roadWz + curbHalfOffset * taper);
      _dummy.scale.set(1, 1, taper);
      _dummy.rotation.set(0, 0, pitchZ);
      _dummy.updateMatrix();
      curbSInst.setMatrixAt(i, _dummy.matrix);
    }
    roadInst.computeBoundingSphere();
    curbNInst.computeBoundingSphere();
    curbSInst.computeBoundingSphere();
    this.terrainGroup.add(roadInst, curbNInst, curbSInst);
  }

  private static encodeTerrainState(terrain: string, buildingMode: 0 | 1 | 2): number {
    let code = 0;
    if (terrain === 'fertile') code = 1;
    else if (terrain === 'water') code = 2;
    else if (terrain === 'coast') code = 3;
    else if (terrain === 'rock') code = 4;
    else if (terrain === 'forest') code = 5;
    else if (terrain === 'cliff') code = 6;
    else if (terrain === 'ramp') code = 7;
    else if (terrain === 'glacier') code = 8;
    else if (terrain === 'dune') code = 9;
    else if (terrain === 'maquis') code = 10;
    return (code << 2) | buildingMode;
  }

  private getTileBuildingMode(buildingId: string | null): 0 | 1 | 2 {
    if (!buildingId) return 0;
    const b = this.buildingStateMap.get(buildingId);
    return b && isPavedEdgeWallHost(b.type) ? 2 : 1;
  }

  private updateTerrainElevationRegion(minTx: number, maxTx: number, minTz: number, maxTz: number): void {
    if (!this.terrainMesh || !this.boundaryBuffers || !this.boundaryCfg) return;
    const geo = this.terrainMesh.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    if (!posAttr || !normAttr) return;

    const segs = this.terrainMeshSegs;
    const br = this.terrainBorderRatio;
    const stride = segs + 1;
    const gs = this.gridSize;
    const innerSpan = 1 - 2 * br;

    const fxMin = Math.max(0, minTx - 2.2);
    const fxMax = Math.min(gs, maxTx + 3.2);
    const fzMin = Math.max(0, minTz - 2.2);
    const fzMax = Math.min(gs, maxTz + 3.2);

    const ixMin = Math.max(0, Math.floor((br + (fxMin / gs) * innerSpan) * segs) - 1);
    const ixMax = Math.min(segs, Math.ceil((br + (fxMax / gs) * innerSpan) * segs) + 1);
    const izMin = Math.max(0, Math.floor((br + (fzMin / gs) * innerSpan) * segs) - 1);
    const izMax = Math.min(segs, Math.ceil((br + (fzMax / gs) * innerSpan) * segs) + 1);

    for (let iz = izMin; iz <= izMax; iz++) {
      const rowOff = iz * stride;
      for (let ix = ixMin; ix <= ixMax; ix++) {
        const idx = rowOff + ix;
        const wx = posAttr.getX(idx);
        const wz = posAttr.getZ(idx);
        const wy = sampleUnifiedWorldElevation(this.boundaryBuffers, wx, wz, this.boundaryCfg);
        posAttr.setY(idx, wy);
      }
    }
    posAttr.needsUpdate = true;

    // Recompute smooth vertex normals only in the patched neighborhood
    const nIxMin = Math.max(1, ixMin - 1);
    const nIxMax = Math.min(segs - 1, ixMax + 1);
    const nIzMin = Math.max(1, izMin - 1);
    const nIzMax = Math.min(segs - 1, izMax + 1);
    for (let iz = nIzMin; iz <= nIzMax; iz++) {
      const rowOff = iz * stride;
      for (let ix = nIxMin; ix <= nIxMax; ix++) {
        const idx = rowOff + ix;
        const iL = idx - 1;
        const iR = idx + 1;
        const iU = idx - stride;
        const iD = idx + stride;
        const dx = posAttr.getX(iR) - posAttr.getX(iL);
        const dyX = posAttr.getY(iR) - posAttr.getY(iL);
        const dz = posAttr.getZ(iD) - posAttr.getZ(iU);
        const dyZ = posAttr.getY(iD) - posAttr.getY(iU);
        // Cross product tz × tx = (-dz * dyX, dz * dx, -dyZ * dx) pointing +Y
        const nx = -dz * dyX;
        const ny = dz * dx;
        const nz = -dyZ * dx;
        const len = Math.hypot(nx, ny, nz) || 1;
        normAttr.setXYZ(idx, nx / len, ny / len, nz / len);
      }
    }
    normAttr.needsUpdate = true;
    this.shadowDirty = true;
  }

  /**
   * Trims and pulls back oversized cliff buttresses, rims, and basal scree behind
   * adjacent lower road/plaza/roadblock retaining walls so cliff geometry never clips
   * through ashlar faces, while preserving untouched cliffs next to higher hilltop
   * drop-off roads and restoring exact original matrices when lowland roads are demolished.
   */
  private updateAdjacentCliffOffsets(state: GameState, targetCliffIndices?: Iterable<number>): void {
    if (!this.interiorCliffMeshes || !this.interiorCliffMatrices || !this.boundaryBuffers) return;
    const cm = this.interiorCliffMeshes;
    const base = this.interiorCliffMatrices;
    const gs = this.gridSize;
    const paved = this.boundaryBuffers.pavedPad;
    const indices = targetCliffIndices ?? this.interiorCliffTileSlots.keys();
    const mat = new THREE.Matrix4();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const dummy = new THREE.Object3D();
    let dirty = false;

    for (const cIdx of indices) {
      const slot = this.interiorCliffTileSlots.get(cIdx);
      if (slot === undefined) continue;
      const t = state.tiles[cIdx];
      const meta = this.interiorCliffBaseMeta[slot];
      if (!t || !meta || t.terrain !== 'cliff') continue;

      let cardCount = 0;
      let diagCount = 0;
      let cardPushX = 0;
      let cardPushZ = 0;
      let allPushX = 0;
      let allPushZ = 0;

      for (let dz = -1; dz <= 1; dz++) {
        const nz = t.z + dz;
        if (nz < 0 || nz >= gs) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = t.x + dx;
          if (nx < 0 || nx >= gs) continue;
          const nIdx = nz * gs + nx;
          if (paved[nIdx] <= 0) continue;
          const nt = state.tiles[nIdx];
          if (!nt) continue;
          // Only lowland roads/plazas/roadblocks that trigger a retaining wall against this cliff
          // (higher hilltop drop-off roads have roadElev - t.elevation > 0.12 and keep full cliff rock)
          const roadElev = Math.max(0.02, nt.elevation);
          if (roadElev - t.elevation > 0.12) continue;

          if (dx === 0 || dz === 0) {
            cardCount++;
            cardPushX -= dx;
            cardPushZ -= dz;
            allPushX -= dx;
            allPushZ -= dz;
          } else {
            diagCount++;
            allPushX -= dx * 0.5;
            allPushZ -= dz * 0.5;
          }
        }
      }

      if (cardCount === 0 && diagCount === 0) {
        // Restore exact untouched cliff, rim, and scree matrices
        mat.fromArray(base.c, slot * 16);
        cm.cInst.setMatrixAt(slot, mat);
        mat.fromArray(base.rim, slot * 16);
        cm.rimInst.setMatrixAt(slot, mat);
        for (let b = 0; b < 2; b++) {
          const scIdx = slot * 2 + b;
          mat.fromArray(base.scree, scIdx * 16);
          cm.screeInst.setMatrixAt(scIdx, mat);
        }
        dirty = true;
        continue;
      }

      const baseY = meta.y - 0.54;
      let cOffX = 0;
      let cOffZ = 0;
      let rOffX = 0;
      let rOffZ = 0;
      let cScaleXZ = meta.s * 1.24;
      let rScaleXZ = meta.s * 1.18;

      if (cardCount === 1) {
        // Straight retaining wall along one side: pull rock cleanly behind rear stone backing
        const len = Math.hypot(cardPushX, cardPushZ);
        const ux = len > 0.001 ? cardPushX / len : 0;
        const uz = len > 0.001 ? cardPushZ / len : 0;
        cOffX = ux * 0.36;
        cOffZ = uz * 0.36;
        rOffX = ux * 0.32;
        rOffZ = uz * 0.32;
        cScaleXZ = 0.62;
        rScaleXZ = 0.8;
      } else if (cardCount >= 2) {
        // Wrapped 2-sided corner / 3-sided peninsula / opposite-sided cliff: shrink strictly behind cornice on all sides
        const len = Math.hypot(cardPushX, cardPushZ);
        if (len > 0.2) {
          const ux = cardPushX / len;
          const uz = cardPushZ / len;
          cOffX = ux * 0.2;
          cOffZ = uz * 0.2;
          rOffX = ux * 0.18;
          rOffZ = uz * 0.18;
        }
        cScaleXZ = 0.52;
        rScaleXZ = 0.72;
      } else {
        // Diagonal-only lower paved neighbor: trim protrusion so cliff never clips adjacent corner piers
        const len = Math.hypot(allPushX, allPushZ);
        const ux = len > 0.001 ? allPushX / len : 0;
        const uz = len > 0.001 ? allPushZ / len : 0;
        cOffX = ux * 0.28;
        cOffZ = uz * 0.28;
        rOffX = ux * 0.24;
        rOffZ = uz * 0.24;
        cScaleXZ = Math.min(meta.s * 1.24, 0.84);
        rScaleXZ = Math.min(meta.s * 1.18, 0.96);
      }

      dummy.position.set(meta.x + cOffX, baseY, meta.z + cOffZ);
      dummy.scale.set(cScaleXZ, meta.s * 0.96, cScaleXZ);
      dummy.rotation.set(0.02, meta.yaw, -0.02);
      dummy.updateMatrix();
      cm.cInst.setMatrixAt(slot, dummy.matrix);

      dummy.position.set(meta.x + rOffX, baseY + 1.04 * meta.s * 0.96, meta.z + rOffZ);
      dummy.scale.set(rScaleXZ, 1.0, rScaleXZ);
      dummy.rotation.set(0, meta.yaw, 0);
      dummy.updateMatrix();
      cm.rimInst.setMatrixAt(slot, dummy.matrix);

      // Suppress loose basal scree talus behind cut retaining walls
      cm.screeInst.setMatrixAt(slot * 2, zeroMat);
      cm.screeInst.setMatrixAt(slot * 2 + 1, zeroMat);
      dirty = true;
    }

    if (dirty) {
      cm.cInst.instanceMatrix.needsUpdate = true;
      cm.rimInst.instanceMatrix.needsUpdate = true;
      cm.screeInst.instanceMatrix.needsUpdate = true;
      this.shadowDirty = true;
    }
  }

  private updateBlendedTerrainRegion(state: GameState, changedIndices: number[]): void {
    if (!this.terrainBlendCanvas || !this.terrainBlendTex || !this.terrainBlendImageData || !this.boundaryBuffers) {
      return;
    }
    const ctx = this.terrainBlendCanvas.getContext('2d');
    if (!ctx) return;
    const gs = this.gridSize;
    const texSize = this.terrainBlendCanvas.width;
    let minTx = gs;
    let maxTx = -1;
    let minTz = gs;
    let maxTz = -1;
    let elevationDirty = false;
    const affectedCliffs = new Set<number>();

    for (let i = 0; i < changedIndices.length; i++) {
      const idx = changedIndices[i];
      const t = state.tiles[idx];
      const prevPad = this.boundaryBuffers.pavedPad[idx];
      const nextPad = this.getTileBuildingMode(t.buildingId) === 2;
      updateTerrainGridBufferTile(
        this.boundaryBuffers,
        t,
        idx,
        this.currentBiome,
        this.currentAlpineSubtype,
        nextPad,
      );
      if (prevPad !== this.boundaryBuffers.pavedPad[idx]) {
        elevationDirty = true;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = t.z + dz;
          if (nz < 0 || nz >= gs) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = t.x + dx;
            if (nx < 0 || nx >= gs) continue;
            const nIdx = nz * gs + nx;
            if (this.interiorCliffTileSlots.has(nIdx)) affectedCliffs.add(nIdx);
          }
        }
      }
      if (t.x < minTx) minTx = t.x;
      if (t.x > maxTx) maxTx = t.x;
      if (t.z < minTz) minTz = t.z;
      if (t.z > maxTz) maxTz = t.z;
    }
    if (maxTx < 0) return;

    if (elevationDirty) {
      this.updateTerrainElevationRegion(minTx, maxTx, minTz, maxTz);
    }
    if (affectedCliffs.size > 0) {
      this.updateAdjacentCliffOffsets(state, affectedCliffs);
    }

    const minPx = Math.max(0, Math.floor(((minTx - 2.2) / gs) * texSize));
    const maxPx = Math.min(texSize - 1, Math.ceil(((maxTx + 1 + 2.2) / gs) * texSize));
    const minPy = Math.max(0, Math.floor(((minTz - 2.2) / gs) * texSize));
    const maxPy = Math.min(texSize - 1, Math.ceil(((maxTz + 1 + 2.2) / gs) * texSize));

    paintBlendedTerrainRegion(
      this.boundaryBuffers,
      this.currentBiome,
      texSize,
      this.terrainBlendImageData.data,
      minPx,
      minPy,
      maxPx,
      maxPy,
      this.currentAlpineSubtype,
    );
    ctx.putImageData(
      this.terrainBlendImageData,
      0,
      0,
      minPx,
      minPy,
      maxPx - minPx + 1,
      maxPy - minPy + 1,
    );
    this.terrainBlendTex.needsUpdate = true;
  }

  private buildTreeInstanceSet(
    treePositions: { x: number; y: number; z: number; s: number; variant: TreeVariant }[],
    biome: ProvinceBiome,
    alpineSubtype: AlpineSubtype = 'temperate',
  ): {
    trunkInst: THREE.InstancedMesh;
    lowerInst: THREE.InstancedMesh;
    upperInst: THREE.InstancedMesh;
    crownInst: THREE.InstancedMesh;
    shadowInst: THREE.InstancedMesh;
  } {
    const isIcyAlpine = biome === 'northern' && alpineSubtype === 'icy';
    // Lighter segment counts cut main/shadow tree triangles by ~2.4x–4.8x with crisp RTS silhouettes
    const trunkGeo =
      biome === 'arid'
        ? new THREE.CylinderGeometry(0.09, 0.16, 1.55, 6)
        : new THREE.CylinderGeometry(0.09, 0.15, 1.18, 6);
    const lowerCanopyGeo =
      biome === 'arid'
        ? new THREE.SphereGeometry(0.76, 8, 6)
        : biome === 'northern'
          ? new THREE.ConeGeometry(0.74, 1.35, 8)
          : new THREE.SphereGeometry(0.74, 8, 6);
    const upperCanopyGeo =
      biome === 'arid'
        ? new THREE.SphereGeometry(0.56, 8, 6)
        : biome === 'northern'
          ? new THREE.ConeGeometry(0.52, 1.25, 8)
          : new THREE.SphereGeometry(0.56, 8, 6);
    const crownGeo =
      biome === 'arid'
        ? new THREE.SphereGeometry(0.38, 7, 5)
        : biome === 'northern'
          ? new THREE.ConeGeometry(0.32, 0.95, 7)
          : new THREE.SphereGeometry(0.4, 7, 5);

    const foliageLowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.01,
    });
    const foliageUpperMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.01,
    });

    const count = treePositions.length;
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.palette.timberDark, count);
    const lowerInst = new THREE.InstancedMesh(lowerCanopyGeo, foliageLowerMat, count);
    const upperInst = new THREE.InstancedMesh(upperCanopyGeo, foliageUpperMat, count);
    const crownInst = new THREE.InstancedMesh(crownGeo, foliageUpperMat, count);
    lowerInst.castShadow = !this.isSoftwareGl;
    upperInst.castShadow = false;
    lowerInst.receiveShadow = true;
    upperInst.receiveShadow = true;

    const shadowGeo = new THREE.CircleGeometry(1.08, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowInst = new THREE.InstancedMesh(shadowGeo, this.palette.contactShadow, count);

    treePositions.forEach((p, idx) => {
      const { isCypress, rotY, leanX, leanZ, hueShift, lightShift } = p.variant;
      const trunkH = biome === 'arid' ? 0.78 : isCypress ? 0.44 : 0.62;
      _dummy.position.set(p.x, p.y + trunkH * p.s, p.z);
      _dummy.scale.set(
        p.s * (isCypress ? 0.85 : 1.0),
        p.s * (isCypress ? 0.82 : 1.08),
        p.s * (isCypress ? 0.85 : 1.0),
      );
      _dummy.rotation.set(leanX, rotY, leanZ);
      _dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, _dummy.matrix);

      const baseHex =
        biome === 'arid'
          ? 0x6f8e48
          : isIcyAlpine
            ? 0x32574a
            : biome === 'northern'
              ? 0x3b6346
              : isCypress
                ? 0x3f6537
                : 0x5c8042;

      if (isCypress) {
        _dummy.position.set(p.x, p.y + 1.08 * p.s, p.z);
        _dummy.scale.set(p.s * 0.56, p.s * 0.96, p.s * 0.56);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.updateMatrix();
        lowerInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 1.76 * p.s, p.z);
        _dummy.scale.set(p.s * 0.46, p.s * 0.94, p.s * 0.46);
        _dummy.rotation.set(0, rotY + 0.8, 0);
        _dummy.updateMatrix();
        upperInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 2.38 * p.s, p.z);
        _dummy.scale.set(p.s * 0.34, p.s * 0.88, p.s * 0.34);
        _dummy.rotation.set(0, rotY + 1.6, 0);
        _dummy.updateMatrix();
        crownInst.setMatrixAt(idx, _dummy.matrix);
      } else if (biome === 'northern') {
        _dummy.position.set(p.x, p.y + 1.1 * p.s, p.z);
        _dummy.scale.set(p.s, p.s, p.s);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.updateMatrix();
        lowerInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 1.76 * p.s, p.z);
        _dummy.scale.set(p.s * 0.95, p.s * 0.95, p.s * 0.95);
        _dummy.rotation.set(0, rotY + 0.5, 0);
        _dummy.updateMatrix();
        upperInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 2.35 * p.s, p.z);
        _dummy.scale.set(p.s * 0.9, p.s * 0.9, p.s * 0.9);
        _dummy.rotation.set(0, rotY + 1.1, 0);
        _dummy.updateMatrix();
        crownInst.setMatrixAt(idx, _dummy.matrix);
      } else {
        _dummy.position.set(p.x - 0.14 * p.s, p.y + 1.48 * p.s, p.z + 0.08 * p.s);
        _dummy.scale.set(p.s * 1.18, p.s * 0.56, p.s * 1.08);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.updateMatrix();
        lowerInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x + 0.2 * p.s, p.y + 1.64 * p.s, p.z - 0.12 * p.s);
        _dummy.scale.set(p.s * 1.1, p.s * 0.54, p.s * 1.04);
        _dummy.rotation.set(0, rotY + 1.1, 0);
        _dummy.updateMatrix();
        upperInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 1.88 * p.s, p.z);
        _dummy.scale.set(p.s * 1.15, p.s * 0.52, p.s * 1.12);
        _dummy.rotation.set(0, rotY + 2.2, 0);
        _dummy.updateMatrix();
        crownInst.setMatrixAt(idx, _dummy.matrix);
      }

      _color.setHex(baseHex).offsetHSL(hueShift, 0, lightShift - 0.03);
      lowerInst.setColorAt(idx, _color);
      _color.setHex(baseHex).offsetHSL(hueShift, 0.02, lightShift + 0.02);
      upperInst.setColorAt(idx, _color);
      if (isIcyAlpine) {
        _color.setHex(0xdbeaf2).offsetHSL(0, 0, lightShift * 0.4);
      } else {
        _color.setHex(baseHex).offsetHSL(hueShift + 0.015, 0.04, lightShift + 0.06);
      }
      crownInst.setColorAt(idx, _color);

      _dummy.position.set(p.x - 0.28 * p.s, p.y + 0.055, p.z + 0.18 * p.s);
      _dummy.scale.set(p.s * (isCypress ? 0.72 : 1.18), 1, p.s * (isCypress ? 0.72 : 1.12));
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      shadowInst.setMatrixAt(idx, _dummy.matrix);
    });

    trunkInst.computeBoundingSphere();
    lowerInst.computeBoundingSphere();
    upperInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    shadowInst.computeBoundingSphere();
    return { trunkInst, lowerInst, upperInst, crownInst, shadowInst };
  }

  private buildRockInstanceSet(
    rockPositions: { x: number; y: number; z: number; s: number; tall: number; jx: number; jz: number; variant: RockVariant }[],
    biome: ProvinceBiome,
    alpineSubtype: AlpineSubtype = 'temperate',
  ): { rInst: THREE.InstancedMesh; shInst: THREE.InstancedMesh } {
    const isIcyAlpine = biome === 'northern' && alpineSubtype === 'icy';
    const cragGeo = new THREE.CylinderGeometry(0.28, 1.32, 2.05, 6, 3);
    const cPos = cragGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const strataStep = Math.floor((vy + 1.05) * 2.2) * 0.08;
      const ridge = 0.84 + Math.sin(ang * 3 + vy * 1.4) * 0.22 + Math.cos(ang * 5 - strataStep * 6) * 0.1;
      const bevelTop = vy > 0.7 ? 0.82 : 1.0;
      const yJag = vy > 0.65 ? vy + Math.sin(ang * 2.0) * 0.16 : vy;
      cPos.setXYZ(i, vx * ridge * bevelTop, yJag + 0.72, vz * ridge * bevelTop);
    }
    cragGeo.computeVertexNormals();

    const shoulderGeo = new THREE.DodecahedronGeometry(0.68, 0);
    const sPos = shoulderGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      sPos.setXYZ(i, vx * 1.18, vy * 0.72 + 0.34, vz * 0.96);
    }
    shoulderGeo.computeVertexNormals();

    const cragMat = new THREE.MeshStandardMaterial({
      color: biome === 'arid' ? 0xb48454 : isIcyAlpine ? 0x8c9aa8 : biome === 'northern' ? 0x7b8590 : 0x908777,
      roughness: 0.93,
      flatShading: true,
    });
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: biome === 'arid' ? 0x9c6e42 : isIcyAlpine ? 0x758392 : biome === 'northern' ? 0x67727d : 0x7c7465,
      roughness: 0.95,
      flatShading: true,
    });
    const rInst = new THREE.InstancedMesh(cragGeo, cragMat, rockPositions.length);
    const shInst = new THREE.InstancedMesh(shoulderGeo, shoulderMat, rockPositions.length);
    rInst.castShadow = !this.isSoftwareGl;
    rInst.receiveShadow = true;
    shInst.castShadow = !this.isSoftwareGl;
    shInst.receiveShadow = true;

    const rockHex = biome === 'arid' ? 0xb88858 : isIcyAlpine ? 0x93a1af : biome === 'northern' ? 0x828c96 : 0x968d7d;
    const shHex = biome === 'arid' ? 0xa07246 : isIcyAlpine ? 0x7b8998 : biome === 'northern' ? 0x6c7782 : 0x7f7768;
    rockPositions.forEach((p, idx) => {
      const v = p.variant;
      const yaw = v.rotY;
      const s = p.s * v.scaleJitter;
      _dummy.position.set(p.x + p.jx, p.y - 0.16, p.z + p.jz);
      _dummy.scale.set(s * 1.14, s * p.tall * 0.88, s * 1.08);
      _dummy.rotation.set(v.rotX, yaw, v.rotZ);
      _dummy.updateMatrix();
      rInst.setMatrixAt(idx, _dummy.matrix);
      _color.setHex(rockHex).offsetHSL(0, 0, v.colorShift);
      rInst.setColorAt(idx, _color);

      const ox = Math.cos(yaw + 0.9) * 0.62 * s;
      const oz = Math.sin(yaw + 0.9) * 0.62 * s;
      _dummy.position.set(p.x + p.jx + ox, p.y - 0.08, p.z + p.jz + oz);
      _dummy.scale.set(s * 1.05, s * v.shoulderTallJitter, s * 0.95);
      _dummy.rotation.set(0.08, yaw + 1.4, -0.06);
      _dummy.updateMatrix();
      shInst.setMatrixAt(idx, _dummy.matrix);
      _color.setHex(shHex).offsetHSL(0, 0, v.shoulderColorShift);
      shInst.setColorAt(idx, _color);
    });
    rInst.computeBoundingSphere();
    shInst.computeBoundingSphere();
    return { rInst, shInst };
  }

  private buildStaticTerrainProps(state: GameState): void {
    if (!this.staticPropsGroup) return;
    const biome = this.currentBiome;
    const alpineSubtype = this.currentAlpineSubtype;
    const isIcyAlpine = biome === 'northern' && alpineSubtype === 'icy';
    this.interiorCliffMeshes = null;
    this.interiorCliffTileSlots.clear();
    this.interiorCliffMatrices = null;
    this.interiorCliffBaseMeta = [];
    const cliffPositions: { tileIdx: number; x: number; y: number; z: number; s: number; jx: number; jz: number }[] = [];
    const glacierPositions: { x: number; y: number; z: number; s: number; jx: number; jz: number; seed: number }[] = [];
    const rampTiles: { gx: number; gz: number; x: number; y: number; z: number; dir: 'n' | 's' | 'e' | 'w' }[] = [];
    const borderTrees: { x: number; y: number; z: number; s: number; variant: TreeVariant }[] = [];
    const borderRocks: { x: number; y: number; z: number; s: number; tall: number; jx: number; jz: number; variant: RockVariant }[] = [];

    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const pos = gridToWorld(t.x, t.z, this.gridSize);
      const y = t.elevation;
      if (t.terrain === 'cliff') {
        cliffPositions.push({
          tileIdx: i,
          x: pos.x,
          y,
          z: pos.z,
          s: 1.0 + ((t.x * 5 + t.z * 3) % 4) * 0.11,
          jx: (((t.x * 13 + t.z * 7) % 5) - 2) * 0.14,
          jz: (((t.x * 7 + t.z * 11) % 5) - 2) * 0.14,
        });
      } else if (t.terrain === 'glacier') {
        const h = ((t.x * 31 + t.z * 17) % 19) / 19;
        // Dense faceted serac ridges with subtle spacing so blue crevasse ground shows through
        if ((t.x + t.z * 2) % 2 === 0 || h > 0.45) {
          glacierPositions.push({
            x: pos.x,
            y,
            z: pos.z,
            s: 0.78 + h * 0.65,
            jx: (((t.x * 9 + t.z * 5) % 5) - 2) * 0.18,
            jz: (((t.x * 7 + t.z * 13) % 5) - 2) * 0.18,
            seed: t.x * 73 + t.z * 131,
          });
        }
      } else if (t.terrain === 'ramp') {
        rampTiles.push({ gx: t.x, gz: t.z, x: pos.x, y, z: pos.z, dir: t.rampDir ?? 'n' });
      }
    }

    // Organic clustered woodland groves & foothill boulders beyond the map border (never rebuilt on tile edits)
    if (this.boundaryBuffers && this.boundaryCfg) {
      const bBuf = this.boundaryBuffers;
      const bCfg = this.boundaryCfg;
      const hasSouthSea = bCfg.hasSouthSea !== false;
      const hw = this.halfWorld;
      const entryWz =
        bCfg.entryZ !== undefined ? (bCfg.entryZ + 0.5) * TILE_SIZE - hw : Number.POSITIVE_INFINITY;
      const exitWz =
        bCfg.exitZ !== undefined ? (bCfg.exitZ + 0.5) * TILE_SIZE - hw : Number.POSITIVE_INFINITY;
      const sampleCount = hasSouthSea ? 640 : 780;
      const sideMod = hasSouthSea ? 3 : 4;

      for (let i = 0; i < sampleCount; i++) {
        const side = i % sideMod;
        const h1 = Math.abs(Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(i * 78.233 + 1.9191) * 28461.1234) % 1;
        const h3 = Math.abs(Math.sin(i * 37.719 + 9.271) * 19381.771) % 1;

        let wx = 0;
        let wz = 0;
        const dist = 2.5 + h2 * h2 * 44.0;
        if (side === 0) {
          wx = (h1 - 0.5) * (this.worldSpan + 72);
          wz = -hw - dist;
        } else if (side === 1) {
          wx = -hw - dist;
          wz = -hw - 12 + h1 * (this.worldSpan + (hasSouthSea ? 4 : 24));
        } else if (side === 2) {
          wx = hw + dist;
          wz = -hw - 12 + h1 * (this.worldSpan + (hasSouthSea ? 4 : 24));
        } else {
          wx = (h1 - 0.5) * (this.worldSpan + 72);
          wz = hw + dist;
        }

        if (wx < -hw && Math.abs(wz - entryWz) < 4.5) continue;
        if (wx > hw && Math.abs(wz - exitWz) < 4.5) continue;

        const elev = sampleUnifiedWorldElevation(bBuf, wx, wz, bCfg);
        if (elev < 0.08) continue;

        const groveCluster = fbm2D(wx * 0.055 + 3.7, wz * 0.055 + 8.1, 3);
        if (elev < 6.4 && groveCluster > 0.44) {
          borderTrees.push({
            x: wx,
            y: elev - 0.05,
            z: wz,
            s: 0.85 + h3 * 0.55,
            variant: computeBorderTreeVariant(i, biome),
          });
        } else if (elev >= 1.3 && elev < 10.5 && h3 > 0.72) {
          borderRocks.push({
            x: wx,
            y: elev - 0.15,
            z: wz,
            s: 0.95 + h3 * 0.75,
            tall: 0.92 + h1 * 0.45,
            jx: 0,
            jz: 0,
            variant: computeBorderRockVariant(i),
          });
        }
      }
    }

    if (borderTrees.length > 0) {
      const trees = this.buildTreeInstanceSet(borderTrees, biome, alpineSubtype);
      this.borderTreeShadowInst = trees.shadowInst;
      this.staticPropsGroup.add(
        trees.shadowInst,
        trees.trunkInst,
        trees.lowerInst,
        trees.upperInst,
        trees.crownInst,
      );
    }

    if (borderRocks.length > 0) {
      const rocks = this.buildRockInstanceSet(borderRocks, biome, alpineSubtype);
      this.staticPropsGroup.add(rocks.rInst, rocks.shInst);
    }

    // Faceted crystalline glacial ice seracs & low shelf blocks on glacier tiles
    if (glacierPositions.length > 0) {
      const spireGeo = new THREE.CylinderGeometry(0.14, 0.76, 1.85, 6, 2);
      const spPos = spireGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < spPos.count; i++) {
        const vx = spPos.getX(i);
        const vy = spPos.getY(i);
        const vz = spPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const facet = 0.82 + Math.sin(ang * 3 + vy * 1.3) * 0.24;
        const slant = vy > 0 ? vx * 0.24 : 0;
        spPos.setXYZ(i, vx * facet + slant, vy + 0.58, vz * facet);
      }
      spireGeo.computeVertexNormals();

      const shelfGeo = new THREE.DodecahedronGeometry(0.68, 0);
      const shPos = shelfGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < shPos.count; i++) {
        shPos.setXYZ(i, shPos.getX(i) * 1.32, shPos.getY(i) * 0.44 + 0.2, shPos.getZ(i) * 1.08);
      }
      shelfGeo.computeVertexNormals();

      const iceMainMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.08,
        flatShading: true,
      });
      const iceShelfMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.06,
        flatShading: true,
      });

      const iceMainInst = new THREE.InstancedMesh(spireGeo, iceMainMat, glacierPositions.length);
      const iceShelfInst = new THREE.InstancedMesh(shelfGeo, iceShelfMat, glacierPositions.length);
      iceMainInst.castShadow = !this.isSoftwareGl;
      iceMainInst.receiveShadow = true;
      iceShelfInst.receiveShadow = true;

      glacierPositions.forEach((p, idx) => {
        const yaw = (p.seed * 0.71) % (Math.PI * 2);
        const hVar = 0.65 + ((p.seed % 7) / 6) * 0.68;
        _dummy.position.set(p.x + p.jx, p.y - 0.16, p.z + p.jz);
        _dummy.scale.set(p.s * 0.92, p.s * hVar * 0.85, p.s * 0.88);
        _dummy.rotation.set(0.08, yaw, -0.06);
        _dummy.updateMatrix();
        iceMainInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(idx % 3 === 0 ? 0xcce8f8 : 0xe4f3fb).offsetHSL(0, 0, ((idx % 5) - 2) * 0.015);
        iceMainInst.setColorAt(idx, _color);

        const ox = Math.cos(yaw + 1.2) * 0.56 * p.s;
        const oz = Math.sin(yaw + 1.2) * 0.56 * p.s;
        _dummy.position.set(p.x + p.jx + ox, p.y - 0.08, p.z + p.jz + oz);
        _dummy.scale.set(p.s * 0.95, p.s * 0.75, p.s * 0.9);
        _dummy.rotation.set(0.05, yaw + 0.9, 0.06);
        _dummy.updateMatrix();
        iceShelfInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(0x9fd0ea).offsetHSL(0, 0, ((idx % 4) - 1.5) * 0.018);
        iceShelfInst.setColorAt(idx, _color);
      });
      iceMainInst.computeBoundingSphere();
      iceShelfInst.computeBoundingSphere();
      this.staticPropsGroup.add(iceMainInst, iceShelfInst);
    }

    // Geological stratified cliff buttresses + basal scree talus + weathered plateau rim cap slabs
    if (cliffPositions.length > 0) {
      const cliffGeo = new THREE.CylinderGeometry(0.98, 1.38, 2.45, 7, 5);
      const clPos = cliffGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < clPos.count; i++) {
        const vx = clPos.getX(i);
        const vy = clPos.getY(i);
        const vz = clPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const ledgeBand = Math.sin(vy * 4.8) * 0.09;
        const fracture = 0.88 + Math.sin(ang * 3 + 0.6) * 0.14 + Math.cos(ang * 5 - vy * 0.8) * 0.07;
        const flatTopY = vy > 1.05 ? 1.05 + (vy - 1.05) * 0.2 : vy;
        clPos.setXYZ(i, vx * (fracture + ledgeBand), flatTopY, vz * (fracture + ledgeBand));
      }
      cliffGeo.computeVertexNormals();

      const rimGeo = new THREE.CylinderGeometry(0.92, 1.06, 0.24, 7, 1);
      const rPos = rimGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const vx = rPos.getX(i);
        const vy = rPos.getY(i);
        const vz = rPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const edge = 0.92 + Math.sin(ang * 3 + 0.6) * 0.11;
        rPos.setXYZ(i, vx * edge, vy, vz * edge);
      }
      rimGeo.computeVertexNormals();

      const screeGeo = new THREE.DodecahedronGeometry(0.54, 0);
      const scPos = screeGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < scPos.count; i++) {
        scPos.setXYZ(i, scPos.getX(i) * 1.22, scPos.getY(i) * 0.66, scPos.getZ(i) * 0.98);
      }
      screeGeo.computeVertexNormals();

      const cliffMat = new THREE.MeshStandardMaterial({
        color: biome === 'arid' ? 0xa67448 : isIcyAlpine ? 0x7c8a98 : biome === 'northern' ? 0x6f7a85 : 0x857c6c,
        roughness: 0.94,
        flatShading: true,
      });
      const rimMat = new THREE.MeshStandardMaterial({
        color: biome === 'arid' ? 0xc09161 : isIcyAlpine ? 0xc2d2de : biome === 'northern' ? 0x87929c : 0xa19784,
        roughness: 0.9,
        flatShading: true,
      });
      const screeMat = new THREE.MeshStandardMaterial({
        color: biome === 'arid' ? 0x8f623c : isIcyAlpine ? 0x677583 : biome === 'northern' ? 0x5d6772 : 0x736b5d,
        roughness: 0.96,
        flatShading: true,
      });

      const cInst = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffPositions.length);
      const rimInst = new THREE.InstancedMesh(rimGeo, rimMat, cliffPositions.length);
      const screeInst = new THREE.InstancedMesh(screeGeo, screeMat, cliffPositions.length * 2);
      cInst.castShadow = !this.isSoftwareGl;
      cInst.receiveShadow = true;
      rimInst.castShadow = !this.isSoftwareGl;
      rimInst.receiveShadow = true;
      screeInst.receiveShadow = true;

      const cliffHex = biome === 'arid' ? 0xaa784c : isIcyAlpine ? 0x82919f : biome === 'northern' ? 0x747f8a : 0x8a8170;
      const rimHex = biome === 'arid' ? 0xc49565 : isIcyAlpine ? 0xc8d7e2 : biome === 'northern' ? 0x8d98a2 : 0xa69c88;
      const screeHex = biome === 'arid' ? 0x946740 : isIcyAlpine ? 0x6c7a88 : biome === 'northern' ? 0x636e79 : 0x797062;

      cliffPositions.forEach((p, idx) => {
        const yaw = idx * 0.97;
        const baseY = p.y - 0.54;
        this.interiorCliffTileSlots.set(p.tileIdx, idx);
        this.interiorCliffBaseMeta.push({ x: p.x, y: p.y, z: p.z, s: p.s, yaw });
        _dummy.position.set(p.x + p.jx, baseY, p.z + p.jz);
        _dummy.scale.set(p.s * 1.24, p.s * 0.96, p.s * 1.24);
        _dummy.rotation.set(0.02, yaw, -0.02);
        _dummy.updateMatrix();
        cInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(cliffHex).offsetHSL(0, 0, ((idx % 4) - 1.5) * 0.026);
        cInst.setColorAt(idx, _color);

        _dummy.position.set(p.x + p.jx, baseY + 1.04 * p.s * 0.96, p.z + p.jz);
        _dummy.scale.set(p.s * 1.18, 1.0, p.s * 1.18);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.updateMatrix();
        rimInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(rimHex).offsetHSL(0, 0, ((idx % 3) - 1) * 0.024);
        rimInst.setColorAt(idx, _color);

        for (let b = 0; b < 2; b++) {
          const ang = yaw + b * 2.5 + 0.4;
          const dist = 0.88 * p.s;
          _dummy.position.set(
            p.x + p.jx + Math.cos(ang) * dist,
            Math.max(0.04, p.y - 1.06) + 0.14,
            p.z + p.jz + Math.sin(ang) * dist,
          );
          const bs = (0.78 + ((idx + b) % 3) * 0.18) * p.s;
          _dummy.scale.set(bs, bs * 0.72, bs * 0.9);
          _dummy.rotation.set(0.1 * b, ang, -0.08);
          _dummy.updateMatrix();
          const scIdx = idx * 2 + b;
          screeInst.setMatrixAt(scIdx, _dummy.matrix);
          _color.setHex(screeHex).offsetHSL(0, 0, (((idx + b) % 4) - 1.5) * 0.03);
          screeInst.setColorAt(scIdx, _color);
        }
      });
      cInst.computeBoundingSphere();
      rimInst.computeBoundingSphere();
      screeInst.computeBoundingSphere();
      this.interiorCliffMeshes = { cInst, rimInst, screeInst };
      this.interiorCliffMatrices = {
        c: new Float32Array(cInst.instanceMatrix.array),
        rim: new Float32Array(rimInst.instanceMatrix.array),
        scree: new Float32Array(screeInst.instanceMatrix.array),
      };
      this.staticPropsGroup.add(cInst, rimInst, screeInst);
      this.updateAdjacentCliffOffsets(state);
    }

    // Monumental carved Roman travertine staircases with solid masonry foundation, 5 treads & outer flanking balustrades
    if (rampTiles.length > 0) {
      const rampSet = new Set<string>(rampTiles.map((r) => `${r.gx},${r.gz}`));
      const stepsPerTile = 5;
      const stepCount = rampTiles.length * stepsPerTile;
      const foundationGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 0.88, TILE_SIZE * 1.04);
      const stepGeo = new THREE.BoxGeometry(TILE_SIZE * 0.94, 0.16, TILE_SIZE * 0.25);
      const wallGeo = new THREE.BoxGeometry(0.24, 0.44, TILE_SIZE * 1.06);
      const bollardGeo = new THREE.BoxGeometry(0.32, 0.62, 0.32);

      const foundationInst = new THREE.InstancedMesh(foundationGeo, this.palette.stoneDark, rampTiles.length);
      const stepInst = new THREE.InstancedMesh(stepGeo, this.palette.travertine, stepCount);
      foundationInst.receiveShadow = true;
      stepInst.receiveShadow = true;
      stepInst.castShadow = !this.isSoftwareGl;

      const flankWalls: { x: number; y: number; z: number; rotY: number; pitch: number }[] = [];
      const bollards: { x: number; y: number; z: number; rotY: number }[] = [];

      let sIdx = 0;
      const stepPalette = [0xe8dcc2, 0xe2d4b8, 0xddd0b4, 0xe5d8be, 0xdccdb0];

      rampTiles.forEach((r, rIdx) => {
        const dirX = r.dir === 'e' ? 1 : r.dir === 'w' ? -1 : 0;
        const dirZ = r.dir === 's' ? 1 : r.dir === 'n' ? -1 : 0;
        const latX = -dirZ;
        const latZ = dirX;
        const rotY =
          r.dir === 'n' ? 0 : r.dir === 's' ? Math.PI : r.dir === 'e' ? -Math.PI / 2 : Math.PI / 2;
        const slopePitch = 0.27;

        _dummy.position.set(r.x, r.y - 0.36, r.z);
        _dummy.scale.set(1, 1, 1);
        _dummy.rotation.set(slopePitch, rotY, 0, 'YXZ');
        _dummy.updateMatrix();
        foundationInst.setMatrixAt(rIdx, _dummy.matrix);

        for (let k = 0; k < stepsPerTile; k++) {
          const frac = (k - (stepsPerTile - 1) / 2) / stepsPerTile;
          const sx = r.x + dirX * frac * TILE_SIZE;
          const sz = r.z + dirZ * frac * TILE_SIZE;
          const sy = r.y + frac * 0.68 + 0.08;
          _dummy.position.set(sx, sy, sz);
          _dummy.scale.set(1, 1, 1);
          _dummy.rotation.set(0, rotY, 0);
          _dummy.updateMatrix();
          stepInst.setMatrixAt(sIdx, _dummy.matrix);
          _color.setHex(stepPalette[(k + rIdx) % stepPalette.length]);
          stepInst.setColorAt(sIdx, _color);
          sIdx++;
        }

        const hasPrevRamp = rampSet.has(`${r.gx - dirX},${r.gz - dirZ}`);
        const hasNextRamp = rampSet.has(`${r.gx + dirX},${r.gz + dirZ}`);
        for (const side of [-1, 1]) {
          const adjGx = r.gx + latX * side;
          const adjGz = r.gz + latZ * side;
          if (rampSet.has(`${adjGx},${adjGz}`)) continue;
          const offset = side * (TILE_SIZE * 0.45);
          const wx = r.x + latX * offset;
          const wz = r.z + latZ * offset;
          flankWalls.push({ x: wx, y: r.y + 0.22, z: wz, rotY, pitch: slopePitch });

          if (!hasPrevRamp) {
            bollards.push({
              x: wx - dirX * (TILE_SIZE * 0.46),
              y: r.y - 0.04,
              z: wz - dirZ * (TILE_SIZE * 0.46),
              rotY,
            });
          }
          if (!hasNextRamp) {
            bollards.push({
              x: wx + dirX * (TILE_SIZE * 0.46),
              y: r.y + 0.48,
              z: wz + dirZ * (TILE_SIZE * 0.46),
              rotY,
            });
          }
        }
      });

      foundationInst.computeBoundingSphere();
      stepInst.computeBoundingSphere();
      this.staticPropsGroup.add(foundationInst, stepInst);

      if (flankWalls.length > 0) {
        const wallInst = new THREE.InstancedMesh(wallGeo, this.palette.stoneDark, flankWalls.length);
        wallInst.castShadow = !this.isSoftwareGl;
        wallInst.receiveShadow = true;
        flankWalls.forEach((w, idx) => {
          _dummy.position.set(w.x, w.y, w.z);
          _dummy.scale.set(1, 1, 1);
          _dummy.rotation.set(w.pitch, w.rotY, 0, 'YXZ');
          _dummy.updateMatrix();
          wallInst.setMatrixAt(idx, _dummy.matrix);
        });
        wallInst.computeBoundingSphere();
        this.staticPropsGroup.add(wallInst);
      }

      if (bollards.length > 0) {
        const bollardInst = new THREE.InstancedMesh(bollardGeo, this.palette.marble, bollards.length);
        bollardInst.castShadow = !this.isSoftwareGl;
        bollardInst.receiveShadow = true;
        bollards.forEach((bp, idx) => {
          _dummy.position.set(bp.x, bp.y, bp.z);
          _dummy.scale.set(1, 1, 1);
          _dummy.rotation.set(0, bp.rotY, 0);
          _dummy.updateMatrix();
          bollardInst.setMatrixAt(idx, _dummy.matrix);
        });
        bollardInst.computeBoundingSphere();
        this.staticPropsGroup.add(bollardInst);
      }
    }
  }

  private rebuildDynamicTerrainProps(state: GameState): void {
    if (!this.propsGroup) return;
    while (this.propsGroup.children.length > 0) {
      const child = this.propsGroup.children[0];
      this.disposeGroupResources(child);
      this.propsGroup.remove(child);
    }
    this.interiorTreeMeshes = null;
    this.interiorTreeTileSlots.clear();
    this.interiorTreeMatrices = null;
    this.interiorRockMeshes = null;
    this.interiorRockTileSlots.clear();
    this.interiorRockMatrices = null;
    this.interiorMaquisMeshes = null;
    this.interiorMaquisTileSlots.clear();
    this.interiorMaquisMatrices = null;

    const biome = this.currentBiome;
    const alpineSubtype = this.currentAlpineSubtype;
    const treePositions: { x: number; y: number; z: number; s: number; variant: TreeVariant }[] = [];
    const rockPositions: { x: number; y: number; z: number; s: number; tall: number; jx: number; jz: number; variant: RockVariant }[] = [];
    const maquisShrubs: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; hex: number }[] = [];
    const maquisTufts: { x: number; y: number; z: number; s: number; rotY: number; hex: number }[] = [];
    const maquisStones: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }[] = [];

    const propState = new Uint8Array(state.tiles.length);
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      propState[i] = RomanSceneController.encodeTerrainState(t.terrain, this.getTileBuildingMode(t.buildingId));
      if (t.buildingId) continue;

      const pos = gridToWorld(t.x, t.z, this.gridSize);
      const y = t.elevation;
      if (t.terrain === 'rock') {
        const isCore = t.elevation >= 0.3;
        const slot = rockPositions.length;
        this.interiorRockTileSlots.set(i, slot);
        rockPositions.push({
          x: pos.x,
          y,
          z: pos.z,
          s: (isCore ? 1.18 : 0.96) + ((t.x * 3 + t.z * 5) % 4) * 0.12,
          tall: isCore ? 1.38 : 0.88,
          jx: (((t.x * 11 + t.z * 3) % 5) - 2) * 0.18,
          jz: (((t.x * 5 + t.z * 13) % 5) - 2) * 0.18,
          variant: computeRockVariant(t.x, t.z),
        });
      } else if (t.terrain === 'forest') {
        const slots: number[] = [];
        slots.push(treePositions.length);
        treePositions.push({
          x: pos.x - 0.35,
          y,
          z: pos.z - 0.25,
          s: 0.85 + ((t.x + t.z) % 4) * 0.14,
          variant: computeTreeVariant(t.x, t.z, 0, biome),
        });
        if ((t.x + t.z) % 2 === 0) {
          slots.push(treePositions.length);
          treePositions.push({
            x: pos.x + 0.42,
            y,
            z: pos.z + 0.3,
            s: 0.78 + ((t.x * 2 + t.z) % 4) * 0.12,
            variant: computeTreeVariant(t.x, t.z, 1, biome),
          });
        }
        this.interiorTreeTileSlots.set(i, slots);
      } else if (t.terrain === 'maquis') {
        const seed = t.x * 41 + t.z * 79;
        const shrubCount = 2 + (seed % 2);
        const shrubSlots: number[] = [];
        for (let k = 0; k < shrubCount; k++) {
          const ang = ((seed + k * 23) % 360) * (Math.PI / 180);
          const rad = 0.24 + (((seed + k * 13) % 10) / 10) * 0.46;
          const sc = 0.28 + (((seed + k * 7) % 10) / 10) * 0.2;
          shrubSlots.push(maquisShrubs.length);
          maquisShrubs.push({
            x: pos.x + Math.cos(ang) * rad,
            y: y + sc * 0.34,
            z: pos.z + Math.sin(ang) * rad,
            sx: sc * 1.15,
            sy: sc * 0.68,
            sz: sc * 1.05,
            rotY: ang,
            hex: (seed + k) % 3 === 0 ? 0x6f7f44 : (seed + k) % 3 === 1 ? 0x859058 : 0x5c6d3a,
          });
        }
        const tuftCount = 1 + ((seed + 3) % 2);
        const tuftSlots: number[] = [];
        for (let k = 0; k < tuftCount; k++) {
          const ang = ((seed * 3 + k * 137) % 360) * (Math.PI / 180);
          const rad = 0.28 + (((seed + k * 19) % 10) / 10) * 0.48;
          tuftSlots.push(maquisTufts.length);
          maquisTufts.push({
            x: pos.x + Math.cos(ang) * rad,
            y: y + 0.14,
            z: pos.z + Math.sin(ang) * rad,
            s: 0.16 + ((seed + k) % 4) * 0.03,
            rotY: ang,
            hex: (seed + k) % 3 === 0 ? 0x8e72a6 : (seed + k) % 3 === 1 ? 0xd9b84e : 0xc9a3c4,
          });
        }
        let stoneSlot: number | undefined;
        if ((seed % 11) < 5) {
          stoneSlot = maquisStones.length;
          const ang = ((seed * 7) % 360) * (Math.PI / 180);
          maquisStones.push({
            x: pos.x + Math.cos(ang) * 0.42,
            y: y + 0.08,
            z: pos.z + Math.sin(ang) * 0.42,
            sx: 0.26 + (seed % 3) * 0.07,
            sy: 0.14 + (seed % 2) * 0.05,
            sz: 0.22 + ((seed + 1) % 3) * 0.06,
            rotY: ang,
          });
        }
        this.interiorMaquisTileSlots.set(i, { shrubs: shrubSlots, tufts: tuftSlots, stone: stoneSlot });
      }
    }

    this.tilePropState = propState;

    if (treePositions.length > 0) {
      const trees = this.buildTreeInstanceSet(treePositions, biome, alpineSubtype);
      this.interiorTreeMeshes = trees;
      this.interiorTreeMatrices = {
        trunk: new Float32Array(trees.trunkInst.instanceMatrix.array),
        lower: new Float32Array(trees.lowerInst.instanceMatrix.array),
        upper: new Float32Array(trees.upperInst.instanceMatrix.array),
        crown: new Float32Array(trees.crownInst.instanceMatrix.array),
        shadow: new Float32Array(trees.shadowInst.instanceMatrix.array),
      };
      this.propsGroup.add(
        trees.shadowInst,
        trees.trunkInst,
        trees.lowerInst,
        trees.upperInst,
        trees.crownInst,
      );
    }

    if (rockPositions.length > 0) {
      const rocks = this.buildRockInstanceSet(rockPositions, biome, alpineSubtype);
      this.interiorRockMeshes = rocks;
      this.interiorRockMatrices = {
        r: new Float32Array(rocks.rInst.instanceMatrix.array),
        sh: new Float32Array(rocks.shInst.instanceMatrix.array),
      };
      this.propsGroup.add(rocks.rInst, rocks.shInst);
    }

    if (maquisShrubs.length > 0) {
      const shrubGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const shrubMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        flatShading: true,
      });
      const tuftGeo = new THREE.ConeGeometry(0.6, 1.4, 5);
      const tuftMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        flatShading: true,
      });
      const stoneGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0xcbc2b0,
        roughness: 0.94,
        flatShading: true,
      });

      const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, maquisShrubs.length);
      shrubInst.castShadow = !this.isSoftwareGl;
      shrubInst.receiveShadow = true;
      maquisShrubs.forEach((m, idx) => {
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.scale.set(m.sx, m.sy, m.sz);
        _dummy.rotation.set(0.08, m.rotY, -0.05);
        _dummy.updateMatrix();
        shrubInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(m.hex);
        shrubInst.setColorAt(idx, _color);
      });
      shrubInst.computeBoundingSphere();

      const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, Math.max(1, maquisTufts.length));
      tuftInst.receiveShadow = true;
      maquisTufts.forEach((m, idx) => {
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.scale.set(m.s, m.s, m.s);
        _dummy.rotation.set(0, m.rotY, 0);
        _dummy.updateMatrix();
        tuftInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(m.hex);
        tuftInst.setColorAt(idx, _color);
      });
      tuftInst.count = maquisTufts.length;
      tuftInst.computeBoundingSphere();

      const stoneInst = new THREE.InstancedMesh(stoneGeo, stoneMat, Math.max(1, maquisStones.length));
      stoneInst.receiveShadow = true;
      maquisStones.forEach((m, idx) => {
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.scale.set(m.sx, m.sy, m.sz);
        _dummy.rotation.set(0.1, m.rotY, 0.05);
        _dummy.updateMatrix();
        stoneInst.setMatrixAt(idx, _dummy.matrix);
      });
      stoneInst.count = maquisStones.length;
      stoneInst.computeBoundingSphere();

      this.interiorMaquisMeshes = { shrubInst, tuftInst, stoneInst };
      this.interiorMaquisMatrices = {
        shrub: new Float32Array(shrubInst.instanceMatrix.array),
        tuft: new Float32Array(tuftInst.instanceMatrix.array),
        stone: new Float32Array(stoneInst.instanceMatrix.array),
      };
      this.propsGroup.add(shrubInst, tuftInst, stoneInst);
    }
  }

  private syncTerrainProps(state: GameState): void {
    if (!this.propsGroup) return;
    if (!this.tilePropState || this.tilePropState.length !== state.tiles.length) {
      this.rebuildDynamicTerrainProps(state);
      return;
    }

    const changedIndices: number[] = [];
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const nextCode = RomanSceneController.encodeTerrainState(t.terrain, this.getTileBuildingMode(t.buildingId));
      if (this.tilePropState[i] !== nextCode) {
        this.tilePropState[i] = nextCode;
        changedIndices.push(i);
      }
    }
    if (changedIndices.length === 0) return;

    let needsDynamicRebuild = false;
    let treesDirty = false;
    let rocksDirty = false;
    let maquisDirty = false;
    const hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const restoreMat = new THREE.Matrix4();

    for (let ci = 0; ci < changedIndices.length; ci++) {
      const idx = changedIndices[ci];
      const t = state.tiles[idx];
      const wantTree = !t.buildingId && t.terrain === 'forest';
      const wantRock = !t.buildingId && t.terrain === 'rock';
      const wantMaquis = !t.buildingId && t.terrain === 'maquis';

      if (wantTree && !this.interiorTreeTileSlots.has(idx)) {
        needsDynamicRebuild = true;
        break;
      }
      if (wantRock && !this.interiorRockTileSlots.has(idx)) {
        needsDynamicRebuild = true;
        break;
      }
      if (wantMaquis && !this.interiorMaquisTileSlots.has(idx)) {
        needsDynamicRebuild = true;
        break;
      }

      const treeSlots = this.interiorTreeTileSlots.get(idx);
      if (treeSlots && this.interiorTreeMeshes && this.interiorTreeMatrices) {
        const tm = this.interiorTreeMeshes;
        const base = this.interiorTreeMatrices;
        for (const slot of treeSlots) {
          if (wantTree) {
            restoreMat.fromArray(base.trunk, slot * 16);
            tm.trunkInst.setMatrixAt(slot, restoreMat);
            restoreMat.fromArray(base.lower, slot * 16);
            tm.lowerInst.setMatrixAt(slot, restoreMat);
            restoreMat.fromArray(base.upper, slot * 16);
            tm.upperInst.setMatrixAt(slot, restoreMat);
            restoreMat.fromArray(base.crown, slot * 16);
            tm.crownInst.setMatrixAt(slot, restoreMat);
            restoreMat.fromArray(base.shadow, slot * 16);
            tm.shadowInst.setMatrixAt(slot, restoreMat);
          } else {
            tm.trunkInst.setMatrixAt(slot, hiddenMat);
            tm.lowerInst.setMatrixAt(slot, hiddenMat);
            tm.upperInst.setMatrixAt(slot, hiddenMat);
            tm.crownInst.setMatrixAt(slot, hiddenMat);
            tm.shadowInst.setMatrixAt(slot, hiddenMat);
          }
        }
        treesDirty = true;
      }

      const rockSlot = this.interiorRockTileSlots.get(idx);
      if (rockSlot !== undefined && this.interiorRockMeshes && this.interiorRockMatrices) {
        const rm = this.interiorRockMeshes;
        const base = this.interiorRockMatrices;
        if (wantRock) {
          restoreMat.fromArray(base.r, rockSlot * 16);
          rm.rInst.setMatrixAt(rockSlot, restoreMat);
          restoreMat.fromArray(base.sh, rockSlot * 16);
          rm.shInst.setMatrixAt(rockSlot, restoreMat);
        } else {
          rm.rInst.setMatrixAt(rockSlot, hiddenMat);
          rm.shInst.setMatrixAt(rockSlot, hiddenMat);
        }
        rocksDirty = true;
      }

      const maquisSlots = this.interiorMaquisTileSlots.get(idx);
      if (maquisSlots && this.interiorMaquisMeshes && this.interiorMaquisMatrices) {
        const mm = this.interiorMaquisMeshes;
        const base = this.interiorMaquisMatrices;
        for (const slot of maquisSlots.shrubs) {
          if (wantMaquis) {
            restoreMat.fromArray(base.shrub, slot * 16);
            mm.shrubInst.setMatrixAt(slot, restoreMat);
          } else {
            mm.shrubInst.setMatrixAt(slot, hiddenMat);
          }
        }
        for (const slot of maquisSlots.tufts) {
          if (wantMaquis) {
            restoreMat.fromArray(base.tuft, slot * 16);
            mm.tuftInst.setMatrixAt(slot, restoreMat);
          } else {
            mm.tuftInst.setMatrixAt(slot, hiddenMat);
          }
        }
        if (maquisSlots.stone !== undefined) {
          if (wantMaquis) {
            restoreMat.fromArray(base.stone, maquisSlots.stone * 16);
            mm.stoneInst.setMatrixAt(maquisSlots.stone, restoreMat);
          } else {
            mm.stoneInst.setMatrixAt(maquisSlots.stone, hiddenMat);
          }
        }
        maquisDirty = true;
      }
    }

    if (needsDynamicRebuild) {
      this.rebuildDynamicTerrainProps(state);
      this.shadowDirty = true;
    } else {
      if (treesDirty && this.interiorTreeMeshes) {
        this.interiorTreeMeshes.trunkInst.instanceMatrix.needsUpdate = true;
        this.interiorTreeMeshes.lowerInst.instanceMatrix.needsUpdate = true;
        this.interiorTreeMeshes.upperInst.instanceMatrix.needsUpdate = true;
        this.interiorTreeMeshes.crownInst.instanceMatrix.needsUpdate = true;
        this.interiorTreeMeshes.shadowInst.instanceMatrix.needsUpdate = true;
      }
      if (rocksDirty && this.interiorRockMeshes) {
        this.interiorRockMeshes.rInst.instanceMatrix.needsUpdate = true;
        this.interiorRockMeshes.shInst.instanceMatrix.needsUpdate = true;
      }
      if (maquisDirty && this.interiorMaquisMeshes) {
        this.interiorMaquisMeshes.shrubInst.instanceMatrix.needsUpdate = true;
        this.interiorMaquisMeshes.tuftInst.instanceMatrix.needsUpdate = true;
        this.interiorMaquisMeshes.stoneInst.instanceMatrix.needsUpdate = true;
      }
      if (treesDirty || rocksDirty || maquisDirty) {
        this.shadowDirty = true;
      }
    }

    this.updateBlendedTerrainRegion(state, changedIndices);
  }

  private buildDragPreviewLayer(): THREE.InstancedMesh {
    const geo = new THREE.PlaneGeometry(TILE_SIZE * 0.88, TILE_SIZE * 0.88);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const inst = new THREE.InstancedMesh(geo, mat, 400);
    inst.count = 0;
    inst.visible = false;
    inst.frustumCulled = false;
    this.scene.add(inst);
    return inst;
  }

  private buildOverlayLayer(gridSize: number): THREE.InstancedMesh {
    const geo = new THREE.PlaneGeometry(TILE_SIZE * 0.92, TILE_SIZE * 0.92);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const total = gridSize * gridSize;
    const inst = new THREE.InstancedMesh(geo, mat, total);
    _color.setHex(0x289fd6);
    for (let i = 0; i < total; i++) {
      inst.setColorAt(i, _color);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.visible = false;
    inst.frustumCulled = false;
    this.overlayFullMatrices = null;
    this.overlayFullMatricesReady = false;
    this.overlayLastUsedLotMode = false;
    this.lastOverlayKey = '';
    this.scene.add(inst);
    return inst;
  }

  private buildHoverRing(): THREE.Mesh {
    const geo = new THREE.RingGeometry(TILE_SIZE * 0.38, TILE_SIZE * 0.49, 4);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 4);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe4bc69,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.08;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  private buildCoverageRing(): THREE.Group {
    const g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.955, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.coverageRingMat = new THREE.MeshBasicMaterial({
      color: 0xe4bc69,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, this.coverageRingMat);

    const fillGeo = new THREE.CircleGeometry(0.96, 48);
    fillGeo.rotateX(-Math.PI / 2);
    this.coverageFillMat = new THREE.MeshBasicMaterial({
      color: 0xe4bc69,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(fillGeo, this.coverageFillMat);
    fill.position.y = -0.005;

    g.add(ring, fill);
    g.position.y = 0.12;
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  private buildWeatherSystem(): THREE.Points {
    const count = 240;
    this.weatherPositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 46;
      this.weatherPositions[i * 3 + 1] = Math.random() * 20;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 46;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: 0xaad4f5,
      size: 0.34,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, this.weatherMat);
    pts.visible = false;
    pts.frustumCulled = false;
    this.scene.add(pts);
    return pts;
  }

  private updateWeather(state: GameState, dt: number): void {
    const weather: WeatherType = state.weather ?? 'clear';
    if (weather === 'clear') {
      this.weatherPoints.visible = false;
      this.currentWeatherVisual = 'clear';
      return;
    }
    this.weatherPoints.visible = true;
    if (weather !== this.currentWeatherVisual) {
      this.currentWeatherVisual = weather;
      if (weather === 'rain') {
        this.weatherMat.color.setHex(0x9ecdf2);
        this.weatherMat.size = 0.28;
        this.weatherMat.opacity = 0.62;
      } else if (weather === 'snow') {
        this.weatherMat.color.setHex(0xf2f7fc);
        this.weatherMat.size = 0.42;
        this.weatherMat.opacity = 0.78;
      } else {
        this.weatherMat.color.setHex(0xdcb476);
        this.weatherMat.size = 0.52;
        this.weatherMat.opacity = 0.52;
      }
    }

    const pos = this.weatherPositions;
    const count = pos.length / 3;
    const cx = this.currentTarget.x;
    const cz = this.currentTarget.z;
    const fallSpeed = weather === 'rain' ? 19 : weather === 'snow' ? 3.2 : 1.4;
    const windX = weather === 'sandstorm' ? 14 : weather === 'snow' ? 1.8 : 2.2;
    const windZ = weather === 'sandstorm' ? 4.5 : 0.8;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      let px = pos[i3] + windX * dt;
      let py = pos[i3 + 1] - fallSpeed * dt;
      let pz = pos[i3 + 2] + windZ * dt;

      if (py < 0.2 || px > cx + 24 || px < cx - 24 || pz > cz + 24 || pz < cz - 24) {
        px = cx + (Math.random() - 0.5) * 46;
        py = weather === 'sandstorm' ? 0.6 + Math.random() * 11 : 15 + Math.random() * 6;
        pz = cz + (Math.random() - 0.5) * 46;
      }
      pos[i3] = px;
      pos[i3 + 1] = py;
      pos[i3 + 2] = pz;
    }
    const attr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private buildRallyBanner(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), this.palette.gold);
    pole.position.y = 1.1;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.46, 0.06), this.palette.crimson);
    flag.position.set(0.38, 1.88, 0);
    const eagle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.1), this.palette.gold);
    eagle.position.y = 2.24;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.82, 16),
      new THREE.MeshBasicMaterial({ color: 0xc89d4a, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(pole, flag, eagle, ring);
    this.scene.add(g);
    return g;
  }

  public syncBuildings(state: GameState, force = true): void {
    this.ensureMapSynced(state);

    const now = performance.now();
    if (
      !force &&
      this.dirtyChunks.size === 0 &&
      this.buildingRecords.size === state.buildings.length &&
      now - this.lastSyncBuildingsMs < 200
    ) {
      if (state.rallyPoint) {
        const rp = gridToWorld(state.rallyPoint.x, state.rallyPoint.z, state.gridSize);
        const rTile = inBounds(state.rallyPoint.x, state.rallyPoint.z, state.gridSize)
          ? state.tiles[tileIndex(state.rallyPoint.x, state.rallyPoint.z, state.gridSize)]
          : null;
        const rElev = Math.max(0, rTile?.elevation ?? 0);
        this.rallyBanner.position.set(rp.x, rElev + 0.04, rp.z);
        this.rallyBanner.visible = state.cohorts.length > 0;
      } else {
        this.rallyBanner.visible = false;
      }
      return;
    }
    this.lastSyncBuildingsMs = now;

    this.buildingStateMap.clear();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      this.buildingStateMap.set(b.id, b);
    }
    const byId = this.buildingStateMap;
    this.syncTerrainProps(state);
    const govRank = getGovernorRankIndex(state);
    const seen = new Set<string>();

    for (const b of state.buildings) {
      seen.add(b.id);
      const existing = this.buildingRecords.get(b.id);
      const connMask = computeConnMask(state, b, byId);
      const size = b.size ?? BUILDINGS[b.type].footprint ?? 1;
      const { w: sizeX, d: sizeZ } = getBuildingFootprint(b);
      const stockLevel =
        b.type === 'warehouse' || b.type === 'granary'
          ? Math.min(4, Math.ceil((getWarehouseTotalUnits(b) / (BUILDINGS[b.type].storageCapacity ?? 60)) * 4))
          : 0;
      const tile = state.tiles[tileIndex(b.x, b.z, state.gridSize)];
      const hasAqueduct = Boolean(tile?.hasAqueduct);
      const watered =
        b.type === 'reservoir' || b.type === 'fountain' || b.type === 'bathhouse'
          ? b.watered !== false
          : b.type === 'aqueduct' || hasAqueduct
            ? Boolean(tile?.aqueductPowered)
            : true;
      const invSig =
        b.type === 'warehouse' && b.localInventory
          ? Object.entries(b.localInventory)
              .filter(([, v]) => (v ?? 0) >= 1)
              .map(([k, v]) => `${k}:${Math.min(3, Math.ceil((v ?? 0) / 10))}`)
              .sort()
              .join('|')
          : '';
      const isBlockedProducer =
        Boolean(BUILDINGS[b.type].produces) &&
        Boolean(b.logisticsStatus) &&
        b.logisticsStatus !== 'ok' &&
        (b.workers > 0 ||
          b.logisticsStatus === 'no_road' ||
          b.logisticsStatus === 'no_storage' ||
          b.logisticsStatus === 'storage_full');
      const alertKind: 'none' | 'crime' | 'workers' | 'plague' | 'blocked' =
        b.onFire
          ? 'none'
          : b.type === 'house' && b.houseTier >= 1 && (b.plagueSeverity ?? 0) >= 20
            ? 'plague'
            : b.type === 'house' && b.houseTier >= 1 && b.crimeRisk >= 68
              ? 'crime'
              : isBlockedProducer
                ? 'blocked'
                : BUILDINGS[b.type].workersRequired > 0 && b.workers === 0
                  ? 'workers'
                  : 'none';
      const rankKey = b.type === 'governor_villa' ? govRank : 0;
      const aqueductConnMask = hasAqueduct ? computeAqueductNeighborMask(state, b.x, b.z, byId) : 0;
      const onPlaza = Boolean(b.onPlaza);
      const bridgeRamp =
        (b.type === 'road' || b.type === 'plaza' || b.type === 'roadblock') && size === 1
          ? getRoadBridgeRampInfo(state, b.x, b.z, byId)
          : null;
      const pairedRampApron =
        b.type === 'road' && size === 1 && !bridgeRamp
          ? getRoadBehindPairedRampInfo(state, b.x, b.z, byId)
          : null;
      const rampSig = bridgeRamp
        ? `${bridgeRamp.dir}:${bridgeRamp.bridgeType}:${bridgeRamp.targetDeckY.toFixed(2)}:${bridgeRamp.hasBack ? 1 : 0}${bridgeRamp.hasLeft ? 1 : 0}${bridgeRamp.hasRight ? 1 : 0}:${bridgeRamp.pairedSide ?? ''}:${bridgeRamp.partnerHasOuter ? 1 : 0}${bridgeRamp.partnerHasBack ? 1 : 0}`
        : pairedRampApron
          ? `apron:${pairedRampApron.dir}:${pairedRampApron.pairedSide}`
          : '';
      const edgeWalls = isPavedEdgeWallHost(b.type)
        ? computeRoadEdgeWalls(state, b, byId, Boolean(bridgeRamp))
        : null;
      const edgeWallSig = getRoadEdgeWallsSignature(edgeWalls);

      const needsRebuild =
        !existing ||
        existing.type !== b.type ||
        existing.x !== b.x ||
        existing.z !== b.z ||
        existing.rotation !== b.rotation ||
        existing.tier !== b.houseTier ||
        existing.size !== size ||
        existing.sizeX !== sizeX ||
        existing.sizeZ !== sizeZ ||
        existing.governorRank !== rankKey ||
        existing.onFire !== b.onFire ||
        existing.god !== b.dedicatedGod ||
        existing.connMask !== connMask ||
        existing.stockLevel !== stockLevel ||
        existing.watered !== watered ||
        existing.hasAqueduct !== hasAqueduct ||
        existing.aqueductConnMask !== aqueductConnMask ||
        existing.onPlaza !== onPlaza ||
        existing.invSig !== invSig ||
        existing.rampSig !== rampSig ||
        existing.edgeWallSig !== edgeWallSig ||
        existing.alertKind !== alertKind;

      if (needsRebuild) {
        const chunkKey = `${b.x >> 4}_${b.z >> 4}`;
        if (existing) {
          disposeStaticBuckets(existing.staticBuckets);
          if (existing.dynamicGroup) {
            this.disposeGroupResources(existing.dynamicGroup);
            this.scene.remove(existing.dynamicGroup);
          }
          if (existing.chunkKey !== chunkKey) {
            const oldChunk = this.staticChunks.get(existing.chunkKey);
            if (oldChunk) {
              oldChunk.buildingIds.delete(b.id);
              this.dirtyChunks.add(existing.chunkKey);
            }
          }
        }

        const rawGroup = createBuildingMesh(
          b.type,
          this.palette,
          b.houseTier,
          b.dedicatedGod,
          connMask,
          stockLevel,
          size,
          rankKey,
          { watered, hasAqueduct, aqueductConnMask, inventory: b.localInventory, bridgeRamp, pairedRampApron, edgeWalls, onPlaza, sizeX, sizeZ },
        );
        if (b.onFire) {
          rawGroup.add(createFireIndicator(this.palette, size));
        } else if (alertKind !== 'none') {
          rawGroup.add(createAlertBeacon(alertKind, this.palette, size));
        }

        const offsetX = (sizeX - 1) * 0.5;
        const offsetZ = (sizeZ - 1) * 0.5;
        const pos = gridToWorld(b.x + offsetX, b.z + offsetZ, state.gridSize);
        const isBridge = BRIDGE_SET.has(b.type);
        const wy = isBridge ? 0 : Math.max(0, tile?.elevation ?? 0);
        const isAutoTiled =
          b.type === 'road' ||
          b.type === 'plaza' ||
          b.type === 'gatehouse' ||
          b.type === 'roadblock' ||
          b.type === 'wall' ||
          b.type === 'ballista_tower' ||
          b.type === 'aqueduct' ||
          b.type === 'reservoir' ||
          (b.type === 'garden' && sizeX !== sizeZ) ||
          isBridge;
        const rotY = isAutoTiled ? 0 : (b.rotation * Math.PI) / 2;

        const worldMatrix = new THREE.Matrix4();
        _dummy.position.set(pos.x, wy, pos.z);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        worldMatrix.copy(_dummy.matrix);

        const { staticBuckets, dynamicGroup } = extractBuildingRenderData(rawGroup);

        let venueShow: THREE.Object3D | null = null;
        let venueActors: { obj: THREE.Object3D; armL: THREE.Object3D | null; armR: THREE.Object3D | null }[] = [];
        let venueGladiators: { obj: THREE.Object3D; weapon: THREE.Object3D | null; armR: THREE.Object3D | null }[] = [];
        let venueLions: {
          obj: THREE.Object3D;
          legFL: THREE.Object3D | null;
          legFR: THREE.Object3D | null;
          legBL: THREE.Object3D | null;
          legBR: THREE.Object3D | null;
          head: THREE.Object3D | null;
          tail: THREE.Object3D | null;
        }[] = [];
        let venueChariots: THREE.Object3D[] = [];
        let venueCrowd: THREE.Object3D[] = [];

        if (dynamicGroup) {
          dynamicGroup.position.set(pos.x, wy, pos.z);
          dynamicGroup.rotation.y = rotY;
          this.scene.add(dynamicGroup);
          venueShow = dynamicGroup.getObjectByName('venueShow') ?? null;
          if (venueShow) {
            const actorsGroup = venueShow.getObjectByName('venueActors');
            if (actorsGroup) {
              venueActors = actorsGroup.children.map((obj) => ({
                obj,
                armL: obj.getObjectByName('armL') ?? null,
                armR: obj.getObjectByName('armR') ?? null,
              }));
            }
            const gladGroup = venueShow.getObjectByName('venueGladiators');
            if (gladGroup) {
              venueGladiators = gladGroup.children.map((obj) => ({
                obj,
                weapon: obj.getObjectByName('weapon') ?? null,
                armR: obj.getObjectByName('armR') ?? null,
              }));
            }
            const lionsGroup = venueShow.getObjectByName('venueLions');
            if (lionsGroup) {
              venueLions = lionsGroup.children.map((obj) => ({
                obj,
                legFL: obj.getObjectByName('lionLegFL') ?? null,
                legFR: obj.getObjectByName('lionLegFR') ?? null,
                legBL: obj.getObjectByName('lionLegBL') ?? null,
                legBR: obj.getObjectByName('lionLegBR') ?? null,
                head: obj.getObjectByName('lionHead') ?? null,
                tail: obj.getObjectByName('lionTail') ?? null,
              }));
            }
            const chariotsGroup = venueShow.getObjectByName('venueChariots');
            if (chariotsGroup) venueChariots = chariotsGroup.children.slice();
            const crowdGroup = venueShow.getObjectByName('venueCrowd');
            if (crowdGroup) venueCrowd = crowdGroup.children.slice();
          }
          this.animatedBuildings.add(b.id);
        } else {
          this.animatedBuildings.delete(b.id);
        }

        const roadblockArms: THREE.Object3D[] = [];
        if (dynamicGroup) {
          dynamicGroup.traverse((obj) => {
            if (obj.name === 'roadblockArm') roadblockArms.push(obj);
          });
        }
        if (roadblockArms.length > 0) {
          const prevProg = existing?.animRefs.roadblockArms[0]?.userData?.animProgress as number | undefined;
          const initProg = prevProg !== undefined ? prevProg : b.roadblockOpen ? 1 : 0;
          const initAngle = easeCubicInOut(initProg) * ROADBLOCK_OPEN_ANGLE;
          for (const arm of roadblockArms) {
            arm.userData.animProgress = initProg;
            arm.rotation.z = initAngle;
          }
        }

        const animRefs = {
          waterJet: dynamicGroup?.getObjectByName('waterJet') ?? null,
          smokePuff: dynamicGroup?.getObjectByName('smokePuff') ?? null,
          alertBeacon: dynamicGroup?.getObjectByName('alert_beacon') ?? null,
          spinRotor: dynamicGroup?.getObjectByName('spinRotor') ?? null,
          cropGrowth: dynamicGroup?.getObjectByName('cropGrowth') ?? null,
          cropBlossoms: dynamicGroup?.getObjectByName('cropBlossoms') ?? null,
          cropFruits: dynamicGroup?.getObjectByName('cropFruits') ?? null,
          cropBasketFill: dynamicGroup?.getObjectByName('cropBasketFill') ?? null,
          farmLivestock: dynamicGroup?.getObjectByName('farmLivestock') ?? null,
          venueShow,
          venueActors,
          venueGladiators,
          venueLions,
          venueChariots,
          venueCrowd,
          roadblockArms,
          ballistaTurret: dynamicGroup?.getObjectByName('ballistaTurret') ?? null,
        };

        let chunk = this.staticChunks.get(chunkKey);
        if (!chunk) {
          chunk = { group: new THREE.Group(), buildingIds: new Set<string>() };
          this.staticChunks.set(chunkKey, chunk);
        }
        chunk.buildingIds.add(b.id);
        this.dirtyChunks.add(chunkKey);

        this.buildingRecords.set(b.id, {
          chunkKey,
          staticBuckets,
          worldMatrix,
          dynamicGroup,
          animRefs,
          type: b.type,
          x: b.x,
          z: b.z,
          rotation: b.rotation,
          tier: b.houseTier,
          size,
          sizeX,
          sizeZ,
          governorRank: rankKey,
          onFire: b.onFire,
          god: b.dedicatedGod,
          connMask,
          stockLevel,
          watered,
          hasAqueduct,
          aqueductConnMask,
          onPlaza,
          invSig,
          rampSig,
          edgeWallSig,
          alertKind,
        });
      }
    }

    for (const [id, rec] of this.buildingRecords.entries()) {
      if (!seen.has(id)) {
        disposeStaticBuckets(rec.staticBuckets);
        if (rec.dynamicGroup) {
          this.disposeGroupResources(rec.dynamicGroup);
          this.scene.remove(rec.dynamicGroup);
        }
        this.animatedBuildings.delete(id);
        const chunk = this.staticChunks.get(rec.chunkKey);
        if (chunk) {
          chunk.buildingIds.delete(id);
          this.dirtyChunks.add(rec.chunkKey);
        }
        this.buildingRecords.delete(id);
      }
    }

    if (this.dirtyChunks.size > 0) {
      for (const chunkKey of this.dirtyChunks) {
        const chunk = this.staticChunks.get(chunkKey);
        if (!chunk) continue;
        this.scene.remove(chunk.group);
        this.disposeGroupResources(chunk.group);
        if (chunk.buildingIds.size === 0) {
          this.staticChunks.delete(chunkKey);
          continue;
        }
        const items: { buckets: StaticGeometryBucket[]; matrix: THREE.Matrix4 }[] = [];
        for (const id of chunk.buildingIds) {
          const rec = this.buildingRecords.get(id);
          if (rec && rec.staticBuckets.length > 0) {
            items.push({ buckets: rec.staticBuckets, matrix: rec.worldMatrix });
          }
        }
        const merged = buildMergedChunkGroup(items);
        chunk.group = merged;
        this.scene.add(merged);
      }
      this.dirtyChunks.clear();
      this.shadowDirty = true;
    }

    if (state.rallyPoint) {
      const rp = gridToWorld(state.rallyPoint.x, state.rallyPoint.z, state.gridSize);
      const rTile = inBounds(state.rallyPoint.x, state.rallyPoint.z, state.gridSize)
        ? state.tiles[tileIndex(state.rallyPoint.x, state.rallyPoint.z, state.gridSize)]
        : null;
      const rElev = Math.max(0, rTile?.elevation ?? 0);
      this.rallyBanner.position.set(rp.x, rElev + 0.04, rp.z);
      this.rallyBanner.visible = state.cohorts.length > 0;
    } else {
      this.rallyBanner.visible = false;
    }
  }

  private syncMaritime(state: GameState, elapsed: number): void {
    const list = state.maritime ?? [];
    const seen = new Set<string>();
    for (const ship of list) {
      seen.add(ship.id);
      let mesh = this.shipMeshes.get(ship.id);
      if (mesh && mesh.userData.kind !== ship.kind) {
        this.disposeGroupResources(mesh);
        this.scene.remove(mesh);
        mesh = undefined;
      }
      if (!mesh) {
        mesh = createShipMesh(ship.kind, this.palette);
        mesh.userData.kind = ship.kind;
        this.scene.add(mesh);
        this.shipMeshes.set(ship.id, mesh);
      }
      const pos = gridToWorld(ship.x, ship.z, state.gridSize);
      const bob = Math.sin(elapsed * 2.1 + ship.x * 1.4) * 0.045;
      let visualHeading =
        typeof mesh.userData.visualHeading === 'number' ? mesh.userData.visualHeading : ship.heading;
      const diff = Math.atan2(
        Math.sin(ship.heading - visualHeading),
        Math.cos(ship.heading - visualHeading),
      );
      visualHeading += diff * 0.18;
      let bankRoll = typeof mesh.userData.bankRoll === 'number' ? mesh.userData.bankRoll : 0;
      const targetBank = THREE.MathUtils.clamp(-diff * 0.55, -0.14, 0.14);
      bankRoll += (targetBank - bankRoll) * 0.14;
      mesh.userData.visualHeading = visualHeading;
      mesh.userData.bankRoll = bankRoll;
      mesh.position.set(pos.x, -0.05 + bob, pos.z);
      mesh.rotation.y = visualHeading;
      mesh.rotation.z = Math.sin(elapsed * 1.8 + ship.z) * 0.05 + bankRoll;
    }
    for (const [id, mesh] of this.shipMeshes.entries()) {
      if (!seen.has(id)) {
        this.disposeGroupResources(mesh);
        this.scene.remove(mesh);
        this.shipMeshes.delete(id);
      }
    }
  }

  private syncWalkers(state: GameState, elapsed: number): void {
    if (this.buildingStateMap.size !== state.buildings.length) {
      this.buildingStateMap.clear();
      for (let i = 0; i < state.buildings.length; i++) {
        const b = state.buildings[i];
        this.buildingStateMap.set(b.id, b);
      }
    }
    const byId = this.buildingStateMap;
    const useLod = this.zoomDist > 62;

    if (useLod) {
      this.walkerDetailGroup.visible = false;
      this.walkerLodBody.visible = state.walkers.length > 0;
      this.walkerLodHead.visible = state.walkers.length > 0;
      const maxCount = this.walkerLodBody.instanceMatrix.count;
      const count = Math.min(state.walkers.length, maxCount);
      for (let i = 0; i < count; i++) {
        const w = state.walkers[i];
        const pos = gridToWorld(w.x, w.z, state.gridSize);
        const wy =
          w.role === 'sentinel'
            ? sampleRampartElevation(state, w.x, w.z, byId)
            : sampleWalkableElevation(state, w.x, w.z, byId);
        const scale =
          (w.koTimer !== undefined ? 0.5 + Math.max(0, w.koTimer / 0.45) * 0.5 : 1) *
          (w.role === 'schoolchild' ? 0.68 : 1);

        _dummy.position.set(pos.x, wy + 0.28 * scale, pos.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        this.walkerLodBody.setMatrixAt(i, _dummy.matrix);
        _color.setHex(getWalkerColorHex(w.role));
        this.walkerLodBody.setColorAt(i, _color);

        _dummy.position.set(pos.x, wy + 0.68 * scale, pos.z);
        _dummy.updateMatrix();
        this.walkerLodHead.setMatrixAt(i, _dummy.matrix);
        _color.setHex(0xe6c3a5);
        this.walkerLodHead.setColorAt(i, _color);
      }
      this.walkerLodBody.count = count;
      this.walkerLodHead.count = count;
      this.walkerLodBody.instanceMatrix.needsUpdate = true;
      this.walkerLodHead.instanceMatrix.needsUpdate = true;
      if (this.walkerLodBody.instanceColor) this.walkerLodBody.instanceColor.needsUpdate = true;
      if (this.walkerLodHead.instanceColor) this.walkerLodHead.instanceColor.needsUpdate = true;

      if (this.walkerMeshes.size > 0) {
        const seen = new Set<string>();
        for (let i = 0; i < state.walkers.length; i++) seen.add(state.walkers[i].id);
        for (const [id, rec] of this.walkerMeshes.entries()) {
          if (!seen.has(id)) {
            this.walkerDetailGroup.remove(rec.group);
            this.walkerMeshes.delete(id);
          }
        }
      }
      return;
    }

    this.walkerDetailGroup.visible = true;
    this.walkerLodBody.visible = false;
    this.walkerLodHead.visible = false;
    const seen = new Set<string>();

    for (const w of state.walkers) {
      seen.add(w.id);
      let rec = this.walkerMeshes.get(w.id);
      if (rec && rec.group.userData.role !== w.role) {
        this.walkerDetailGroup.remove(rec.group);
        rec = undefined;
      }
      if (!rec) {
        const group = createWalkerMesh(w.role, this.palette);
        const body = group.getObjectByName('body') ?? null;
        const marketHelpers: {
          root: THREE.Object3D;
          leftLeg: THREE.Object3D | null;
          rightLeg: THREE.Object3D | null;
          leftArm: THREE.Object3D | null;
          rightArm: THREE.Object3D | null;
          basket: THREE.Object3D | null;
          carryMode: 'arms' | 'head';
          phaseOffset: number;
        }[] = [];
        for (const prefix of ['marketHelper1', 'marketHelper2'] as const) {
          const helperRoot = group.getObjectByName(prefix);
          if (helperRoot) {
            marketHelpers.push({
              root: helperRoot,
              leftLeg: helperRoot.getObjectByName(`${prefix}LegL`) ?? null,
              rightLeg: helperRoot.getObjectByName(`${prefix}LegR`) ?? null,
              leftArm: helperRoot.getObjectByName(`${prefix}ArmL`) ?? null,
              rightArm: helperRoot.getObjectByName(`${prefix}ArmR`) ?? null,
              basket: helperRoot.getObjectByName(`${prefix}Basket`) ?? null,
              carryMode: prefix === 'marketHelper1' ? 'arms' : 'head',
              phaseOffset: prefix === 'marketHelper1' ? 0.7 : 2.1,
            });
          }
        }
        rec = {
          group,
          contactShadow: group.getObjectByName('contactShadow') ?? null,
          body,
          leftLeg: body?.getObjectByName('leftLeg') ?? null,
          rightLeg: body?.getObjectByName('rightLeg') ?? null,
          leftArm: body?.getObjectByName('leftArm') ?? null,
          rightArm: body?.getObjectByName('rightArm') ?? null,
          walkerCart: body?.getObjectByName('walkerCart') ?? null,
          cartWheelL: body?.getObjectByName('cartWheelL') ?? null,
          cartWheelR: body?.getObjectByName('cartWheelR') ?? null,
          horseMount: body?.getObjectByName('horseMount') ?? null,
          horseLegFL: body?.getObjectByName('horseLegFL') ?? null,
          horseLegFR: body?.getObjectByName('horseLegFR') ?? null,
          horseLegBL: body?.getObjectByName('horseLegBL') ?? null,
          horseLegBR: body?.getObjectByName('horseLegBR') ?? null,
          horseHead: body?.getObjectByName('horseHead') ?? null,
          horseTail: body?.getObjectByName('horseTail') ?? null,
          lionCompanion: group.getObjectByName('lionCompanion') ?? null,
          lionLegFL: group.getObjectByName('lionLegFL') ?? null,
          lionLegFR: group.getObjectByName('lionLegFR') ?? null,
          lionLegBL: group.getObjectByName('lionLegBL') ?? null,
          lionLegBR: group.getObjectByName('lionLegBR') ?? null,
          lionHead: group.getObjectByName('lionHead') ?? null,
          lionTail: group.getObjectByName('lionTail') ?? null,
          marketHelpers,
        };
        this.walkerDetailGroup.add(group);
        this.walkerMeshes.set(w.id, rec);
      }
      const pos = gridToWorld(w.x, w.z, state.gridSize);
      const wy =
        w.role === 'sentinel'
          ? sampleRampartElevation(state, w.x, w.z, byId)
          : sampleWalkableElevation(state, w.x, w.z, byId);
      rec.group.position.set(pos.x, wy, pos.z);

      const dx = w.targetX - w.x;
      const dz = w.targetZ - w.z;
      const moving = Math.abs(dx) + Math.abs(dz) > 0.01;
      if (moving) {
        rec.group.rotation.y = Math.atan2(dx, dz);
      }
      const yaw = rec.group.rotation.y;

      if (rec.contactShadow) {
        if (w.role === 'sentinel') {
          rec.contactShadow.position.y = 0.03;
          rec.contactShadow.rotation.x = 0;
        } else {
          const sz = rec.contactShadow.position.z;
          const shFrontY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, sz + 0.25, byId, wy);
          const shBackY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, sz - 0.25, byId, wy);
          rec.contactShadow.position.y = (shFrontY + shBackY) * 0.5 - wy + 0.03;
          rec.contactShadow.rotation.x = Math.max(-0.65, Math.min(0.65, -Math.atan2(shFrontY - shBackY, 0.5)));
        }
      }

      if (rec.body) {
        if (w.koTimer !== undefined) {
          const ratio = Math.max(0, w.koTimer / 0.45);
          rec.body.rotation.x = (1 - ratio) * (Math.PI * 0.48);
          rec.group.scale.setScalar(0.5 + ratio * 0.5);
        } else if (w.role === 'siege_ram') {
          const ramFrontY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, 0.3, byId, wy);
          const ramBackY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, -0.3, byId, wy);
          rec.body.position.y = (ramFrontY + ramBackY) * 0.5 - wy;
          rec.body.rotation.x = Math.max(-0.65, Math.min(0.65, -Math.atan2(ramFrontY - ramBackY, 0.6)));
          rec.group.scale.setScalar(1);
        } else if (w.role === 'eques') {
          rec.group.scale.setScalar(1);
          const gallopPhase =
            elapsed * (w.state === 'rallying' ? 13.5 : 10.5) + w.x * 2.1 + w.z * 1.7;
          const hFrontY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, 0.34, byId, wy);
          const hBackY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, -0.34, byId, wy);
          const hCenterY = (hFrontY + hBackY) * 0.5;
          const hSlopePitch = Math.max(-0.65, Math.min(0.65, -Math.atan2(hFrontY - hBackY, 0.68)));
          const gallopBob = moving ? Math.abs(Math.sin(gallopPhase)) * 0.065 : 0;
          const gallopPitch = moving ? Math.sin(gallopPhase * 2) * 0.055 : 0;
          rec.body.position.y = hCenterY - wy + gallopBob;
          rec.body.rotation.x = hSlopePitch + gallopPitch;

          // 4-beat warhorse gallop/canter cycle
          if (rec.horseLegFL) rec.horseLegFL.rotation.x = moving ? Math.sin(gallopPhase) * 0.62 : 0;
          if (rec.horseLegFR) rec.horseLegFR.rotation.x = moving ? Math.sin(gallopPhase + 0.8) * 0.62 : 0;
          if (rec.horseLegBL) rec.horseLegBL.rotation.x = moving ? Math.sin(gallopPhase + Math.PI) * 0.58 : 0;
          if (rec.horseLegBR) rec.horseLegBR.rotation.x = moving ? Math.sin(gallopPhase + Math.PI + 0.8) * 0.58 : 0;
          if (rec.horseHead) {
            rec.horseHead.rotation.x = moving ? Math.sin(gallopPhase - 0.5) * 0.14 : Math.sin(elapsed * 1.8 + w.x) * 0.05;
          }
          if (rec.horseTail) {
            rec.horseTail.rotation.x = moving ? 0.32 + Math.sin(gallopPhase) * 0.16 : 0;
            rec.horseTail.rotation.y = Math.sin(elapsed * 3.8 + w.z) * 0.2;
          }
          // Rider stays seated astride the saddle while bracing shield & couching lance
          if (rec.leftLeg) rec.leftLeg.rotation.x = -0.25;
          if (rec.rightLeg) rec.rightLeg.rotation.x = -0.25;
          if (rec.leftArm) rec.leftArm.rotation.x = w.state === 'fighting' ? -0.58 : -0.18;
          if (rec.rightArm) {
            rec.rightArm.rotation.x =
              w.state === 'fighting'
                ? -0.35 + Math.sin(elapsed * 14) * 0.42
                : moving && w.state === 'rallying'
                  ? 0.25
                  : -0.1;
          }
        } else {
          const isChild = w.role === 'schoolchild';
          rec.body.rotation.x = isChild && moving ? 0.16 : 0;
          rec.group.scale.setScalar(1);
          const phase =
            elapsed * (w.state === 'fighting' ? 14 : isChild ? 16.5 : 9.5) +
            w.x * 2.6 +
            w.z * 1.9;
          const swing = moving ? Math.sin(phase) * (isChild ? 0.88 : 0.58) : 0;
          const bodyBob = moving ? Math.abs(Math.sin(phase)) * (isChild ? 0.075 : 0.045) : 0;
          rec.body.position.y = bodyBob;

          if (rec.leftLeg) rec.leftLeg.rotation.x = swing;
          if (rec.rightLeg) rec.rightLeg.rotation.x = -swing;

          if (w.role === 'market_buyer') {
            const carryBob = moving ? Math.sin(phase * 2) * 0.05 : 0;
            if (rec.leftArm) rec.leftArm.rotation.x = -0.65 + carryBob;
            if (rec.rightArm) rec.rightArm.rotation.x = -0.65 + carryBob;
          } else if (w.role === 'sagittarius' && w.state === 'fighting') {
            if (rec.leftArm) rec.leftArm.rotation.x = -1.35;
            if (rec.rightArm) rec.rightArm.rotation.x = -1.25 + Math.sin(elapsed * 9) * 0.35;
          } else if ((w.role === 'veles' || w.role === 'sentinel') && w.state === 'fighting') {
            if (rec.leftArm) rec.leftArm.rotation.x = -0.65;
            if (rec.rightArm) rec.rightArm.rotation.x = -1.85 + Math.sin(elapsed * 11) * 0.95;
          } else if (w.role !== 'cart_pusher' && w.role !== 'merchant') {
            const armFactor = isChild ? 0.95 : w.role === 'market_trader' ? 0.55 : 0.72;
            if (rec.leftArm) rec.leftArm.rotation.x = w.state === 'fighting' ? -0.6 : -swing * armFactor;
            if (rec.rightArm) {
              rec.rightArm.rotation.x =
                w.state === 'fighting' ? -0.9 + Math.sin(elapsed * 18) * 0.75 : swing * armFactor;
            }
          } else if (moving) {
            if (rec.cartWheelL) rec.cartWheelL.rotation.x = elapsed * 6;
            if (rec.cartWheelR) rec.cartWheelR.rotation.x = elapsed * 6;
          }

          if (rec.walkerCart) {
            const cartY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, 0.48, byId, wy);
            const dy = cartY - wy;
            const cartPitch = Math.max(-0.65, Math.min(0.65, -Math.atan2(dy, 0.48)));
            rec.walkerCart.rotation.x = cartPitch;
            rec.walkerCart.position.y = dy - bodyBob + 0.04 * Math.sin(cartPitch);
          }

          if (rec.lionCompanion) {
            const lionPhase = phase * 1.05 + 0.6;
            const lionStride = moving ? Math.sin(lionPhase) * 0.52 : 0;
            if (rec.lionLegFL) rec.lionLegFL.rotation.x = lionStride;
            if (rec.lionLegBR) rec.lionLegBR.rotation.x = lionStride;
            if (rec.lionLegFR) rec.lionLegFR.rotation.x = -lionStride;
            if (rec.lionLegBL) rec.lionLegBL.rotation.x = -lionStride;
            const lionFrontY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, -0.48, byId, wy);
            const lionBackY = sampleOffsetWalkableElevation(state, w.x, w.z, yaw, 0, -0.74, byId, wy);
            const lionCenterY = (lionFrontY + lionBackY) * 0.5;
            const lionSlopePitch = Math.max(-0.65, Math.min(0.65, -Math.atan2(lionFrontY - lionBackY, 0.26)));
            rec.lionCompanion.position.y = (lionCenterY - wy) + (moving ? Math.abs(Math.sin(lionPhase)) * 0.032 : 0);
            rec.lionCompanion.rotation.x = lionSlopePitch + (moving ? Math.sin(lionPhase * 2) * 0.04 : 0);
            if (rec.lionHead) {
              rec.lionHead.rotation.y = Math.sin(elapsed * 2.2 + w.x) * (moving ? 0.14 : 0.22);
              rec.lionHead.rotation.x = moving ? Math.sin(lionPhase) * 0.06 : Math.sin(elapsed * 1.8) * 0.05;
            }
            if (rec.lionTail) {
              rec.lionTail.rotation.y = Math.sin(elapsed * (moving ? 6.5 : 3.2) + w.z * 2.1) * 0.36;
              rec.lionTail.rotation.x = Math.sin(elapsed * 3.0 + w.x) * 0.12;
            }
          }

          for (const h of rec.marketHelpers) {
            const hPhase = elapsed * 13.8 + w.x * 2.6 + w.z * 1.9 + h.phaseOffset;
            const hSwing = moving ? Math.sin(hPhase) * 0.72 : 0;
            const hY = sampleOffsetWalkableElevation(
              state,
              w.x,
              w.z,
              yaw,
              h.root.position.x,
              h.root.position.z,
              byId,
              wy,
            );
            h.root.position.y = (hY - wy) + (moving ? Math.abs(Math.sin(hPhase)) * 0.048 : 0);
            h.root.rotation.x = moving ? 0.08 : 0;
            if (h.leftLeg) h.leftLeg.rotation.x = hSwing;
            if (h.rightLeg) h.rightLeg.rotation.x = -hSwing;
            if (h.carryMode === 'arms') {
              const armBob = moving ? Math.sin(hPhase * 2) * 0.05 : 0;
              if (h.leftArm) h.leftArm.rotation.x = -0.95 + armBob;
              if (h.rightArm) h.rightArm.rotation.x = -0.95 + armBob;
              if (h.basket) h.basket.rotation.z = moving ? Math.sin(hPhase) * 0.05 : 0;
            } else {
              if (h.leftArm) h.leftArm.rotation.x = -hSwing * 0.75;
              if (h.rightArm) h.rightArm.rotation.x = -2.85 + (moving ? Math.sin(hPhase) * 0.06 : 0);
              if (h.basket) h.basket.rotation.z = moving ? -Math.sin(hPhase) * 0.06 : 0;
            }
          }
        }
      }
    }

    for (const [id, rec] of this.walkerMeshes.entries()) {
      if (!seen.has(id)) {
        this.walkerDetailGroup.remove(rec.group);
        this.walkerMeshes.delete(id);
      }
    }
  }

  private syncAnimals(state: GameState, elapsed: number): void {
    const list = state.animals ?? [];
    if (this.zoomDist > 62) {
      this.animalDetailGroup.visible = false;
      if (this.animalMeshes.size > 0) {
        const seen = new Set<string>();
        for (let i = 0; i < list.length; i++) seen.add(list[i].id);
        for (const [id, rec] of this.animalMeshes.entries()) {
          if (!seen.has(id)) {
            this.animalDetailGroup.remove(rec.group);
            this.animalMeshes.delete(id);
          }
        }
      }
      return;
    }

    this.animalDetailGroup.visible = true;
    const seen = new Set<string>();
    for (const a of list) {
      seen.add(a.id);
      let rec = this.animalMeshes.get(a.id);
      if (rec && rec.group.userData.kind !== a.kind) {
        this.animalDetailGroup.remove(rec.group);
        rec = undefined;
      }
      if (!rec) {
        const group = createAnimalMesh(a.kind);
        rec = {
          group,
          body: group.getObjectByName('animalBody') ?? null,
          legFL: group.getObjectByName('legFL') ?? null,
          legFR: group.getObjectByName('legFR') ?? null,
          legBL: group.getObjectByName('legBL') ?? null,
          legBR: group.getObjectByName('legBR') ?? null,
          head: group.getObjectByName('headGroup') ?? null,
          tail: group.getObjectByName('tailGroup') ?? null,
        };
        this.animalDetailGroup.add(group);
        this.animalMeshes.set(a.id, rec);
      }
      const pos = gridToWorld(a.x, a.z, state.gridSize);
      const gx = Math.max(0, Math.min(state.gridSize - 1, Math.floor(a.x)));
      const gz = Math.max(0, Math.min(state.gridSize - 1, Math.floor(a.z)));
      const tile = state.tiles[tileIndex(gx, gz, state.gridSize)];
      const ay = Math.max(0, tile?.elevation ?? 0.02);
      rec.group.position.set(pos.x, ay, pos.z);
      rec.group.rotation.y = a.facing;

      const walking = a.state === 'walk';
      const animalPhase = elapsed * 8.5 + a.x * 3.1 + a.z * 2.2;
      const stride = walking ? Math.sin(animalPhase) * 0.45 : 0;
      if (rec.body) {
        rec.body.position.y = walking ? Math.abs(Math.sin(animalPhase)) * 0.025 : 0;
      }
      if (rec.legFL) rec.legFL.rotation.x = stride;
      if (rec.legBR) rec.legBR.rotation.x = stride;
      if (rec.legFR) rec.legFR.rotation.x = -stride;
      if (rec.legBL) rec.legBL.rotation.x = -stride;

      if (rec.head) {
        rec.head.rotation.x = walking
          ? Math.sin(elapsed * 4.2 + a.x) * 0.06
          : 0.46 + Math.sin(elapsed * 2.4 + a.x * 2.3) * 0.14;
      }
      if (rec.tail) {
        rec.tail.rotation.y = Math.sin(elapsed * (walking ? 7.2 : 2.8) + a.z * 2.5) * (walking ? 0.34 : 0.18);
        rec.tail.rotation.x = walking ? Math.sin(animalPhase * 0.5) * 0.08 : 0.04;
      }
    }
    for (const [id, rec] of this.animalMeshes.entries()) {
      if (!seen.has(id)) {
        this.animalDetailGroup.remove(rec.group);
        this.animalMeshes.delete(id);
      }
    }
  }

  private syncProjectiles(state: GameState): void {
    const seen = new Set<string>();
    const gs = state.gridSize;
    for (const p of state.combatProjectiles) {
      seen.add(p.id);
      const kind = p.kind ?? 'ballista';
      let bolt = this.projectileMeshes.get(p.id);
      if (!bolt) {
        const geo =
          kind === 'arrow'
            ? this.arrowGeo
            : kind === 'javelin'
              ? this.javelinGeo
              : kind === 'heavy_ballista'
                ? this.heavyBoltGeo
                : this.boltGeo;
        const pMat =
          kind === 'arrow'
            ? this.arrowMat
            : kind === 'javelin'
              ? this.javelinMat
              : kind === 'heavy_ballista'
                ? this.heavyBoltMat
                : this.boltMat;
        bolt = new THREE.Mesh(geo, pMat);
        this.scene.add(bolt);
        this.projectileMeshes.set(p.id, bolt);
      }
      const from = gridToWorld(p.fromX, p.fromZ, gs);
      const to = gridToWorld(p.toX, p.toZ, gs);
      const isTowerBolt = kind === 'ballista' || kind === 'heavy_ballista';
      const fromElev =
        isTowerBolt || p.fromYOffset !== undefined
          ? Math.max(
              0,
              state.tiles[
                tileIndex(
                  Math.max(0, Math.min(gs - 1, Math.round(p.fromX))),
                  Math.max(0, Math.min(gs - 1, Math.round(p.fromZ))),
                  gs,
                )
              ]?.elevation ?? 0,
            )
          : sampleWalkableElevation(state, p.fromX, p.fromZ, this.buildingStateMap);
      const toElev = isTowerBolt
        ? Math.max(
            0,
            state.tiles[
              tileIndex(
                Math.max(0, Math.min(gs - 1, Math.round(p.toX))),
                Math.max(0, Math.min(gs - 1, Math.round(p.toZ))),
                gs,
              )
            ]?.elevation ?? 0,
          )
        : sampleWalkableElevation(state, p.toX, p.toZ, this.buildingStateMap);
      const fromY =
        fromElev +
        (p.fromYOffset !== undefined
          ? p.fromYOffset
          : kind === 'heavy_ballista'
            ? 4.26
            : kind === 'arrow'
              ? 0.68
              : kind === 'javelin'
                ? 0.72
                : 2.45);
      const toY = toElev + (isTowerBolt ? 0.55 : 0.52);
      const arcH =
        kind === 'heavy_ballista' ? 1.35 : kind === 'arrow' ? 0.85 : kind === 'javelin' ? 0.62 : 1.15;
      const t = Math.min(1, Math.max(0, p.progress));
      const nextT = Math.min(1, t + 0.08);
      const cx = from.x + (to.x - from.x) * t;
      const cz = from.z + (to.z - from.z) * t;
      const cy = fromY * (1 - t) + toY * t + Math.sin(t * Math.PI) * arcH;

      const nx = from.x + (to.x - from.x) * nextT;
      const nz = from.z + (to.z - from.z) * nextT;
      const ny = fromY * (1 - nextT) + toY * nextT + Math.sin(nextT * Math.PI) * arcH;

      bolt.position.set(cx, cy, cz);
      _v3c.set(nx, ny, nz);
      bolt.lookAt(_v3c);
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
  }

  private updateOverlay(state: GameState): void {
    const mode = this.callbacks.getOverlay();
    const tool = this.callbacks.getTool();
    const showLotRoadZones = mode === 'none' && tool === 'house' && state.screen === 'playing';
    if (mode === 'none' && !showLotRoadZones) {
      this.overlayMesh.visible = false;
      return;
    }

    const now = performance.now();
    const overlayKey = `${mode}|${showLotRoadZones ? 1 : 0}|${state.gridSize}|${state.buildings.length}`;
    if (
      this.overlayMesh.visible &&
      overlayKey === this.lastOverlayKey &&
      now - this.lastOverlayUpdateMs < 250
    ) {
      return;
    }

    this.overlayMesh.visible = true;
    const overlayMat = this.overlayMesh.material as THREE.MeshBasicMaterial;
    overlayMat.opacity = showLotRoadZones ? 0.36 : 0.54;
    this.lastOverlayKey = overlayKey;
    this.lastOverlayUpdateMs = now;

    if (showLotRoadZones) {
      // Classic Caesar 3 helper: gently highlight valid empty land within 2 tiles of any road when zoning Lots!
      let count = 0;
      _color.setHex(0x6dd685);
      for (let i = 0; i < state.tiles.length; i++) {
        const t = state.tiles[i];
        if (t.buildingId || t.terrain === 'water' || t.terrain === 'rock' || t.terrain === 'cliff' || t.terrain === 'ramp') continue;
        if (!isNearRoad(state, t.x, t.z, 2)) continue;
        const pos = gridToWorld(t.x, t.z, state.gridSize);
        _dummy.position.set(pos.x, Math.max(0, t.elevation) + 0.11, pos.z);
        _dummy.scale.set(1, 1, 1);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        this.overlayMesh.setMatrixAt(count, _dummy.matrix);
        this.overlayMesh.setColorAt(count, _color);
        count++;
      }
      this.overlayMesh.count = count;
      this.overlayMesh.instanceMatrix.needsUpdate = true;
      if (this.overlayMesh.instanceColor) this.overlayMesh.instanceColor.needsUpdate = true;
      this.overlayLastUsedLotMode = true;
      return;
    }

    const total = state.tiles.length;
    const needFullMatrices =
      !this.overlayFullMatricesReady ||
      !this.overlayFullMatrices ||
      this.overlayFullMatrices.length !== total * 16;
    if (needFullMatrices) {
      const matrices = new Float32Array(total * 16);
      for (let i = 0; i < total; i++) {
        const t = state.tiles[i];
        const pos = gridToWorld(t.x, t.z, state.gridSize);
        _dummy.position.set(pos.x, Math.max(0, t.elevation) + 0.14, pos.z);
        _dummy.scale.set(1, 1, 1);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        _dummy.matrix.toArray(matrices, i * 16);
      }
      this.overlayFullMatrices = matrices;
      this.overlayFullMatricesReady = true;
      (this.overlayMesh.instanceMatrix.array as Float32Array).set(matrices);
      this.overlayMesh.instanceMatrix.needsUpdate = true;
      this.overlayLastUsedLotMode = false;
    } else if (this.overlayLastUsedLotMode && this.overlayFullMatrices) {
      (this.overlayMesh.instanceMatrix.array as Float32Array).set(this.overlayFullMatrices);
      this.overlayMesh.instanceMatrix.needsUpdate = true;
      this.overlayLastUsedLotMode = false;
    }

    this.overlayMesh.count = total;
    if (this.buildingStateMap.size !== state.buildings.length) {
      this.buildingStateMap.clear();
      for (let i = 0; i < state.buildings.length; i++) {
        const b = state.buildings[i];
        this.buildingStateMap.set(b.id, b);
      }
    }
    const byId = this.buildingStateMap;

    for (let i = 0; i < total; i++) {
      const t = state.tiles[i];
      const b = t.buildingId ? byId.get(t.buildingId) : null;

      if (mode === 'water') {
        if (t.aqueductPowered) _color.setHex(0x4be6eb);
        else if (t.waterCoverage > 15) _color.setHex(0x289fd6);
        else if (t.reservoirPiped) _color.setHex(0x1b5670);
        else _color.setHex(0x3a3228);
      } else if (mode === 'desirability') {
        if (t.desirability >= 14) _color.setHex(0x3cb371);
        else if (t.desirability >= 4) _color.setHex(0xc8a94a);
        else if (t.desirability < -2) _color.setHex(0xb83b36);
        else _color.setHex(0x6c655a);
      } else if (mode === 'labor') {
        if (b && BUILDINGS[b.type].workersRequired > 0) {
          const eff = b.laborEfficiency ?? 1;
          if (!b.hasLaborAccess || b.workers === 0) _color.setHex(0xd63628);
          else if (b.workers < BUILDINGS[b.type].workersRequired || eff < 0.65) _color.setHex(0xe07a24);
          else if (eff < 0.88) _color.setHex(0xd9b232);
          else _color.setHex(0x46c982);
        } else if (b?.type === 'house' && b.houseTier >= 1) {
          _color.setHex(0xded0b6);
        } else {
          _color.setHex(0x3b352d);
        }
      } else if (mode === 'risk') {
        const maxRisk = b ? Math.max(b.fireRisk, b.collapseRisk) : 0;
        if (b?.onFire || maxRisk > 65) _color.setHex(0xd63628);
        else if (maxRisk > 30) _color.setHex(0xd99026);
        else _color.setHex(0x3b6e4c);
      } else if (mode === 'crime') {
        const cr = b ? b.crimeRisk : 0;
        if (cr >= 60) _color.setHex(0xc92a38);
        else if (cr >= 25) _color.setHex(0xd99026);
        else if (b?.type === 'prefecture') _color.setHex(0x46c99b);
        else _color.setHex(0x36473d);
      } else if (mode === 'culture') {
        const score =
          (t.healthCoverage ? 1 : 0) +
          (t.educationCoverage || t.schoolCoverage ? 1 : 0) +
          (t.entertainmentCoverage ? 1 : 0) +
          (t.religionCoverage ? 1 : 0) +
          (t.bathCoverage ? 1 : 0);
        if (score >= 4) _color.setHex(0x46c99b);
        else if (score >= 2) _color.setHex(0x4e96d4);
        else if (score >= 1) _color.setHex(0xc89d4a);
        else _color.setHex(0x3b352d);
      } else {
        // Wealth / Tax overlay
        if (b?.type === 'house') {
          _color.setHex(
            b.houseTier === 0
              ? 0x6b6052
              : b.houseTier >= 10
                ? 0xf5d76e
                : b.houseTier >= 5
                  ? 0xc89d4a
                  : 0x8a724a,
          );
        } else {
          _color.setHex(0x3c362e);
        }
      }
      this.overlayMesh.setColorAt(i, _color);
    }
    if (this.overlayMesh.instanceColor) this.overlayMesh.instanceColor.needsUpdate = true;
  }

  private computeDragPath(start: { x: number; z: number }, end: { x: number; z: number }): { x: number; z: number }[] {
    const path: { x: number; z: number }[] = [];
    const dx = Math.sign(end.x - start.x);
    const dz = Math.sign(end.z - start.z);
    let cx = start.x;
    let cz = start.z;
    path.push({ x: cx, z: cz });
    while (cx !== end.x) {
      cx += dx;
      path.push({ x: cx, z: cz });
    }
    while (cz !== end.z) {
      cz += dz;
      path.push({ x: cx, z: cz });
    }
    return path;
  }

  private computeDragRect(start: { x: number; z: number }, end: { x: number; z: number }): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    const minX = Math.min(start.x, end.x);
    const maxX = Math.max(start.x, end.x);
    const minZ = Math.min(start.z, end.z);
    const maxZ = Math.max(start.z, end.z);
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        out.push({ x, z });
        if (out.length >= 400) return out;
      }
    }
    return out;
  }

  private updateDragPreview(state: GameState): void {
    const tool = this.callbacks.getTool();
    const isRectDrag = DRAG_RECT_TOOLS.has(tool);
    const isLineDrag = DRAG_LINE_TOOLS.has(tool);
    if (
      !this.isLeftPainting ||
      !this.dragStartTile ||
      !this.hoveredTile ||
      (!isLineDrag && !isRectDrag) ||
      tool === 'inspect' ||
      tool === 'rally' ||
      tool === 'pipette'
    ) {
      if (this.dragPreviewMesh.visible) {
        this.callbacks.onDragPreviewChange?.(null);
      }
      this.dragPreviewMesh.visible = false;
      this.dragPathTiles = [];
      return;
    }

    const path = isRectDrag
      ? this.computeDragRect(this.dragStartTile, this.hoveredTile)
      : this.computeDragPath(this.dragStartTile, this.hoveredTile);
    this.dragPathTiles = path;
    let validCount = 0;
    const isDemolishDrag = tool === 'demolish';
    const unitCost = isDemolishDrag ? 0 : BUILDINGS[tool as BuildingType].cost;

    const maxCount = Math.min(path.length, 400);
    for (let i = 0; i < maxCount; i++) {
      const pt = path[i];
      const pos = gridToWorld(pt.x, pt.z, state.gridSize);
      const tile = state.tiles[tileIndex(pt.x, pt.z, state.gridSize)];
      _dummy.position.set(pos.x, Math.max(0, tile.elevation) + 0.16, pos.z);
      _dummy.scale.set(1, 1, 1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.dragPreviewMesh.setMatrixAt(i, _dummy.matrix);
      if (isDemolishDrag) {
        const hasBuilding = Boolean(tile.buildingId);
        if (hasBuilding) validCount += 1;
        _color.setHex(hasBuilding ? 0xd9483b : 0x5c4f41);
      } else {
        const ok = canPlaceBuilding(state, tool as BuildingType, pt.x, pt.z).ok;
        if (ok) validCount += 1;
        _color.setHex(ok ? 0x52c47c : 0xd9483b);
      }
      this.dragPreviewMesh.setColorAt(i, _color);
    }

    this.dragPreviewMesh.count = maxCount;
    this.dragPreviewMesh.visible = maxCount > 0;
    this.dragPreviewMesh.instanceMatrix.needsUpdate = true;
    if (this.dragPreviewMesh.instanceColor) this.dragPreviewMesh.instanceColor.needsUpdate = true;

    this.callbacks.onDragPreviewChange?.({
      tool: isDemolishDrag ? 'demolish' : (tool as BuildingType),
      count: maxCount,
      validCount,
      totalCost: validCount * unitCost,
    });
  }

  private updateHoverPreview(): void {
    const tool = this.callbacks.getTool();
    const state = this.callbacks.getState();

    if (state.screen !== 'playing' || !this.hoveredTile) {
      this.hoverRing.visible = false;
      this.coverageRing.visible = false;
      if (this.dragPreviewMesh.visible) {
        this.callbacks.onDragPreviewChange?.(null);
      }
      this.dragPreviewMesh.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      return;
    }

    this.updateDragPreview(state);

    const { x, z } = this.hoveredTile;
    const isBuildTool =
      tool !== 'inspect' && tool !== 'demolish' && tool !== 'rally' && tool !== 'pipette';
    const fp = isBuildTool ? (BUILDINGS[tool].footprint ?? 1) : 1;
    const offset = (fp - 1) * 0.5;
    const pos = gridToWorld(x + offset, z + offset, state.gridSize);
    const tile = state.tiles[tileIndex(x, z, state.gridSize)];
    const y = Math.max(0, tile?.elevation ?? 0) + 0.08;

    this.hoverRing.visible = !this.isLeftPainting;
    const placeValid = isBuildTool ? canPlaceBuilding(state, tool, x, z).ok : false;
    const ringY = tool === 'ballista_tower' && placeValid ? y + WALL_RAMPART_Y : y;
    this.hoverRing.position.set(pos.x, ringY, pos.z);
    this.hoverRing.scale.set(fp, 1, fp);
    const ringMat = this.hoverRing.material as THREE.MeshBasicMaterial;

    if (tool === 'demolish') ringMat.color.setHex(0xd9483b);
    else if (tool === 'rally') ringMat.color.setHex(0xc89d4a);
    else if (tool === 'pipette') ringMat.color.setHex(0x6bc2e8);
    else if (tool === 'inspect') ringMat.color.setHex(0xf3ece1);
    else ringMat.color.setHex(placeValid ? 0x52c47c : 0xd9483b);

    const isWalkerOnly =
      isBuildTool && (tool === 'market' || tool === 'granary' || tool === 'warehouse' || tool === 'harbor');
    const serviceRad = isBuildTool && !isWalkerOnly ? (BUILDINGS[tool].serviceRadius ?? 0) : 0;
    if (isBuildTool && !isWalkerOnly && !this.isLeftPainting && serviceRad > 0) {
      const worldRad = serviceRad * TILE_SIZE;
      this.coverageRing.visible = true;
      this.coverageRing.position.set(pos.x, y + 0.03, pos.z);
      this.coverageRing.scale.set(worldRad, 1, worldRad);
      const cat = BUILDINGS[tool].category;
      const isWaterTool = tool === 'fountain' || tool === 'well' || tool === 'reservoir' || tool === 'bathhouse';
      const ringHex = isWaterTool
        ? 0x56c5e8
        : cat === 'military' || tool === 'prefecture' || tool === 'engineer_post'
          ? 0x56c982
          : 0xe4bc69;
      this.coverageRingMat.color.setHex(ringHex);
      this.coverageFillMat.color.setHex(ringHex);
    } else {
      this.coverageRing.visible = false;
    }

    if (isBuildTool && !this.isLeftPainting) {
      const activeGod = tool === 'temple' ? this.callbacks.getTempleGod?.() : undefined;
      if (this.ghostType !== tool || (tool === 'temple' && this.ghostGod !== activeGod)) {
        if (this.ghostGroup) {
          this.disposeGroupResources(this.ghostGroup);
          this.scene.remove(this.ghostGroup);
        }
        this.ghostGroup = createBuildingMesh(
          tool,
          this.palette,
          tool === 'house' ? 0 : 2,
          activeGod,
          0,
          0,
          fp,
          getGovernorRankIndex(state),
        );
        this.ghostGod = activeGod;
        const sharedGhostMat = new THREE.MeshBasicMaterial({
          color: 0xe4bc69,
          transparent: true,
          opacity: 0.42,
        });
        const replacedMats = new Set<THREE.Material>();
        this.ghostGroup.traverse((obj) => {
          const ud = obj.userData as Record<string, unknown> | undefined;
          if (ud) {
            for (const key of ['cropMat', 'blossomMat', 'fruitMat']) {
              const um = ud[key];
              if (um instanceof THREE.Material && !this.paletteMaterials.has(um)) {
                replacedMats.add(um);
                delete ud[key];
              }
            }
          }
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            if (m.material === this.palette.buildingShadow || m.material === this.palette.contactShadow) {
              m.visible = false;
              return;
            }
            const list = Array.isArray(m.material) ? m.material : [m.material];
            for (const oldMat of list) {
              if (oldMat instanceof THREE.Material && !this.paletteMaterials.has(oldMat)) {
                replacedMats.add(oldMat);
              }
            }
            m.material = sharedGhostMat;
            m.castShadow = false;
          }
        });
        for (const oldMat of replacedMats) oldMat.dispose();
        this.scene.add(this.ghostGroup);
        this.ghostType = tool;
      }
      if (this.ghostGroup) {
        this.ghostGroup.visible = placeValid;
        this.ghostGroup.position.set(pos.x, Math.max(0, tile?.elevation ?? 0), pos.z);
        const manualRot = this.callbacks.getManualRotation?.() ?? false;
        const previewRot = manualRot
          ? this.callbacks.getRotation()
          : (computeRoadFacingRotation(state, x, z, fp) ?? this.callbacks.getRotation());
        this.ghostGroup.rotation.y = tool === 'ballista_tower' ? 0 : (previewRot * Math.PI) / 2;
      }
    } else if (this.ghostGroup) {
      this.ghostGroup.visible = false;
    }
  }

  public focusOnWorld(x: number, z: number): void {
    const pos = gridToWorld(x, z, this.gridSize);
    this.targetPos.set(pos.x, 0, pos.z);
  }

  public rotateCameraStep(deltaQuarterTurns: number): void {
    const snapped = Math.round((this.targetYaw - Math.PI * 0.25) / (Math.PI * 0.5));
    this.targetYaw = Math.PI * 0.25 + (snapped + deltaQuarterTurns) * (Math.PI * 0.5);
  }

  public orientNorth(): void {
    this.targetYaw = Math.PI * 0.25;
  }

  public resetCamera(): void {
    this.centerCameraOnProvince(this.callbacks.getState(), false);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private screenToGrid(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    _v2.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _v2.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_v2, this.camera);
    const hit = this.raycaster.ray.intersectPlane(_groundPlane, _v3);
    if (!hit) return null;
    const g = worldToGrid(hit.x, hit.z, this.gridSize);
    return inBounds(g.x, g.z, this.gridSize) ? g : null;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      (e.target instanceof HTMLElement && e.target.isContentEditable)
    ) {
      return;
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.isRightDragging = false;
    this.isLeftPainting = false;
    this.dragStartTile = null;
    this.dragPathTiles = [];
    this.dragPreviewMesh.visible = false;
    this.callbacks.onDragPreviewChange?.(null);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isRightDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.targetYaw -= dx * 0.007;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0055, 0.26, 1.32);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }
    const now = performance.now();
    if (now - this.lastRaycastMs < 24) return;
    this.lastRaycastMs = now;
    this.hoveredTile = this.screenToGrid(e.clientX, e.clientY);
  };

  private onPointerDown = (e: PointerEvent) => {
    const state = this.callbacks.getState();
    if (state.screen !== 'playing') return;
    if (e.button === 2 || e.button === 1) {
      if (e.button === 1) e.preventDefault();
      this.isRightDragging = true;
      this.rightDownX = e.clientX;
      this.rightDownY = e.clientY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }
    if (e.button === 0) {
      const tool = this.callbacks.getTool();
      const tile = this.screenToGrid(e.clientX, e.clientY);
      this.hoveredTile = tile;

      if (tool === 'inspect' && this.callbacks.onWalkerClick && tile) {
        const hitX = _v3.x;
        const hitZ = _v3.z;
        let bestWalkerId: string | null = null;
        let bestDist = 0.65 * TILE_SIZE;
        for (const w of state.walkers) {
          if (w.koTimer !== undefined) continue;
          const wp = gridToWorld(w.x, w.z, state.gridSize);
          const dist = Math.hypot(wp.x - hitX, wp.z - hitZ);
          if (dist < bestDist) {
            bestDist = dist;
            bestWalkerId = w.id;
          }
        }
        if (bestWalkerId) {
          this.callbacks.onWalkerClick(bestWalkerId);
          return;
        }
      }

      if (tile) {
        if (DRAG_LINE_TOOLS.has(tool) || DRAG_RECT_TOOLS.has(tool)) {
          this.isLeftPainting = true;
          this.dragStartTile = tile;
          this.dragPathTiles = [tile];
        } else {
          this.callbacks.onTileClick(tile.x, tile.z);
        }
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.isRightDragging && (e.button === 2 || e.button === 1)) {
      const dist = Math.hypot(e.clientX - this.rightDownX, e.clientY - this.rightDownY);
      if (dist < 6) {
        this.callbacks.onRightClick?.();
      }
      this.isRightDragging = false;
    }
    if (e.button === 0 && this.isLeftPainting && this.dragStartTile) {
      const tool = this.callbacks.getTool();
      const endTile = this.screenToGrid(e.clientX, e.clientY) ?? this.hoveredTile ?? this.dragStartTile;
      const isRectDrag = DRAG_RECT_TOOLS.has(tool);
      const isLineDrag = DRAG_LINE_TOOLS.has(tool);
      const tilesToBuild = isRectDrag
        ? this.computeDragRect(this.dragStartTile, endTile)
        : isLineDrag
          ? this.computeDragPath(this.dragStartTile, endTile)
          : [this.dragStartTile];
      if (tool === 'demolish' && this.callbacks.onDemolishTiles) {
        this.callbacks.onDemolishTiles(tilesToBuild);
      } else if (tilesToBuild.length > 1 && this.callbacks.onBatchPlaceTiles) {
        this.callbacks.onBatchPlaceTiles(tilesToBuild);
      } else {
        for (const pt of tilesToBuild) {
          this.callbacks.onTileClick(pt.x, pt.z);
        }
      }
      this.dragStartTile = null;
      this.dragPathTiles = [];
      this.dragPreviewMesh.visible = false;
      this.callbacks.onDragPreviewChange?.(null);
      this.isLeftPainting = false;
    } else if (e.button === 0) {
      this.isLeftPainting = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.callbacks.getState().screen !== 'playing') return;
    e.preventDefault();
    const maxZoom = Math.max(96, this.worldSpan * 0.56);
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + e.deltaY * 0.042, 14, maxZoom);
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  private updateCamera(dt: number, state: GameState): void {
    if (state.screen === 'title') {
      this.orbitAngleTitle += dt * 0.12;
      const radius = 44;
      const cx = Math.cos(this.orbitAngleTitle) * radius;
      const cz = Math.sin(this.orbitAngleTitle) * radius + 4;
      this.camera.position.set(cx, 27, cz);
      this.camera.lookAt(0, 0.8, 0);
      return;
    }
    if (state.screen !== 'playing') return;

    const panSpeed = 30 * dt * (this.zoomDist / 38);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      this.targetPos.x += forwardX * panSpeed;
      this.targetPos.z += forwardZ * panSpeed;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      this.targetPos.x -= forwardX * panSpeed;
      this.targetPos.z -= forwardZ * panSpeed;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      this.targetPos.x -= rightX * panSpeed;
      this.targetPos.z -= rightZ * panSpeed;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      this.targetPos.x += rightX * panSpeed;
      this.targetPos.z += rightZ * panSpeed;
    }
    if (this.keys.has('KeyQ')) this.targetYaw -= 1.4 * dt;
    if (this.keys.has('KeyE')) this.targetYaw += 1.4 * dt;

    this.targetPos.x = THREE.MathUtils.clamp(this.targetPos.x, -this.halfWorld + 2, this.halfWorld - 2);
    this.targetPos.z = THREE.MathUtils.clamp(this.targetPos.z, -this.halfWorld + 2, this.halfWorld - 2);

    const k = 1 - Math.exp(-8 * dt);
    this.currentTarget.lerp(this.targetPos, k);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this.zoomDist += (this.targetZoom - this.zoomDist) * k;

    const horiz = Math.cos(this.pitch) * this.zoomDist;
    const height = Math.sin(this.pitch) * this.zoomDist;

    _v3b.set(
      this.currentTarget.x + Math.sin(this.yaw) * horiz,
      height,
      this.currentTarget.z + Math.cos(this.yaw) * horiz,
    );
    this.camera.position.lerp(_v3b, Math.min(1, k * 1.4));

    const shake = state.earthquakeShake ?? 0;
    if (shake > 0.01) {
      const tNow = performance.now() * 0.045;
      this.camera.position.x += Math.sin(tNow * 1.3) * shake * 0.55;
      this.camera.position.z += Math.cos(tNow * 1.7) * shake * 0.55;
    }
    this.camera.lookAt(this.currentTarget.x, 0.5, this.currentTarget.z);

    // Throttled camera viewport update for top-right Minimap yellow viewport frame
    const now = performance.now();
    if (this.callbacks.onViewportChange && now - this.lastViewportEmitMs > 120) {
      this.lastViewportEmitMs = now;
      const g = worldToGrid(this.currentTarget.x, this.currentTarget.z, this.gridSize);
      const span = Math.max(8, Math.round((this.zoomDist * 0.78) / TILE_SIZE));
      if (g.x !== this.lastViewportCx || g.z !== this.lastViewportCz || span !== this.lastViewportSpan) {
        this.lastViewportCx = g.x;
        this.lastViewportCz = g.z;
        this.lastViewportSpan = span;
        this.callbacks.onViewportChange({ cx: g.x, cz: g.z, span });
      }
    }
  }

  private disposeGroupResources(group: THREE.Object3D): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const skipSharedGeos = Boolean(group.userData?.sharedGeometries);
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry instanceof THREE.BufferGeometry && !skipSharedGeos && !obj.userData?.sharedGeometries) {
        geos.add(mesh.geometry);
      }
      if (mesh.material) {
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) {
          if (m instanceof THREE.Material && !this.paletteMaterials.has(m)) {
            mats.add(m);
          }
        }
      }
      const ud = obj.userData as Record<string, unknown> | undefined;
      if (ud) {
        for (const key of ['cropMat', 'blossomMat', 'fruitMat']) {
          const mat = ud[key];
          if (mat instanceof THREE.Material && !this.paletteMaterials.has(mat)) {
            mats.add(mat);
          }
        }
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }

  private ensureMapSynced(state: GameState): void {
    const alpineSubtype: AlpineSubtype =
      (state.biome ?? 'mediterranean') === 'northern' && state.alpineSubtype === 'icy' ? 'icy' : 'temperate';
    const mapSig = `${state.scenarioId}_${state.gridSize}_${state.biome ?? 'mediterranean'}_${alpineSubtype}_${state.provinceCityId ?? ''}_${state.sandboxConfig?.seed ?? 0}`;
    if (mapSig === this.currentMapSignature) return;
    const sizeChanged = state.gridSize !== this.gridSize;
    this.rebuildTerrain(state);
    if (sizeChanged) {
      this.scene.remove(this.overlayMesh);
      this.overlayMesh.geometry.dispose();
      (this.overlayMesh.material as THREE.Material).dispose();
      this.overlayMesh.dispose();
      this.overlayMesh = this.buildOverlayLayer(state.gridSize);
    }
    // Clear cached spatial chunks, buildings, ships, walkers, projectiles & wildlife so they re-anchor cleanly
    for (const chunk of this.staticChunks.values()) {
      this.disposeGroupResources(chunk.group);
      this.scene.remove(chunk.group);
    }
    this.staticChunks.clear();
    this.dirtyChunks.clear();
    for (const rec of this.buildingRecords.values()) {
      disposeStaticBuckets(rec.staticBuckets);
      if (rec.dynamicGroup) {
        this.disposeGroupResources(rec.dynamicGroup);
        this.scene.remove(rec.dynamicGroup);
      }
    }
    this.buildingRecords.clear();
    this.animatedBuildings.clear();
    for (const mesh of this.shipMeshes.values()) {
      this.disposeGroupResources(mesh);
      this.scene.remove(mesh);
    }
    this.shipMeshes.clear();
    for (const rec of this.walkerMeshes.values()) {
      this.walkerDetailGroup.remove(rec.group);
    }
    this.walkerMeshes.clear();
    for (const mesh of this.projectileMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.projectileMeshes.clear();
    for (const rec of this.animalMeshes.values()) {
      this.animalDetailGroup.remove(rec.group);
    }
    this.animalMeshes.clear();
    this.overlayFullMatrices = null;
    this.overlayFullMatricesReady = false;
    this.lastOverlayKey = '';
    this.lastSyncBuildingsMs = -1000;
    this.shadowDirty = true;
    this.centerCameraOnProvince(state, true);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 260);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      polls += 1;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED && polls < 40) {
        this.frameId = window.setTimeout(poll, 25);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 180);
      }
    };
    this.frameId = window.setTimeout(poll, 25);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const wallDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
    const rawDt = Math.min(0.05, wallDt);
    this.lastTimeMs = now;
    const elapsed = now * 0.001;

    // On software WebGL (where frames take ~220ms+), substep simulation so game time runs near real speed
    if (this.isSoftwareGl) {
      let remaining = Math.min(0.35, wallDt);
      while (remaining > 0.0001) {
        const step = Math.min(0.05, remaining);
        this.callbacks.onStep(step);
        remaining -= step;
      }
    } else {
      this.callbacks.onStep(rawDt);
    }
    const state = this.callbacks.getState();

    // Automatically rebuild 3D terrain & overlay layer when switching scenario, grid size, or sandbox seed
    this.ensureMapSynced(state);

    const waveY = -0.1 + Math.sin(elapsed * 1.2) * 0.018;
    this.seaMesh.position.y = waveY;
    if (this.mapWaterMesh) this.mapWaterMesh.position.y = waveY;
    const isPlacing = this.callbacks.getTool() !== 'inspect';
    if (this.gridHelper) {
      this.gridHelper.visible = isPlacing;
    }
    if (this.terrainBorderUniforms) {
      this.terrainBorderUniforms.uBorderCueOpacity.value = isPlacing ? 0.32 : 0.1;
    }

    this.buildingStateMap.clear();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      this.buildingStateMap.set(b.id, b);
    }
    const simRunning = state.speed > 0;

    const animateVenues = this.zoomDist <= 75;
    for (const id of this.animatedBuildings) {
      const rec = this.buildingRecords.get(id);
      if (!rec || !rec.dynamicGroup) continue;
      const ar = rec.animRefs;
      const px = rec.dynamicGroup.position.x;

      if (ar.waterJet) {
        const pulse = 0.88 + Math.sin(elapsed * 6 + px) * 0.16;
        ar.waterJet.scale.set(1, pulse, 1);
      }
      if (ar.smokePuff) {
        const cyc = (elapsed * 0.55 + Math.abs(px)) % 1;
        const baseY = (ar.smokePuff.userData?.baseY as number) ?? 1.85;
        ar.smokePuff.position.y = baseY + cyc * 0.65;
        ar.smokePuff.scale.setScalar(0.65 + cyc * 0.75);
      }
      if (ar.alertBeacon) {
        ar.alertBeacon.position.y = Math.sin(elapsed * 4.2) * 0.16;
        ar.alertBeacon.rotation.y = elapsed * 2.2;
      }

      const b = this.buildingStateMap.get(id);
      if (b) {
        if (ar.roadblockArms.length > 0) {
          const target = b.roadblockOpen ? 1 : 0;
          let prog = (ar.roadblockArms[0].userData.animProgress as number | undefined) ?? target;
          if (prog !== target) {
            const step = Math.min(0.1, wallDt) / 0.38;
            prog = target > prog ? Math.min(1, prog + step) : Math.max(0, prog - step);
            const angle = easeCubicInOut(prog) * ROADBLOCK_OPEN_ANGLE;
            for (const arm of ar.roadblockArms) {
              arm.userData.animProgress = prog;
              arm.rotation.z = angle;
            }
          }
        }
        const def = BUILDINGS[b.type];
        const staffRatio = def.workersRequired > 0 ? b.workers / def.workersRequired : 1;
        const employed = staffRatio > 0.15 && !b.onFire;
        const p = Math.min(1, Math.max(0, b.productionProgress));

        if (ar.spinRotor && employed && simRunning) {
          ar.spinRotor.rotation.y = (elapsed * 1.45 + b.x * 0.7) % (Math.PI * 2);
        }

        if (ar.ballistaTurret && b.workers >= 2 && !b.onFire) {
          const targetYaw =
            b.ballistaYaw !== undefined
              ? b.ballistaYaw
              : simRunning
                ? Math.sin(elapsed * 0.45 + b.x * 0.7) * 0.85
                : ar.ballistaTurret.rotation.y;
          const diff = Math.atan2(
            Math.sin(targetYaw - ar.ballistaTurret.rotation.y),
            Math.cos(targetYaw - ar.ballistaTurret.rotation.y),
          );
          ar.ballistaTurret.rotation.y += diff * Math.min(1, wallDt * 7.5);
        }

        if (ar.cropGrowth) {
          const cropMat = ar.cropGrowth.userData?.cropMat as THREE.MeshStandardMaterial | undefined;
          if (employed) {
            if (cropMat) {
              ar.cropGrowth.scale.y = 0.18 + p * 0.96;
              ar.cropGrowth.rotation.z = simRunning ? Math.sin(elapsed * 2.1 + b.x * 0.7) * 0.025 * p : 0;
              cropMat.color.copy(_cropSproutColor).lerp(_cropGoldColor, Math.min(1, p * 1.15));
            } else {
              ar.cropGrowth.scale.y = 0.24 + p * 0.86;
            }
          } else {
            ar.cropGrowth.scale.y = cropMat ? 0.16 : 0.22;
            ar.cropGrowth.rotation.z = 0;
            if (cropMat) cropMat.color.copy(_cropDormantColor);
          }
        }

        if (ar.cropBlossoms) {
          for (let bi = 0; bi < ar.cropBlossoms.children.length; bi++) {
            const child = ar.cropBlossoms.children[bi];
            const phase = (child.userData.phase as number) ?? 0;
            const localP = p - phase * 0.08;
            let bScale = 0.001;
            if (employed && localP > 0.02 && localP < 0.44) {
              const tNorm = (localP - 0.02) / 0.42;
              bScale = Math.sin(tNorm * Math.PI);
              bScale = 0.05 + bScale * bScale * 0.95;
            }
            child.visible = bScale > 0.04;
            if (child.visible) child.scale.setScalar(bScale);
          }
        }

        if (ar.cropFruits) {
          const fruitMat = ar.cropFruits.userData?.fruitMat as THREE.MeshStandardMaterial | undefined;
          if (fruitMat) {
            const ripenT = Math.min(1, Math.max(0, (p - 0.30) / 0.65));
            if (ripenT < 0.5) {
              fruitMat.color.copy(_fruitUnripeColor).lerp(_fruitMidColor, ripenT * 2);
            } else {
              fruitMat.color.copy(_fruitMidColor).lerp(_fruitRipeColor, (ripenT - 0.5) * 2);
            }
            for (let ci = 0; ci < ar.cropFruits.children.length; ci++) {
              const child = ar.cropFruits.children[ci];
              const phase = (child.userData.phase as number) ?? 0;
              const startP = 0.24 + phase * 0.14;
              const tGrow = employed ? Math.min(1, Math.max(0, (p - startP) / 0.52)) : 0;
              const smooth = tGrow * tGrow * (3 - 2 * tGrow);
              child.visible = smooth > 0.03;
              if (child.visible) child.scale.setScalar(0.18 + smooth * 0.88);
            }
          } else {
            const fruitScale = employed ? 0.08 + Math.min(1, Math.max(0, (p - 0.1) / 0.9)) * 1.05 : 0.01;
            for (let ci = 0; ci < ar.cropFruits.children.length; ci++) {
              ar.cropFruits.children[ci].scale.setScalar(fruitScale);
            }
          }
        }

        if (ar.cropBasketFill) {
          const fillLevel = Math.min(1, Math.max(b.outputBuffer > 0 ? 0.72 : 0.15, (p - 0.55) / 0.45));
          ar.cropBasketFill.scale.set(1, 0.35 + fillLevel * 0.75, 1);
        }

        if (ar.farmLivestock && animateVenues) {
          for (let li = 0; li < ar.farmLivestock.children.length; li++) {
            const pig = ar.farmLivestock.children[li];
            const baseX = (pig.userData.baseX as number) ?? pig.position.x;
            const baseZ = (pig.userData.baseZ as number) ?? pig.position.z;
            const baseRot = (pig.userData.baseRot as number) ?? pig.rotation.y;
            if (employed && simRunning) {
              const phase = elapsed * (1.2 + (li % 3) * 0.25) + li * 1.37 + b.x * 0.3;
              pig.position.x = baseX + Math.sin(phase) * 0.22;
              pig.position.z = baseZ + Math.cos(phase * 0.78) * 0.18;
              pig.position.y = 0.08 + Math.abs(Math.sin(phase * 2.2)) * 0.04;
              pig.rotation.y = baseRot + Math.sin(phase * 0.6) * 0.45;
            } else if (!employed) {
              pig.position.x = baseX;
              pig.position.z = baseZ;
              pig.position.y = 0.08;
              pig.rotation.y = baseRot;
            }
          }
        }

        if (ar.venueShow) {
          const venueActive = employed && b.feederReady !== false && !b.onFire;
          ar.venueShow.visible = venueActive;
          if (venueActive && simRunning && animateVenues) {
            for (let ai = 0; ai < ar.venueActors.length; ai++) {
              const { obj: act, armL, armR } = ar.venueActors[ai];
              const baseX = (act.userData.baseX as number) ?? 0;
              const phase = (act.userData.phase as number) ?? ai * 2.1;
              const t = elapsed * 1.85 + phase + b.x * 0.2;
              act.position.x = baseX + Math.sin(t * 0.72) * 0.28;
              act.position.y = 0.64 + Math.abs(Math.sin(t * 1.9)) * 0.05;
              act.rotation.y = Math.PI + Math.sin(t * 0.9) * 0.55;
              if (armL) armL.rotation.x = -0.6 + Math.sin(t * 2.4) * 0.75;
              if (armR) armR.rotation.x = -0.6 + Math.cos(t * 2.2) * 0.75;
            }

            if (ar.venueGladiators.length > 0) {
              const arenaFloorY = b.type === 'amphitheater' ? 0.37 : 0.46;
              for (let gi = 0; gi < ar.venueGladiators.length; gi++) {
                const { obj: fighter, weapon, armR } = ar.venueGladiators[gi];
                const pairIdx = (fighter.userData.pairIdx as number) ?? Math.floor(gi / 2);
                const side = (fighter.userData.side as number) ?? (gi % 2 === 0 ? -1 : 1);
                const radius = (fighter.userData.radius as number) ?? 0.6;
                const cx = (fighter.userData.centerX as number) ?? 0;
                const cz = (fighter.userData.centerZ as number) ?? 0;
                const duelT = elapsed * (1.25 + pairIdx * 0.2) + pairIdx * 2.3 + b.z * 0.25;
                const orbitAngle = duelT * 0.7 + (side < 0 ? Math.PI : 0);
                const lunge = Math.sin(duelT * 2.8 + (side < 0 ? 0 : Math.PI)) * 0.16;
                const rCur = Math.max(0.32, radius - lunge);
                const fx = cx + Math.cos(orbitAngle) * rCur;
                const fz = cz + Math.sin(orbitAngle) * rCur;
                fighter.position.x = fx;
                fighter.position.z = fz;
                fighter.position.y = arenaFloorY + Math.abs(Math.sin(duelT * 3.2)) * 0.055;
                fighter.rotation.y = Math.atan2(cx - fx, cz - fz);
                const swing = Math.sin(duelT * 3.8 + (side < 0 ? 0 : 1.7)) * 0.85;
                if (weapon) weapon.rotation.x = -0.4 + swing;
                if (armR) armR.rotation.x = -0.5 + swing;
              }
            }

            for (let li = 0; li < ar.venueLions.length; li++) {
              const lionRec = ar.venueLions[li];
              const lion = lionRec.obj;
              const phase = (lion.userData.phase as number) ?? li * Math.PI;
              const rx = (lion.userData.rx as number) ?? 2.3;
              const rz = (lion.userData.rz as number) ?? 1.7;
              const a = elapsed * 0.72 + phase + b.x * 0.15;
              const lx = Math.cos(a) * rx;
              const lz = Math.sin(a) * rz;
              const gaitPhase = a * 8;
              lion.position.set(lx, 0.46 + Math.abs(Math.sin(gaitPhase)) * 0.045, lz);
              lion.rotation.y = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz);
              const stride = Math.sin(gaitPhase) * 0.48;
              if (lionRec.legFL) lionRec.legFL.rotation.x = stride;
              if (lionRec.legBR) lionRec.legBR.rotation.x = stride;
              if (lionRec.legFR) lionRec.legFR.rotation.x = -stride;
              if (lionRec.legBL) lionRec.legBL.rotation.x = -stride;
              if (lionRec.head) {
                lionRec.head.rotation.y = Math.sin(elapsed * 2.4 + phase) * 0.18;
                lionRec.head.rotation.x = Math.sin(gaitPhase) * 0.06;
              }
              if (lionRec.tail) {
                lionRec.tail.rotation.y = Math.sin(elapsed * 5.8 + phase) * 0.36;
              }
            }

            for (let ci = 0; ci < ar.venueChariots.length; ci++) {
              const ch = ar.venueChariots[ci];
              const phase = (ch.userData.phase as number) ?? ci * 1.5;
              const speed = (ch.userData.speed as number) ?? 0.85;
              const rx = (ch.userData.rx as number) ?? 3.85;
              const rz = (ch.userData.rz as number) ?? 2.0;
              const a = elapsed * speed * 1.35 + phase + b.x * 0.1;
              const cx = Math.cos(a) * rx;
              const cz = Math.sin(a) * rz;
              ch.position.set(cx, 0.3 + Math.abs(Math.sin(a * 10)) * 0.035, cz);
              ch.rotation.y = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz);
            }

            for (let si = 0; si < ar.venueCrowd.length; si++) {
              const sp = ar.venueCrowd[si];
              const baseY = (sp.userData.baseY as number) ?? sp.position.y;
              const phase = (sp.userData.phase as number) ?? si * 0.5;
              sp.position.y = baseY + Math.max(0, Math.sin(elapsed * 4.2 + phase)) * 0.075;
            }
          }
        }
      }
    }

    const mood = this.callbacks.getLightingMood?.() ?? 'golden';
    if (mood !== this.lastLightingMood) {
      this.lastLightingMood = mood;
      this.shadowDirty = true;
    }
    const weather = state.weather ?? 'clear';
    let targetSunInt = 2.85;
    let targetHemiInt = 0.48;
    let targetRimInt = 0.34;
    let targetEnvInt = 0.28;
    let targetExposure = 1.08;
    let targetCloudStrength = 0.2;
    const isIcyAlpine = this.currentBiome === 'northern' && this.currentAlpineSubtype === 'icy';
    const biomeHorizonHex =
      this.currentBiome === 'arid'
        ? 0xe0c898
        : isIcyAlpine
          ? 0xc8dce8
          : this.currentBiome === 'northern'
            ? 0xb8cad8
            : 0xd9c39b;
    const biomeZenithHex =
      this.currentBiome === 'arid'
        ? 0x3a73a8
        : isIcyAlpine
          ? 0x3b6796
          : this.currentBiome === 'northern'
            ? 0x456b92
            : 0x3c72b0;
    const biomeMidHex =
      this.currentBiome === 'arid'
        ? 0xa3c0d6
        : isIcyAlpine
          ? 0x99bdd6
          : this.currentBiome === 'northern'
            ? 0x8ca6be
            : 0x8ab3d6;

    if (mood === 'noon') {
      _seasonColor.setHex(state.season === 'Winter' ? 0xf2f7ff : 0xfff5e0);
      _skyTarget.setHex(this.currentBiome === 'arid' ? 0xe4d3ae : isIcyAlpine ? 0xd4e6f4 : 0xc5ddf0);
      _zenithTarget.setHex(0x2867b0);
      _midSkyTarget.setHex(0x78b0dc);
      _hemiSkyTarget.setHex(0x88c4f4);
      _hemiGroundTarget.setHex(0x806642);
      _rimTarget.setHex(0x8dbce8);
      _sunPosTarget.set(36, 68, -28);
      targetSunInt = 2.8;
      targetHemiInt = 0.68;
      targetRimInt = 0.36;
      targetEnvInt = 0.62;
      targetExposure = 1.02;
      targetCloudStrength = 0.16;
    } else if (mood === 'dusk') {
      _seasonColor.setHex(0xff8c48);
      _skyTarget.setHex(0xc97b54);
      _zenithTarget.setHex(0x1b2346);
      _midSkyTarget.setHex(0x6e4664);
      _hemiSkyTarget.setHex(0x645c96);
      _hemiGroundTarget.setHex(0x4b2e22);
      _rimTarget.setHex(0x7490dc);
      _sunPosTarget.set(68, 15, -42);
      targetSunInt = 2.85;
      targetHemiInt = 0.44;
      targetRimInt = 0.56;
      targetEnvInt = 0.24;
      targetExposure = 0.98;
      targetCloudStrength = 0.26;
    } else {
      if (state.season === 'Summer') _seasonColor.setHex(0xffe19c);
      else if (state.season === 'Autumn') _seasonColor.setHex(0xffc278);
      else if (state.season === 'Winter') _seasonColor.setHex(0xe2eefc);
      else _seasonColor.setHex(0xffda96);
      _skyTarget.setHex(biomeHorizonHex);
      _zenithTarget.setHex(biomeZenithHex);
      _midSkyTarget.setHex(biomeMidHex);
      _hemiSkyTarget.setHex(0x6aa6e6);
      _hemiGroundTarget.setHex(0x6e4e34);
      _rimTarget.setHex(0x6ca4e2);
      _sunPosTarget.set(62, 30, -38);
      targetSunInt = 3.45;
      targetHemiInt = 0.44;
      targetRimInt = 0.24;
      targetEnvInt = 0.42;
      targetExposure = 1.02;
      targetCloudStrength = 0.18;
    }

    let targetFogDensity = mood === 'dusk' ? 0.0024 : mood === 'noon' ? 0.0015 : 0.0018;
    if (weather === 'rain') {
      _skyTarget.lerp(_color.setHex(0x62778c), 0.56);
      _zenithTarget.lerp(_color.setHex(0x334152), 0.68);
      _midSkyTarget.lerp(_color.setHex(0x526478), 0.62);
      targetSunInt *= 0.55;
      targetEnvInt *= 0.72;
      targetCloudStrength = 0.36;
      targetFogDensity = 0.0044;
    } else if (weather === 'snow') {
      _skyTarget.lerp(_color.setHex(0xcad9e6), 0.48);
      _zenithTarget.lerp(_color.setHex(0x7891a8), 0.5);
      _midSkyTarget.lerp(_color.setHex(0xa8bdd0), 0.5);
      targetSunInt *= 0.78;
      targetEnvInt *= 0.85;
      targetCloudStrength = 0.25;
      targetFogDensity = 0.004;
    } else if (weather === 'sandstorm') {
      _skyTarget.lerp(_color.setHex(0xc99c5a), 0.58);
      _zenithTarget.lerp(_color.setHex(0x9a7542), 0.6);
      _midSkyTarget.lerp(_color.setHex(0xb88d4f), 0.58);
      targetSunInt *= 0.72;
      targetEnvInt *= 0.76;
      targetCloudStrength = 0.32;
      targetFogDensity = 0.0052;
    }

    const lk = this.isSoftwareGl ? 1.0 : Math.min(1, rawDt * 6.0);
    this.sunLight.color.lerp(_seasonColor, lk);
    this.sunOffset.lerp(_sunPosTarget, lk);
    this.sunLight.intensity += (targetSunInt - this.sunLight.intensity) * lk;
    this.hemiLight.color.lerp(_hemiSkyTarget, lk);
    this.hemiLight.groundColor.lerp(_hemiGroundTarget, lk);
    this.hemiLight.intensity += (targetHemiInt - this.hemiLight.intensity) * lk;
    this.rimLight.color.lerp(_rimTarget, lk);
    this.rimLight.intensity += (targetRimInt - this.rimLight.intensity) * lk;
    this.scene.environmentIntensity += (targetEnvInt - this.scene.environmentIntensity) * lk;
    this.renderer.toneMappingExposure += (targetExposure - this.renderer.toneMappingExposure) * lk;

    // Track shadow frustum smoothly onto camera target with adaptive zoom tightness for razor-sharp shadows
    const snapX = Math.round(this.currentTarget.x * 0.5) * 2;
    const snapZ = Math.round(this.currentTarget.z * 0.5) * 2;
    const shadowHalf = Math.max(24, Math.min(62, this.zoomDist * 0.92));
    if (Math.abs(this.sunLight.shadow.camera.right - shadowHalf) > 2) {
      this.sunLight.shadow.camera.left = -shadowHalf;
      this.sunLight.shadow.camera.right = shadowHalf;
      this.sunLight.shadow.camera.top = shadowHalf;
      this.sunLight.shadow.camera.bottom = -shadowHalf;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.shadowDirty = true;
    }
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(snapX + this.sunOffset.x, this.sunOffset.y, snapZ + this.sunOffset.z);
    this.sunLight.target.updateMatrixWorld();

    // Update sky dome, terrain cloud/sun uniforms & animated water sun uniforms
    _sunDirNorm.copy(this.sunOffset).normalize();
    this.skyDome.position.set(this.currentTarget.x, 0, this.currentTarget.z);
    this.skyUniforms.uZenithColor.value.lerp(_zenithTarget, lk);
    this.skyUniforms.uMidColor.value.lerp(_midSkyTarget, lk);
    this.skyUniforms.uHorizonColor.value.lerp(_skyTarget, lk);
    this.skyUniforms.uSunColor.value.copy(this.sunLight.color);
    this.skyUniforms.uSunDir.value.copy(_sunDirNorm);

    if (this.terrainAtmosphereUniforms) {
      this.terrainAtmosphereUniforms.uTime.value = elapsed;
      this.terrainAtmosphereUniforms.uCloudStrength.value +=
        (targetCloudStrength - this.terrainAtmosphereUniforms.uCloudStrength.value) * lk;
      this.terrainAtmosphereUniforms.uSunDir.value.copy(_sunDirNorm);
    }

    if (this.waterUniforms) {
      this.waterUniforms.uTime.value = elapsed;
      this.waterUniforms.uSunDir.value.copy(_sunDirNorm);
      this.waterUniforms.uSunColor.value.copy(this.sunLight.color);
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_skyTarget, lk);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(_skyTarget, lk);
      this.scene.fog.density += (targetFogDensity - this.scene.fog.density) * lk;
    }

    // Hide sub-pixel alpha-blended tree contact shadow discs at strategic zoom-out distances
    const showTreeDiscs = this.zoomDist <= 72;
    if (this.interiorTreeMeshes) this.interiorTreeMeshes.shadowInst.visible = showTreeDiscs;
    if (this.borderTreeShadowInst) this.borderTreeShadowInst.visible = showTreeDiscs;

    this.syncBuildings(state, false);
    this.syncWalkers(state, elapsed);
    this.syncAnimals(state, elapsed);
    this.syncMaritime(state, elapsed);
    this.syncProjectiles(state);
    this.updateWeather(state, rawDt);
    this.updateOverlay(state);
    this.updateHoverPreview();
    this.updateCamera(rawDt, state);

    // Zoom-adaptive shadow map updates: 60Hz zoomed in, dirty or ~15Hz while panning/zooming zoomed out
    if (!this.isSoftwareGl) {
      const camSig = `${snapX}_${snapZ}_${Math.round(shadowHalf)}`;
      if (this.zoomDist <= 64) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
        this.lastShadowUpdateMs = now;
        this.lastShadowCamSig = camSig;
      } else if (this.shadowDirty || (camSig !== this.lastShadowCamSig && now - this.lastShadowUpdateMs >= 65)) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
        this.lastShadowUpdateMs = now;
        this.lastShadowCamSig = camSig;
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    for (const chunk of this.staticChunks.values()) {
      this.disposeGroupResources(chunk.group);
      this.scene.remove(chunk.group);
    }
    this.staticChunks.clear();
    this.dirtyChunks.clear();
    for (const rec of this.buildingRecords.values()) {
      disposeStaticBuckets(rec.staticBuckets);
      if (rec.dynamicGroup) {
        this.disposeGroupResources(rec.dynamicGroup);
        this.scene.remove(rec.dynamicGroup);
      }
    }
    this.buildingRecords.clear();
    this.animatedBuildings.clear();
    for (const mesh of this.shipMeshes.values()) {
      this.disposeGroupResources(mesh);
      this.scene.remove(mesh);
    }
    this.shipMeshes.clear();
    for (const rec of this.walkerMeshes.values()) {
      this.walkerDetailGroup.remove(rec.group);
    }
    this.walkerMeshes.clear();
    for (const rec of this.animalMeshes.values()) {
      this.animalDetailGroup.remove(rec.group);
    }
    this.animalMeshes.clear();
    this.walkerLodBody.geometry.dispose();
    (this.walkerLodBody.material as THREE.Material).dispose();
    this.walkerLodBody.dispose();
    this.walkerLodHead.geometry.dispose();
    (this.walkerLodHead.material as THREE.Material).dispose();
    this.walkerLodHead.dispose();
    for (const mesh of this.projectileMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.projectileMeshes.clear();
    if (this.ghostGroup) {
      this.disposeGroupResources(this.ghostGroup);
      this.scene.remove(this.ghostGroup);
      this.ghostGroup = null;
    }
    while (this.terrainGroup.children.length > 0) {
      const child = this.terrainGroup.children[0];
      this.disposeGroupResources(child);
      this.terrainGroup.remove(child);
    }
    this.staticPropsGroup = null;
    this.propsGroup = null;
    this.interiorTreeMeshes = null;
    this.interiorTreeTileSlots.clear();
    this.interiorTreeMatrices = null;
    this.interiorRockMeshes = null;
    this.interiorRockTileSlots.clear();
    this.interiorRockMatrices = null;
    this.interiorCliffMeshes = null;
    this.interiorCliffTileSlots.clear();
    this.interiorCliffMatrices = null;
    this.interiorCliffBaseMeta = [];
    this.interiorMaquisMeshes = null;
    this.interiorMaquisTileSlots.clear();
    this.interiorMaquisMatrices = null;
    this.borderTreeShadowInst = null;
    this.tilePropState = null;
    this.terrainBlendImageData = null;
    this.terrainMesh = null;
    this.mapWaterMesh = null;
    this.seaMesh = null!;
    this.gridHelper = null;
    this.disposeGroupResources(this.rallyBanner);
    this.hoverRing.geometry.dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    this.disposeGroupResources(this.coverageRing);
    if (this.terrainBlendTex) {
      this.terrainBlendTex.dispose();
    }
    if (this.waterDepthTex) {
      this.waterDepthTex.dispose();
    }
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
    this.heavyBoltGeo.dispose();
    this.heavyBoltMat.dispose();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.javelinGeo.dispose();
    this.javelinMat.dispose();
    this.coverageRingMat.dispose();
    this.coverageFillMat.dispose();
    this.weatherPoints.geometry.dispose();
    this.weatherMat.dispose();
    this.overlayMesh.geometry.dispose();
    (this.overlayMesh.material as THREE.Material).dispose();
    this.overlayMesh.dispose();
    this.dragPreviewMesh.geometry.dispose();
    (this.dragPreviewMesh.material as THREE.Material).dispose();
    this.dragPreviewMesh.dispose();
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.scene.environment = null;
    this.palette.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
