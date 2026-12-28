import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, Dices, Upload } from 'lucide-react';
import { SANDBOX_GRID_SIZE, SCENARIOS } from '../game/catalog';
import type { SaveSlotId } from '../game/simulation';
import type { CareerProfile, ProvinceBiome, SandboxConfig, SaveSlotMeta } from '../game/types';

interface TitleScreenProps {
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  onStart: () => void;
  onStartSandbox: (config: SandboxConfig) => void;
  careerProfile: CareerProfile;
  saveSlots: SaveSlotMeta[];
  onLoadSlot: (slotId: SaveSlotId) => void;
  onImportSaveFile: (file: File) => void;
}

const BIOME_LABELS: Record<ProvinceBiome, string> = {
  mediterranean: 'Mediterranean',
  northern: 'Northern Alpine',
  arid: 'Arid Oasis',
};

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedScenarioId,
  onSelectScenario,
  onStart,
  onStartSandbox,
  careerProfile,
  saveSlots,
  onLoadSlot,
  onImportSaveFile,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'campaign' | 'sandbox'>('campaign');
  const [sbBiome, setSbBiome] = useState<ProvinceBiome>('mediterranean');
  const [sbAlpineSubtype, setSbAlpineSubtype] = useState<NonNullable<SandboxConfig['alpineSubtype']>>('random');
  const [sbSeed, setSbSeed] = useState<number>(4042);
  const [sbTreasury, setSbTreasury] = useState<number>(8000);
  const [sbThreat, setSbThreat] = useState<SandboxConfig['threatLevel']>('peaceful');
  const [sbDisasters, setSbDisasters] = useState<SandboxConfig['disasters']>('off');
  const [sbMapSize, setSbMapSize] = useState<64 | 80 | 96>(SANDBOX_GRID_SIZE as 64 | 80 | 96);

  const mostRecentSlot = useMemo(() => {
    if (saveSlots.length === 0) return null;
    return saveSlots.reduce((latest, cur) => ((cur.savedAt ?? 0) > (latest.savedAt ?? 0) ? cur : latest));
  }, [saveSlots]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Enter' && e.code !== 'Space') return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest('button, input, textarea, select, a, [data-native-enter="true"]')
      ) {
        return;
      }
      e.preventDefault();
      if (mode === 'sandbox') {
        onStartSandbox({
          biome: sbBiome,
          ...(sbBiome === 'northern' ? { alpineSubtype: sbAlpineSubtype } : {}),
          seed: sbSeed,
          startingDenarii: sbTreasury,
          threatLevel: sbThreat,
          disasters: sbDisasters,
          mapSize: sbMapSize,
        });
      } else {
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onStart, onStartSandbox, sbAlpineSubtype, sbBiome, sbDisasters, sbMapSize, sbSeed, sbThreat, sbTreasury]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Left-third scrim leaving live sunlit 3D valley unobstructed */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(19, 15, 11, 0.92) 0%, rgba(19, 15, 11, 0.78) 34%, rgba(19, 15, 11, 0.18) 58%, rgba(19, 15, 11, 0) 76%)',
        }}
      />

      <div className="relative z-10 flex-1 flex items-center px-8 md:px-14 py-5 overflow-y-auto roman-scroll">
        <div className="w-full max-w-[440px] pointer-events-auto flex flex-col gap-4">
          {/* Roman Aquila & Title Lockup */}
          <div className="flex flex-col gap-2">
            <svg
              viewBox="0 0 380 108"
              className="w-full max-w-[320px] h-auto"
              role="img"
              aria-label="AURELIA Imperium Romanum"
            >
              <g transform="translate(190, 26)">
                <path
                  d="M-64 6 C-48 -2 -32 -4 -18 2 L0 -14 L18 2 C32 -4 48 -2 64 6 C46 11 32 10 18 7 L0 16 L-18 7 C-32 10 -46 11 -64 6 Z"
                  fill="#c89d4a"
                  stroke="#3b2a14"
                  strokeWidth="1.5"
                />
                <path
                  d="M-40 2 L-24 -7 L-10 1 M40 2 L24 -7 L10 1"
                  stroke="#f3ece1"
                  strokeWidth="1.2"
                  fill="none"
                  opacity="0.7"
                />
                <circle cx="0" cy="-2" r="4" fill="#9e2a2b" stroke="#e4bc69" strokeWidth="1.4" />
                <line x1="-155" y1="6" x2="-74" y2="6" stroke="#c89d4a" strokeWidth="1" opacity="0.55" />
                <line x1="74" y1="6" x2="155" y2="6" stroke="#c89d4a" strokeWidth="1" opacity="0.55" />
              </g>
              <text
                x="190"
                y="76"
                textAnchor="middle"
                fill="#f3ece1"
                fontFamily="Cinzel, Georgia, serif"
                fontSize="44"
                fontWeight="700"
                letterSpacing="10"
              >
                AURELIA
              </text>
              <text
                x="190"
                y="98"
                textAnchor="middle"
                fill="#c89d4a"
                fontFamily="Cinzel, Georgia, serif"
                fontSize="11.5"
                fontWeight="600"
                letterSpacing="5.5"
              >
                IMPERIUM ROMANUM
              </text>
            </svg>

            <div
              className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-sm bg-[#1b1610]/90 border border-[#c89d4a]/32 text-xs"
              data-testid="career-banner"
            >
              <span className="flex items-center gap-1.5 text-[#f3ece1] font-display font-semibold">
                <Award className="w-3.5 h-3.5 text-[#e4bc69]" aria-hidden="true" />
                <span>{careerProfile.highestRankTitle}</span>
              </span>
              <span className="font-mono-num text-[11px] text-[#e4bc69]">
                {careerProfile.completedScenarios.length}/{SCENARIOS.length} Triumphs ·{' '}
                {careerProfile.personalWealth.toLocaleString()} Dn
              </span>
            </div>
          </div>

          {/* Mode Tabs: Provinces vs Endless Sandbox */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#16120d] p-1 rounded-sm border border-[#c89d4a]/28">
            <button
              type="button"
              onClick={() => setMode('campaign')}
              className={`py-1.5 rounded-sm text-xs font-display font-semibold tracking-wide cursor-pointer transition-colors ${
                mode === 'campaign'
                  ? 'bg-[#c89d4a] text-[#17130e]'
                  : 'text-[#d7cab4] hover:bg-[#261f17]'
              }`}
            >
              Provinces (64–80)
            </button>
            <button
              type="button"
              onClick={() => setMode('sandbox')}
              data-testid="sandbox-tab-btn"
              className={`py-1.5 rounded-sm text-xs font-display font-semibold tracking-wide cursor-pointer transition-colors ${
                mode === 'sandbox'
                  ? 'bg-[#c89d4a] text-[#17130e]'
                  : 'text-[#d7cab4] hover:bg-[#261f17]'
              }`}
            >
              Endless Sandbox ({SANDBOX_GRID_SIZE}×{SANDBOX_GRID_SIZE}+)
            </button>
          </div>

          {mode === 'campaign' ? (
            <>
              <div className="flex flex-col gap-1.5" data-testid="province-list">
                {SCENARIOS.map((sc) => {
                  const selected = sc.id === selectedScenarioId;
                  const mastered = careerProfile.completedScenarios.includes(sc.id);
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      data-testid={`scenario-btn-${sc.id}`}
                      onClick={() => onSelectScenario(sc.id)}
                      className={`w-full text-left px-3 py-2 rounded-sm transition-colors border cursor-pointer ${
                        selected
                          ? 'bg-[#2a2117] border-[#c89d4a] text-[#f3ece1]'
                          : 'bg-[#1a1510]/90 border-[#c89d4a]/25 text-[#d7cab4] hover:border-[#c89d4a]/60'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-[13px] font-semibold tracking-wide text-[#f3ece1] flex items-center gap-1.5">
                          <span>{sc.name}</span>
                          {mastered && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#7ac479] shrink-0" aria-label="Completed" />
                          )}
                        </span>
                        <span className="text-[11px] text-[#c89d4a] font-mono-num whitespace-nowrap">
                          {sc.gridSize}×{sc.gridSize} · {sc.startingDenarii.toLocaleString()} Dn
                        </span>
                      </div>
                      <div className="text-[11px] text-[#b7aa94] mt-0.5 flex items-center justify-between gap-2">
                        <span>
                          {sc.region} · Pop {sc.targets.population}
                        </span>
                        <span className="text-[10.5px] text-[#e4bc69]">{BIOME_LABELS[sc.biome]}</span>
                      </div>
                      {selected && (
                        <div className="text-[10.5px] text-[#d6cbb7]/90 mt-1 leading-snug border-t border-[#c89d4a]/20 pt-1">
                          {sc.description}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-start="true"
                  data-native-enter="true"
                  onClick={onStart}
                  className="px-6 py-2.5 rounded-sm font-display text-sm font-semibold tracking-wider bg-[#9e2a2b] hover:bg-[#b53233] text-[#f3ece1] border border-[#e4bc69]/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Found City
                </button>
                {mostRecentSlot && (
                  <button
                    type="button"
                    data-native-enter="true"
                    onClick={() => onLoadSlot(mostRecentSlot.slotId as SaveSlotId)}
                    className="px-4 py-2.5 rounded-sm text-sm font-medium bg-[#241e17] hover:bg-[#31281f] text-[#f3ece1] border border-[#c89d4a]/45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Resume
                  </button>
                )}
                <button
                  type="button"
                  data-native-enter="true"
                  data-testid="title-import-save-btn"
                  onClick={() => importInputRef.current?.click()}
                  className="px-3.5 py-2.5 rounded-sm text-xs font-medium bg-[#1e1812] hover:bg-[#2c231a] text-[#e4bc69] border border-[#c89d4a]/40 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import Save</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,.aurelia.json,application/json"
                  aria-label="Import saved city file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onImportSaveFile(file);
                  }}
                />
              </div>
            </>
          ) : (
            <div
              className="bg-[#1a1510]/94 border border-[#c89d4a]/35 rounded-sm p-3.5 flex flex-col gap-3 text-xs"
              data-testid="sandbox-panel"
            >
              <div className="flex items-center justify-between text-[11px] font-mono-num text-[#e4bc69]">
                <span>{sbMapSize}×{sbMapSize} Open Wilderness</span>
                <span>Endless · No Win/Loss Limit</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[#c89d4a] font-medium">Biome</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['mediterranean', 'northern', 'arid'] as ProvinceBiome[]).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setSbBiome(b)}
                        className={`px-1 py-1.5 rounded-sm text-[10px] font-medium cursor-pointer ${
                          sbBiome === b
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4] hover:bg-[#352b20]'
                        }`}
                      >
                        {b === 'mediterranean' ? 'Med' : b === 'northern' ? 'North' : 'Arid'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[#c89d4a] font-medium">Map Size</span>
                  <div className="grid grid-cols-3 gap-1">
                    {([64, 80, 96] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSbMapSize(sz)}
                        className={`px-1 py-1.5 rounded-sm font-mono-num text-[10px] font-medium cursor-pointer ${
                          sbMapSize === sz
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4] hover:bg-[#352b20]'
                        }`}
                      >
                        {sz}×{sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {sbBiome === 'northern' && (
                <div className="flex flex-col gap-1.5" data-testid="alpine-subtype-row">
                  <span className="text-[#c89d4a] font-medium">Alpine Climate</span>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['random', 'Random'],
                      ['temperate', 'Highland'],
                      ['icy', 'Icy'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setSbAlpineSubtype(val)}
                        className={`px-1 py-1 rounded-sm text-[10px] font-medium cursor-pointer ${
                          sbAlpineSubtype === val
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4] hover:bg-[#352b20]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="sandbox-seed" className="text-[#c89d4a] font-medium">
                    Seed
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="sandbox-seed"
                      type="number"
                      value={sbSeed}
                      onChange={(e) => setSbSeed(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2 py-1 rounded-sm bg-[#14100c] border border-[#c89d4a]/35 text-[#f3ece1] font-mono-num text-xs"
                    />
                    <button
                      type="button"
                      data-native-enter="true"
                      aria-label="Randomize seed"
                      onClick={() => setSbSeed(Math.floor(1000 + Math.random() * 8999))}
                      className="p-1.5 rounded-sm bg-[#261f17] hover:bg-[#352b20] border border-[#c89d4a]/35 text-[#e4bc69] cursor-pointer"
                    >
                      <Dices className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[#c89d4a] font-medium">Treasury</span>
                  <div className="grid grid-cols-3 gap-1">
                    {[5000, 8000, 15000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSbTreasury(amt)}
                        className={`py-1 rounded-sm font-mono-num text-[11px] cursor-pointer ${
                          sbTreasury === amt
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4]'
                        }`}
                      >
                        {amt / 1000}k
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-[#c89d4a] font-medium">Raiders</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['peaceful', 'standard', 'siege'] as SandboxConfig['threatLevel'][]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSbThreat(lvl)}
                        className={`py-1 rounded-sm capitalize text-[11px] cursor-pointer ${
                          sbThreat === lvl
                            ? 'bg-[#9e2a2b] text-[#f3ece1] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[#c89d4a] font-medium">Disasters</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['off', 'standard', 'frequent'] as SandboxConfig['disasters'][]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSbDisasters(d)}
                        className={`py-1 rounded-sm capitalize text-[11px] cursor-pointer ${
                          sbDisasters === d
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="launch-sandbox-btn"
                data-native-enter="true"
                onClick={() =>
                  onStartSandbox({
                    biome: sbBiome,
                    ...(sbBiome === 'northern' ? { alpineSubtype: sbAlpineSubtype } : {}),
                    seed: sbSeed,
                    startingDenarii: sbTreasury,
                    threatLevel: sbThreat,
                    disasters: sbDisasters,
                    mapSize: sbMapSize,
                  })
                }
                className="w-full py-2.5 rounded-sm font-display text-sm font-semibold tracking-wider bg-[#9e2a2b] hover:bg-[#b53233] text-[#f3ece1] border border-[#e4bc69]/70 transition-colors cursor-pointer"
              >
                Start Endless Sandbox
              </button>
            </div>
          )}

          {saveSlots.length > 0 && mode === 'campaign' && (
            <div className="bg-[#18130e]/92 border border-[#c89d4a]/30 rounded-sm p-2.5 flex flex-col gap-1.5">
              <div className="text-[11px] font-display font-semibold text-[#c89d4a] tracking-wide">
                Saved Charters
              </div>
              {saveSlots.slice(0, 3).map((slot, idx) => (
                <button
                  key={`${slot.slotId ?? 'slot'}-${idx}`}
                  type="button"
                  data-native-enter="true"
                  onClick={() => onLoadSlot(slot.slotId as SaveSlotId)}
                  className="w-full text-left px-2.5 py-1.5 rounded-sm bg-[#221c15] hover:bg-[#31281e] text-[11px] font-mono-num flex items-center justify-between gap-2 text-[#d7cab4] cursor-pointer"
                >
                  <span className="text-[#f3ece1] truncate">
                    {slot.label} · {slot.scenarioName}
                  </span>
                  <span className="text-[#e4bc69] shrink-0">
                    {slot.dateLabel} · {slot.population}p
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
