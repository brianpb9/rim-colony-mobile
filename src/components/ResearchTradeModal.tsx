import React from 'react';
import { CheckCircle2, Coins, FlaskConical, Radio, Users, X } from 'lucide-react';
import { TECH_TREE, TRADE_OFFERS, WEAPONS } from '../game/constants';
import { getColonyWealth } from '../game/engine';
import { GameState, TechId } from '../game/types';

interface ResearchTradeModalProps {
  tab: 'research' | 'trade' | 'colony';
  setTab: (t: 'research' | 'trade' | 'colony') => void;
  state: GameState;
  hasResearchDesk: boolean;
  onSelectTech: (id: TechId) => void;
  onTrade: (offerId: string) => void;
  onHailTrader: () => void;
  onRallyColony: () => void;
  onFocusPawn: (pawnId: string, x: number, y: number) => void;
  onClose: () => void;
}

export const ResearchTradeModal: React.FC<ResearchTradeModalProps> = ({
  tab,
  setTab,
  state,
  hasResearchDesk,
  onSelectTech,
  onTrade,
  onHailTrader,
  onRallyColony,
  onFocusPawn,
  onClose,
}) => {
  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const wealth = getColonyWealth(state);
  const rallyActive = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-40 flex items-center justify-center p-3">
      <div className="w-full max-w-xl max-h-[88vh] flex flex-col bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header Tabs */}
        <div className="flex items-center justify-between px-3 py-2 bg-slate-950/70 border-b border-slate-800">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setTab('research')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                tab === 'research'
                  ? 'bg-purple-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Research
            </button>
            <button
              onClick={() => setTab('trade')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                tab === 'trade'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              Trader
              {state.trader.available && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
            </button>
            <button
              onClick={() => setTab('colony')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                tab === 'colony'
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Colony ({colonists.length})
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3 overflow-y-auto flex-1">
          {tab === 'research' && (
            <div>
              {!hasResearchDesk && (
                <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-purple-950/60 border border-purple-700/60 text-purple-200 text-[11px]">
                  Tip: Build a <strong>Research Desk</strong> (Build → Tech → Desk) so colonists
                  generate Research Points!
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TECH_TREE.map((tech) => {
                  const unlocked = state.research.unlocked[tech.id];
                  const active = state.research.activeTech === tech.id;
                  const prog = state.research.progress[tech.id] ?? 0;
                  const pct = Math.min(100, (prog / tech.cost) * 100);
                  return (
                    <button
                      key={tech.id}
                      onClick={() => onSelectTech(tech.id)}
                      disabled={unlocked}
                      className={`text-left p-2.5 rounded-xl border transition ${
                        unlocked
                          ? 'bg-emerald-950/40 border-emerald-600/60'
                          : active
                            ? 'bg-purple-950/50 border-purple-400 shadow-md'
                            : 'bg-slate-800/70 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className="font-bold text-xs text-white flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: tech.color }}
                          />
                          {tech.name}
                        </span>
                        {unlocked ? (
                          <span className="flex items-center gap-0.5 text-[10px] font-bold text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Done
                          </span>
                        ) : active ? (
                          <span className="text-[10px] font-bold text-purple-300">Active</span>
                        ) : (
                          <span className="text-[10px] text-slate-400">{tech.cost} pts</span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-300 mb-1.5">{tech.effectSummary}</p>
                      <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${unlocked ? 100 : pct}%`,
                            backgroundColor: unlocked ? '#22c55e' : '#a855f7',
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'trade' && (
            <div>
              <div className="flex items-center justify-between mb-2.5 bg-slate-800/70 border border-slate-700 rounded-xl px-3 py-2">
                <div>
                  <div className="text-xs font-bold text-white">
                    {state.trader.available ? state.trader.name : 'No Orbital Trader Overhead'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {state.trader.available
                      ? 'Instant orbital drop-pod exchange available!'
                      : 'Wait for a passing ship or hail one now.'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-amber-300 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" /> {state.resources.silver} Silver
                  </span>
                  {!state.trader.available && (
                    <button
                      onClick={onHailTrader}
                      disabled={state.resources.silver < 20}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold disabled:opacity-40"
                    >
                      <Radio className="w-3 h-3" /> Hail (20 Ag)
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TRADE_OFFERS.map((offer) => {
                  const canDo =
                    state.trader.available &&
                    (state.resources[offer.give.type] ?? 0) >= offer.give.amount;
                  return (
                    <button
                      key={offer.id}
                      onClick={() => onTrade(offer.id)}
                      disabled={!canDo}
                      className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 hover:border-amber-400 disabled:opacity-40 text-left transition"
                    >
                      <div className="text-xs font-bold text-white mb-0.5">{offer.label}</div>
                      <div className="text-[10px] text-rose-300">
                        Give: {offer.give.amount} {offer.give.type.replace('_', ' ')}
                      </div>
                      <div className="text-[10px] text-emerald-300 font-semibold">
                        Get: +{offer.receive.amount} {offer.receive.type.replace('_', ' ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'colony' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs font-black text-white tracking-wide">
                  🏕 {state.colonyName}
                </div>
                <div className="text-[10px] font-bold text-amber-300">
                  Storyteller:{' '}
                  {state.difficulty === 'chill'
                    ? 'Phoebe Chillax'
                    : state.difficulty === 'merciless'
                      ? 'Randy Random'
                      : 'Cassandra Classic'}
                </div>
              </div>
              {/* Colony Summary Stats */}
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                  <div className="text-[9px] uppercase text-slate-400 font-bold">Wealth</div>
                  <div className="text-xs font-black text-amber-300 font-mono">${wealth}</div>
                </div>
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                  <div className="text-[9px] uppercase text-slate-400 font-bold">Day / Biome</div>
                  <div className="text-xs font-black text-sky-300 capitalize">
                    D{state.day} · {state.biome}
                  </div>
                </div>
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                  <div className="text-[9px] uppercase text-slate-400 font-bold">Raiders Beat</div>
                  <div className="text-xs font-black text-rose-300">{state.stats.raidersDefeated}</div>
                </div>
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-xl p-2">
                  <div className="text-[9px] uppercase text-slate-400 font-bold">Built / Meals</div>
                  <div className="text-xs font-black text-emerald-300">
                    {state.stats.structuresBuilt} / {state.stats.mealsCooked}
                  </div>
                </div>
              </div>

              {/* Ideology Leader Rally / Work & Combat Drive */}
              <div className="flex items-center justify-between gap-2 bg-amber-950/35 border border-amber-500/40 rounded-xl px-2.5 py-1.5">
                <div>
                  <div className="text-[11px] font-black text-amber-200">
                    ⚡ Leader Combat & Work Rally
                  </div>
                  <div className="text-[9.5px] text-slate-300">
                    +10 Inspired Mood & +25% move/fire speed for all colonists (35s)
                  </div>
                </div>
                <button
                  onClick={onRallyColony}
                  disabled={rallyActive || state.resources.silver < 30}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px] shrink-0 disabled:opacity-40"
                >
                  {rallyActive ? 'Active!' : 'Rally (30 Ag)'}
                </button>
              </div>

              {/* Colonist Roster */}
              <div className="space-y-1.5">
                {colonists.map((c) => {
                  const bestSkill = (
                    [
                      ['Shoot', c.skills.shooting],
                      ['Melee', c.skills.melee],
                      ['Build', c.skills.construction],
                      ['Mine', c.skills.mining],
                      ['Grow', c.skills.growing],
                      ['Cook', c.skills.cooking],
                      ['Med', c.skills.medical],
                      ['Intel', c.skills.intellectual],
                    ] as Array<[string, number]>
                  ).sort((a, b) => b[1] - a[1])[0];
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 bg-slate-800/75 border border-slate-700/80 rounded-xl px-2.5 py-1.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 rounded-full border-2 border-slate-500 flex items-center justify-center text-[10px] font-bold shrink-0"
                          style={{ backgroundColor: c.shirtColor }}
                        >
                          {c.name.slice(0, 2)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                            <span>{c.name}</span>
                            <span className="text-[9px] px-1 py-0.2 rounded bg-slate-900 text-amber-300">
                              {c.trait}
                            </span>
                            <span className="text-[9px] px-1 py-0.2 rounded bg-amber-950/70 text-amber-200">
                              🔥{bestSkill[0]} {bestSkill[1]}
                            </span>
                            {c.hasArmor && <span className="text-[9px] text-amber-400">🛡</span>}
                            {c.hasBionic && <span className="text-[9px] text-cyan-300">🦾</span>}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {WEAPONS[c.weapon].name} · HP {Math.ceil(c.hp)}/{c.maxHp} · Mood{' '}
                            {Math.round(c.mood)}% · {c.job.label}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          onFocusPawn(c.id, c.x, c.y);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 font-black text-[10px] shrink-0"
                      >
                        Focus
                      </button>
                    </div>
                  );
                })}
              </div>
              {/* Recent Colony Event Log */}
              {state.eventLog && state.eventLog.length > 0 && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                    Colony Chronicle
                  </div>
                  <div className="space-y-0.5 max-h-24 overflow-y-auto text-[10px] text-slate-300">
                    {state.eventLog.slice(0, 8).map((entry, idx) => (
                      <div key={idx} className="truncate">
                        • {entry}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
