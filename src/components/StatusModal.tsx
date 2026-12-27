import React, { useRef } from 'react';
import { Download, Music, SkipForward, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import type { SaveSlotId } from '../game/simulation';
import type { CareerProfile, GameState, SaveSlotMeta } from '../game/types';

interface StatusModalProps {
  state: GameState;
  saveSlots: SaveSlotMeta[];
  careerProfile?: CareerProfile;
  nextScenarioName?: string | null;
  muted?: boolean;
  volume?: number;
  musicVolume?: number;
  musicTrackTitle?: string;
  musicTrackSubtitle?: string;
  musicTrackIndex?: number;
  musicTrackCount?: number;
  onToggleMute?: () => void;
  onChangeVolume?: (volume: number) => void;
  onToggleMusicMute?: () => void;
  onChangeMusicVolume?: (volume: number) => void;
  onNextMusicTrack?: () => void;
  onResume: () => void;
  onSaveSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onExportSaveFile: () => void;
  onImportSaveFile: (file: File) => void;
  onRestart: () => void;
  onTitle: () => void;
  onContinueAfterVictory: () => void;
  onAdvanceNextProvince?: () => void;
  savedSlotMessage: string | null;
  savedSlotIsError?: boolean;
}

const NAMED_SLOTS: { id: SaveSlotId; title: string }[] = [
  { id: 'slot_1', title: 'Charter Slot I' },
  { id: 'slot_2', title: 'Charter Slot II' },
  { id: 'slot_3', title: 'Charter Slot III' },
];

export const StatusModal: React.FC<StatusModalProps> = ({
  state,
  saveSlots,
  careerProfile,
  nextScenarioName,
  muted = false,
  volume = 0.75,
  musicVolume = 0.75,
  musicTrackTitle,
  musicTrackSubtitle,
  musicTrackIndex = 0,
  musicTrackCount = 4,
  onToggleMute,
  onChangeVolume,
  onToggleMusicMute,
  onChangeMusicVolume,
  onNextMusicTrack,
  onResume,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportSaveFile,
  onImportSaveFile,
  onRestart,
  onTitle,
  onContinueAfterVictory,
  onAdvanceNextProvince,
  savedSlotMessage,
  savedSlotIsError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  if (state.screen !== 'paused' && state.screen !== 'victory' && state.screen !== 'defeat') {
    return null;
  }

  const isVictory = state.screen === 'victory';
  const isDefeat = state.screen === 'defeat';
  const slotMap = new Map(saveSlots.map((s) => [s.slotId, s]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0d0a07]/82 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isVictory ? 'Roman Triumph' : isDefeat ? 'Governorship Recalled' : 'Game Paused'}
      data-testid="status-modal"
    >
      <div className="roman-panel-elevated rounded-md w-full max-w-[530px] p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto roman-scroll">
        <div className="text-center flex flex-col gap-1">
          <div className="text-xs font-mono-num text-[#c89d4a] tracking-widest uppercase">
            {isVictory ? 'Triumphus Imperii' : isDefeat ? 'Senatus Consultum' : 'Province Paused'}
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#f3ece1]">
            {isVictory ? 'Roman Triumph!' : isDefeat ? 'Governorship Ended' : 'Aurelia Paused'}
          </h2>
          {state.endSummary && (
            <p className="text-xs text-[#d7cab4] leading-relaxed mt-1">{state.endSummary.reason}</p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5 font-mono-num text-center">
          <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded p-2.5">
            <div className="text-[10px] text-[#a89a82] uppercase">Citizens</div>
            <div className="text-base font-semibold text-[#f3ece1] mt-0.5">
              {state.endSummary ? state.endSummary.population : state.totalPopulation}
            </div>
          </div>
          <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded p-2.5">
            <div className="text-[10px] text-[#a89a82] uppercase">Denarii</div>
            <div className="text-base font-semibold text-[#e4bc69] mt-0.5">
              {Math.round(state.endSummary ? state.endSummary.denarii : state.denarii).toLocaleString()}
            </div>
          </div>
          <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded p-2.5">
            <div className="text-[10px] text-[#a89a82] uppercase">Favor</div>
            <div className="text-base font-semibold text-[#f3ece1] mt-0.5">
              {state.endSummary ? state.endSummary.favor : state.ratings.favor}
            </div>
          </div>
        </div>

        {/* Audio Mix Controls (Pause Menu — accessible on all viewports) */}
        {state.screen === 'paused' && onChangeVolume && onChangeMusicVolume && (
          <div className="bg-[#16120e] border border-[#c89d4a]/28 rounded p-3 flex flex-col gap-2" data-testid="pause-audio-controls">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-[#e4bc69] tracking-wide">Audio Mix</span>
              {onToggleMute && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="text-[11px] font-medium text-[#b7aa94] hover:text-[#f3ece1] cursor-pointer"
                >
                  {muted ? 'Unmute All' : 'Mute All'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center gap-2 bg-[#1e1812] border border-[#c89d4a]/20 rounded px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  className="text-[#e4bc69] hover:text-[#f5ebd6] cursor-pointer shrink-0"
                >
                  {muted || volume <= 0 ? (
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <span className="text-[#d7cab4] w-11 shrink-0">Sound</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={muted ? 0 : Math.round(volume * 100)}
                  aria-label="Pause sound volume"
                  onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                  className="flex-1 min-w-0 h-1 accent-[#c89d4a] cursor-pointer"
                />
                <span className="font-mono-num text-[11px] text-[#b7aa94] w-8 text-right shrink-0">
                  {muted ? 0 : Math.round(volume * 100)}%
                </span>
              </label>
              <label className="flex items-center gap-2 bg-[#1e1812] border border-[#c89d4a]/20 rounded px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={onToggleMusicMute}
                  aria-label={muted || musicVolume <= 0 ? 'Unmute music' : 'Mute music'}
                  className={`cursor-pointer shrink-0 ${
                    muted || musicVolume <= 0 ? 'text-[#8e806b]' : 'text-[#e4bc69] hover:text-[#f5ebd6]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="text-[#d7cab4] w-11 shrink-0">Music</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={muted ? 0 : Math.round(musicVolume * 100)}
                  aria-label="Pause music volume"
                  onChange={(e) => onChangeMusicVolume(Number(e.target.value) / 100)}
                  className="flex-1 min-w-0 h-1 accent-[#c89d4a] cursor-pointer"
                />
                <span className="font-mono-num text-[11px] text-[#b7aa94] w-8 text-right shrink-0">
                  {muted ? 0 : Math.round(musicVolume * 100)}%
                </span>
              </label>
            </div>
            {musicTrackTitle && onNextMusicTrack && (
              <div
                className="flex items-center justify-between gap-2 bg-[#1e1812] border border-[#c89d4a]/20 rounded px-2.5 py-1.5 text-xs"
                data-testid="pause-music-track-row"
              >
                <div className="min-w-0 truncate">
                  <span className="text-[#9e8f77] mr-1.5">Track {musicTrackIndex + 1}/{musicTrackCount}:</span>
                  <span className="text-[#f3ece1] font-medium" data-testid="pause-music-track-title">
                    {musicTrackTitle}
                  </span>
                  {musicTrackSubtitle && (
                    <span className="text-[#9e8f77] ml-1.5 hidden sm:inline">· {musicTrackSubtitle}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onNextMusicTrack}
                  aria-label="Next music track in pause menu"
                  data-testid="pause-next-track-btn"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2c2218] hover:bg-[#3a2d1f] border border-[#c89d4a]/35 text-[#e4bc69] hover:text-[#f5ebd6] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" aria-hidden="true" />
                  Next Track
                </button>
              </div>
            )}
          </div>
        )}

        {/* Multi-Slot Save & Load Archives (Pause Menu) */}
        {state.screen === 'paused' && (
          <div className="bg-[#16120e] border border-[#c89d4a]/28 rounded p-3 flex flex-col gap-2" data-testid="save-slots-panel">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-[#e4bc69] tracking-wide">
                Imperial Charter Archives (3 Slots)
              </span>
              {savedSlotMessage && (
                <span className={`font-medium ${savedSlotIsError ? 'text-[#e0665e]' : 'text-[#7ac479]'}`}>
                  {savedSlotMessage}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {NAMED_SLOTS.map(({ id, title }) => {
                const meta = slotMap.get(id);
                return (
                  <div
                    key={id}
                    className="bg-[#1e1812] border border-[#c89d4a]/20 rounded px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[#f3ece1]">{title}</span>
                        {meta && (
                          <span className="text-[10px] font-mono-num text-[#c89d4a]">
                            {meta.dateLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#b7aa94]">
                        {meta
                          ? `${meta.scenarioName} · ${meta.population} pop · ${meta.denarii.toLocaleString()} Dn`
                          : 'Empty Archive Slot'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSaveSlot(id)}
                        className="px-2.5 py-1 rounded bg-[#2c4a34] hover:bg-[#386043] text-[#f3ece1] text-[11px] font-medium cursor-pointer"
                      >
                        Save
                      </button>
                      {meta && (
                        <>
                          <button
                            type="button"
                            onClick={() => onLoadSlot(id)}
                            className="px-2.5 py-1 rounded bg-[#3b3022] hover:bg-[#4d3f2d] text-[#e4bc69] text-[11px] font-medium cursor-pointer"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${title}`}
                            onClick={() => onDeleteSlot(id)}
                            className="p-1 rounded text-[#b7aa94] hover:text-[#e0665e] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 mt-0.5 border-t border-[#c89d4a]/22 flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="export-save-file-btn"
                  onClick={onExportSaveFile}
                  className="py-1.5 px-2.5 rounded bg-[#273848] hover:bg-[#33495e] text-[#f3ece1] border border-[#6bc2e8]/35 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#8cd4f0]" aria-hidden="true" />
                  <span>Export Save File</span>
                </button>
                <button
                  type="button"
                  data-testid="import-save-file-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="py-1.5 px-2.5 rounded bg-[#2c2419] hover:bg-[#3c3122] text-[#e4bc69] border border-[#c89d4a]/40 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import Save File</span>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.aurelia.json,application/json"
                aria-label="Import save file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onImportSaveFile(file);
                }}
              />
              <div className="text-[10px] text-[#9e8f77] text-center">
                Compact IndexedDB storage active · Export .json files for permanent offline backup
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {state.screen === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 rounded font-display text-sm font-semibold tracking-wider bg-[#9e2a2b] hover:bg-[#b53233] text-[#f3ece1] border border-[#e4bc69]/65 cursor-pointer"
            >
              Resume Governance
            </button>
          )}

          {isVictory && careerProfile && (
            <div className="bg-[#1b150e] border border-[#e4bc69]/45 rounded px-3.5 py-2 text-center text-xs text-[#e4bc69]">
              Imperial Career Rank: <strong className="text-[#f3ece1]">{careerProfile.highestRankTitle}</strong> ·{' '}
              {careerProfile.completedScenarios.length} Province Triumph
              {careerProfile.completedScenarios.length === 1 ? '' : 's'}
            </div>
          )}

          {isVictory && nextScenarioName && onAdvanceNextProvince && (
            <button
              type="button"
              onClick={onAdvanceNextProvince}
              className="w-full py-2.5 rounded font-display text-sm font-semibold tracking-wider bg-[#9e2a2b] hover:bg-[#b53233] text-[#f3ece1] border border-[#e4bc69]/75 cursor-pointer"
            >
              Advance to {nextScenarioName}
            </button>
          )}

          {isVictory && (
            <button
              type="button"
              onClick={onContinueAfterVictory}
              className={`w-full py-2.5 rounded font-display text-sm font-semibold tracking-wider cursor-pointer ${
                nextScenarioName
                  ? 'bg-[#2c2218] hover:bg-[#3c2f20] text-[#f3ece1] border border-[#c89d4a]/45'
                  : 'bg-[#9e2a2b] hover:bg-[#b53233] text-[#f3ece1] border border-[#e4bc69]/65'
              }`}
            >
              Continue Expanding
            </button>
          )}

          <button
            type="button"
            data-start={isVictory || isDefeat ? 'true' : undefined}
            onClick={onRestart}
            className="w-full py-2.5 rounded text-sm font-medium bg-[#272018] hover:bg-[#362c20] text-[#f3ece1] border border-[#c89d4a]/35 cursor-pointer"
          >
            {isDefeat ? 'Try Again' : 'Restart Charter'}
          </button>

          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 rounded text-xs font-medium text-[#b7aa94] hover:text-[#f3ece1] cursor-pointer"
          >
            Return to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};
