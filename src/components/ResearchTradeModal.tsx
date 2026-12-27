import { getPawnImpairment } from '../game/engine';
import { getRoomAt } from '../game/colonyIndex';
import { residents } from '../game/world/leadership';
import { restJobLabel } from '../game/character/rest';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Coins,
  Crosshair,
  FlaskConical,
  HeartPulse,
  Home,
  Lock,
  MapPin,
  Package,
  Radio,
  ScrollText,
  Shield,
  Smile,
  Sparkles,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  DIRECTORS,
  TECH_TREE,
  TRADE_OFFERS,
  WEAPONS,
} from '../game/constants';
import {
  completeActiveQuest,
  countBuiltStructure,
  executeTrade,
  getAmbientTemperature,
  getColonyFoodAnalytics,
  getColonyPower,
  getColonyWealth,
  getShelterStatus,
  hasBuiltStructure,
  selectResearchTech,
  triggerColonyRally,
  triggerStorytellerEvent,
} from '../game/engine';
import { GameState, TechId } from '../game/types';
import { getOfferEffectivePrice, bluntTrade } from '../game/world/livingWorld';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';

export interface ResearchTradeModalProps {
  state: GameState;
  initialTab?: 'research' | 'trade' | 'overview';
  onClose: () => void;
  onMutate: () => void;
  onOpenProfile?: (pawnId: string) => void;
  onJumpTo?: (x: number, y: number) => void;
}

type ModalTab = 'research' | 'trade' | 'overview';

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

function getTechName(id: TechId): string {
  return TECH_TREE.find((t) => t.id === id)?.name ?? id;
}

export const ResearchTradeModal: React.FC<ResearchTradeModalProps> = ({
  state,
  initialTab = 'research',
  onClose,
  onMutate,
  onOpenProfile,
  onJumpTo,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const livingColonists = residents(state);

  const hasDesk = hasBuiltStructure(state, 'research_bench');
  const power = getColonyPower(state);
  const foodStats = getColonyFoodAnalytics(state);
  const shelter = getShelterStatus(state);
  const wealth = getColonyWealth(state);
  const ambientTemp = getAmbientTemperature(state);
  const currentActiveTechId: TechId | null = (() => {
    const candidate = state.research.activeTech;
    if (!candidate || state.research.unlocked[candidate]) return null;
    const def = TECH_TREE.find((t) => t.id === candidate);
    if (!def) return null;
    if (def.requires && !def.requires.every((req) => state.research.unlocked[req])) return null;
    return candidate;
  })();

  // Live Scholar RP/s Estimate
  const scholarMetrics = useMemo(() => {
    const researchers = livingColonists.filter(
      (p) =>
        !p.downed &&
        !p.awayOnExpeditionId &&
        p.roles.researcher &&
        (p.priorities?.researcher ?? 2) > 0
    );
    const activelyResearching = researchers.filter(p => {
      if(p.job.type!=='research' || !state.research.activeTech || state.research.unlocked[state.research.activeTech]) return false;
      const {targetX:x,targetY:y}=p.job;
      return x!=null && y!=null && state.tiles[y]?.[x]?.structure?.type==='research_bench' &&
        Math.hypot(p.x-x-.5,p.y-y-.5)<=1.55;
    });
    const deskCount = countBuiltStructure(state, 'research_bench');
    const perSecond=activelyResearching.reduce((sum,p)=>{
      const trait=p.trait==='Industrious'?1.3:p.trait==='Lazy'?0.8:1;
      const work=trait*(state.activeEdict==='overtime'?1.25:1)*(p.hasBionic?1.3:1)*getPawnImpairment(p).workMult;
      const lab=getRoomAt(state,p.job.targetX!,p.job.targetY!)?.kind==='lab'?1.18:1;
      return sum+(0.26+p.skills.intellectual*0.032)*work*(power.powered?1.25:0.85)*lab;
    },0);

    return {
      assignedCount: researchers.length,
      workingCount: activelyResearching.length,
      deskCount,
      rpPerSec: Number(perSecond.toFixed(1)),
      poweredBonus: deskCount > 0 && power.powered,
    };
  }, [livingColonists, state, power.powered]);

  // Overview Population & Happiness Metrics
  const overviewMetrics = useMemo(() => {
    const away = livingColonists.filter((p) => Boolean(p.awayOnExpeditionId));
    const injured = livingColonists.filter(
      (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.85 || Boolean(p.illness)
    );
    const healthy = livingColonists.length - injured.length;
    const idle = livingColonists.filter(
      (p) => !p.downed && !p.awayOnExpeditionId && p.job.type === 'idle'
    ).length;
    const working = livingColonists.filter(p=>!p.downed && !p.awayOnExpeditionId && !p.drafted &&
      ['chop','mine','harvest','hunt','sow','build','repair','firefight','deconstruct','cook','research','haul',
       'tend','rescue','clean','bury'].includes(p.job.type)).length;

    const avgMood =
      livingColonists.length > 0
        ? Math.round(livingColonists.reduce((acc, p) => acc + p.mood, 0) / livingColonists.length)
        : 0;
    const byMood = [...livingColonists].sort((a, b) => b.mood - a.mood);
    const happiest = byMood[0] ?? null;
    const mostStressed = byMood.length > 1 ? byMood[byMood.length - 1] : byMood[0] ?? null;

    const drafted = livingColonists.filter((p) => p.drafted).length;
    const turrets = countBuiltStructure(state, 'turret');
    const mortars = countBuiltStructure(state, 'mortar');
    const traps = countBuiltStructure(state, 'spike_trap');
    const sandbags = countBuiltStructure(state, 'sandbag');

    return {
      total: livingColonists.length,
      healthy,
      injured: injured.length,
      working,
      idle,
      away: away.length,
      avgMood,
      happiest,
      mostStressed,
      drafted,
      turrets,
      mortars,
      traps,
      sandbags,
    };
  }, [livingColonists, state]);

  const directorName =
    DIRECTORS.find((d) => d.id === state.directorId || d.difficulty === state.difficulty)?.name ??
    'Director Kestrel';

  const traderSilver = state.trader.traderSilver ?? DEFAULT_TRADER_SILVER;
  const traderStock = state.trader.stock ?? DEFAULT_TRADER_STOCK;
  const traderTimeLeft = Math.max(0, Math.round(state.trader.leavesAt - state.gameTime));
  const rallyActive = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);

  const handleHailTrader = () => {
    if (state.trader.available || state.resources.silver < 20) return;
    state.resources.silver -= 20;
    triggerStorytellerEvent(state, 'trader');
    onMutate();
  };

  return (
    <div className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
      <div className="w-full max-w-4xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-[#11191C] border-b border-[#AEC0C1]/20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#26363B] border border-[#E8AD55]/50 flex items-center justify-center text-[#E8AD55] shrink-0">
              {tab === 'research' ? (
                <FlaskConical className="w-5 h-5 text-[#A799D6]" />
              ) : tab === 'trade' ? (
                <Coins className="w-5 h-5 text-[#E8AD55]" />
              ) : (
                <Users className="w-5 h-5 text-[#65B5CE]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                Colony Command Ledger
              </div>
              <h2 className="rim-display text-lg sm:text-xl font-bold text-[#F1EDE2] truncate leading-tight">
                {state.colonyName} · Day <span className="rf-nums">{state.day}</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2]"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Crisp Tabs (>=44px) */}
        <div className="grid grid-cols-3 gap-1.5 px-3 py-2 bg-[#162024] border-b border-[#AEC0C1]/18 shrink-0">
          <button
            type="button"
            onClick={() => setTab('research')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'research' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>Research</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('trade')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'trade' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>Trade</span>
            {state.trader.available && (
              <span className="w-2.5 h-2.5 rounded-full bg-[#71BD88] shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === 'overview' ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Overview</span>
            <span className="hidden sm:inline">Colony Overview</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-[#11191C]/65">
          {/* ============================================================== */}
          {/* TAB 1: RESEARCH                                                */}
          {/* ============================================================== */}
          {tab === 'research' && (
            <div className="space-y-3">
              {/* Live Scholar RP/s & Desk Banner */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#272238] border border-[#A799D6]/55 flex items-center justify-center text-[#A799D6] shrink-0">
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#F1EDE2]">
                      Active Project:{' '}
                      <span className="text-[#A799D6]">
                        {currentActiveTechId ? getTechName(currentActiveTechId) : 'None Selected'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] rf-nums">
                      {hasDesk
                        ? `${scholarMetrics.deskCount} Research Desk${scholarMetrics.deskCount > 1 ? 's' : ''} · ${scholarMetrics.workingCount} researching (${scholarMetrics.assignedCount} assigned)${scholarMetrics.poweredBonus ? ' · Grid powered' : ' · Slower without power'}`
                        : 'Build a Research Desk (Build → Tech → Desk) to begin generating Research Points.'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#26363B] border border-[#A799D6]/45 px-3 py-2 text-right shrink-0">
                  <div className="text-[11px] uppercase font-bold text-[#AEC0C1]">Scholar Output</div>
                  <div className="rim-display text-lg font-bold text-[#A799D6] rf-nums leading-none mt-0.5">
                    {scholarMetrics.rpPerSec > 0 ? `+${scholarMetrics.rpPerSec} RP/s` : '0.0 RP/s'}
                  </div>
                </div>
              </div>

              {!hasDesk && (
                <div className="rounded-xl bg-[#2A2233] border border-[#A799D6]/55 px-3.5 py-2.5 text-xs text-[#F1EDE2] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F1A543] shrink-0" />
                  <span>
                    No <strong>Research Desk</strong> built yet. Construct one so your scholars can
                    progress through Drift-7 technologies.
                  </span>
                </div>
              )}

              {/* Tech Tree Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TECH_TREE.map((tech) => {
                  const unlocked = Boolean(state.research.unlocked[tech.id]);
                  const prog = Math.min(tech.cost, Math.round(state.research.progress[tech.id] ?? 0));
                  const pct = unlocked ? 100 : Math.min(100, Math.round((prog / tech.cost) * 100));

                  const missingReqs = (tech.requires ?? []).filter(
                    (reqId) => !state.research.unlocked[reqId]
                  );
                  const locked = !unlocked && missingReqs.length > 0;
                  const active = !unlocked && !locked && currentActiveTechId === tech.id;
                  const discoveryNote = state.discoveryFlags?.[tech.id];

                  return (
                    <div
                      key={tech.id}
                      className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                        unlocked
                          ? 'bg-[#172821] border-[#71BD88]/55'
                          : active
                            ? 'bg-[#221F30] border-[#A799D6] ring-1 ring-[#A799D6]/60 shadow-md'
                            : locked
                              ? 'bg-[#182125] border-[#AEC0C1]/18 opacity-90'
                              : 'rim-panel border-[#AEC0C1]/25'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: tech.color }}
                            />
                            <h3 className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                              {tech.name}
                            </h3>
                          </div>

                          {unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#71BD88]/20 text-[#71BD88] shrink-0">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                            </span>
                          ) : active ? (
                            <span
                              data-testid="tech-active-badge"
                              className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#A799D6]/25 text-[#A799D6] border border-[#A799D6]/50 shrink-0"
                            >
                              Researching Now
                            </span>
                          ) : locked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#26363B] text-[#F1A543] border border-[#F1A543]/40 shrink-0">
                              <Lock className="w-3 h-3" /> Locked
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-[#AEC0C1] rf-nums shrink-0">
                              {tech.cost} RP
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#AEC0C1] leading-snug">{tech.description}</p>

                        <div className="rounded-lg bg-[#11191C]/75 border border-[#AEC0C1]/18 px-2.5 py-1.5 text-xs font-semibold text-[#F1EDE2]">
                          {tech.effectSummary}
                        </div>

                        {/* Prerequisite Lock Badge */}
                        {locked && (
                          <div className="inline-flex flex-wrap items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#2E2419] border border-[#F1A543]/50 text-[#F1A543]">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Requires {missingReqs.map(getTechName).join(' + ')}
                            </span>
                          </div>
                        )}

                        {/* Discovery Insight Badge */}
                        {discoveryNote ? (
                          <div className="rounded-lg bg-[#192A2D] border border-[#65B5CE]/50 px-2.5 py-1.5 text-[11px] font-semibold text-[#65B5CE] flex items-start gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>Discovery Insight Earned: {discoveryNote}</span>
                          </div>
                        ) : (
                          !unlocked &&
                          tech.discoveryHint && (
                            <div className="rounded-lg bg-[#162024] border border-[#AEC0C1]/15 px-2.5 py-1.5 text-[11px] text-[#AEC0C1] flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E8AD55]" />
                              <span>Insight: {tech.discoveryHint}</span>
                            </div>
                          )
                        )}
                      </div>

                      {/* Progress Bar & Select CTA */}
                      <div className="space-y-2 pt-1">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold rf-nums">
                            <span className="text-[#AEC0C1]">Progress</span>
                            <span className={unlocked ? 'text-[#71BD88]' : 'text-[#A799D6]'}>
                              {unlocked ? `${tech.cost}/${tech.cost} RP` : `${prog}/${tech.cost} RP (${pct}%)`}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: unlocked ? '#71BD88' : '#A799D6',
                              }}
                            />
                          </div>
                        </div>

                        {!unlocked && (
                          <button
                            type="button"
                            disabled={locked || active}
                            onClick={() => {
                              if (selectResearchTech(state, tech.id)) {
                                onMutate();
                              }
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                              active
                                ? 'bg-[#A799D6]/20 border border-[#A799D6]/60 text-[#A799D6] cursor-default'
                                : locked
                                  ? 'bg-[#26363B]/60 border border-[#AEC0C1]/15 text-[#AEC0C1] opacity-55 cursor-not-allowed'
                                  : 'rim-btn-brass'
                            }`}
                          >
                            {active
                              ? 'Researching Now'
                              : locked
                                ? `Requires ${missingReqs.map(getTechName).join(' & ')}`
                                : 'Select Project'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: TRADE                                                   */}
          {/* ============================================================== */}
          {tab === 'trade' && (
            <div className="space-y-3">
              {/* Caravan Status & Silver Reserves */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        state.trader.available ? 'bg-[#71BD88]' : 'bg-[#AEC0C1]/40'
                      }`}
                    />
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      {state.trader.available ? state.trader.name : 'No Caravan in Comms Range'}
                    </h3>
                    {state.trader.available && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#26363B] border border-[#65B5CE]/40 text-[#65B5CE] rf-nums">
                        Departs in {formatTimer(traderTimeLeft)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#AEC0C1]">
                    {state.trader.available
                      ? 'Orbital drop-pod barter active. Market shifts adjust Silver rates daily.'
                      : 'Wait for a passing frontier caravan or broadcast a paid trade beacon.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 px-3 py-1.5">
                    <div className="text-[11px] text-[#AEC0C1]">Colony Silver</div>
                    <div className="text-sm font-bold text-[#F1EDE2] rf-nums flex items-center gap-1">
                      <ResourceIcon type="silver" className="w-4 h-4" />
                      <span>{Math.floor(state.resources.silver)}</span>
                    </div>
                  </div>

                  {state.trader.available ? (
                    <div className="rounded-xl bg-[#26363B] border border-[#E8AD55]/45 px-3 py-1.5">
                      <div className="text-[11px] text-[#AEC0C1]">Trader Silver Reserve</div>
                      <div className="text-sm font-bold text-[#E8AD55] rf-nums flex items-center gap-1">
                        <ResourceIcon type="silver" className="w-4 h-4" />
                        <span>{Math.floor(traderSilver)}</span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={state.resources.silver < 20}
                      onClick={handleHailTrader}
                      className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Radio className="w-4 h-4" />
                      Hail Caravan (20 Silver)
                    </button>
                  )}
                </div>
              </div>

              {/* Active Orbital Trade Quest */}
              {state.activeQuest && (
                <div className="rounded-2xl bg-[#27241C] border border-[#E8AD55]/65 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" />
                      Orbital Supply Contract · Expires in{' '}
                      <span className="rf-nums">
                        {formatTimer(state.activeQuest.expiresAt - state.gameTime)}
                      </span>
                    </div>
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                      {state.activeQuest.title}
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#11191C] border border-[#AEC0C1]/25 text-[#F1EDE2] rf-nums">
                        Need: <ResourceIcon type={state.activeQuest.needType} className="w-3.5 h-3.5" />
                        {Math.floor(state.resources[state.activeQuest.needType] ?? 0)}/
                        {state.activeQuest.needAmount}{' '}
                        {RESOURCE_META[state.activeQuest.needType].label}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#172B22] border border-[#71BD88]/45 text-[#71BD88] rf-nums font-bold">
                        Reward: +{state.activeQuest.rewardSilver} Silver &amp; +
                        {state.activeQuest.rewardMed} Meds
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      (state.resources[state.activeQuest.needType] ?? 0) <
                      state.activeQuest.needAmount
                    }
                    onClick={() => {
                      if (completeActiveQuest(state)) onMutate();
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold disabled:opacity-40"
                  >
                    Fulfill Contract
                  </button>
                </div>
              )}

              {/* Trader Remaining Stock Strip */}
              {state.trader.available && (
                <div className="rounded-xl bg-[#1C282D] border border-[#AEC0C1]/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                    Caravan Inventory
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold rf-nums">
                    {(['steel', 'medicine', 'meal', 'wood', 'stone'] as const).map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#26363B] text-[#F1EDE2]"
                      >
                        <ResourceIcon type={r} className="w-3.5 h-3.5" />
                        <span>{traderStock[r] ?? 0}</span>
                        <span className="text-[11px] text-[#AEC0C1] font-medium">
                          {RESOURCE_META[r].shortLabel}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {bluntTrade(state) && <p className="text-sm text-[#FFCB75]">Blunt trader · Pay 10% more and earn 10% less. Bring a negotiator home for better terms.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {TRADE_OFFERS.map((offer) => {
                  const { giveAmount, receiveAmount, unitPrice } = getOfferEffectivePrice(
                    offer,
                    state.marketMultipliers, state
                  );
                  const colonyHasEnough = (state.resources[offer.give.type] ?? 0) >= giveAmount;
                  const stockRemaining =
                    offer.side === 'buy'
                      ? traderStock[offer.receive.type] ?? 0
                      : traderSilver;
                  const traderCanFulfill =
                    offer.side === 'buy'
                      ? stockRemaining >= receiveAmount
                      : traderSilver >= receiveAmount;

                  const canTrade = state.trader.available && colonyHasEnough && traderCanFulfill;

                  let disabledReason: string | null = null;
                  if (!state.trader.available) disabledReason = 'No Caravan Overhead';
                  else if (!traderCanFulfill)
                    disabledReason = offer.side === 'buy' ? 'Out of Stock' : 'Trader Low Silver';
                  else if (!colonyHasEnough)
                    disabledReason = `Need ${giveAmount} ${RESOURCE_META[offer.give.type].shortLabel}`;

                  const marketMult = state.marketMultipliers?.[offer.resource] ?? 1;
                  const marketPct = Math.round((marketMult - 1) * 100);

                  return (
                    <div
                      key={offer.id}
                      className="rim-panel rounded-2xl p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span
                              className={`text-[11px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                offer.side === 'sell'
                                  ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                  : 'bg-[#65B5CE]/20 text-[#65B5CE]'
                              }`}
                            >
                              {offer.side === 'sell' ? 'Export' : 'Import'}
                            </span>
                            <h4 className="rim-display text-base font-bold text-[#F1EDE2] mt-1">
                              {offer.label}
                            </h4>
                          </div>

                          <div className="text-right">
                            <div className="text-[11px] font-bold text-[#AEC0C1] rf-nums">
                              {unitPrice} Ag/ea
                            </div>
                            {Math.abs(marketPct) >= 3 && (
                              <div
                                className={`text-[11px] font-bold rf-nums ${
                                  marketPct > 0 ? 'text-[#E8AD55]' : 'text-[#65B5CE]'
                                }`}
                              >
                                {marketPct > 0 ? `+${marketPct}%` : `${marketPct}%`} mkt
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Unambiguous Give -> Get Pills */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-xl bg-[#11191C] border border-[#E56358]/35 px-2.5 py-1.5">
                            <div className="text-[11px] text-[#F08076] font-bold">You Give</div>
                            <div className="text-xs font-bold text-[#F1EDE2] rf-nums flex items-center gap-1 mt-0.5">
                              <ResourceIcon type={offer.give.type} className="w-4 h-4" />
                              <span>{giveAmount}</span>
                              <span className="text-[11px] text-[#AEC0C1]">
                                {RESOURCE_META[offer.give.type].shortLabel}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#11191C] border border-[#71BD88]/35 px-2.5 py-1.5">
                            <div className="text-[11px] text-[#71BD88] font-bold">You Get</div>
                            <div className="text-xs font-bold text-[#F1EDE2] rf-nums flex items-center gap-1 mt-0.5">
                              <ResourceIcon type={offer.receive.type} className="w-4 h-4" />
                              <span>+{receiveAmount}</span>
                              <span className="text-[11px] text-[#AEC0C1]">
                                {RESOURCE_META[offer.receive.type].shortLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-[11px] text-[#AEC0C1] rf-nums flex items-center justify-between">
                          <span>
                            You have: {Math.floor(state.resources[offer.give.type] ?? 0)}{' '}
                            {RESOURCE_META[offer.give.type].shortLabel}
                          </span>
                          {offer.side === 'buy' ? (
                            <span>Stock: {stockRemaining}</span>
                          ) : (
                            <span>Caravan Ag: {Math.floor(traderSilver)}</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canTrade}
                        onClick={() => {
                          if (executeTrade(state, offer.id)) {
                            onMutate();
                          }
                        }}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                          canTrade
                            ? 'rim-btn-brass'
                            : 'bg-[#26363B]/70 border border-[#AEC0C1]/20 text-[#AEC0C1] opacity-60 cursor-not-allowed'
                        }`}
                      >
                        {disabledReason ?? (offer.side === 'sell' ? 'Sell Goods' : 'Purchase Supply')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: COLONY OVERVIEW                                         */}
          {/* ============================================================== */}
          {tab === 'overview' && (
            <div className="space-y-3">
              {/* Top Command Summary & Colony Rally */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      {state.colonyName}
                    </h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#26363B] text-[#E8AD55] capitalize">
                      {state.season ?? 'spring'} · Year {state.year ?? 1} · {state.biome}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#26363B] text-[#65B5CE] rf-nums">
                      {ambientTemp}°C
                    </span>
                  </div>
                  <div className="text-xs text-[#AEC0C1] rf-nums">
                    Director: <strong className="text-[#F1EDE2]">{directorName}</strong> · Colony
                    Wealth: <strong className="text-[#E8AD55]">${wealth}</strong> · Built:{' '}
                    <strong className="text-[#F1EDE2]">{state.stats.structuresBuilt}</strong> ·
                    Meals Cooked:{' '}
                    <strong className="text-[#F1EDE2]">{state.stats.mealsCooked}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={rallyActive || state.resources.silver < 30}
                  onClick={() => {
                    if (triggerColonyRally(state)) onMutate();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-45 shrink-0"
                >
                  <Zap className="w-4 h-4" />
                  {rallyActive ? 'Colony Rally Active!' : 'Call Rally (30 Silver)'}
                </button>
              </div>

              {/* 5 Analytical Management Pillars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {/* 1. Population */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#65B5CE] flex items-center gap-1.5">
                      <Users className="w-4 h-4" /> Population
                    </span>
                    <span className="text-sm font-extrabold text-[#F1EDE2] rf-nums">
                      {overviewMetrics.total} Total
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs rf-nums">
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Healthy:</span>{' '}
                      <strong className="text-[#71BD88]">{overviewMetrics.healthy}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Injured:</span>{' '}
                      <strong
                        className={
                          overviewMetrics.injured > 0 ? 'text-[#F08076]' : 'text-[#F1EDE2]'
                        }
                      >
                        {overviewMetrics.injured}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Working:</span>{' '}
                      <strong className="text-[#F1EDE2]">{overviewMetrics.working}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2.5 py-1.5">
                      <span className="text-[#AEC0C1]">Idle / Away:</span>{' '}
                      <strong className="text-[#E8AD55]">
                        {overviewMetrics.idle} / {overviewMetrics.away}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 2. Survival (Food Days-Left + Shelter) */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#71BD88] flex items-center gap-1.5">
                      <Utensils className="w-4 h-4" /> Survival &amp; Shelter
                    </span>
                    <span
                      className={`text-xs font-extrabold rf-nums ${
                        foodStats.daysLeft !== null && foodStats.daysLeft < 2
                          ? 'text-[#F08076]'
                          : 'text-[#71BD88]'
                      }`}
                    >
                      {foodStats.daysLeft === null
                        ? '—'
                        : foodStats.daysLeft >= 99
                          ? 'Sustainable'
                          : `${foodStats.daysLeft}d Food`}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs rf-nums text-[#AEC0C1]">
                    <div className="flex justify-between">
                      <span>Meals / Raw Food</span>
                      <strong className="text-[#F1EDE2]">
                        {foodStats.meals} / {foodStats.rawFood}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Prod vs Drain / day</span>
                      <strong className="text-[#F1EDE2]">
                        +{foodStats.productionPerDay} / -{foodStats.consumptionPerDay}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="inline-flex items-center gap-1">
                        <Home className="w-3.5 h-3.5 text-[#E8AD55]" /> Sheltered Beds
                      </span>
                      <strong
                        className={
                          shelter.shelteredBeds >= shelter.neededBeds
                            ? 'text-[#71BD88]'
                            : 'text-[#F1A543]'
                        }
                      >
                        {shelter.shelteredBeds}/{shelter.neededBeds} ({shelter.enclosedRooms} rooms)
                      </strong>
                    </div>
                  </div>
                  {foodStats.problemSummary && (
                    <div className="text-[11px] font-semibold text-[#F1A543] bg-[#2D2419] border border-[#F1A543]/40 rounded-lg px-2 py-1">
                      {foodStats.problemSummary}
                    </div>
                  )}
                </div>

                {/* 3. Power Grid */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#E8AD55] flex items-center gap-1.5">
                      <BatteryCharging className="w-4 h-4" /> Power Grid
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                        state.weather.type === 'solar_flare'
                          ? 'bg-[#E56358]/20 text-[#F08076]'
                          : power.powered
                            ? 'bg-[#71BD88]/20 text-[#71BD88]'
                            : 'bg-[#F1A543]/20 text-[#F1A543]'
                      }`}
                    >
                      {state.weather.type === 'solar_flare'
                        ? 'Solar Flare'
                        : power.powered
                          ? 'Online'
                          : 'Offline'}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs rf-nums">
                    <div className="flex justify-between text-[#AEC0C1]">
                      <span>Output / Demand</span>
                      <strong className="text-[#F1EDE2]">
                        {power.generated}W / {power.demand}W
                      </strong>
                    </div>
                    <div className="flex justify-between text-[#AEC0C1]">
                      <span>Battery Reserve</span>
                      <strong className="text-[#65B5CE]">
                        {power.storedWh} / {power.maxWh} Wh
                      </strong>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#65B5CE] transition-all"
                        style={{
                          width: `${power.maxWh > 0 ? Math.min(100, (power.storedWh / power.maxWh) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 4. Happiness (Clickable Happiest & Most-Stressed) */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#A799D6] flex items-center gap-1.5">
                      <Smile className="w-4 h-4" /> Morale &amp; Happiness
                    </span>
                    <span className="text-sm font-extrabold text-[#F1EDE2] rf-nums">
                      Avg Mood {overviewMetrics.avgMood}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {overviewMetrics.happiest && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenProfile) {
                            onOpenProfile(overviewMetrics.happiest!.id);
                          } else if (onJumpTo) {
                            onJumpTo(overviewMetrics.happiest!.x, overviewMetrics.happiest!.y);
                            onClose();
                          }
                        }}
                        className="min-h-[48px] text-left rounded-xl bg-[#182923] border border-[#71BD88]/45 hover:border-[#71BD88] px-2.5 py-2 flex items-center justify-between gap-2 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CharacterPortraitSVG pawn={overviewMetrics.happiest} size={32} />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#71BD88]">Happiest</div>
                            <div className="text-xs font-bold text-[#F1EDE2] truncate">
                              {overviewMetrics.happiest.name}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-[#71BD88] rf-nums shrink-0">
                          {Math.round(overviewMetrics.happiest.mood)}%
                        </span>
                      </button>
                    )}

                    {overviewMetrics.mostStressed && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenProfile) {
                            onOpenProfile(overviewMetrics.mostStressed!.id);
                          } else if (onJumpTo) {
                            onJumpTo(
                              overviewMetrics.mostStressed!.x,
                              overviewMetrics.mostStressed!.y
                            );
                            onClose();
                          }
                        }}
                        className="min-h-[48px] text-left rounded-xl bg-[#2A1E20] border border-[#E56358]/45 hover:border-[#E56358] px-2.5 py-2 flex items-center justify-between gap-2 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CharacterPortraitSVG pawn={overviewMetrics.mostStressed} size={32} />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#F08076]">Most Stressed</div>
                            <div className="text-xs font-bold text-[#F1EDE2] truncate">
                              {overviewMetrics.mostStressed.name}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-[#F08076] rf-nums shrink-0">
                          {Math.round(overviewMetrics.mostStressed.mood)}%
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5. Defense */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F08076] flex items-center gap-1.5">
                      <Shield className="w-4 h-4" /> Defense
                    </span>
                    <span className="text-xs font-bold text-[#E8AD55] rf-nums">
                      {state.raidsDefeated} {state.raidsDefeated === 1 ? 'Raid' : 'Raids'} Repelled
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs rf-nums">
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Drafted:</span>{' '}
                      <strong className="text-[#F1EDE2]">{overviewMetrics.drafted}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Turrets:</span>{' '}
                      <strong className="text-[#65B5CE]">
                        {overviewMetrics.turrets + overviewMetrics.mortars}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Traps:</span>{' '}
                      <strong className="text-[#F08076]">{overviewMetrics.traps}</strong>
                    </div>
                    <div className="rounded-lg bg-[#26363B] px-2 py-1.5">
                      <span className="text-[#AEC0C1]">Cover:</span>{' '}
                      <strong className="text-[#E8AD55]">{overviewMetrics.sandbags}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Colonist Roster Quick List */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Colonist Roster ({livingColonists.length})
                  </h4>
                  <span className="text-[11px] text-[#AEC0C1]">
                    Tap a colonist to inspect profile or jump camera
                  </span>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {livingColonists.map((pawn) => (
                    <div
                      key={pawn.id}
                      className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-[1_1_185px]">
                        <CharacterPortraitSVG pawn={pawn} size={34} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#F1EDE2]">{pawn.name}</span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#11191C] text-[#E8AD55] font-semibold">
                              {pawn.trait}
                            </span>
                            {pawn.downed && (
                              <span className="text-[11px] font-bold text-[#F08076] inline-flex items-center gap-0.5">
                                <HeartPulse className="w-3.5 h-3.5" /> Downed
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] rf-nums truncate">
                            {WEAPONS[pawn.weapon].name} · HP {Math.ceil(pawn.hp)}/{pawn.maxHp} ·
                            Mood {Math.round(pawn.mood)}% · {restJobLabel(pawn)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        {onOpenProfile && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(pawn.id)}
                            className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold"
                          >
                            Profile
                          </button>
                        )}
                        {onJumpTo && !pawn.awayOnExpeditionId && (
                          <button
                            type="button"
                            onClick={() => {
                              onJumpTo(pawn.x, pawn.y);
                              onClose();
                            }}
                            className="min-h-[44px] px-3 rounded-lg rim-btn-brass text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            Focus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Colony Chronicle (state.eventHistory) */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ScrollText className="w-4 h-4 text-[#E8AD55]" />
                    <h4 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colony Chronicle
                    </h4>
                  </div>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {state.eventHistory?.length ?? state.eventLog?.length ?? 0} entries
                  </span>
                </div>

                {state.eventHistory && state.eventHistory.length > 0 ? (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {state.eventHistory.slice(0, 24).map((entry) => {
                      const dotColor =
                        entry.severity === 'danger'
                          ? '#E56358'
                          : entry.severity === 'warn'
                            ? '#F1A543'
                            : entry.severity === 'good'
                              ? '#71BD88'
                              : '#65B5CE';
                      return (
                        <div
                          key={entry.id}
                          className="rounded-xl bg-[#162024] border border-[#AEC0C1]/18 px-3 py-2 flex items-start justify-between gap-2"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-[#F1EDE2]">
                                  {entry.title}
                                </span>
                                <span className="text-[11px] text-[#AEC0C1] rf-nums">
                                  Day {entry.day} · {String(Math.floor(entry.hour)).padStart(2, '0')}:00
                                </span>
                              </div>
                              <p className="text-[11px] text-[#AEC0C1] leading-snug">
                                {entry.detail}
                              </p>
                            </div>
                          </div>

                          {onJumpTo &&
                            entry.focusX !== undefined &&
                            entry.focusY !== undefined && (
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpTo(entry.focusX!, entry.focusY!);
                                  onClose();
                                }}
                                className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold inline-flex items-center gap-1 shrink-0"
                              >
                                <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
                                Jump
                              </button>
                            )}
                        </div>
                      );
                    })}
                  </div>
                ) : state.eventLog && state.eventLog.length > 0 ? (
                  <div className="space-y-1 max-h-40 overflow-y-auto text-xs text-[#AEC0C1]">
                    {state.eventLog.slice(0, 12).map((line, i) => (
                      <div key={i} className="rounded-lg bg-[#162024] px-2.5 py-1.5">
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1]">
                    Colony events, raids, discoveries, and milestones will be chronicled here.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
