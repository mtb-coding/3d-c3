import React, { useState } from 'react';
import {
  Briefcase,
  Coins,
  Crown,
  Flame,
  GraduationCap,
  HeartPulse,
  Home,
  LogOut,
  Ship,
  Swords,
  Theater,
} from 'lucide-react';
import { EmpireTradeMap } from './EmpireTradeMap';
import {
  BUILDING_CATEGORIES,
  BUILDINGS,
  CAESAR_GIFTS,
  COHORT_SPECS,
  FESTIVAL_TIER_ORDER,
  FESTIVAL_TIERS,
  GOVERNOR_SALARY_TIERS,
  HOUSING_TIERS,
  IMPERIAL_EDICTS,
  PATRICIAN_MIN_TIER,
  RESOURCE_LIST,
  RESOURCES,
  SCENARIOS,
} from '../game/catalog';
import {
  getCityAlerts,
  getDebtLimit,
  getGovernorRank,
  getHouseCoverage,
  getScenarioDisplayName,
  getTotalStoredFood,
  getWarehouseTotalUnits,
  isHostileRole,
} from '../game/simulation';
import type {
  AdvisorTab,
  BuildingCategory,
  CampaignPosture,
  CohortType,
  EdictId,
  FestivalSize,
  FormationType,
  GameState,
  GodId,
  ResourceId,
  TradePolicyMode,
} from '../game/types';

interface AdvisorsModalProps {
  state: GameState;
  activeTab: AdvisorTab;
  onSelectTab: (tab: AdvisorTab) => void;
  onClose: () => void;
  onSetTaxRate: (rate: number) => void;
  onSetWageRate: (rate: number) => void;
  onSetSectorPriority: (cat: BuildingCategory, prio: number) => void;
  onOpenTradeRoute: (cityId: string) => void;
  onSetTradePolicy: (res: ResourceId, mode: TradePolicyMode, threshold?: number) => void;
  onRecruitCohort: (fortId: string, type: CohortType) => void;
  onSetCohortFormation: (cohortId: string, formation: FormationType) => void;
  onOrderCohortTarget: (cohortId: string) => void;
  onDispatchCampaign: (campaignId: string, cohortIds: string[], posture: CampaignPosture) => void;
  onFulfillRequest: (requestId: string) => void;
  onHoldFestival: (godId: GodId, size: FestivalSize) => void;
  onToggleEdict: (edictId: EdictId) => void;
  onSetGovernorSalary: (salary: number) => void;
  onSendGift: (giftId: (typeof CAESAR_GIFTS)[number]['id']) => void;
  onDonatePersonal: (amount: number) => void;
  onRequestBailout: () => void;
  onResolveDilemma: (choiceId: string) => void;
  onPanToTile: (x: number, z: number) => void;
  onSelectRallyMode: () => void;
  onTriggerRaid: () => void;
  feedbackMsg: string | null;
}

const ADVISOR_TABS: { id: AdvisorTab; shortLabel: string; title: string; icon: React.ReactNode }[] = [
  { id: 'chief', shortLabel: 'Chief', title: 'Chief Advisor', icon: <Crown className="w-4 h-4" /> },
  { id: 'labor', shortLabel: 'Labor', title: 'Labor Advisor', icon: <Briefcase className="w-4 h-4" /> },
  { id: 'military', shortLabel: 'Legions', title: 'Military Advisor', icon: <Swords className="w-4 h-4" /> },
  { id: 'trade', shortLabel: 'Trade', title: 'Trade & Empire Advisor', icon: <Ship className="w-4 h-4" /> },
  { id: 'population', shortLabel: 'Pop', title: 'Population Advisor', icon: <Home className="w-4 h-4" /> },
  { id: 'health', shortLabel: 'Health', title: 'Health & Water Advisor', icon: <HeartPulse className="w-4 h-4" /> },
  { id: 'education', shortLabel: 'Educ', title: 'Education Advisor', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'entertainment', shortLabel: 'Amuse', title: 'Entertainment Advisor', icon: <Theater className="w-4 h-4" /> },
  { id: 'religion', shortLabel: 'Faith', title: 'Religious Advisor', icon: <Flame className="w-4 h-4" /> },
  { id: 'finance', shortLabel: 'Tax', title: 'Financial Advisor', icon: <Coins className="w-4 h-4" /> },
];

export const AdvisorsModal: React.FC<AdvisorsModalProps> = ({
  state,
  activeTab,
  onSelectTab,
  onClose,
  onSetTaxRate,
  onSetWageRate,
  onSetSectorPriority,
  onOpenTradeRoute,
  onSetTradePolicy,
  onRecruitCohort,
  onSetCohortFormation,
  onOrderCohortTarget,
  onDispatchCampaign,
  onFulfillRequest,
  onHoldFestival,
  onToggleEdict,
  onSetGovernorSalary,
  onSendGift,
  onDonatePersonal,
  onRequestBailout,
  onResolveDilemma,
  onPanToTile,
  onSelectRallyMode,
  onTriggerRaid,
  feedbackMsg,
}) => {
  const [selectedCityId, setSelectedCityId] = useState<string>(
    () => state.tradeCities.find((c) => c.tradeable !== false && c.isOpen)?.id ?? state.tradeCities[0]?.id ?? 'rome',
  );
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>([]);
  const [campaignPostures, setCampaignPostures] = useState<Record<string, CampaignPosture>>({});

  const scenario = SCENARIOS.find((s) => s.id === state.scenarioId) ?? SCENARIOS[0];
  const currentTabMeta = ADVISOR_TABS.find((t) => t.id === activeTab) ?? ADVISOR_TABS[0];
  const governorRank = getGovernorRank(state);
  const cityAlerts = getCityAlerts(state);
  const storageBuildings = state.buildings.filter((b) => b.type === 'warehouse' || b.type === 'granary');

  const forts = state.buildings.filter((b) => b.type === 'fort');
  const houses = state.buildings.filter((b) => b.type === 'house' && b.houseTier >= 1);
  const vacantLots = state.buildings.filter((b) => b.type === 'house' && b.houseTier === 0).length;
  const workplaces = state.buildings.filter((b) => BUILDINGS[b.type].workersRequired > 0);
  const unreachedWorkplaces = workplaces.filter((b) => !b.hasLaborAccess).length;
  const hasHarbor = state.buildings.some((b) => b.type === 'harbor' && b.workers >= 4);

  const toggleCohortSelection = (id: string) => {
    setSelectedCohortIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // Compute treasury sparkline polyline points
  const hist = state.ledger.history;
  const minH = Math.min(...hist, 0);
  const maxH = Math.max(...hist, 100);
  const spanH = Math.max(1, maxH - minH);
  const sparkPoints = hist
    .map((val, idx) => {
      const px = hist.length > 1 ? (idx / (hist.length - 1)) * 340 + 10 : 180;
      const py = 82 - ((val - minH) / spanH) * 68;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');

  // Infrastructure, Education & Entertainment stats
  const houseCovs = houses.map((h) => getHouseCoverage(state, h));
  const wateredHouses = houseCovs.filter((c) => c.waterCoverage > 15).length;
  const healthyHouses = houseCovs.filter((c) => c.healthCoverage).length;
  const bathHouses = houseCovs.filter((c) => c.bathCoverage).length;
  const educatedHouses = houseCovs.filter((c) => c.schoolCoverage || c.educationCoverage).length;
  const entertainedHouses = houseCovs.filter((c) => c.entertainmentCoverage).length;
  const aqueductNodes = state.tiles.filter((t) => t.aqueductPowered).length;

  const reservoirs = state.buildings.filter((b) => b.type === 'reservoir');
  const wateredReservoirs = reservoirs.filter((b) => b.watered).length;
  const fountains = state.buildings.filter((b) => b.type === 'fountain');
  const wateredFountains = fountains.filter((b) => b.watered).length;
  const bathBuildings = state.buildings.filter((b) => b.type === 'bathhouse');
  const wateredBaths = bathBuildings.filter((b) => b.watered).length;
  const barbers = state.buildings.filter((b) => b.type === 'barber');
  const clinics = state.buildings.filter((b) => b.type === 'clinic');
  const hospitals = state.buildings.filter((b) => b.type === 'hospital');

  const schools = state.buildings.filter((b) => b.type === 'school');
  const staffedSchools = schools.filter((b) => b.workers > 0).length;
  const academies = state.buildings.filter((b) => b.type === 'academy');
  const staffedAcademies = academies.filter((b) => b.workers > 0).length;

  const theaters = state.buildings.filter((b) => b.type === 'theater');
  const amphitheaters = state.buildings.filter((b) => b.type === 'amphitheater');
  const colosseums = state.buildings.filter((b) => b.type === 'colosseum');
  const hippodromes = state.buildings.filter((b) => b.type === 'hippodrome');
  const actorColonies = state.buildings.filter((b) => b.type === 'actor_colony');
  const gladiatorSchools = state.buildings.filter((b) => b.type === 'gladiator_school');
  const lionHouses = state.buildings.filter((b) => b.type === 'lion_house');
  const chariotMakers = state.buildings.filter((b) => b.type === 'chariot_maker');

  const avgFire =
    state.buildings.length > 0
      ? Math.round(state.buildings.reduce((s, b) => s + b.fireRisk, 0) / state.buildings.length)
      : 0;
  const avgCollapse =
    state.buildings.length > 0
      ? Math.round(state.buildings.reduce((s, b) => s + b.collapseRisk, 0) / state.buildings.length)
      : 0;

  // Deduplicated sample of live citizen voices for Population advisor
  const citizenVoices = Array.from(
    new Map(
      state.walkers
        .filter((w) => !w.koTimer && !isHostileRole(w.role) && w.thought)
        .map((w) => [w.role, w]),
    ).values(),
  ).slice(0, 4);

  // Classic Caesar 3 concise 1-line advisor counsel
  const advisorQuote = (() => {
    switch (activeTab) {
      case 'chief':
        if (state.activeDilemma) return 'A Senate petition awaits your ruling, Governor.';
        if (cityAlerts.length > 0) return `Attention required: ${cityAlerts[0].label}.`;
        if (state.totalPopulation === 0) return 'Zone housing lots near roads to welcome your first settlers.';
        return 'The province is orderly and ready for imperial expansion.';
      case 'labor':
        if (unreachedWorkplaces > 0) return `${unreachedWorkplaces} workplaces lack road access to housing.`;
        if (state.totalJobsRequired > state.totalWorkforce) {
          return `The city needs ${state.totalJobsRequired - state.totalWorkforce} more plebeian workers.`;
        }
        if (state.unemploymentRate > 12) return 'High unemployment—build workshops, farms, or civic posts.';
        return 'Workers are well distributed across all provincial sectors.';
      case 'military':
        if (forts.length === 0) return 'No Legion Forts built. Our frontier lies undefended.';
        if (state.cohorts.length === 0) return 'Recruit Roman cohorts at your forts to secure the province.';
        return `${state.cohorts.length} cohort${state.cohorts.length === 1 ? '' : 's'} stand ready under the Roman Eagle.`;
      case 'trade': {
        const openRoutes = state.tradeCities.filter((c) => c.tradeable !== false && c.isOpen).length;
        if (openRoutes === 0) return 'Open a trade charter to export provincial surplus for denarii.';
        if (!hasHarbor) return `${openRoutes} route(s) active. Build a Harbor to unlock sea commerce.`;
        return `${openRoutes} Mediterranean trade charter${openRoutes === 1 ? '' : 's'} actively supplying the city.`;
      }
      case 'population':
        if (houses.length === 0 && vacantLots === 0) return 'No residential zones laid out yet.';
        if (vacantLots > 0 && houses.length === 0) return `${vacantLots} vacant lots await incoming settlers along the highway.`;
        return `${state.totalPopulation} citizens reside across ${houses.length} inhabited homes.`;
      case 'health':
        if (reservoirs.length > 0 && wateredReservoirs === 0) {
          return 'Reservoirs are dry—place a source Reservoir beside the river.';
        }
        if (state.diseaseRisk >= 45) return 'Fever is rising! Staff Clinics, Hospitals, and watered Bathhouses.';
        if (houses.length > 0 && wateredHouses < houses.length) {
          return 'Some homes lack clean water. Add Wells or watered Fountains.';
        }
        return 'Public hygiene and waterworks are keeping the populace healthy.';
      case 'education':
        if (schools.length === 0 && academies.length === 0) {
          return 'No Schools or Academies yet. Citizens long for Roman learning.';
        }
        if (staffedSchools + staffedAcademies === 0) return 'Schools exist but lack workers to send schoolchildren and scholars onto the streets.';
        return `${houses.length > 0 ? Math.round((educatedHouses / houses.length) * 100) : 0}% of homes see schoolchildren and scholars.`;
      case 'entertainment': {
        const unready = [...theaters, ...amphitheaters, ...colosseums, ...hippodromes].filter(
          (v) => v.workers > 0 && !v.feederReady,
        );
        if (unready.length > 0) {
          return `${BUILDINGS[unready[0].type].name} awaits performers via road from a staffed training school.`;
        }
        if (theaters.length + amphitheaters.length + colosseums.length + hippodromes.length === 0) {
          return 'The people have no amusements. Build a Theater and Actor Colony.';
        }
        return `${houses.length > 0 ? Math.round((entertainedHouses / houses.length) * 100) : 0}% of homes enjoy civic games and shows.`;
      }
      case 'religion': {
        const angry = Object.values(state.gods).find((g) => g.mood <= 25);
        if (angry) return `${angry.name} grows wrathful! Dedicate a temple or hold a festival.`;
        const blessed = Object.values(state.gods).find((g) => g.mood >= 82);
        if (blessed) return `${blessed.name} smiles upon the city with divine blessings.`;
        return 'Keep all five deities honored to invite blessings and avert wrath.';
      }
      case 'finance':
        if (state.denarii < 250) return 'Treasury reserves are dangerously low—export goods or adjust taxes.';
        if (state.ledger.netBalance < 0) return 'Expenses exceeded revenues last month. Curb upkeep or expand trade.';
        return 'Provincial coffers are solvent and growing steadily.';
    }
  })();

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-[#0e0b08]/80 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Caesar Advisors"
      data-testid="advisors-modal"
    >
      {/* Classic Caesar 3 Carved Travertine Stone Tablet */}
      <div className="c3-stone-tablet rounded-[3px] w-full max-w-[1040px] h-[min(88vh,760px)] flex flex-col overflow-hidden">
        {/* Engraved Stone Top Header */}
        <div className="px-5 py-2.5 border-b-2 border-[#6b5940] bg-gradient-to-b from-[#ded1b8] via-[#cbb998] to-[#b8a583] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[2px] c3-stone-btn-active flex items-center justify-center shrink-0">
              {currentTabMeta.icon}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#1f160d] tracking-wide leading-tight truncate">
                {currentTabMeta.title}
              </h2>
              <div className="text-[11px] font-medium text-[#4a3a26] truncate">
                {state.endless || state.scenarioId === 'sandbox'
                  ? `${getScenarioDisplayName(state.scenarioId, state.biome, state.provinceName)} · Endless Sandbox`
                  : `${scenario.name} · ${scenario.region}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {feedbackMsg && (
              <span className="c3-recess px-2.5 py-1 rounded-[2px] text-[11px] text-[#e4bc69] font-medium max-w-[240px] truncate">
                {feedbackMsg}
              </span>
            )}
            <div className="c3-recess px-3 py-1 rounded-[2px] text-xs font-mono-num flex items-center gap-2">
              <span className="text-[#c89d4a] font-display font-semibold">Dn</span>
              <span className="text-[#f5ebd6] font-semibold">{Math.round(state.denarii).toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Main Chamber Scrollable Workspace */}
        <div className="flex-1 p-4 sm:p-5 overflow-y-auto c3-stone-scroll">
          {/* 1. CHIEF ADVISOR */}
          {activeTab === 'chief' && (
            <div className="flex flex-col gap-4">
              {state.activeDilemma && (
                <div className="c3-stone-ledger rounded-[2px] p-3.5 border-[#e4bc69] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#f5d78e]">
                      Senate Petition · {state.activeDilemma.title}
                    </span>
                    <span className="text-[10px] font-mono-num uppercase text-[#e4bc69]">Ruling Required</span>
                  </div>
                  <p className="text-xs text-[#e5d8c3] leading-relaxed">{state.activeDilemma.description}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {state.activeDilemma.choices.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => onResolveDilemma(ch.id)}
                        className="text-left p-2.5 rounded-[2px] bg-[#2e2418] hover:bg-[#3f3120] border border-[#c89d4a]/55 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[#f3ece1]">{ch.label}</div>
                        <div className="text-[11px] text-[#e4bc69] mt-0.5">{ch.summary}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {cityAlerts.length > 0 && (
                <div className="c3-stone-inset rounded-[2px] p-2.5 flex flex-wrap items-center gap-2">
                  <span className="font-display text-[11px] font-bold uppercase text-[#6e1c1c] mr-1">Alerts:</span>
                  {cityAlerts.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onPanToTile(al.x, al.z)}
                      className={`px-2 py-1 rounded-[2px] text-xs font-medium cursor-pointer whitespace-nowrap ${
                        al.severity === 'critical'
                          ? 'bg-[#7d1b1b] hover:bg-[#962222] text-[#fae5e3] border border-[#4a0e0e]'
                          : 'c3-stone-btn'
                      }`}
                    >
                      {al.label} →
                    </button>
                  ))}
                </div>
              )}

              {/* Imperial Mandate Ratings */}
              <div className="c3-stone-ledger rounded-[2px] p-3.5">
                <div className="font-display text-xs font-bold uppercase tracking-wider text-[#e4bc69] mb-2.5">
                  {state.endless || state.scenarioId === 'sandbox'
                    ? 'Province Ratings (Endless Sandbox)'
                    : 'Imperial Mandate Ratings'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {(
                    [
                      ['Population', state.ratings.population, scenario.targets.population],
                      ['Prosperity', state.ratings.prosperity, scenario.targets.prosperity],
                      ['Culture', state.ratings.culture, scenario.targets.culture],
                      ['Peace', state.ratings.peace, scenario.targets.peace],
                      ['Favor', state.ratings.favor, scenario.targets.favor],
                    ] as [string, number, number][]
                  ).map(([label, val, target]) => {
                    const isSandbox = state.endless || state.scenarioId === 'sandbox';
                    const pct = Math.min(100, Math.round((val / Math.max(1, target)) * 100));
                    return (
                      <div key={label} className="bg-[#18130d] border border-[#6b5940] rounded-[2px] p-2.5">
                        <div className="text-[11px] text-[#c2b298]">{label}</div>
                        <div className="font-mono-num text-lg font-semibold text-[#f5ebd6] mt-0.5">
                          {val}
                          {!isSandbox && <span className="text-xs text-[#9e8f77]">/{target}</span>}
                        </div>
                        {!isSandbox && (
                          <div className="h-1.5 bg-[#33291e] rounded-[1px] overflow-hidden mt-1.5">
                            <div
                              className={`h-full ${pct >= 100 ? 'bg-[#5ea862]' : 'bg-[#c89d4a]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Dispatches & Edicts */}
                <div className="lg:col-span-7 flex flex-col gap-3.5">
                  <div className="c3-stone-inset rounded-[2px] p-3 flex flex-col gap-2">
                    <div className="font-display text-xs font-bold uppercase tracking-wider text-[#3b2c1a]">
                      Imperial Dispatches from Rome
                    </div>
                    {state.emperorRequests.filter((r) => !r.fulfilled).length === 0 ? (
                      <div className="text-xs text-[#4f3f2b]">No pending demands from Caesar.</div>
                    ) : (
                      state.emperorRequests
                        .filter((r) => !r.fulfilled)
                        .map((req) => {
                          const have = Math.floor(state.stockpile[req.resource]);
                          const canSend = have >= req.amount;
                          return (
                            <div
                              key={req.id}
                              className="c3-recess rounded-[2px] p-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="font-display text-xs font-semibold text-[#f5ebd6]">
                                  {req.title} · <span className="text-[#e4bc69]">{req.daysRemaining}d</span>
                                </div>
                                <div className="text-[11px] font-mono-num text-[#c9bba3]">
                                  Need {req.amount} {RESOURCES[req.resource].name} (Have {have}) · +{req.rewardFavor} Favor
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!canSend}
                                onClick={() => onFulfillRequest(req.id)}
                                className={`px-3 py-1.5 rounded-[2px] text-xs font-bold shrink-0 ${
                                  canSend ? 'c3-stone-btn-active cursor-pointer' : 'c3-stone-btn opacity-45 cursor-not-allowed'
                                }`}
                              >
                                Dispatch
                              </button>
                            </div>
                          );
                        })
                    )}
                  </div>

                  {/* Senate Edicts */}
                  <div className="c3-stone-inset rounded-[2px] p-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-bold uppercase tracking-wider text-[#3b2c1a]">
                        Senate Edicts
                      </span>
                      <span className="font-mono-num text-xs font-bold text-[#4a3925]">
                        {state.activeEdicts.length} / 2 Active
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(Object.keys(IMPERIAL_EDICTS) as EdictId[]).map((eid) => {
                        const ed = IMPERIAL_EDICTS[eid];
                        const active = state.activeEdicts.includes(eid);
                        return (
                          <div
                            key={eid}
                            className={`rounded-[2px] p-2.5 flex flex-col justify-between gap-2 ${
                              active ? 'c3-stone-ledger border-[#e4bc69]' : 'c3-recess'
                            }`}
                          >
                            <div>
                              <div className="font-display text-xs font-semibold text-[#f5ebd6]">{ed.name}</div>
                              <div className="text-[11px] text-[#84cf83] leading-tight mt-0.5">{ed.benefit}</div>
                              <div className="text-[11px] text-[#e0a65a] leading-tight mt-0.5">{ed.tradeoff}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onToggleEdict(eid)}
                              className={`w-full py-1 rounded-[2px] text-[11px] font-bold cursor-pointer ${
                                active ? 'bg-[#c89d4a] text-[#17120c]' : 'c3-stone-btn'
                              }`}
                            >
                              {active ? 'Repeal' : 'Enact'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Governor's Estate & Chronicle */}
                <div className="lg:col-span-5 flex flex-col gap-3.5">
                  <div className="c3-stone-inset rounded-[2px] p-3 flex flex-col gap-2.5">
                    <div className="flex items-baseline justify-between">
                      <span className="font-display text-xs font-bold uppercase tracking-wider text-[#3b2c1a]">
                        Governor&apos;s Estate
                      </span>
                      <span className="font-display text-xs font-bold text-[#6e1c1c]">{governorRank}</span>
                    </div>

                    <div className="c3-recess px-2.5 py-1.5 rounded-[2px] flex items-center justify-between text-xs font-mono-num">
                      <span className="text-[#c9bba3]">Personal Savings</span>
                      <span className="text-[#e4bc69] font-semibold">
                        {Math.round(state.personalDenarii).toLocaleString()} Dn
                      </span>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-[#3f301e] mb-1">Monthly Salary</div>
                      <div className="grid grid-cols-3 gap-1">
                        {GOVERNOR_SALARY_TIERS.map((tier) => (
                          <button
                            key={tier.salary}
                            type="button"
                            onClick={() => onSetGovernorSalary(tier.salary)}
                            title={tier.favorEffect}
                            className={`py-1 rounded-[2px] text-[11px] font-mono-num font-bold cursor-pointer ${
                              state.governorSalary === tier.salary ? 'c3-stone-btn-active' : 'c3-stone-btn'
                            }`}
                          >
                            {tier.salary} Dn
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="text-[11px] font-semibold text-[#3f301e]">Gift to Caesar</div>
                      {CAESAR_GIFTS.map((gift) => {
                        const canAfford = state.personalDenarii >= gift.cost;
                        return (
                          <button
                            key={gift.id}
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onSendGift(gift.id)}
                            className={`px-2.5 py-1 rounded-[2px] text-xs flex items-center justify-between ${
                              canAfford ? 'c3-stone-btn cursor-pointer' : 'c3-stone-btn opacity-45 cursor-not-allowed'
                            }`}
                          >
                            <span className="font-semibold">{gift.name}</span>
                            <span className="font-mono-num text-[11px]">
                              {gift.cost} Dn · +{gift.favor}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1 border-t border-[#8b7759]">
                      <button
                        type="button"
                        disabled={state.personalDenarii < 50}
                        onClick={() => onDonatePersonal(100)}
                        className={`w-full py-1.5 rounded-[2px] text-xs font-bold ${
                          state.personalDenarii >= 50
                            ? 'c3-stone-btn-active cursor-pointer'
                            : 'c3-stone-btn opacity-45 cursor-not-allowed'
                        }`}
                      >
                        Donate Personal Funds (+{Math.min(100, Math.floor(state.personalDenarii))} Dn)
                      </button>
                      {!state.bailoutUsed && state.denarii < 500 && (
                        <button
                          type="button"
                          onClick={onRequestBailout}
                          className="w-full py-1.5 rounded-[2px] text-xs font-bold c3-stone-btn-active cursor-pointer"
                        >
                          Imperial Bailout (+1,200 Dn · -15 Favor)
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Chronicle */}
                  <div className="c3-stone-ledger rounded-[2px] p-3 flex flex-col gap-1.5">
                    <div className="font-display text-xs font-bold uppercase tracking-wider text-[#e4bc69]">
                      Provincial Chronicle
                    </div>
                    <div className="max-h-[140px] overflow-y-auto roman-scroll flex flex-col gap-1.5">
                      {state.chronicle.map((ev) => (
                        <div key={ev.id} className="text-[11px] pb-1 border-b border-[#5e4e37]/40 last:border-b-0">
                          <span className="font-mono-num text-[#e4bc69] mr-1.5">{ev.dateLabel}</span>
                          <span className="text-[#e8dcc7]">{ev.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. LABOR ADVISOR */}
          {activeTab === 'labor' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-num">
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Workforce</div>
                  <div className="text-xl font-semibold text-[#f5ebd6] mt-0.5">{state.totalWorkforce}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Jobs Needed</div>
                  <div className="text-xl font-semibold text-[#e4bc69] mt-0.5">{state.totalJobsRequired}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Unemployed</div>
                  <div className="text-xl font-semibold text-[#f5ebd6] mt-0.5">{state.unemploymentRate}%</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">No Road Access</div>
                  <div className={`text-xl font-semibold mt-0.5 ${unreachedWorkplaces > 0 ? 'text-[#f06e65]' : 'text-[#7ac479]'}`}>
                    {unreachedWorkplaces}
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Patricians</div>
                  <div className="text-xl font-semibold text-[#d4b0f0] mt-0.5">
                    {state.demographics?.patricianCount ?? 0}
                  </div>
                </div>
              </div>

              <div className="c3-stone-inset rounded-[2px] p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="wage-slider" className="font-display text-xs font-bold uppercase text-[#2c2114]">
                    Provincial Wage Rate (Rome Benchmark: 28 Dn)
                  </label>
                  <span className="c3-recess px-2.5 py-0.5 rounded-[2px] font-mono-num text-xs font-semibold text-[#e4bc69]">
                    {state.wageRate} Dn
                  </span>
                </div>
                <input
                  id="wage-slider"
                  type="range"
                  min={14}
                  max={46}
                  value={state.wageRate}
                  onChange={(e) => onSetWageRate(Number(e.target.value))}
                  className="w-full accent-[#8e2424]"
                />
              </div>

              <div className="c3-stone-inset rounded-[2px] p-3.5">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-[#2c2114]">
                    Sector Allocation Priorities
                  </span>
                  <span className="text-[11px] font-semibold text-[#4e3d28]">5 = Highest</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {BUILDING_CATEGORIES.map((cat) => {
                    const prio = state.sectorPriority[cat.id];
                    return (
                      <div
                        key={cat.id}
                        className="c3-recess rounded-[2px] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-medium text-[#f5ebd6]">{cat.label}</span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((lv) => (
                            <button
                              key={lv}
                              type="button"
                              onClick={() => onSetSectorPriority(cat.id, lv)}
                              className={`w-6 h-6 rounded-[2px] text-xs font-mono-num font-bold cursor-pointer ${
                                prio === lv ? 'c3-stone-btn-active' : 'c3-stone-btn'
                              }`}
                            >
                              {lv}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. MILITARY ADVISOR */}
          {activeTab === 'military' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 c3-stone-inset rounded-[2px] p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-[#2c2114]">
                      Provincial Garrison ({state.cohorts.length})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onSelectRallyMode}
                        className="c3-stone-btn px-2.5 py-1 rounded-[2px] text-xs font-bold cursor-pointer"
                      >
                        Rally Banner
                      </button>
                      <button
                        type="button"
                        onClick={onTriggerRaid}
                        className="c3-stone-btn-active px-2.5 py-1 rounded-[2px] text-xs font-bold cursor-pointer"
                      >
                        Test Raid
                      </button>
                    </div>
                  </div>

                  {state.cohorts.length === 0 ? (
                    <div className="c3-recess rounded-[2px] p-3 text-xs text-[#c2b298]">
                      No cohorts raised. Construct a Legion Fort to garrison soldiers.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {state.cohorts.map((c) => {
                        const isAvail = c.status === 'garrison' && c.soldiers > 0;
                        const checked = selectedCohortIds.includes(c.id);
                        return (
                          <div
                            key={c.id}
                            className="c3-recess rounded-[2px] p-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={!isAvail}
                                checked={checked}
                                onChange={() => toggleCohortSelection(c.id)}
                                className="accent-[#c89d4a]"
                              />
                              <div>
                                <div className="text-xs font-semibold text-[#f5ebd6] flex items-center gap-1.5">
                                  <span className="px-1 py-0 rounded-[2px] bg-[#c89d4a]/25 text-[#f3d48c] font-mono-num text-[9px] font-bold">
                                    {COHORT_SPECS[c.type].shortTag}
                                  </span>
                                  <span>{c.name}</span>
                                </div>
                                <div className="text-[11px] font-mono-num text-[#c2b298]">
                                  {COHORT_SPECS[c.type].name} · {c.soldiers}/{c.maxSoldiers} · Morale {Math.round(c.morale)}% · {c.status}
                                </div>
                              </div>
                            </label>
                            <div className="flex items-center gap-1 flex-wrap">
                              {(['testudo', 'wedge', 'skirmish'] as FormationType[]).map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => onSetCohortFormation(c.id, f)}
                                  className={`px-2 py-0.5 rounded-[2px] text-[10px] capitalize font-bold cursor-pointer ${
                                    c.formation === f ? 'c3-stone-btn-active' : 'c3-stone-btn'
                                  }`}
                                >
                                  {f}
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={!isAvail}
                                onClick={() => onOrderCohortTarget(c.id)}
                                className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold ${
                                  isAvail ? 'c3-stone-btn cursor-pointer' : 'c3-stone-btn opacity-40 cursor-not-allowed'
                                }`}
                              >
                                Order Pos
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recruit Cohort */}
                <div className="lg:col-span-5 c3-stone-inset rounded-[2px] p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-[#2c2114]">
                      Recruit Cohort
                    </span>
                    <span className="c3-recess px-2 py-0.5 rounded-[2px] font-mono-num text-[11px] text-[#e4bc69]">
                      Weapons: {Math.floor(state.stockpile.weapons)}
                    </span>
                  </div>
                  {forts.length === 0 ? (
                    <div className="c3-recess rounded-[2px] p-3 text-xs text-[#c2b298]">Build a Legion Fort first.</div>
                  ) : (
                    (['hastati', 'velites', 'sagittarii', 'equites'] as CohortType[]).map((ct) => {
                      const spec = COHORT_SPECS[ct];
                      const openFort = forts.find(
                        (f) => state.cohorts.filter((c) => c.fortId === f.id).length < 2,
                      );
                      return (
                        <div
                          key={ct}
                          className="c3-recess rounded-[2px] p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#f5ebd6] flex items-center gap-1.5 flex-wrap">
                              <span className="px-1 py-0 rounded-[2px] bg-[#c89d4a]/25 text-[#f3d48c] font-mono-num text-[9px] font-bold">
                                {spec.shortTag}
                              </span>
                              <span>{spec.name}</span>
                              <span className="text-[10px] font-normal text-[#c2b298]">· {spec.roleLabel}</span>
                            </div>
                            <div className="text-[11px] font-mono-num text-[#e4bc69]">
                              {spec.costDenarii} Dn ·{' '}
                              <span className={spec.weaponsCost === 0 ? 'text-[#7ac479] font-semibold' : ''}>
                                {spec.weaponsCost === 0 ? '0 Wpn' : `${spec.weaponsCost} Wpn`}
                              </span>{' '}
                              · Pwr {spec.power}
                            </div>
                            <div className="text-[10px] text-[#b7aa94] leading-snug mt-0.5">{spec.desc}</div>
                          </div>
                          <button
                            type="button"
                            disabled={!openFort}
                            onClick={() => openFort && onRecruitCohort(openFort.id, ct)}
                            className={`px-2.5 py-1 rounded-[2px] text-xs font-bold shrink-0 ${
                              openFort ? 'c3-stone-btn-active cursor-pointer' : 'c3-stone-btn opacity-40 cursor-not-allowed'
                            }`}
                          >
                            Recruit
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Foreign Military Campaigns */}
              <div className="c3-stone-inset rounded-[2px] p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-[#2c2114]">
                    Imperial Campaigns
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#523d24]">
                    Triumphal Arches: {state.buildings.filter((b) => b.type === 'triumphal_arch').length} /{' '}
                    {state.triumphalArchesEarned ?? 0}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {state.campaigns.map((camp) => {
                    const posture = campaignPostures[camp.id] ?? camp.posture;
                    const pct = Math.min(100, Math.round((camp.progressSec / camp.durationSec) * 100));
                    return (
                      <div key={camp.id} className="c3-stone-ledger rounded-[2px] p-3 flex flex-col justify-between gap-2.5">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-semibold text-[#f5ebd6]">{camp.name}</span>
                            <span
                              className={`text-[10px] font-mono-num uppercase font-bold ${
                                camp.status === 'conquered'
                                  ? 'text-[#7ac479]'
                                  : camp.status === 'active'
                                    ? 'text-[#e4bc69]'
                                    : 'text-[#c2b298]'
                              }`}
                            >
                              {camp.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#c2b298]">
                            {camp.region} · {camp.enemyName} (Str {camp.enemyStrength})
                          </div>
                          <div className="text-[11px] font-mono-num text-[#e4bc69]">
                            +{camp.rewardDenarii} Dn · +{camp.rewardFavor} Favor
                            {camp.rewardResource ? ` · +${camp.rewardResource.amount} ${RESOURCES[camp.rewardResource.id].name}` : ''}
                          </div>
                        </div>
                        {camp.status === 'active' ? (
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between text-[11px] font-mono-num text-[#e4bc69]">
                              <span>Marching ({camp.posture})</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="h-2 bg-[#33291e] rounded-[1px] overflow-hidden">
                              <div className="h-full bg-[#c89d4a]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        ) : camp.status === 'available' ? (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#5e4e37]/50">
                            <div className="flex items-center gap-1">
                              {(['assault', 'siege', 'flank'] as CampaignPosture[]).map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setCampaignPostures((prev) => ({ ...prev, [camp.id]: p }))}
                                  className={`px-2 py-0.5 rounded-[2px] text-[10px] capitalize font-bold cursor-pointer ${
                                    posture === p ? 'bg-[#c89d4a] text-[#17120c]' : 'c3-stone-btn'
                                  }`}
                                >
                                  {p}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const liveSelected = selectedCohortIds.filter((id) =>
                                  state.cohorts.some((c) => c.id === id && c.status === 'garrison' && c.soldiers > 0),
                                );
                                const ids =
                                  liveSelected.length > 0
                                    ? liveSelected
                                    : state.cohorts
                                        .filter((c) => c.status === 'garrison' && c.soldiers > 0)
                                        .slice(0, 1)
                                        .map((c) => c.id);
                                if (ids.length > 0) {
                                  onDispatchCampaign(camp.id, ids, posture);
                                  setSelectedCohortIds([]);
                                }
                              }}
                              className="c3-stone-btn-active px-3 py-1 rounded-[2px] text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              Dispatch
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 4. TRADE & EMPIRE MAP */}
          {activeTab === 'trade' && (
            <div className="flex flex-col gap-4">
              {state.activeShock && (
                <div className="c3-stone-ledger rounded-[2px] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-display font-semibold text-[#e4bc69] mr-2">
                      Market Shock · {state.activeShock.title}
                    </span>
                    <span className="text-[#e8dcc7]">{state.activeShock.description}</span>
                  </div>
                  <span className="font-mono-num text-[#e4bc69]">{state.activeShock.monthsRemaining} mo</span>
                </div>
              )}

              <EmpireTradeMap
                state={state}
                selectedCityId={selectedCityId}
                hasHarbor={hasHarbor}
                onSelectCity={setSelectedCityId}
                onOpenTradeRoute={onOpenTradeRoute}
              />

              {/* Commodity Stockpile & Quotas */}
              <div className="c3-stone-ledger rounded-[2px] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#18130d] border-b border-[#6b5940] flex items-center justify-between text-xs">
                  <span className="font-display font-bold uppercase text-[#e4bc69]">
                    Stockpile &amp; Trade Quotas
                  </span>
                  <span className="text-[11px] text-[#b7aa94]">Export above quota · Import up to quota</span>
                </div>
                <div className="divide-y divide-[#4a3c2a]">
                  {RESOURCE_LIST.map((resId) => {
                    const r = RESOURCES[resId];
                    const pol = state.tradePolicies[resId];
                    return (
                      <div
                        key={resId}
                        className="px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="w-32 font-medium text-[#f5ebd6]">{r.name}</div>
                        <div className="w-20 font-mono-num text-[#c9bba3]">
                          <strong className="text-[#f5ebd6]">{Math.floor(state.stockpile[resId])}</strong> u
                        </div>
                        <div className="w-20 font-mono-num text-[#e4bc69]">{state.marketPrices[resId]} Dn</div>
                        <div className="flex items-center gap-1">
                          {(['hold', 'export', 'import'] as TradePolicyMode[]).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => onSetTradePolicy(resId, mode)}
                              className={`px-2 py-0.5 rounded-[2px] capitalize text-[11px] font-bold cursor-pointer ${
                                pol.mode === mode
                                  ? mode === 'export'
                                    ? 'bg-[#3b6e4c] text-[#f5ebd6] border border-[#7ac479]'
                                    : mode === 'import'
                                      ? 'bg-[#2c5d7a] text-[#f5ebd6] border border-[#6bc2e8]'
                                      : 'c3-stone-btn-active'
                                  : 'c3-stone-btn'
                              }`}
                            >
                              {mode}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 font-mono-num">
                          <button
                            type="button"
                            aria-label={`Decrease ${r.name} quota`}
                            onClick={() => onSetTradePolicy(resId, pol.mode, Math.max(0, pol.threshold - 5))}
                            className="c3-stone-btn w-6 h-6 rounded-[2px] font-bold cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-8 text-center text-[#f5ebd6]">{pol.threshold}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${r.name} quota`}
                            onClick={() => onSetTradePolicy(resId, pol.mode, pol.threshold + 5)}
                            className="c3-stone-btn w-6 h-6 rounded-[2px] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {storageBuildings.length > 0 && (
                <div className="c3-stone-inset rounded-[2px] p-3 flex flex-col gap-2">
                  <div className="font-display text-xs font-bold uppercase text-[#2c2114]">
                    Granaries &amp; Warehouses ({storageBuildings.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {storageBuildings.map((sb) => {
                      const cap = BUILDINGS[sb.type].storageCapacity ?? 60;
                      const used = Math.round(getWarehouseTotalUnits(sb));
                      return (
                        <button
                          key={sb.id}
                          type="button"
                          onClick={() => onPanToTile(sb.x, sb.z)}
                          className="c3-stone-btn px-2.5 py-1 rounded-[2px] text-xs font-mono-num font-bold cursor-pointer whitespace-nowrap"
                        >
                          {BUILDINGS[sb.type].name} ({sb.x},{sb.z}) · {used}/{cap}u →
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. POPULATION ADVISOR */}
          {activeTab === 'population' && (
            <div className="flex flex-col gap-4">
              {vacantLots > 0 && (
                <div className="c3-stone-inset rounded-[2px] px-3.5 py-2 text-xs font-mono-num flex items-center justify-between font-bold text-[#2c2114]">
                  <span>Vacant Zoned Lots</span>
                  <span className="text-[#7d1b1b]">{vacantLots} lots</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2" data-testid="housing-tiers-grid">
                {HOUSING_TIERS.map((tier) => {
                  const count = houses.filter((h) => h.houseTier === tier.tier).length;
                  const resCount = houses
                    .filter((h) => h.houseTier === tier.tier)
                    .reduce((s, h) => s + h.residents, 0);
                  const isPatrician = tier.tier >= PATRICIAN_MIN_TIER;
                  return (
                    <div key={tier.tier} className="c3-stone-ledger rounded-[2px] p-2.5 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num">
                        <span className="text-[#e4bc69]">Tier {tier.tier}</span>
                        {isPatrician && <span className="text-[#d4b0f0]">2×2 Estate</span>}
                      </div>
                      <div className="font-display text-xs font-semibold text-[#f5ebd6] truncate">{tier.name}</div>
                      <div className="font-mono-num text-xs text-[#e8dcc7] mt-0.5">
                        {count} · {resCount} pop
                      </div>
                      <div className="font-mono-num text-[10px] text-[#a89a82]">
                        Tax {tier.taxPerMonth} · App {tier.minDesirability}+
                      </div>
                    </div>
                  );
                })}
              </div>

              {(() => {
                const demo = state.demographics ?? {
                  youthPct: 24,
                  workerPct: 62,
                  elderPct: 14,
                  youthCount: Math.round(state.totalPopulation * 0.24),
                  workerCount: Math.round(state.totalPopulation * 0.62),
                  elderCount: Math.round(state.totalPopulation * 0.14),
                  patricianCount: 0,
                };
                const mergedCount = houses.filter((h) => h.size === 2).length;
                const nativeHutCount = state.buildings.filter((b) => b.type === 'native_hut').length;
                const cohorts = [
                  { label: 'Elders (55+)', pct: demo.elderPct, count: demo.elderCount, color: 'bg-[#c89d4a]' },
                  { label: 'Workers (18–54)', pct: demo.workerPct, count: demo.workerCount, color: 'bg-[#5ea862]' },
                  { label: 'Youths (0–17)', pct: demo.youthPct, count: demo.youthCount, color: 'bg-[#5b9ec9]' },
                ];
                return (
                  <>
                    <div className="c3-stone-ledger rounded-[2px] p-3.5 flex flex-col gap-2.5" data-testid="demographics-pyramid">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold uppercase text-[#e4bc69]">Census Cohorts</span>
                        <span className="font-mono-num text-[11px] text-[#c9bba3]">
                          Plebeians <strong className="text-[#7ac479]">{state.totalWorkforce}</strong> · Patricians{' '}
                          <strong className="text-[#d4b0f0]">{demo.patricianCount ?? 0}</strong> · 2×2 Estates{' '}
                          <strong className="text-[#e4bc69]">{mergedCount}</strong>
                        </span>
                      </div>
                      {cohorts.map((c) => (
                        <div key={c.label} className="grid grid-cols-12 items-center gap-2 text-xs">
                          <div className="col-span-4 text-[#f5ebd6] font-medium truncate">{c.label}</div>
                          <div className="col-span-5">
                            <div className="w-full h-3 bg-[#33291e] rounded-[1px] overflow-hidden flex justify-center">
                              <div
                                className={`h-full ${c.color}`}
                                style={{ width: `${Math.min(100, Math.max(10, c.pct * 1.4))}%` }}
                              />
                            </div>
                          </div>
                          <div className="col-span-3 font-mono-num text-right text-[#e8dcc7]">
                            {c.count} ({c.pct}%)
                          </div>
                        </div>
                      ))}
                    </div>

                    {nativeHutCount > 0 && (
                      <div
                        className="c3-stone-inset rounded-[2px] p-3 flex items-center justify-between gap-3 text-xs"
                        data-testid="native-diplomacy-panel"
                      >
                        <div>
                          <div className="font-display text-xs font-bold uppercase text-[#2c2114]">
                            Native Village ({nativeHutCount} Huts)
                          </div>
                          <div className="text-[#4a3a26]">Mission Post raises Harmony (75%+ grants tribute).</div>
                        </div>
                        <div className="c3-recess px-3 py-1 rounded-[2px] font-mono-num text-sm font-bold text-[#e4bc69]">
                          {Math.round(state.nativeHarmony ?? 50)}%
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              <div className="c3-stone-ledger rounded-[2px] p-3 flex flex-col gap-1.5">
                <div className="font-display text-xs font-bold uppercase text-[#e4bc69]">Voices in the Street</div>
                {citizenVoices.length === 0 ? (
                  <div className="text-xs text-[#a89a82]">No citizens walking the streets yet.</div>
                ) : (
                  citizenVoices.map((w) => (
                    <div key={w.id} className="text-xs border-b border-[#4a3c2a] pb-1 last:border-b-0 last:pb-0">
                      <span className="uppercase text-[10px] font-mono-num text-[#e4bc69] mr-2">
                        {w.role.replace('_', ' ')}:
                      </span>
                      <span className="italic text-[#f5ebd6]">&ldquo;{w.thought}&rdquo;</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 6. HEALTH & WATER ADVISOR */}
          {activeTab === 'health' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono-num">
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Homes Watered</div>
                  <div className="text-2xl font-semibold text-[#6bc2e8] mt-0.5">
                    {houses.length > 0 ? Math.round((wateredHouses / houses.length) * 100) : 100}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Aqueduct Nodes</div>
                  <div className="text-2xl font-semibold text-[#5fd4de] mt-0.5">{aqueductNodes}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Clinic Coverage</div>
                  <div className="text-2xl font-semibold text-[#7ac479] mt-0.5">
                    {houses.length > 0 ? Math.round((healthyHouses / houses.length) * 100) : 100}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Bathhouse Coverage</div>
                  <div className="text-2xl font-semibold text-[#7dd3fc] mt-0.5">
                    {houses.length > 0 ? Math.round((bathHouses / houses.length) * 100) : 0}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">City Fever Risk</div>
                  <div className={`text-2xl font-semibold mt-0.5 ${state.diseaseRisk >= 45 ? 'text-[#f06e65]' : 'text-[#e4bc69]'}`}>
                    {Math.round(state.diseaseRisk)}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Crime · Fire · Damage</div>
                  <div className="text-lg font-semibold text-[#e09248] mt-1">
                    {state.cityCrimeRate}% · {avgFire}% · {avgCollapse}%
                  </div>
                </div>
              </div>

              <div className="c3-stone-inset rounded-[2px] p-3.5">
                <div className="font-display text-xs font-bold uppercase text-[#2c2114] mb-2">
                  Waterworks &amp; Hygiene Facilities
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono-num">
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Reservoirs</span>
                    <span className="text-[#6bc2e8]">{wateredReservoirs}/{reservoirs.length} full</span>
                  </div>
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Fountains</span>
                    <span className="text-[#6bc2e8]">{wateredFountains}/{fountains.length} wet</span>
                  </div>
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Bathhouses</span>
                    <span className="text-[#7dd3fc]">{wateredBaths}/{bathBuildings.length} wet</span>
                  </div>
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Barbers</span>
                    <span className="text-[#e4bc69]">{barbers.length}</span>
                  </div>
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Clinics</span>
                    <span className="text-[#7ac479]">{clinics.length}</span>
                  </div>
                  <div className="c3-recess rounded-[2px] px-3 py-2 flex justify-between">
                    <span>Hospitals</span>
                    <span className="text-[#7ac479]">{hospitals.length}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 7. EDUCATION ADVISOR (Dedicated Classic Caesar 3 Chamber) */}
          {activeTab === 'education' && (
            <div className="flex flex-col gap-4" data-testid="advisor-education-chamber">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Homes Educated</div>
                  <div className="text-2xl font-semibold text-[#d4b0f0] mt-0.5">
                    {houses.length > 0 ? Math.round((educatedHouses / houses.length) * 100) : 0}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Youth Population</div>
                  <div className="text-2xl font-semibold text-[#6bc2e8] mt-0.5">
                    {state.demographics?.youthCount ?? 0}
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Schools Staffed</div>
                  <div className="text-2xl font-semibold text-[#e4bc69] mt-0.5">
                    {staffedSchools}/{schools.length}
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Academies Staffed</div>
                  <div className="text-2xl font-semibold text-[#7ac479] mt-0.5">
                    {staffedAcademies}/{academies.length}
                  </div>
                </div>
              </div>

              <div className="c3-stone-ledger rounded-[2px] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#18130d] border-b border-[#6b5940] font-display text-xs font-bold uppercase text-[#e4bc69]">
                  Educational Institutions
                </div>
                <div className="divide-y divide-[#4a3c2a] text-xs font-mono-num">
                  <div className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="font-sans font-semibold text-[#f5ebd6]">Grammar Schools (2×2)</span>
                    <span className="text-[#c9bba3]">
                      {schools.length} built · {staffedSchools} operating · Capacity {staffedSchools * 75} youths
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="font-sans font-semibold text-[#f5ebd6]">Academies (3×3)</span>
                    <span className="text-[#c9bba3]">
                      {academies.length} built · {staffedAcademies} operating · Required for Villas &amp; Palaces
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="font-sans font-semibold text-[#f5ebd6]">Active Education Walkers</span>
                    <span className="text-[#e4bc69]">
                      {state.walkers.filter((w) => w.role === 'schoolchild' && !w.koTimer).length} schoolchildren ·{' '}
                      {state.walkers.filter((w) => w.role === 'scholar' && !w.koTimer).length} scholars
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 8. ENTERTAINMENT ADVISOR (Dedicated Classic Caesar 3 Chamber + Feeder Readiness) */}
          {activeTab === 'entertainment' && (
            <div className="flex flex-col gap-4" data-testid="advisor-entertainment-chamber">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-num">
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Homes Entertained</div>
                  <div className="text-2xl font-semibold text-[#e4bc69] mt-0.5">
                    {houses.length > 0 ? Math.round((entertainedHouses / houses.length) * 100) : 0}%
                  </div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Theaters</div>
                  <div className="text-2xl font-semibold text-[#f5ebd6] mt-0.5">{theaters.length}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Amphitheaters</div>
                  <div className="text-2xl font-semibold text-[#f5ebd6] mt-0.5">{amphitheaters.length}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Colosseums</div>
                  <div className="text-2xl font-semibold text-[#f5ebd6] mt-0.5">{colosseums.length}</div>
                </div>
                <div className="c3-stone-ledger rounded-[2px] p-3">
                  <div className="text-[11px] text-[#c2b298]">Hippodromes</div>
                  <div className="text-2xl font-semibold text-[#f5ebd6] mt-0.5">{hippodromes.length}</div>
                </div>
              </div>

              {/* Venue & Performer Troupe Feeder Ledger */}
              <div className="c3-stone-ledger rounded-[2px] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#18130d] border-b border-[#6b5940] flex items-center justify-between text-xs">
                  <span className="font-display font-bold uppercase text-[#e4bc69]">
                    Venues &amp; Performer Troupe Feeders
                  </span>
                  <span className="text-[11px] text-[#b7aa94]">Venues require performers delivered via road from staffed schools</span>
                </div>
                <div className="divide-y divide-[#4a3c2a] text-xs font-mono-num">
                  {[
                    {
                      venue: 'Theater (3×3)',
                      venues: theaters,
                      feederName: 'Actor Colony',
                      feeders: actorColonies,
                    },
                    {
                      venue: 'Amphitheater (3×3)',
                      venues: amphitheaters,
                      feederName: 'Actor Colony / Gladiator School',
                      feeders: [...actorColonies, ...gladiatorSchools],
                    },
                    {
                      venue: 'Colosseum (5×5)',
                      venues: colosseums,
                      feederName: 'Gladiator School / Lion House',
                      feeders: [...gladiatorSchools, ...lionHouses],
                    },
                    {
                      venue: 'Hippodrome (5×5)',
                      venues: hippodromes,
                      feederName: 'Chariot Maker',
                      feeders: chariotMakers,
                    },
                  ].map((row) => {
                    const readyCount = row.venues.filter((v) => v.feederReady && v.workers > 0).length;
                    const staffedFeeders = row.feeders.filter((f) => f.workers > 0).length;
                    return (
                      <div
                        key={row.venue}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-sans font-semibold text-[#f5ebd6] w-40">{row.venue}</span>
                        <span className="text-[#c9bba3]">
                          {row.venues.length} built · {readyCount} staging
                        </span>
                        <span className="text-[#e4bc69]">
                          {row.feederName}: {staffedFeeders}/{row.feeders.length} staffed
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold uppercase ${
                            row.venues.length === 0
                              ? 'bg-[#33291e] text-[#a89a82]'
                              : readyCount > 0
                                ? 'bg-[#2a4d32] text-[#9be3a0]'
                                : 'bg-[#6b1a1a] text-[#fad6d4]'
                          }`}
                        >
                          {row.venues.length === 0 ? 'None' : readyCount > 0 ? 'Staging' : 'Needs Feeder'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 9. RELIGIOUS ADVISOR */}
          {activeTab === 'religion' && (() => {
            const totalFood = getTotalStoredFood(state);
            const wineStored = Math.floor(state.stockpile.wine);
            return (
              <div className="flex flex-col gap-3.5" data-testid="advisor-religion-chamber">
                <div className="c3-stone-inset rounded-[2px] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-display font-bold uppercase text-[#2c2114]">
                    Festival Offerings Available
                  </span>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className="c3-recess px-2 py-0.5 rounded-[2px] text-[#e4bc69]">
                      Treasury: {Math.round(state.denarii).toLocaleString()} Dn
                    </span>
                    <span className="c3-recess px-2 py-0.5 rounded-[2px] text-[#7ac479]">
                      Food: {totalFood}
                    </span>
                    <span className="c3-recess px-2 py-0.5 rounded-[2px] text-[#d4b0f0]">
                      Wine: {wineStored}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Object.values(state.gods).map((god) => (
                    <div key={god.id} className="c3-stone-ledger rounded-[2px] p-3.5 flex flex-col justify-between gap-3">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between">
                          <span className="font-display text-base font-bold text-[#f5ebd6]">{god.name}</span>
                          <span className="font-mono-num text-xs text-[#e4bc69]">
                            {god.temples} Temple{god.temples === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#c89d4a]">{god.domain}</div>
                        <div className="h-2 bg-[#33291e] rounded-[1px] overflow-hidden">
                          <div
                            className={`h-full ${
                              god.mood >= 70 ? 'bg-[#5ea862]' : god.mood >= 45 ? 'bg-[#c89d4a]' : 'bg-[#c2423a]'
                            }`}
                            style={{ width: `${god.mood}%` }}
                          />
                        </div>
                        <div className="text-xs font-mono-num text-[#e8dcc7]">
                          {god.mood >= 82
                            ? 'Blessed'
                            : god.mood >= 70
                              ? 'Exalted'
                              : god.mood >= 45
                                ? 'Content'
                                : god.mood <= 25
                                  ? 'Wrathful'
                                  : 'Displeased'}{' '}
                          ({god.mood}%)
                        </div>
                        <div className="text-[11px] text-[#84cf83]">82+: {god.blessingText}</div>
                        <div className="text-[11px] text-[#e08b84]">&le;25: {god.wrathText}</div>
                      </div>

                      {god.festivalCooldown > 0 ? (
                        <div className="w-full py-1.5 text-center rounded-[2px] text-xs font-bold c3-stone-btn opacity-55">
                          Festival Cooldown ({god.festivalCooldown}m)
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {FESTIVAL_TIER_ORDER.map((size) => {
                            const spec = FESTIVAL_TIERS[size];
                            const canAfford =
                              state.denarii - spec.cost >= getDebtLimit(state) &&
                              totalFood >= spec.foodCost &&
                              wineStored >= spec.wineCost;
                            const costParts = [`${spec.cost} Dn`];
                            if (spec.foodCost > 0) costParts.push(`${spec.foodCost} Food`);
                            if (spec.wineCost > 0) costParts.push(`${spec.wineCost} Wine`);
                            return (
                              <button
                                key={size}
                                type="button"
                                disabled={!canAfford}
                                data-testid={`festival-btn-${god.id}-${size}`}
                                onClick={() => onHoldFestival(god.id, size)}
                                className={`w-full px-2.5 py-1.5 rounded-[2px] text-left flex items-center justify-between gap-2 text-[11px] font-bold ${
                                  canAfford
                                    ? 'c3-stone-btn-active cursor-pointer'
                                    : 'c3-stone-btn opacity-45 cursor-not-allowed'
                                }`}
                              >
                                <span className="truncate">
                                  {spec.shortName} (+{spec.moodGain}%)
                                </span>
                                <span className="font-mono-num text-[10px] opacity-90 shrink-0">
                                  {costParts.join(' · ')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* 10. FINANCIAL ADVISOR */}
          {activeTab === 'finance' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="c3-stone-inset rounded-[2px] p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="tax-slider" className="font-display text-xs font-bold uppercase text-[#2c2114]">
                      Provincial Tax Rate
                    </label>
                    <span className="c3-recess px-2.5 py-0.5 rounded-[2px] font-mono-num text-sm font-bold text-[#e4bc69]">
                      {state.taxRate}%
                    </span>
                  </div>
                  <input
                    id="tax-slider"
                    type="range"
                    min={0}
                    max={20}
                    value={state.taxRate}
                    onChange={(e) => onSetTaxRate(Number(e.target.value))}
                    className="w-full accent-[#8e2424]"
                  />
                  <div className="text-[11px] font-medium text-[#4a3a26]">
                    Recommended 6%–9%. Above 11% lowers residential happiness.
                  </div>
                </div>

                <div className="c3-stone-ledger rounded-[2px] p-3.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-bold uppercase text-[#e4bc69]">Treasury History</span>
                    <span className="font-mono-num">
                      Net:{' '}
                      <strong className={state.ledger.netBalance >= 0 ? 'text-[#7ac479]' : 'text-[#f06e65]'}>
                        {state.ledger.netBalance >= 0 ? '+' : ''}
                        {state.ledger.netBalance} Dn
                      </strong>
                    </span>
                  </div>
                  <svg viewBox="0 0 360 92" className="w-full h-20">
                    <line x1="10" y1="82" x2="350" y2="82" stroke="#c89d4a" strokeOpacity="0.25" />
                    <polyline fill="none" stroke="#e4bc69" strokeWidth="2.2" points={sparkPoints} />
                  </svg>
                </div>
              </div>

              <div className="c3-stone-ledger rounded-[2px] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#18130d] border-b border-[#6b5940] font-display text-xs font-bold uppercase text-[#e4bc69]">
                  Monthly Fiscal Ledger
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#4a3c2a] text-xs font-mono-num">
                  <div className="p-3.5 flex flex-col gap-2">
                    <div className="text-[#7ac479] font-sans font-bold uppercase text-[11px]">Revenues</div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Taxes</span>
                      <span>+{state.ledger.taxIncome} Dn</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Exports</span>
                      <span>+{state.ledger.exportIncome} Dn</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Spoils &amp; Tribute</span>
                      <span>+{state.ledger.tributeIncome} Dn</span>
                    </div>
                  </div>
                  <div className="p-3.5 flex flex-col gap-2">
                    <div className="text-[#f06e65] font-sans font-bold uppercase text-[11px]">Expenditures</div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Wages</span>
                      <span>-{state.ledger.wageExpense} Dn</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Upkeep</span>
                      <span>-{state.ledger.upkeepExpense} Dn</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#c2b298]">Imports</span>
                      <span>-{state.ledger.importExpense} Dn</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Classic Caesar 3 Concise Advisor Counsel Strip */}
        <div
          className="px-4 py-1.5 border-t border-[#7a684e] bg-[#cbb998] text-xs font-medium text-[#21170e] flex items-center gap-2 shrink-0"
          data-testid="advisor-quote-bar"
        >
          <span className="font-display font-bold uppercase text-[10px] text-[#7d1b1b] shrink-0">Counsel:</span>
          <span className="truncate italic">&ldquo;{advisorQuote}&rdquo;</span>
        </div>

        {/* Classic Caesar 3 Bottom Horizontal Strip of 10 Carved-Stone Advisor Buttons + Exit */}
        <div
          className="px-3 py-2 border-t-2 border-[#6b5940] bg-gradient-to-b from-[#bfa986] to-[#a79270] flex items-center justify-between gap-2 shrink-0"
          role="tablist"
          aria-label="Advisor chambers"
          data-testid="advisor-bottom-strip"
        >
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1 flex-1">
            {ADVISOR_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={t.title}
                  data-testid={`advisor-tab-${t.id}`}
                  onClick={() => onSelectTab(t.id)}
                  className={`h-11 rounded-[2px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                    active ? 'c3-stone-btn-active' : 'c3-stone-btn'
                  }`}
                >
                  {t.icon}
                  <span className="text-[9px] font-bold leading-none truncate max-w-full px-0.5">
                    {t.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close advisors"
            data-testid="advisor-exit-btn"
            className="h-11 px-3 rounded-[2px] c3-stone-btn hover:bg-[#eadfc9] flex flex-col items-center justify-center gap-0.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4 text-[#6e1c1c]" aria-hidden="true" />
            <span className="text-[9px] font-bold leading-none text-[#2c1b0e]">Exit</span>
          </button>
        </div>
      </div>
    </div>
  );
};
