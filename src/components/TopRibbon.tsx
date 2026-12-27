import React from 'react';
import {
  CloudRain,
  Moon,
  Music,
  Pause,
  Play,
  ShieldAlert,
  SkipForward,
  Snowflake,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { formatDate, isHostileRole } from '../game/simulation';
import type { GameState, LightingMood } from '../game/types';

interface TopRibbonProps {
  state: GameState;
  lightingMood: LightingMood;
  muted: boolean;
  volume: number;
  musicVolume: number;
  musicTrackTitle?: string;
  onSetSpeed: (speed: 0 | 1 | 2 | 4) => void;
  onCycleLighting: () => void;
  onOpenAdvisors: () => void;
  onOpenTradeMap: () => void;
  onToggleMute: () => void;
  onChangeVolume: (volume: number) => void;
  onToggleMusicMute: () => void;
  onChangeMusicVolume: (volume: number) => void;
  onNextMusicTrack?: () => void;
  onOpenPause: () => void;
}

export const TopRibbon: React.FC<TopRibbonProps> = ({
  state,
  lightingMood,
  muted,
  volume,
  musicVolume,
  musicTrackTitle,
  onSetSpeed,
  onCycleLighting,
  onOpenAdvisors,
  onOpenTradeMap,
  onToggleMute,
  onChangeVolume,
  onToggleMusicMute,
  onChangeMusicVolume,
  onNextMusicTrack,
  onOpenPause,
}) => {
  const activeHostiles = state.walkers.filter((w) => isHostileRole(w.role) && !w.koTimer).length;
  const openRequests = state.emperorRequests.filter((r) => !r.fulfilled).length;
  const alertCount =
    openRequests +
    (activeHostiles > 0 || state.raidWarningActive ? 1 : 0) +
    (state.activeDilemma ? 1 : 0) +
    (state.activeDisaster ? 1 : 0);

  return (
    <header
      className="fixed top-0 left-0 right-0 z-30 h-9 c3-stone-bar border-b-2 px-2.5 flex items-center justify-between gap-2 select-none"
      data-testid="top-ribbon"
    >
      {/* Left: Classic Caesar 3 Menu / Advisors / Empire Links */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onOpenPause();
            e.currentTarget.blur();
          }}
          className="px-2 py-0.5 text-xs font-display font-bold tracking-wide text-[#1f170f] hover:bg-[#a69270]/60 rounded-sm cursor-pointer whitespace-nowrap"
        >
          Menu
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onOpenAdvisors();
            e.currentTarget.blur();
          }}
          className="px-2 py-0.5 text-xs font-display font-bold tracking-wide text-[#1f170f] hover:bg-[#a69270]/60 rounded-sm cursor-pointer whitespace-nowrap flex items-center gap-1"
        >
          <span>Advisors</span>
          {alertCount > 0 && (
            <span className="font-mono-num text-[10px] px-1 bg-[#8e2424] text-[#f7e7c8] rounded-sm">
              {alertCount}
            </span>
          )}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onOpenTradeMap();
            e.currentTarget.blur();
          }}
          className="px-2 py-0.5 text-xs font-display font-bold tracking-wide text-[#1f170f] hover:bg-[#a69270]/60 rounded-sm cursor-pointer whitespace-nowrap hidden sm:inline-block"
        >
          Empire
        </button>
      </div>

      {/* Center: Recessed Classic Caesar 3 Dn · Pop · Date Wells */}
      <div className="flex items-center gap-2 min-w-0">
        <div
          className={`c3-recess px-2.5 py-0.5 rounded-sm flex items-center gap-1.5 text-xs font-mono-num whitespace-nowrap ${
            state.denarii < 0 ? 'ring-1 ring-[#b8463e]' : ''
          }`}
          title={
            state.denarii < 0
              ? `In Debt (${state.endless ? -5000 : -1000} Dn limit) · 5% interest/mo & Favor penalty`
              : 'Provincial Treasury (Denarii)'
          }
        >
          <span className="text-[#c89d4a] font-display font-semibold text-[11px]">Dn</span>
          <span
            className={`font-semibold ${
              state.denarii < 0
                ? 'text-[#ff6a5e]'
                : state.denarii < 250
                  ? 'text-[#f06e65]'
                  : 'text-[#f5ebd6]'
            }`}
            data-testid="hud-denarii"
          >
            {Math.round(state.denarii).toLocaleString()}
          </span>
        </div>

        <div
          className="c3-recess px-2.5 py-0.5 rounded-sm flex items-center gap-1.5 text-xs font-mono-num whitespace-nowrap"
          title="Citizens"
        >
          <span className="text-[#c89d4a] font-display font-semibold text-[11px]">Pop</span>
          <span className="font-semibold text-[#f5ebd6]" data-testid="hud-population">
            {state.totalPopulation}
          </span>
        </div>

        <div
          className="c3-recess px-2.5 py-0.5 rounded-sm flex items-center gap-1.5 text-xs font-mono-num whitespace-nowrap"
          title={`Season: ${state.season} · Weather: ${state.weather}`}
        >
          <span className="text-[#e4bc69] font-medium">{formatDate(state.year, state.month)}</span>
          {state.weather === 'rain' ? (
            <CloudRain className="w-3 h-3 text-[#6bc2e8] shrink-0" aria-hidden="true" />
          ) : state.weather === 'snow' ? (
            <Snowflake className="w-3 h-3 text-[#d9ecfa] shrink-0" aria-hidden="true" />
          ) : state.weather === 'sandstorm' ? (
            <Wind className="w-3 h-3 text-[#e0b065] shrink-0" aria-hidden="true" />
          ) : null}
        </div>

        {state.endless && (
          <div className="c3-recess px-2 py-0.5 rounded-sm text-[10px] font-display tracking-wider uppercase text-[#e4bc69] hidden md:block whitespace-nowrap">
            Sandbox {state.gridSize}×{state.gridSize}
          </div>
        )}

        {(activeHostiles > 0 || state.raidWarningActive || state.activeDisaster) && (
          <div className="px-2 py-0.5 rounded-sm bg-[#7d1b1b] border border-[#f0877d]/60 text-[11px] font-semibold text-[#fbe6e4] flex items-center gap-1 whitespace-nowrap">
            <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              {activeHostiles > 0
                ? `${activeHostiles} Raiders`
                : state.activeDisaster
                  ? state.activeDisaster.title
                  : `Raid ${Math.ceil(state.raidTimer)}s`}
            </span>
          </div>
        )}
      </div>

      {/* Right: Compact Speed, Lighting & Mute Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <div
          className="flex items-center c3-recess rounded-sm p-0.5 gap-0.5"
          role="group"
          aria-label="Simulation speed"
        >
          {([0, 1, 2, 4] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              tabIndex={-1}
              aria-label={sp === 0 ? 'Pause' : `Speed ${sp}x`}
              onClick={(e) => {
                onSetSpeed(sp);
                e.currentTarget.blur();
              }}
              className={`px-1.5 py-0.5 rounded-[2px] text-[11px] font-mono-num leading-none cursor-pointer ${
                state.speed === sp
                  ? 'bg-[#c89d4a] text-[#17120c] font-bold'
                  : 'text-[#c9bba3] hover:text-[#f5ebd6]'
              }`}
            >
              {sp === 0 ? (
                <Pause className="w-3 h-3" aria-hidden="true" />
              ) : sp === 1 ? (
                <Play className="w-3 h-3" aria-hidden="true" />
              ) : (
                `${sp}x`
              )}
            </button>
          ))}
        </div>

        <button
          type="button"
          tabIndex={-1}
          aria-label={`Lighting: ${lightingMood}`}
          title={`Lighting: ${lightingMood}`}
          onClick={(e) => {
            onCycleLighting();
            e.currentTarget.blur();
          }}
          className="c3-stone-btn p-1 rounded-sm cursor-pointer"
        >
          {lightingMood === 'noon' ? (
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          ) : lightingMood === 'dusk' ? (
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Sunset className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-1 c3-recess rounded-sm px-1.5 py-0.5" data-testid="audio-controls">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio (M)' : 'Mute all audio (M)'}
            onClick={(e) => {
              onToggleMute();
              e.currentTarget.blur();
            }}
            className="p-0.5 rounded-[2px] text-[#e4bc69] hover:text-[#f5ebd6] cursor-pointer"
          >
            {muted || volume <= 0 ? (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={muted ? 0 : Math.round(volume * 100)}
            aria-label="Sound volume"
            data-testid="sound-volume-slider"
            title={`Sound & Ambience: ${muted ? 0 : Math.round(volume * 100)}%`}
            tabIndex={-1}
            onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
            onPointerUp={(e) => e.currentTarget.blur()}
            onMouseUp={(e) => e.currentTarget.blur()}
            className="w-12 h-1 accent-[#c89d4a] cursor-pointer hidden sm:block"
          />
          <span className="w-px h-3.5 bg-[#c89d4a]/25 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted || musicVolume <= 0 ? 'Unmute music' : 'Mute music'}
            data-testid="music-mute-btn"
            title={
              muted || musicVolume <= 0
                ? 'Unmute music'
                : `Mute music (${Math.round(musicVolume * 100)}%)`
            }
            onClick={(e) => {
              onToggleMusicMute();
              e.currentTarget.blur();
            }}
            className={`p-0.5 rounded-[2px] cursor-pointer transition-opacity ${
              muted || musicVolume <= 0
                ? 'text-[#8e806b] hover:text-[#d7cab4] opacity-70'
                : 'text-[#e4bc69] hover:text-[#f5ebd6]'
            }`}
          >
            <Music className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={muted ? 0 : Math.round(musicVolume * 100)}
            aria-label="Music volume"
            data-testid="music-volume-slider"
            title={`Music: ${muted ? 0 : Math.round(musicVolume * 100)}%`}
            tabIndex={-1}
            onChange={(e) => onChangeMusicVolume(Number(e.target.value) / 100)}
            onPointerUp={(e) => e.currentTarget.blur()}
            onMouseUp={(e) => e.currentTarget.blur()}
            className="w-12 h-1 accent-[#c89d4a] cursor-pointer hidden sm:block"
          />
          {onNextMusicTrack && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Next music track"
              data-testid="next-music-track-btn"
              title={
                musicTrackTitle
                  ? `Next track — Now playing: ${musicTrackTitle}`
                  : 'Next music track'
              }
              onClick={(e) => {
                onNextMusicTrack();
                e.currentTarget.blur();
              }}
              className="p-0.5 rounded-[2px] text-[#e4bc69] hover:text-[#f5ebd6] cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
