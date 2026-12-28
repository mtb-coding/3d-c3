import React, { useEffect, useRef } from 'react';
import type { CameraViewportInfo } from '../engine/RomanScene';
import { isCohortSoldierRole } from '../game/simulation';
import type { GameState } from '../game/types';

interface MinimapProps {
  state: GameState;
  viewport: CameraViewportInfo | null;
  onPanTo: (gx: number, gz: number) => void;
}

function getTerrainFill(terrain: string, biome: string, alpineSubtype?: string): string {
  if (terrain === 'glacier') return '#b8e0f0';
  if (terrain === 'water') {
    if (biome === 'arid') return '#17758a';
    if (biome === 'northern' && alpineSubtype === 'icy') return '#1a4f78';
    return '#265c96';
  }
  if (terrain === 'ramp') return '#c8b48b';
  if (biome === 'arid') {
    if (terrain === 'fertile') return '#66943a';
    if (terrain === 'coast') return '#cca86e';
    if (terrain === 'dune') return '#dfb674';
    if (terrain === 'maquis') return '#848a48';
    if (terrain === 'cliff') return '#744c2b';
    if (terrain === 'rock') return '#8c623d';
    if (terrain === 'forest') return '#5c7235';
    return '#bd985e';
  }
  if (biome === 'northern') {
    if (alpineSubtype === 'icy') {
      if (terrain === 'fertile') return '#8a9464';
      if (terrain === 'coast') return '#a8b2ba';
      if (terrain === 'dune') return '#cec6ae';
      if (terrain === 'maquis') return '#5e705c';
      if (terrain === 'cliff') return '#5c6876';
      if (terrain === 'rock') return '#76828e';
      if (terrain === 'forest') return '#425e4e';
      return '#a8babc';
    }
    if (terrain === 'fertile') return '#a8a246';
    if (terrain === 'coast') return '#807c72';
    if (terrain === 'dune') return '#c4b284';
    if (terrain === 'maquis') return '#546a44';
    if (terrain === 'cliff') return '#444b52';
    if (terrain === 'rock') return '#5c646b';
    if (terrain === 'forest') return '#283f26';
    return '#4b6339';
  }
  switch (terrain) {
    case 'coast':
      return '#a99166';
    case 'dune':
      return '#d8b87a';
    case 'maquis':
      return '#727e44';
    case 'fertile':
      return '#bfa946';
    case 'forest':
      return '#304920';
    case 'cliff':
      return '#4e463d';
    case 'rock':
      return '#686055';
    default:
      return '#5a7335';
  }
}

function getBuildingFill(
  type: string,
  houseTier: number,
  onFire: boolean,
  roadblockOpen?: boolean,
): string {
  if (onFire) return '#ff4e1c';
  switch (type) {
    case 'road':
      return '#a39580';
    case 'low_bridge':
      return '#b58450';
    case 'bridge':
      return '#d9ccb2';
    case 'covered_bridge':
      return '#c95c38';
    case 'plaza':
      return '#d9ceb8';
    case 'roadblock':
      return roadblockOpen ? '#7ac479' : '#e0a938';
    case 'wall':
    case 'gatehouse':
    case 'watchtower':
    case 'ballista_tower':
    case 'fort':
      return '#b3aa9c';
    case 'reservoir':
    case 'aqueduct':
    case 'fountain':
    case 'well':
    case 'bathhouse':
      return '#47c4eb';
    case 'house':
      return houseTier === 0 ? '#9c835d' : '#c95c38';
    case 'senate':
    case 'forum':
    case 'temple':
    case 'oracle':
    case 'monument':
    case 'triumphal_arch':
    case 'governor_villa':
    case 'amphitheater':
    case 'colosseum':
    case 'hippodrome':
    case 'theater':
    case 'academy':
    case 'school':
      return '#ebd07f';
    case 'clinic':
    case 'barber':
    case 'hospital':
      return '#ebe4d8';
    case 'wheat_farm':
    case 'olive_grove':
    case 'vineyard':
    case 'fruit_orchard':
    case 'pig_farm':
    case 'garden':
      return '#6fb84f';
    case 'harbor':
    case 'fishing_wharf':
      return '#8ab7cf';
    default:
      return '#9c7146';
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const Minimap: React.FC<MinimapProps> = ({ state, viewport, onPanTo }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseSigRef = useRef('');
  const lastBaseDrawMsRef = useRef(0);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const n = state.gridSize;
    const w = canvas.width;
    const h = canvas.height;
    const cellW = w / n;
    const cellH = h / n;
    const biome = state.biome ?? 'mediterranean';

    let baseCanvas = baseCanvasRef.current;
    if (!baseCanvas) {
      baseCanvas = document.createElement('canvas');
      baseCanvas.width = w;
      baseCanvas.height = h;
      baseCanvasRef.current = baseCanvas;
    }

    let fireCount = 0;
    let openRoadblocks = 0;
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      if (b.onFire) fireCount++;
      if (b.type === 'roadblock' && b.roadblockOpen) openRoadblocks++;
    }
    const alpineSubtype = state.alpineSubtype;
    const baseSig = `${state.scenarioId}_${n}_${biome}_${alpineSubtype ?? ''}_${state.buildings.length}_${fireCount}_${openRoadblocks}`;
    const now = performance.now();
    if (baseSig !== baseSigRef.current || now - lastBaseDrawMsRef.current >= 1000) {
      baseSigRef.current = baseSig;
      lastBaseDrawMsRef.current = now;
      const bCtx = baseCanvas.getContext('2d');
      if (bCtx) {
        const img = bCtx.createImageData(w, h);
        const data = img.data;
        const byId = new Map(state.buildings.map((b) => [b.id, b]));
        const rgbCache = new Map<string, [number, number, number]>();
        const getRgb = (hex: string): [number, number, number] => {
          let c = rgbCache.get(hex);
          if (!c) {
            c = hexToRgb(hex);
            rgbCache.set(hex, c);
          }
          return c;
        };
        const tiles = state.tiles;
        for (let py = 0; py < h; py++) {
          const tz = Math.min(n - 1, Math.floor((py / h) * n));
          const rowOff = tz * n;
          let ptr = py * w * 4;
          for (let px = 0; px < w; px++) {
            const tx = Math.min(n - 1, Math.floor((px / w) * n));
            const t = tiles[rowOff + tx];
            const b = t.buildingId ? byId.get(t.buildingId) : null;
            const hex = b
              ? getBuildingFill(b.type, b.houseTier, b.onFire, b.roadblockOpen)
              : getTerrainFill(t.terrain, biome, alpineSubtype);
            const [r, g, bl] = getRgb(hex);
            data[ptr++] = r;
            data[ptr++] = g;
            data[ptr++] = bl;
            data[ptr++] = 255;
          }
        }
        bCtx.putImageData(img, 0, 0);
      }
    }

    ctx.drawImage(baseCanvas, 0, 0);

    // Highway entry / exit markers
    if (state.entryPoint) {
      ctx.fillStyle = '#f5d76e';
      ctx.fillRect(state.entryPoint.x * cellW - 1, state.entryPoint.z * cellH - 1, 4, 4);
    }
    if (state.exitPoint) {
      ctx.fillStyle = '#d9ccb2';
      ctx.fillRect(state.exitPoint.x * cellW - 1, state.exitPoint.z * cellH - 1, 4, 4);
    }

    // Maritime vessels
    for (const ship of state.maritime ?? []) {
      ctx.fillStyle = ship.kind === 'pirate_galley' ? '#ff3838' : ship.kind === 'galley' ? '#f5d76e' : '#e6f2f8';
      ctx.fillRect(ship.x * cellW - 1, ship.z * cellH - 1, 3, 3);
    }

    // Walkers (raiders, rioters, legions)
    for (const wk of state.walkers) {
      if (wk.koTimer !== undefined) continue;
      if (wk.role === 'raider' || wk.role === 'siege_ram' || wk.role === 'imperial_legion') {
        ctx.fillStyle = '#ff3030';
        ctx.fillRect(wk.x * cellW - 1.5, wk.z * cellH - 1.5, 3.5, 3.5);
      } else if (wk.role === 'rioter') {
        ctx.fillStyle = '#ff9924';
        ctx.fillRect(wk.x * cellW - 1, wk.z * cellH - 1, 3, 3);
      } else if (isCohortSoldierRole(wk.role) || wk.role === 'sentinel') {
        ctx.fillStyle = '#ffe47a';
        if (wk.role === 'eques') {
          ctx.fillRect(wk.x * cellW - 1.5, wk.z * cellH - 1.5, 3, 3);
        } else {
          ctx.fillRect(wk.x * cellW - 1, wk.z * cellH - 1, 2.5, 2.5);
        }
      }
    }

    // Classic Caesar 3 yellow camera viewport frame
    if (viewport) {
      const boxW = Math.max(16, Math.min(w - 4, viewport.span * cellW));
      const boxH = Math.max(12, Math.min(h - 4, viewport.span * 0.72 * cellH));
      const bx = Math.max(1, Math.min(w - boxW - 1, viewport.cx * cellW - boxW / 2));
      const by = Math.max(1, Math.min(h - boxH - 1, viewport.cz * cellH - boxH / 2));
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, boxW, boxH);
    }
  });

  const panFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const n = state.gridSize;
    const gx = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - rect.left) / rect.width) * n)));
    const gz = Math.max(0, Math.min(n - 1, Math.floor(((e.clientY - rect.top) / rect.height) * n)));
    onPanTo(gx, gz);
  };

  return (
    <div
      className="c3-recess p-1 rounded-[2px]"
      data-testid="tactical-minimap"
    >
      <canvas
        ref={canvasRef}
        width={172}
        height={136}
        role="img"
        aria-label="Province minimap"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          panFromEvent(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) panFromEvent(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="w-full h-[136px] block cursor-crosshair"
      />
    </div>
  );
};
