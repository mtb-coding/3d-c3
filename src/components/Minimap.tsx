import React, { useEffect, useRef } from 'react';
import type { CameraViewportInfo } from '../engine/RomanScene';
import type { GameState } from '../game/types';

interface MinimapProps {
  state: GameState;
  viewport: CameraViewportInfo | null;
  onPanTo: (gx: number, gz: number) => void;
}

function getTerrainFill(terrain: string, biome: string): string {
  if (terrain === 'water') return biome === 'arid' ? '#17758a' : '#265c96';
  if (terrain === 'ramp') return '#c8b48b';
  if (biome === 'arid') {
    if (terrain === 'fertile') return '#66943a';
    if (terrain === 'coast') return '#cca86e';
    if (terrain === 'cliff') return '#744c2b';
    if (terrain === 'rock') return '#8c623d';
    if (terrain === 'forest') return '#5c7235';
    return '#bd985e';
  }
  if (biome === 'northern') {
    if (terrain === 'fertile') return '#a8a246';
    if (terrain === 'coast') return '#807c72';
    if (terrain === 'cliff') return '#444b52';
    if (terrain === 'rock') return '#5c646b';
    if (terrain === 'forest') return '#283f26';
    return '#4b6339';
  }
  switch (terrain) {
    case 'coast':
      return '#a99166';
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

function getBuildingFill(type: string, houseTier: number, onFire: boolean): string {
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
      return '#e0a938';
    case 'wall':
    case 'gatehouse':
    case 'watchtower':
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

export const Minimap: React.FC<MinimapProps> = ({ state, viewport, onPanTo }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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

    const byId = new Map(state.buildings.map((b) => [b.id, b]));

    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const b = t.buildingId ? byId.get(t.buildingId) : null;
      ctx.fillStyle = b ? getBuildingFill(b.type, b.houseTier, b.onFire) : getTerrainFill(t.terrain, biome);
      ctx.fillRect(
        Math.floor(t.x * cellW),
        Math.floor(t.z * cellH),
        Math.ceil(cellW),
        Math.ceil(cellH),
      );
    }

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
      } else if (wk.role === 'legionary') {
        ctx.fillStyle = '#ffe47a';
        ctx.fillRect(wk.x * cellW - 1, wk.z * cellH - 1, 2.5, 2.5);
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
