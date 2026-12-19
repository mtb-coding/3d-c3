import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BUILDINGS, GRID_SIZE, TILE_SIZE } from '../game/catalog';
import { canPlaceBuilding, getGovernorRankIndex, getWarehouseTotalUnits, isNearRoad } from '../game/simulation';
import type {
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
import { createAlertBeacon, createBuildingMesh, createFireIndicator, createShipMesh } from './buildingMeshes';
import { createMaterialPalette, type MaterialPalette } from './materials';
import {
  paintBlendedTerrainPixels,
  prepareTerrainGridBuffers,
  type TerrainGridBuffers,
} from './terrainBlending';
import { createWalkerMesh } from './walkerMeshes';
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
const _skyTarget = new THREE.Color();
const _zenithTarget = new THREE.Color();
const _midSkyTarget = new THREE.Color();
const _hemiSkyTarget = new THREE.Color();
const _hemiGroundTarget = new THREE.Color();
const _rimTarget = new THREE.Color();
const _sunPosTarget = new THREE.Vector3();
const _sunDirNorm = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const DRAG_LINE_TOOLS: ReadonlySet<string> = new Set(['road', 'plaza', 'bridge', 'wall', 'aqueduct']);
const DRAG_RECT_TOOLS: ReadonlySet<string> = new Set(['house', 'demolish']);

const ROAD_CONNECT_SET: ReadonlySet<BuildingType> = new Set(['road', 'plaza', 'bridge', 'gatehouse', 'roadblock']);
const WALL_CONNECT_SET: ReadonlySet<BuildingType> = new Set(['wall', 'gatehouse', 'watchtower']);
const AQUEDUCT_CONNECT_SET: ReadonlySet<BuildingType> = new Set(['aqueduct', 'reservoir', 'fountain']);

function computeConnMask(state: GameState, b: BuildingEntity, byId: Map<string, BuildingEntity>): number {
  let set: ReadonlySet<BuildingType> | null = null;
  if (b.type === 'road' || b.type === 'plaza' || b.type === 'bridge') set = ROAD_CONNECT_SET;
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
    if (!bid) return;
    const nb = byId.get(bid);
    if (nb && set!.has(nb.type)) mask |= bit;
  };
  check(b.x, b.z - 1, 1); // N
  check(b.x + 1, b.z, 2); // E
  check(b.x, b.z + 1, 4); // S
  check(b.x - 1, b.z, 8); // W
  return mask;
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
  private sunOffset = new THREE.Vector3(68, 28, 26);
  private boundaryBuffers: TerrainGridBuffers | null = null;
  private boundaryCfg: BoundaryTerrainConfig | null = null;

  private gridSize = GRID_SIZE;
  private worldSpan = GRID_SIZE * TILE_SIZE;
  private halfWorld = (GRID_SIZE * TILE_SIZE) / 2;

  private buildingMeshes = new Map<
    string,
    {
      group: THREE.Group;
      tier: number;
      size: number;
      governorRank: number;
      onFire: boolean;
      god?: string;
      connMask: number;
      stockLevel: number;
      watered: boolean;
      hasAqueduct: boolean;
      invSig: string;
      alertKind: 'none' | 'crime' | 'workers' | 'plague';
    }
  >();
  private buildingStateMap = new Map<string, BuildingEntity>();
  private walkerMeshes = new Map<string, THREE.Group>();
  private animalMeshes = new Map<string, THREE.Group>();
  private shipMeshes = new Map<string, THREE.Group>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private boltGeo: THREE.CylinderGeometry;
  private paletteMaterials = new Set<THREE.Material>();
  private boltMat: THREE.MeshBasicMaterial;
  private terrainGroup: THREE.Group;
  private propsGroup: THREE.Group | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainBlendCanvas: HTMLCanvasElement | null = null;
  private terrainBlendTex: THREE.CanvasTexture | null = null;
  private gridHelper: THREE.GridHelper | null = null;
  private lastPropsSignature = '';
  private currentBiome: ProvinceBiome = 'mediterranean';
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

  // Camera state
  private targetPos = new THREE.Vector3(0, 0, 0);
  private currentTarget = new THREE.Vector3(0, 0, 0);
  private yaw = Math.PI * 0.25;
  private targetYaw = Math.PI * 0.25;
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
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyHorizon = new THREE.Color(0xd9caa9);
    this.scene.background = skyHorizon;
    this.scene.fog = new THREE.FogExp2(0xd9caa9, 0.0021);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 760);
    this.centerCameraOnProvince(initState, true);
    this.renderer.setSize(w, h, false);

    // Studio PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();

    this.palette = createMaterialPalette(this.renderer);
    for (const val of Object.values(this.palette)) {
      if (val instanceof THREE.Material) this.paletteMaterials.add(val);
    }
    this.boltGeo = new THREE.CylinderGeometry(0.035, 0.055, 0.95, 5);
    this.boltGeo.rotateX(Math.PI / 2);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });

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
    this.targetZoom = state.gridSize >= 60 ? 50 : 42;
    if (immediate) {
      this.currentTarget.copy(this.targetPos);
      this.yaw = this.targetYaw;
      this.zoomDist = this.targetZoom;
      const pitch = 0.72;
      this.camera.position.set(
        this.currentTarget.x + Math.sin(this.yaw) * Math.cos(pitch) * this.zoomDist,
        Math.sin(pitch) * this.zoomDist,
        this.currentTarget.z + Math.cos(this.yaw) * Math.cos(pitch) * this.zoomDist,
      );
      this.camera.lookAt(this.currentTarget.x, 0.5, this.currentTarget.z);
    }
  }

  private setupLighting(): void {
    // Rich Mediterranean sunlight key with camera-tracking 2K soft shadows
    const sun = new THREE.DirectionalLight(0xffcf86, 2.85);
    sun.position.copy(this.sunOffset);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 210;
    const d = 58;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.radius = 2.4;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.024;
    this.sunLight = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Cool sky / warm terracotta earth hemisphere fill for sculpted sunlit-vs-shadow contrast
    const hemi = new THREE.HemisphereLight(0x6ca4e2, 0x70492c, 0.48);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    // Atmospheric cerulean backlight opposite the sun for crisp 3D mountain & marble relief
    const rim = new THREE.DirectionalLight(0x7eaee8, 0.34);
    rim.position.set(-54, 22, -32);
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
      this.terrainGroup.remove(child);
    }
    if (this.terrainMesh) {
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.terrainMesh = null;
    }
    if (this.terrainBlendTex) {
      this.terrainBlendTex.dispose();
      this.terrainBlendTex = null;
    }
    this.mapWaterMesh = null;
    this.waterUniforms = null;
    this.terrainBorderUniforms = null;
    this.terrainAtmosphereUniforms = null;
    this.gridHelper = null;
    this.updateGridMetrics(state.gridSize);
    this.currentBiome = state.biome ?? 'mediterranean';
    this.currentMapSignature = `${state.scenarioId}_${state.gridSize}_${this.currentBiome}_${state.sandboxConfig?.seed ?? 0}`;

    const biome = this.currentBiome;
    const buffers = prepareTerrainGridBuffers(state.tiles, this.gridSize, biome);
    const borderSpan = Math.max(82, this.worldSpan * 0.62);
    const totalSpan = this.worldSpan + borderSpan * 2;
    const seedOffset =
      (state.sandboxConfig?.seed ?? 0) * 0.037 +
      (state.scenarioId === 'lutetia' ? 31.4 : state.scenarioId === 'alexandria_nova' ? 67.2 : 13.7);
    const boundaryCfg: BoundaryTerrainConfig = {
      gridSize: this.gridSize,
      borderSpan,
      entryZ: state.entryPoint?.z,
      exitZ: state.exitPoint?.z,
      seedOffset,
    };
    this.boundaryBuffers = buffers;
    this.boundaryCfg = boundaryCfg;

    // ONE seamless continuous high-resolution unified terrain mesh (playable map + rolling foothills + alpine mountains)
    // Shared edge vertices guarantee zero seams, zero color step, and zero water gaps at the map border!
    const segs = 210;
    const borderRatio = 0.2; // 42 border segs per side + 126 uniform segs across playable map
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
    paintBlendedTerrainPixels(buffers, biome, texSize, imgData.data);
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
      biome === 'arid' ? 0xc9a366 : biome === 'northern' ? 0x567144 : 0x678343,
    );
    const foothillCol = new THREE.Color(
      biome === 'arid' ? 0xb48850 : biome === 'northern' ? 0x455b39 : 0x556e39,
    );
    const rockCol = new THREE.Color(
      biome === 'arid' ? 0x9f6e44 : biome === 'northern' ? 0x66707a : 0x807768,
    );
    const peakCol = new THREE.Color(
      biome === 'arid' ? 0xd9be94 : biome === 'northern' ? 0xe6eff6 : 0xc8bfb0,
    );
    const bankCol = new THREE.Color(
      biome === 'arid' ? 0xd4b272 : biome === 'northern' ? 0x8a8474 : 0xb8a276,
    );
    const peakStart = biome === 'northern' ? 8.0 : biome === 'arid' ? 12.5 : 10.5;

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
    terrainMat.customProgramCacheKey = () => `aurelia_unified_terrain_v4_${biome}`;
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

            // Unified world-space dual-scale painterly surface grain across BOTH map and surrounding hills
            vec3 dHi = texture2D(uDetailMap, wp * 0.24).rgb;
            vec3 dLo = texture2D(uDetailMap, wp * 0.089 + vec2(0.31, 0.59)).rgb;
            vec3 detailMul = mix(vec3(1.0), dHi * dLo * 1.24, 0.84);
            diffuseColor.rgb *= detailMul;

            // Gentle drifting cloud shadows across valley & foothills + directional sunlit ridge warmth
            vec2 cUv = wp * 0.015 + vec2(uTime * 0.012, uTime * 0.007);
            float c1 = terrNoise(cUv);
            float c2 = terrNoise(cUv * 2.1 + vec2(4.2, 1.7));
            float cloudMask = smoothstep(0.42, 0.82, c1 * 0.66 + c2 * 0.34);
            diffuseColor.rgb *= mix(1.0, 0.78, cloudMask * uCloudStrength);
            float sunSlope = clamp(dot(normalize(vTerrWorldNorm), normalize(uSunDir)), -0.3, 1.0);
            diffuseColor.rgb *= mix(0.92, 1.07, smoothstep(-0.2, 0.85, sunSlope));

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

    // Dynamic Props Group (trees, craggy rock barriers, plateau cliffs, natural stairs & organic border groves)
    this.propsGroup = new THREE.Group();
    this.terrainGroup.add(this.propsGroup);
    this.lastPropsSignature = '';
    this.syncTerrainProps(state, true);

    // ONE seamless continuous shimmering Mediterranean water sheet (fills playable rivers, off-map river canyons & southern sea)
    const waterColorHex = biome === 'arid' ? 0x137d96 : biome === 'northern' ? 0x1c5775 : 0x17698f;
    const waterTimeUniform = { value: 0 };
    const waterSunDirUniform = { value: this.sunOffset.clone().normalize() };
    const waterSunColUniform = { value: new THREE.Color(0xffe0a8) };
    this.waterUniforms = {
      uTime: waterTimeUniform,
      uSunDir: waterSunDirUniform,
      uSunColor: waterSunColUniform,
    };

    const seaMat = new THREE.MeshStandardMaterial({
      color: waterColorHex,
      roughness: 0.44,
      metalness: 0.04,
      envMapIntensity: 0.14,
      transparent: true,
      opacity: 0.94,
    });
    seaMat.customProgramCacheKey = () => `aurelia_shimmer_water_v2_${biome}`;
    seaMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waterTimeUniform;
      shader.uniforms.uSunDir = waterSunDirUniform;
      shader.uniforms.uSunColor = waterSunColUniform;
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
          varying vec3 vWaterWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 wp = vWaterWorldPos.xz;
          float w1 = sin(wp.x * 0.72 + wp.y * 0.45 + uTime * 1.45);
          float w2 = cos(wp.x * 0.48 - wp.y * 0.86 + uTime * 1.15);
          float w3 = sin((wp.x - wp.y) * 1.35 - uTime * 1.9);
          float ripple = (w1 * 0.45 + w2 * 0.35 + w3 * 0.2);

          // Subtle turquoise sunlit wave crests & deeper troughs
          diffuseColor.rgb *= (0.94 + ripple * 0.08);
          diffuseColor.rgb += vec3(0.018, 0.055, 0.062) * max(0.0, ripple);

          // Sparkling sunlit Mediterranean ripples (crisp highlights, no flat haze patch)
          vec3 wNorm = normalize(vec3(w1 * 0.11 + w3 * 0.06, 1.0, w2 * 0.11 - w3 * 0.06));
          vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
          vec3 halfV = normalize(normalize(uSunDir) + viewDirW);
          float glint = pow(max(0.0, dot(wNorm, halfV)), 110.0);
          diffuseColor.rgb += uSunColor * glint * 0.42;`,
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
    }
    roadInst.computeBoundingSphere();
    this.terrainGroup.add(roadInst);
  }

  private updateBlendedTerrainTexture(state: GameState): void {
    if (!this.terrainBlendCanvas || !this.terrainBlendTex) return;
    const texSize = this.terrainBlendCanvas.width;
    const ctx = this.terrainBlendCanvas.getContext('2d');
    if (!ctx) return;
    const buffers = prepareTerrainGridBuffers(state.tiles, this.gridSize, this.currentBiome);
    const imgData = ctx.createImageData(texSize, texSize);
    paintBlendedTerrainPixels(buffers, this.currentBiome, texSize, imgData.data);
    ctx.putImageData(imgData, 0, 0);
    this.terrainBlendTex.needsUpdate = true;
  }

  private syncTerrainProps(state: GameState, skipBlendTextureUpdate = false): void {
    if (!this.propsGroup) return;
    let emptyForest = 0;
    let emptyRock = 0;
    let hash = 0;
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      if (!t.buildingId && t.terrain === 'forest') {
        emptyForest++;
        hash = (hash * 31 + i) | 0;
      } else if (!t.buildingId && t.terrain === 'rock') {
        emptyRock++;
        hash = (hash * 37 + i) | 0;
      }
    }
    const sig = `${this.currentMapSignature}_${emptyForest}_${emptyRock}_${hash}`;
    if (sig === this.lastPropsSignature) return;
    this.lastPropsSignature = sig;

    if (!skipBlendTextureUpdate) {
      this.updateBlendedTerrainTexture(state);
    }

    while (this.propsGroup.children.length > 0) {
      const child = this.propsGroup.children[0] as THREE.Mesh;
      this.propsGroup.remove(child);
      child.geometry?.dispose?.();
    }

    const biome = this.currentBiome;
    const rockPositions: { x: number; y: number; z: number; s: number; tall: number; jx: number; jz: number }[] = [];
    const cliffPositions: { x: number; y: number; z: number; s: number; jx: number; jz: number }[] = [];
    const rampTiles: { x: number; y: number; z: number; dir: 'n' | 's' | 'e' | 'w' }[] = [];
    const treePositions: { x: number; y: number; z: number; s: number }[] = [];

    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const pos = gridToWorld(t.x, t.z, this.gridSize);
      const y = t.elevation;

      if (t.terrain === 'cliff') {
        cliffPositions.push({
          x: pos.x,
          y,
          z: pos.z,
          s: 1.0 + ((t.x * 5 + t.z * 3) % 4) * 0.11,
          jx: (((t.x * 13 + t.z * 7) % 5) - 2) * 0.14,
          jz: (((t.x * 7 + t.z * 11) % 5) - 2) * 0.14,
        });
        continue;
      }
      if (t.terrain === 'ramp') {
        rampTiles.push({ x: pos.x, y, z: pos.z, dir: t.rampDir ?? 'n' });
        continue;
      }
      if (t.buildingId) continue;

      if (t.terrain === 'rock') {
        const isCore = t.elevation >= 0.3;
        rockPositions.push({
          x: pos.x,
          y,
          z: pos.z,
          s: (isCore ? 1.18 : 0.96) + ((t.x * 3 + t.z * 5) % 4) * 0.12,
          tall: isCore ? 1.38 : 0.88,
          jx: (((t.x * 11 + t.z * 3) % 5) - 2) * 0.18,
          jz: (((t.x * 5 + t.z * 13) % 5) - 2) * 0.18,
        });
      } else if (t.terrain === 'forest') {
        treePositions.push({ x: pos.x - 0.35, y, z: pos.z - 0.25, s: 0.85 + ((t.x + t.z) % 4) * 0.14 });
        if ((t.x + t.z) % 2 === 0) {
          treePositions.push({ x: pos.x + 0.42, y, z: pos.z + 0.3, s: 0.78 + ((t.x * 2 + t.z) % 4) * 0.12 });
        }
      }
    }

    // Organic clustered Mediterranean woodland groves & foothill boulders blending seamlessly beyond the map border
    if (this.boundaryBuffers && this.boundaryCfg) {
      const bBuf = this.boundaryBuffers;
      const bCfg = this.boundaryCfg;
      const hw = this.halfWorld;
      const entryWz =
        bCfg.entryZ !== undefined ? (bCfg.entryZ + 0.5) * TILE_SIZE - hw : Number.POSITIVE_INFINITY;
      const exitWz =
        bCfg.exitZ !== undefined ? (bCfg.exitZ + 0.5) * TILE_SIZE - hw : Number.POSITIVE_INFINITY;

      // Deterministic quasi-random sampling across West, North, and East rolling foothills
      for (let i = 0; i < 640; i++) {
        const side = i % 3; // 0: North, 1: West, 2: East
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
          wz = -hw - 12 + h1 * (this.worldSpan + 4);
        } else {
          wx = hw + dist;
          wz = -hw - 12 + h1 * (this.worldSpan + 4);
        }

        // Keep Imperial Highway corridors clear
        if (wx < -hw && Math.abs(wz - entryWz) < 4.5) continue;
        if (wx > hw && Math.abs(wz - exitWz) < 4.5) continue;

        const elev = sampleUnifiedWorldElevation(bBuf, wx, wz, bCfg);
        if (elev < 0.08) continue; // never place in continuing river canyons or sea

        const groveCluster = fbm2D(wx * 0.055 + 3.7, wz * 0.055 + 8.1, 3);
        if (elev < 6.4 && groveCluster > 0.44) {
          treePositions.push({
            x: wx,
            y: elev - 0.05,
            z: wz,
            s: 0.85 + h3 * 0.55,
          });
        } else if (elev >= 1.3 && elev < 10.5 && h3 > 0.72) {
          // Scattered limestone foothill crags bridging interior rock ridges & exterior mountain cliffs
          rockPositions.push({
            x: wx,
            y: elev - 0.15,
            z: wz,
            s: 0.95 + h3 * 0.75,
            tall: 0.92 + h1 * 0.45,
            jx: 0,
            jz: 0,
          });
        }
      }
    }

    if (treePositions.length > 0) {
      const trunkGeo =
        biome === 'arid'
          ? new THREE.CylinderGeometry(0.1, 0.16, 1.5, 6)
          : new THREE.CylinderGeometry(0.11, 0.15, 0.7, 6);
      const canopyGeo =
        biome === 'arid'
          ? new THREE.DodecahedronGeometry(0.68, 0)
          : biome === 'northern'
            ? new THREE.ConeGeometry(0.62, 2.3, 6)
            : new THREE.ConeGeometry(0.42, 2.2, 7);
      const trunkInst = new THREE.InstancedMesh(trunkGeo, this.palette.timberDark, treePositions.length);
      const canopyInst = new THREE.InstancedMesh(
        canopyGeo,
        biome === 'arid' ? this.palette.foliageOlive : this.palette.foliageCypress,
        treePositions.length,
      );
      canopyInst.castShadow = !this.isSoftwareGl;
      const shadowGeo = new THREE.CircleGeometry(0.68, 10);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowInst = new THREE.InstancedMesh(
        shadowGeo,
        this.palette.contactShadow,
        treePositions.length,
      );
      treePositions.forEach((p, idx) => {
        const trunkH = biome === 'arid' ? 0.75 : 0.35;
        _dummy.position.set(p.x, p.y + trunkH * p.s, p.z);
        _dummy.scale.set(p.s, p.s, p.s);
        _dummy.rotation.set(0, idx * 1.1, 0);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + (biome === 'arid' ? 1.65 : 1.45) * p.s, p.z);
        if (biome === 'arid') _dummy.scale.set(p.s * 1.15, p.s * 0.55, p.s * 1.15);
        _dummy.updateMatrix();
        canopyInst.setMatrixAt(idx, _dummy.matrix);
        const baseHex = biome === 'arid' ? 0x4f7832 : biome === 'northern' ? 0x22442e : 0x2f5228;
        _color.setHex(baseHex).offsetHSL(((idx % 5) - 2) * 0.01, 0, (idx % 3) * 0.025);
        canopyInst.setColorAt(idx, _color);

        _dummy.position.set(p.x + 0.16 * p.s, p.y + 0.05, p.z + 0.08 * p.s);
        _dummy.scale.set(p.s * (biome === 'arid' ? 1.3 : 0.95), 1, p.s * (biome === 'arid' ? 1.3 : 0.95));
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        shadowInst.setMatrixAt(idx, _dummy.matrix);
      });
      trunkInst.computeBoundingSphere();
      canopyInst.computeBoundingSphere();
      shadowInst.computeBoundingSphere();
      this.propsGroup.add(shadowInst, trunkInst, canopyInst);
    }

    // Craggy sculpted interior limestone/mountain outcrops (overlapping faceted boulders for Iron Mines & chokepoints)
    if (rockPositions.length > 0) {
      const cragGeo = new THREE.IcosahedronGeometry(1.22, 1);
      const cPos = cragGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < cPos.count; i++) {
        const vx = cPos.getX(i);
        const vy = cPos.getY(i);
        const vz = cPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const ridge = 0.84 + Math.sin(ang * 3 + vy * 1.9) * 0.2 + Math.cos(ang * 5 - vx * 1.7) * 0.11;
        const flare = vy < 0 ? 1.18 : Math.max(0.55, 1.0 - vy * 0.22);
        const ySculpt = vy < 0 ? vy * 0.55 : vy * 1.12;
        cPos.setXYZ(i, vx * ridge * flare, ySculpt + 0.48, vz * ridge * flare);
      }
      cragGeo.computeVertexNormals();
      const cragMat = new THREE.MeshStandardMaterial({
        color: biome === 'arid' ? 0xb48454 : biome === 'northern' ? 0x7d8690 : 0x8f8676,
        roughness: 0.93,
        flatShading: true,
      });
      const rInst = new THREE.InstancedMesh(cragGeo, cragMat, rockPositions.length);
      rInst.castShadow = !this.isSoftwareGl;
      rInst.receiveShadow = true;
      const rockHex = biome === 'arid' ? 0xb88858 : biome === 'northern' ? 0x828c96 : 0x948b7b;
      rockPositions.forEach((p, idx) => {
        _dummy.position.set(p.x + p.jx, p.y - 0.18, p.z + p.jz);
        _dummy.scale.set(p.s * 1.24, p.s * p.tall * 0.92, p.s * 1.18);
        _dummy.rotation.set(0.05, idx * 1.31, -0.04);
        _dummy.updateMatrix();
        rInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(rockHex).offsetHSL(0, 0, ((idx % 5) - 2) * 0.032);
        rInst.setColorAt(idx, _color);
      });
      rInst.computeBoundingSphere();
      this.propsGroup.add(rInst);
    }

    // Solid overlapping weathered limestone cliff buttresses enclosing elevated hill plateaus
    if (cliffPositions.length > 0) {
      const cliffGeo = new THREE.IcosahedronGeometry(1.18, 1);
      const clPos = cliffGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < clPos.count; i++) {
        const vx = clPos.getX(i);
        const vy = clPos.getY(i);
        const vz = clPos.getZ(i);
        const strata = 0.88 + Math.sin(vx * 2.4 + vz * 2.1) * 0.16;
        const capY = vy > 0.45 ? 0.45 + (vy - 0.45) * 0.38 : vy * 1.15;
        clPos.setXYZ(i, vx * strata * 1.08, capY, vz * strata * 1.08);
      }
      cliffGeo.computeVertexNormals();
      const cliffMat = new THREE.MeshStandardMaterial({
        color: biome === 'arid' ? 0xa8784c : biome === 'northern' ? 0x737d87 : 0x877e6e,
        roughness: 0.94,
        flatShading: true,
      });
      const cInst = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffPositions.length);
      cInst.castShadow = !this.isSoftwareGl;
      cInst.receiveShadow = true;
      const cliffHex = biome === 'arid' ? 0xac7c50 : biome === 'northern' ? 0x79838d : 0x8c8373;
      cliffPositions.forEach((p, idx) => {
        _dummy.position.set(p.x + p.jx, p.y - 0.34, p.z + p.jz);
        _dummy.scale.set(p.s * 1.44, p.s * 1.12, p.s * 1.44);
        _dummy.rotation.set(0.04, idx * 0.97, -0.03);
        _dummy.updateMatrix();
        cInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(cliffHex).offsetHSL(0, 0, ((idx % 4) - 1.5) * 0.028);
        cInst.setColorAt(idx, _color);
      });
      cInst.computeBoundingSphere();
      this.propsGroup.add(cInst);
    }

    // Natural carved travertine staircases ascending elevated hill plateau ramps
    if (rampTiles.length > 0) {
      const stepCount = rampTiles.length * 4;
      const stepGeo = new THREE.BoxGeometry(TILE_SIZE * 0.92, 0.24, TILE_SIZE * 0.3);
      const stepInst = new THREE.InstancedMesh(stepGeo, this.palette.travertine, stepCount);
      stepInst.receiveShadow = true;
      let sIdx = 0;
      for (const r of rampTiles) {
        const rotY =
          r.dir === 'n' ? 0 : r.dir === 's' ? Math.PI : r.dir === 'e' ? -Math.PI / 2 : Math.PI / 2;
        const dirX = r.dir === 'e' ? 1 : r.dir === 'w' ? -1 : 0;
        const dirZ = r.dir === 's' ? 1 : r.dir === 'n' ? -1 : 0;
        for (let k = 0; k < 4; k++) {
          const frac = (k - 1.5) / 4; // -0.375 .. +0.375 across tile
          const sx = r.x + dirX * frac * TILE_SIZE;
          const sz = r.z + dirZ * frac * TILE_SIZE;
          const sy = r.y + frac * 0.64 + 0.08;
          _dummy.position.set(sx, sy, sz);
          _dummy.scale.set(1, 1, 1);
          _dummy.rotation.set(0, rotY, 0);
          _dummy.updateMatrix();
          stepInst.setMatrixAt(sIdx++, _dummy.matrix);
        }
      }
      stepInst.computeBoundingSphere();
      this.propsGroup.add(stepInst);
    }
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

  public syncBuildings(state: GameState): void {
    this.syncTerrainProps(state);
    const govRank = getGovernorRankIndex(state);
    const seen = new Set<string>();
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);

    for (const b of state.buildings) {
      seen.add(b.id);
      const existing = this.buildingMeshes.get(b.id);
      const connMask = computeConnMask(state, b, byId);
      const size = b.size ?? BUILDINGS[b.type].footprint ?? 1;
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
      const alertKind: 'none' | 'crime' | 'workers' | 'plague' =
        b.onFire
          ? 'none'
          : b.type === 'house' && b.houseTier >= 1 && (b.plagueSeverity ?? 0) >= 20
            ? 'plague'
            : b.type === 'house' && b.houseTier >= 1 && b.crimeRisk >= 68
              ? 'crime'
              : BUILDINGS[b.type].workersRequired > 0 && b.workers === 0
                ? 'workers'
                : 'none';
      const rankKey = b.type === 'governor_villa' ? govRank : 0;

      const needsRebuild =
        !existing ||
        existing.tier !== b.houseTier ||
        existing.size !== size ||
        existing.governorRank !== rankKey ||
        existing.onFire !== b.onFire ||
        existing.god !== b.dedicatedGod ||
        existing.connMask !== connMask ||
        existing.stockLevel !== stockLevel ||
        existing.watered !== watered ||
        existing.hasAqueduct !== hasAqueduct ||
        existing.invSig !== invSig ||
        existing.alertKind !== alertKind;

      if (needsRebuild) {
        if (existing) {
          this.disposeGroupResources(existing.group);
          this.scene.remove(existing.group);
        }
        const group = createBuildingMesh(
          b.type,
          this.palette,
          b.houseTier,
          b.dedicatedGod,
          connMask,
          stockLevel,
          size,
          rankKey,
          { watered, hasAqueduct, inventory: b.localInventory },
        );
        if (b.onFire) {
          group.add(createFireIndicator(this.palette, size));
        } else if (alertKind !== 'none') {
          group.add(createAlertBeacon(alertKind, this.palette, size));
        }
        const offset = (size - 1) * 0.5;
        const pos = gridToWorld(b.x + offset, b.z + offset, state.gridSize);
        group.position.set(pos.x, b.type === 'bridge' ? 0 : Math.max(0, tile?.elevation ?? 0), pos.z);
        const isAutoTiled =
          b.type === 'road' || b.type === 'plaza' || b.type === 'wall' || b.type === 'aqueduct' || b.type === 'bridge';
        group.rotation.y = isAutoTiled ? 0 : (b.rotation * Math.PI) / 2;
        this.scene.add(group);
        this.buildingMeshes.set(b.id, {
          group,
          tier: b.houseTier,
          size,
          governorRank: rankKey,
          onFire: b.onFire,
          god: b.dedicatedGod,
          connMask,
          stockLevel,
          watered,
          hasAqueduct,
          invSig,
          alertKind,
        });
      }
    }

    for (const [id, entry] of this.buildingMeshes.entries()) {
      if (!seen.has(id)) {
        this.disposeGroupResources(entry.group);
        this.scene.remove(entry.group);
        this.buildingMeshes.delete(id);
      }
    }

    if (state.rallyPoint) {
      const rp = gridToWorld(state.rallyPoint.x, state.rallyPoint.z, state.gridSize);
      this.rallyBanner.position.set(rp.x, 0.04, rp.z);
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
      if (!mesh) {
        mesh = createShipMesh(ship.kind, this.palette);
        this.scene.add(mesh);
        this.shipMeshes.set(ship.id, mesh);
      }
      const pos = gridToWorld(ship.x, ship.z, state.gridSize);
      const bob = Math.sin(elapsed * 2.1 + ship.x * 1.4) * 0.045;
      mesh.position.set(pos.x, -0.05 + bob, pos.z);
      mesh.rotation.y = ship.heading;
      mesh.rotation.z = Math.sin(elapsed * 1.8 + ship.z) * 0.05;
    }
    for (const [id, mesh] of this.shipMeshes.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        this.shipMeshes.delete(id);
      }
    }
  }

  private syncWalkers(state: GameState, elapsed: number): void {
    const seen = new Set<string>();
    for (const w of state.walkers) {
      seen.add(w.id);
      let mesh = this.walkerMeshes.get(w.id);
      if (!mesh) {
        mesh = createWalkerMesh(w.role, this.palette);
        this.scene.add(mesh);
        this.walkerMeshes.set(w.id, mesh);
      }
      const pos = gridToWorld(w.x, w.z, state.gridSize);
      const gx = Math.max(0, Math.min(state.gridSize - 1, Math.floor(w.x)));
      const gz = Math.max(0, Math.min(state.gridSize - 1, Math.floor(w.z)));
      const wt = state.tiles[tileIndex(gx, gz, state.gridSize)];
      const wy = Math.max(0, wt?.elevation ?? 0) + 0.08;
      mesh.position.set(pos.x, wy, pos.z);

      const dx = w.targetX - w.x;
      const dz = w.targetZ - w.z;
      const moving = Math.abs(dx) + Math.abs(dz) > 0.01;
      if (moving) {
        mesh.rotation.y = Math.atan2(dx, dz);
      }

      const body = mesh.getObjectByName('body');
      if (body) {
        if (w.koTimer !== undefined) {
          const ratio = Math.max(0, w.koTimer / 0.45);
          body.rotation.x = (1 - ratio) * (Math.PI * 0.48);
          mesh.scale.setScalar(0.5 + ratio * 0.5);
        } else {
          body.rotation.x = 0;
          mesh.scale.setScalar(1);
          const phase = elapsed * (w.state === 'fighting' ? 14 : 9.5) + w.x * 2.6 + w.z * 1.9;
          const swing = moving ? Math.sin(phase) * 0.58 : 0;
          body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.045 : 0;

          const leftLeg = body.getObjectByName('leftLeg');
          const rightLeg = body.getObjectByName('rightLeg');
          const leftArm = body.getObjectByName('leftArm');
          const rightArm = body.getObjectByName('rightArm');
          if (leftLeg) leftLeg.rotation.x = swing;
          if (rightLeg) rightLeg.rotation.x = -swing;

          if (w.role !== 'cart_pusher' && w.role !== 'merchant') {
            if (leftArm) leftArm.rotation.x = w.state === 'fighting' ? -0.6 : -swing * 0.72;
            if (rightArm) {
              rightArm.rotation.x =
                w.state === 'fighting' ? -0.9 + Math.sin(elapsed * 18) * 0.75 : swing * 0.72;
            }
          } else if (moving) {
            const wL = body.getObjectByName('cartWheelL');
            const wR = body.getObjectByName('cartWheelR');
            if (wL) wL.rotation.x = elapsed * 6;
            if (wR) wR.rotation.x = elapsed * 6;
          }
        }
      }
    }

    for (const [id, mesh] of this.walkerMeshes.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        this.walkerMeshes.delete(id);
      }
    }
  }

  private syncAnimals(state: GameState, elapsed: number): void {
    const list = state.animals ?? [];
    const seen = new Set<string>();
    for (const a of list) {
      seen.add(a.id);
      let mesh = this.animalMeshes.get(a.id);
      if (!mesh) {
        mesh = createAnimalMesh(a.kind);
        this.scene.add(mesh);
        this.animalMeshes.set(a.id, mesh);
      }
      const pos = gridToWorld(a.x, a.z, state.gridSize);
      const gx = Math.max(0, Math.min(state.gridSize - 1, Math.floor(a.x)));
      const gz = Math.max(0, Math.min(state.gridSize - 1, Math.floor(a.z)));
      const tile = state.tiles[tileIndex(gx, gz, state.gridSize)];
      const ay = Math.max(0, tile?.elevation ?? 0.02);
      mesh.position.set(pos.x, ay, pos.z);
      mesh.rotation.y = a.facing;

      const walking = a.state === 'walk';
      const stride = walking ? Math.sin(elapsed * 8.5 + a.x * 3.1 + a.z * 2.2) * 0.45 : 0;
      const legFL = mesh.getObjectByName('legFL');
      const legFR = mesh.getObjectByName('legFR');
      const legBL = mesh.getObjectByName('legBL');
      const legBR = mesh.getObjectByName('legBR');
      if (legFL) legFL.rotation.x = stride;
      if (legBR) legBR.rotation.x = stride;
      if (legFR) legFR.rotation.x = -stride;
      if (legBL) legBL.rotation.x = -stride;

      const head = mesh.getObjectByName('headGroup');
      if (head) {
        head.rotation.x = walking
          ? Math.sin(elapsed * 4.2 + a.x) * 0.06
          : 0.46 + Math.sin(elapsed * 2.4 + a.x * 2.3) * 0.14;
      }
    }
    for (const [id, mesh] of this.animalMeshes.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        this.animalMeshes.delete(id);
      }
    }
  }

  private syncProjectiles(state: GameState): void {
    const seen = new Set<string>();
    for (const p of state.combatProjectiles) {
      seen.add(p.id);
      let bolt = this.projectileMeshes.get(p.id);
      if (!bolt) {
        bolt = new THREE.Mesh(this.boltGeo, this.boltMat);
        this.scene.add(bolt);
        this.projectileMeshes.set(p.id, bolt);
      }
      const from = gridToWorld(p.fromX, p.fromZ, state.gridSize);
      const to = gridToWorld(p.toX, p.toZ, state.gridSize);
      const t = Math.min(1, Math.max(0, p.progress));
      const nextT = Math.min(1, t + 0.08);
      const cx = from.x + (to.x - from.x) * t;
      const cz = from.z + (to.z - from.z) * t;
      const cy = 2.45 * (1 - t) + 0.55 * t + Math.sin(t * Math.PI) * 1.15;

      const nx = from.x + (to.x - from.x) * nextT;
      const nz = from.z + (to.z - from.z) * nextT;
      const ny = 2.45 * (1 - nextT) + 0.55 * nextT + Math.sin(nextT * Math.PI) * 1.15;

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
    this.overlayMesh.visible = true;
    const overlayMat = this.overlayMesh.material as THREE.MeshBasicMaterial;
    overlayMat.opacity = showLotRoadZones ? 0.36 : 0.54;

    if (showLotRoadZones) {
      // Classic Caesar 3 helper: gently highlight valid empty land within 2 tiles of any road when zoning Lots!
      let count = 0;
      _color.setHex(0x6dd685);
      for (let i = 0; i < state.tiles.length; i++) {
        const t = state.tiles[i];
        if (t.buildingId || t.terrain === 'water' || t.terrain === 'rock') continue;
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
      return;
    }

    this.overlayMesh.count = state.tiles.length;
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);

    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const pos = gridToWorld(t.x, t.z, state.gridSize);
      _dummy.position.set(pos.x, Math.max(0, t.elevation) + 0.14, pos.z);
      _dummy.scale.set(1, 1, 1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.overlayMesh.setMatrixAt(i, _dummy.matrix);

      const b = t.buildingId ? byId.get(t.buildingId) : null;

      if (mode === 'water') {
        if (t.aqueductPowered) _color.setHex(0x4be6eb);
        else if (t.waterCoverage > 15) _color.setHex(0x289fd6);
        else _color.setHex(0x3a3228);
      } else if (mode === 'desirability') {
        if (t.desirability >= 14) _color.setHex(0x3cb371);
        else if (t.desirability >= 4) _color.setHex(0xc8a94a);
        else if (t.desirability < -2) _color.setHex(0xb83b36);
        else _color.setHex(0x6c655a);
      } else if (mode === 'labor') {
        if (b && BUILDINGS[b.type].workersRequired > 0) {
          if (!b.hasLaborAccess || b.workers === 0) _color.setHex(0xd63628);
          else if (b.workers < BUILDINGS[b.type].workersRequired) _color.setHex(0xd99b26);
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
          (t.educationCoverage ? 1 : 0) +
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
              : b.houseTier >= 5
                ? 0xf5d76e
                : b.houseTier >= 3
                  ? 0xc89d4a
                  : 0x8a724a,
          );
        } else {
          _color.setHex(0x3c362e);
        }
      }
      this.overlayMesh.setColorAt(i, _color);
    }
    this.overlayMesh.instanceMatrix.needsUpdate = true;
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
    this.hoverRing.position.set(pos.x, y, pos.z);
    this.hoverRing.scale.set(fp, 1, fp);
    const ringMat = this.hoverRing.material as THREE.MeshBasicMaterial;
    const placeValid = isBuildTool ? canPlaceBuilding(state, tool, x, z).ok : false;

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
      if (this.ghostType !== tool) {
        if (this.ghostGroup) {
          this.disposeGroupResources(this.ghostGroup);
          this.scene.remove(this.ghostGroup);
        }
        this.ghostGroup = createBuildingMesh(
          tool,
          this.palette,
          tool === 'house' ? 0 : 2,
          this.callbacks.getTempleGod?.(),
          0,
          0,
          fp,
          getGovernorRankIndex(state),
        );
        this.ghostGroup.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.material = new THREE.MeshBasicMaterial({
              color: 0xe4bc69,
              transparent: true,
              opacity: 0.42,
            });
            m.castShadow = false;
          }
        });
        this.scene.add(this.ghostGroup);
        this.ghostType = tool;
      }
      if (this.ghostGroup) {
        this.ghostGroup.visible = placeValid;
        this.ghostGroup.position.set(pos.x, Math.max(0, tile?.elevation ?? 0), pos.z);
        this.ghostGroup.rotation.y = (this.callbacks.getRotation() * Math.PI) / 2;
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
      this.targetYaw -= dx * 0.007;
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
    }
    if (this.isLeftPainting && this.dragStartTile) {
      const tool = this.callbacks.getTool();
      const tilesToBuild =
        this.dragPathTiles.length > 0 ? this.dragPathTiles : [this.dragStartTile];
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
    }
    this.isRightDragging = false;
    this.isLeftPainting = false;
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
    this.zoomDist += (this.targetZoom - this.zoomDist) * k;

    const pitch = 0.72;
    const horiz = Math.cos(pitch) * this.zoomDist;
    const height = Math.sin(pitch) * this.zoomDist;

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
      this.callbacks.onViewportChange({ cx: g.x, cz: g.z, span });
    }
  }

  private disposeGroupResources(group: THREE.Object3D): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry instanceof THREE.BufferGeometry) {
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
    });
    const cropGroup = group.getObjectByName('cropGrowth');
    const cropMat = cropGroup?.userData?.cropMat as THREE.Material | undefined;
    if (cropMat && !this.paletteMaterials.has(cropMat)) {
      mats.add(cropMat);
    }
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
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
      if (this.disposed) return;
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
    const mapSig = `${state.scenarioId}_${state.gridSize}_${state.biome ?? 'mediterranean'}_${state.sandboxConfig?.seed ?? 0}`;
    if (mapSig !== this.currentMapSignature) {
      const sizeChanged = state.gridSize !== this.gridSize;
      this.rebuildTerrain(state);
      if (sizeChanged) {
        this.scene.remove(this.overlayMesh);
        this.overlayMesh.geometry.dispose();
        (this.overlayMesh.material as THREE.Material).dispose();
        this.overlayMesh = this.buildOverlayLayer(state.gridSize);
      }
      // Clear cached buildings & wildlife so they re-anchor onto new world coordinates cleanly
      for (const entry of this.buildingMeshes.values()) {
        this.disposeGroupResources(entry.group);
        this.scene.remove(entry.group);
      }
      this.buildingMeshes.clear();
      for (const group of this.animalMeshes.values()) {
        this.scene.remove(group);
      }
      this.animalMeshes.clear();
      this.centerCameraOnProvince(state, true);
    }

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

    for (const [id, entry] of this.buildingMeshes.entries()) {
      const jet = entry.group.getObjectByName('waterJet');
      if (jet) {
        const pulse = 0.88 + Math.sin(elapsed * 6 + entry.group.position.x) * 0.16;
        jet.scale.set(1, pulse, 1);
      }
      const smoke = entry.group.getObjectByName('smokePuff');
      if (smoke) {
        const cyc = (elapsed * 0.55 + Math.abs(entry.group.position.x)) % 1;
        smoke.position.y = 1.85 + cyc * 0.65;
        smoke.scale.setScalar(0.65 + cyc * 0.75);
      }
      const beacon = entry.group.getObjectByName('alert_beacon');
      if (beacon) {
        beacon.position.y = Math.sin(elapsed * 4.2) * 0.16;
        beacon.rotation.y = elapsed * 2.2;
      }

      const b = this.buildingStateMap.get(id);
      if (b) {
        const def = BUILDINGS[b.type];
        const staffRatio = def.workersRequired > 0 ? b.workers / def.workersRequired : 1;
        const employed = staffRatio > 0.15 && !b.onFire;
        const p = Math.min(1, Math.max(0, b.productionProgress));

        const cropGrowth = entry.group.getObjectByName('cropGrowth');
        if (cropGrowth) {
          const cropMat = cropGrowth.userData?.cropMat as THREE.MeshStandardMaterial | undefined;
          if (employed) {
            if (cropMat) {
              cropGrowth.scale.y = 0.18 + p * 0.96;
              cropGrowth.rotation.z = simRunning ? Math.sin(elapsed * 2.1 + b.x * 0.7) * 0.025 * p : 0;
              cropMat.color.copy(_cropSproutColor).lerp(_cropGoldColor, Math.min(1, p * 1.15));
            } else {
              cropGrowth.scale.y = 0.24 + p * 0.86;
            }
          } else {
            cropGrowth.scale.y = cropMat ? 0.16 : 0.22;
            cropGrowth.rotation.z = 0;
            if (cropMat) {
              cropMat.color.copy(_cropDormantColor);
            }
          }
        }

        const cropFruits = entry.group.getObjectByName('cropFruits');
        if (cropFruits) {
          const fruitScale = employed ? 0.08 + Math.min(1, Math.max(0, (p - 0.1) / 0.9)) * 1.12 : 0.01;
          for (let ci = 0; ci < cropFruits.children.length; ci++) {
            cropFruits.children[ci].scale.setScalar(fruitScale);
          }
        }

        const livestock = entry.group.getObjectByName('farmLivestock');
        if (livestock) {
          for (let li = 0; li < livestock.children.length; li++) {
            const pig = livestock.children[li];
            const baseX = (pig.userData.baseX as number) ?? pig.position.x;
            const baseZ = (pig.userData.baseZ as number) ?? pig.position.z;
            const baseRot = (pig.userData.baseRot as number) ?? pig.rotation.y;
            if (employed && simRunning) {
              const phase = elapsed * (1.2 + (li % 3) * 0.25) + li * 1.37 + b.x * 0.3;
              pig.position.x = baseX + Math.sin(phase) * 0.22;
              pig.position.z = baseZ + Math.cos(phase * 0.78) * 0.18;
              pig.position.y = 0.24 + Math.abs(Math.sin(phase * 2.2)) * 0.04;
              pig.rotation.y = baseRot + Math.sin(phase * 0.6) * 0.45;
            } else if (!employed) {
              pig.position.x = baseX;
              pig.position.z = baseZ;
              pig.position.y = 0.24;
              pig.rotation.y = baseRot;
            }
          }
        }
      }
    }

    const mood = this.callbacks.getLightingMood?.() ?? 'golden';
    const weather = state.weather ?? 'clear';
    let targetSunInt = 2.85;
    let targetHemiInt = 0.48;
    let targetRimInt = 0.34;
    let targetEnvInt = 0.28;
    let targetExposure = 1.08;
    let targetCloudStrength = 0.2;
    const biomeHorizonHex =
      this.currentBiome === 'arid' ? 0xe0c898 : this.currentBiome === 'northern' ? 0xb8cad8 : 0xd9c39b;
    const biomeZenithHex =
      this.currentBiome === 'arid' ? 0x3a73a8 : this.currentBiome === 'northern' ? 0x456b92 : 0x3c72b0;
    const biomeMidHex =
      this.currentBiome === 'arid' ? 0xa3c0d6 : this.currentBiome === 'northern' ? 0x8ca6be : 0x8ab3d6;

    if (mood === 'noon') {
      _seasonColor.setHex(state.season === 'Winter' ? 0xf2f7ff : 0xfff6e3);
      _skyTarget.setHex(this.currentBiome === 'arid' ? 0xe2d0a8 : 0xc0daf0);
      _zenithTarget.setHex(0x2867b0);
      _midSkyTarget.setHex(0x78b0dc);
      _hemiSkyTarget.setHex(0x82c2f5);
      _hemiGroundTarget.setHex(0x7c623d);
      _rimTarget.setHex(0x8dbce8);
      _sunPosTarget.set(28, 72, 24);
      targetSunInt = 2.65;
      targetHemiInt = 0.62;
      targetRimInt = 0.28;
      targetEnvInt = 0.42;
      targetExposure = 1.06;
      targetCloudStrength = 0.16;
    } else if (mood === 'dusk') {
      _seasonColor.setHex(0xff7f3d);
      _skyTarget.setHex(0xc9744d);
      _zenithTarget.setHex(0x1b2142);
      _midSkyTarget.setHex(0x6c4260);
      _hemiSkyTarget.setHex(0x5c538c);
      _hemiGroundTarget.setHex(0x46291e);
      _rimTarget.setHex(0x6b88d6);
      _sunPosTarget.set(78, 12, -18);
      targetSunInt = 2.6;
      targetHemiInt = 0.38;
      targetRimInt = 0.52;
      targetEnvInt = 0.13;
      targetExposure = 0.96;
      targetCloudStrength = 0.28;
    } else {
      if (state.season === 'Summer') _seasonColor.setHex(0xffde94);
      else if (state.season === 'Autumn') _seasonColor.setHex(0xffbc70);
      else if (state.season === 'Winter') _seasonColor.setHex(0xdeebfa);
      else _seasonColor.setHex(0xffcf86);
      _skyTarget.setHex(biomeHorizonHex);
      _zenithTarget.setHex(biomeZenithHex);
      _midSkyTarget.setHex(biomeMidHex);
      _hemiSkyTarget.setHex(0x6ca4e2);
      _hemiGroundTarget.setHex(0x70492c);
      _rimTarget.setHex(0x7eaee8);
      _sunPosTarget.set(68, 28, 26);
      targetSunInt = 2.85;
      targetHemiInt = 0.48;
      targetRimInt = 0.34;
      targetEnvInt = 0.28;
      targetExposure = 1.08;
      targetCloudStrength = 0.2;
    }

    let targetFogDensity = mood === 'dusk' ? 0.0028 : mood === 'noon' ? 0.0017 : 0.0021;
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

    // Track shadow frustum smoothly onto camera target (snapped to 2-unit increments to prevent shadow swimming)
    const snapX = Math.round(this.currentTarget.x * 0.5) * 2;
    const snapZ = Math.round(this.currentTarget.z * 0.5) * 2;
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

    this.syncBuildings(state);
    this.syncWalkers(state, elapsed);
    this.syncAnimals(state, elapsed);
    this.syncMaritime(state, elapsed);
    this.syncProjectiles(state);
    this.updateWeather(state, rawDt);
    this.updateOverlay(state);
    this.updateHoverPreview();
    this.updateCamera(rawDt, state);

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

    for (const entry of this.buildingMeshes.values()) {
      this.disposeGroupResources(entry.group);
      this.scene.remove(entry.group);
    }
    this.buildingMeshes.clear();
    if (this.ghostGroup) {
      this.disposeGroupResources(this.ghostGroup);
      this.scene.remove(this.ghostGroup);
      this.ghostGroup = null;
    }
    if (this.propsGroup) {
      this.disposeGroupResources(this.propsGroup);
    }
    this.disposeGroupResources(this.rallyBanner);
    this.hoverRing.geometry.dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    this.disposeGroupResources(this.coverageRing);
    if (this.gridHelper) {
      this.gridHelper.geometry.dispose();
      const gm = this.gridHelper.material;
      if (Array.isArray(gm)) gm.forEach((m) => m.dispose());
      else gm.dispose();
    }
    if (this.seaMesh) {
      this.seaMesh.geometry.dispose();
      (this.seaMesh.material as THREE.Material).dispose();
    }
    if (this.mapWaterMesh) {
      this.mapWaterMesh.geometry.dispose();
      (this.mapWaterMesh.material as THREE.Material).dispose();
    }
    if (this.terrainMesh) {
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
    }
    if (this.terrainBlendTex) {
      this.terrainBlendTex.dispose();
    }
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
    this.coverageRingMat.dispose();
    this.coverageFillMat.dispose();
    this.weatherPoints.geometry.dispose();
    this.weatherMat.dispose();
    this.overlayMesh.geometry.dispose();
    (this.overlayMesh.material as THREE.Material).dispose();
    this.dragPreviewMesh.geometry.dispose();
    (this.dragPreviewMesh.material as THREE.Material).dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    this.palette.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
