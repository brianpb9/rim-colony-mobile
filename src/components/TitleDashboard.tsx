import React from 'react';
import { Dices, Flame, Music, Play, Rocket, Shield, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { SCENARIOS, WEAPONS } from '../game/constants';
import { BiomeType, DifficultyType, Pawn, ScenarioType } from '../game/types';

interface TitleDashboardProps {
  colonyName: string;
  onColonyNameChange: (name: string) => void;
  onRandomizeName: () => void;
  selectedScenario: ScenarioType;
  onSelectScenario: (s: ScenarioType) => void;
  selectedBiome: BiomeType;
  onSelectBiome: (b: BiomeType) => void;
  selectedDifficulty: DifficultyType;
  onSelectDifficulty: (d: DifficultyType) => void;
  startingCrew: Pawn[];
  onRerollCrew: () => void;
  hasSavedGame: boolean;
  onStartNew: () => void;
  onContinueSaved: () => void;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
}

const PawnMiniAvatar: React.FC<{ pawn: Pawn }> = ({ pawn }) => (
  <div className="relative w-7 h-7 rounded-md bg-[#11151b] border border-white/15 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
    {/* Shirt torso */}
    <span
      className="absolute bottom-0 w-5 h-3 rounded-t-full border border-black/50"
      style={{ backgroundColor: pawn.shirtColor }}
    />
    {/* Head */}
    <span
      className="absolute top-1 w-3.5 h-3.5 rounded-full border border-black/60"
      style={{ backgroundColor: pawn.skinColor }}
    />
    {/* Hair cap */}
    <span
      className="absolute top-0.5 w-3.5 h-1.5 rounded-t-full"
      style={{ backgroundColor: pawn.hairColor }}
    />
  </div>
);

const STORYTELLER_INFO: Record<DifficultyType, { name: string; desc: string }> = {
  chill: { name: 'Phoebe Chillax', desc: 'Long peaceful build windows · Gentle raid scaling' },
  classic: { name: 'Cassandra Classic', desc: 'Balanced RimWorld drama · Steady escalating threats' },
  merciless: { name: 'Randy Random', desc: 'Pure chaos · Back-to-back raids or surprise windfalls' },
};

const BIOME_INFO: Record<BiomeType, string> = {
  temperate: 'Fertile soil · Mild 14–26°C',
  desert: 'Scarce wood · High heat & ores',
  tundra: 'Bitter cold · Short growing',
};

export const TitleDashboard: React.FC<TitleDashboardProps> = ({
  colonyName,
  onColonyNameChange,
  onRandomizeName,
  selectedScenario,
  onSelectScenario,
  selectedBiome,
  onSelectBiome,
  selectedDifficulty,
  onSelectDifficulty,
  startingCrew,
  onRerollCrew,
  hasSavedGame,
  onStartNew,
  onContinueSaved,
  muted,
  musicMuted,
  onToggleMute,
  onToggleMusic,
}) => {
  const scenDef = SCENARIOS.find((s) => s.id === selectedScenario) ?? SCENARIOS[0];
  const stInfo = STORYTELLER_INFO[selectedDifficulty];

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto sm:overflow-hidden bg-[#0c0f14] flex flex-col justify-between p-2.5 sm:p-4 safe-pad">
      {/* Full-bleed Frontier Key Art Backdrop */}
      <img
        src="/frontier-bg.jpg"
        alt="RimFront Frontier Planet"
        className="fixed inset-0 w-full h-full object-cover object-center opacity-90 pointer-events-none select-none"
      />
      {/* Warm Atmospheric Vignette — lets frontier planet & sunset shine through */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(10,14,20,0.68) 0%, rgba(10,14,20,0.28) 50%, rgba(10,14,20,0.68) 100%), linear-gradient(180deg, rgba(10,14,20,0.62) 0%, rgba(10,14,20,0.12) 40%, rgba(10,14,20,0.72) 100%)',
        }}
      />

      {/* TOP BAR: Frontier Wordmark + Colony Name + Audio + Continue Saved */}
      <div className="relative z-10 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg rim-btn-brass flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-[#12151a]" />
          </div>
          <div className="min-w-0">
            <h1 className="rim-display text-lg sm:text-2xl font-bold tracking-[0.14em] text-[#f8f3e9] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
              RIMFRONT
            </h1>
            <p className="text-[9px] sm:text-[10px] tracking-[0.12em] uppercase text-[#f0be6a] font-bold mt-0.5 truncate drop-shadow">
              Colony Story Generator · Portrait &amp; Landscape
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          <button
            type="button"
            onClick={onToggleMusic}
            title={musicMuted ? 'Unmute Frontier BGM' : 'Mute Frontier BGM'}
            className={`px-2 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1 border transition ${
              !muted && !musicMuted
                ? 'bg-[#2a2217]/90 border-[#e2a84b]/70 text-[#f8e4be]'
                : 'rim-btn-steel text-[#9aa6b8]'
            }`}
          >
            <Music className="w-3 h-3" />
            <span>{!muted && !musicMuted ? 'BGM' : 'Off'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute All Audio' : 'Mute All Audio'}
            className={`p-1.5 rounded-lg border transition ${
              !muted
                ? 'bg-[#2a2217]/90 border-[#e2a84b]/70 text-[#f8e4be]'
                : 'rim-btn-steel text-rose-300'
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <div className="bg-[#121720]/82 backdrop-blur-md border border-white/15 shadow-lg rounded-lg px-2 py-1 flex items-center gap-1.5">
            <span className="text-[9px] uppercase tracking-wider text-[#a7b2c2] font-bold hidden md:inline">
              Colony
            </span>
            <input
              type="text"
              value={colonyName}
              maxLength={18}
              onChange={(e) => onColonyNameChange(e.target.value)}
              aria-label="Colony Name"
              placeholder="Colony Name"
              className="w-20 sm:w-24 md:w-28 bg-transparent text-xs font-bold text-[#f3efe6] outline-none"
            />
            <button
              type="button"
              onClick={onRandomizeName}
              title="Randomize Colony Name"
              className="p-0.5 text-[#e2b263] hover:text-white transition"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>

          {hasSavedGame && (
            <button
              onClick={onContinueSaved}
              className="rim-btn-steel px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 shrink-0"
            >
              <Play className="w-3 h-3 text-[#e2b263]" />
              Continue
            </button>
          )}
        </div>
      </div>

      {/* CENTER TWO-COLUMN MISSION COMMAND COCKPIT (stacks vertically in Portrait, 2-col in Landscape) */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-[1.18fr_1fr] gap-2.5 my-2 sm:my-1.5 flex-1 min-h-0">
        {/* LEFT: Scenario + Starting Supplies Intel + Biome + AI Storyteller */}
        <div className="bg-[#12171f]/78 backdrop-blur-md border border-white/15 shadow-2xl rounded-xl p-2.5 flex flex-col justify-between min-h-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="rim-display text-[11px] uppercase tracking-[0.14em] text-[#e2b263] font-bold whitespace-nowrap shrink-0">
                1. Starting Scenario
              </span>
              <span className="text-[9.5px] text-[#b8c4d6] truncate">{scenDef.summary}</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {SCENARIOS.map((sc) => {
                const active = selectedScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    onClick={() => onSelectScenario(sc.id)}
                    className={`text-left px-2.5 py-1.5 rounded-lg border transition ${
                      active
                        ? 'bg-[#2b2318]/90 border-[#e2a84b] shadow-md'
                        : 'bg-[#0e131a]/72 border-white/12 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-bold ${
                          active ? 'text-[#f8e4be]' : 'text-[#dce2eb]'
                        }`}
                      >
                        {sc.name}
                      </span>
                      <span
                        className={`text-[8.5px] font-bold uppercase px-1.5 py-0.2 rounded ${
                          active
                            ? 'bg-[#e2a84b] text-[#12151a]'
                            : 'bg-white/10 text-[#9aa6b8]'
                        }`}
                      >
                        {sc.tag}
                      </span>
                    </div>
                    <div className="text-[9px] text-[#a7b3c4] mt-0.5 truncate">
                      {sc.pawnsCount} Pawn{sc.pawnsCount > 1 ? 's' : ''} ·{' '}
                      {sc.id === 'naked_brutality'
                        ? '0 Supplies'
                        : sc.id === 'rich_explorer'
                          ? 'Charge Rifle + Armor'
                          : sc.id === 'lost_tribe'
                            ? 'Bows + High Wood'
                            : 'Rifle + Drop Pods'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Starting Supplies & Storyteller Intel Strip */}
          <div className="bg-[#0d1118]/78 border border-white/10 rounded-lg px-2.5 py-1.5 my-1.5">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <span className="rim-display text-[9.5px] uppercase tracking-[0.1em] text-[#9aa6b8] font-bold">
                Manifest
              </span>
              <div className="flex items-center gap-2 rim-mono text-[9.5px] font-bold">
                <span className="text-amber-300">🪵 {scenDef.startResources.wood}</span>
                <span className="text-sky-300">⚙ {scenDef.startResources.steel}</span>
                <span className="text-orange-300">🍲 {scenDef.startResources.meal}</span>
                <span className="text-rose-300">✚ {scenDef.startResources.medicine}</span>
                <span className="text-yellow-300">🪙 {scenDef.startResources.silver}</span>
                {scenDef.hasPet && (
                  <span className="text-emerald-300 font-sans">🐾 Rex</span>
                )}
              </div>
            </div>
            <div className="mt-1 pt-1 border-t border-white/8 flex items-center justify-between gap-2 text-[9px] text-[#c2cde0]">
              <span className="truncate">
                <strong className="text-[#e2b263]">{stInfo.name}:</strong> {stInfo.desc}
              </span>
              <span className="text-[#8fcfa8] shrink-0 hidden sm:inline">
                {BIOME_INFO[selectedBiome]}
              </span>
            </div>
          </div>

          {/* Biome & AI Storyteller Row */}
          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-white/10">
            <div>
              <div className="rim-display text-[10px] uppercase tracking-[0.12em] text-[#b4bfd0] font-bold mb-1">
                2. Landing Biome
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'temperate', label: 'Forest' },
                    { id: 'desert', label: 'Desert' },
                    { id: 'tundra', label: 'Tundra' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    onClick={() => onSelectBiome(b.id)}
                    className={`py-1 rounded-md text-[10px] font-bold border transition ${
                      selectedBiome === b.id
                        ? 'bg-[#2a4a36]/95 border-[#66b884] text-[#e8fff0]'
                        : 'bg-[#0e131a]/75 border-white/12 text-[#b4bfd0] hover:text-white'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="rim-display text-[10px] uppercase tracking-[0.12em] text-[#b4bfd0] font-bold mb-1">
                3. AI Storyteller
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'chill', label: 'Phoebe' },
                    { id: 'classic', label: 'Cassandra' },
                    { id: 'merciless', label: 'Randy' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    onClick={() => onSelectDifficulty(d.id)}
                    className={`py-1 rounded-md text-[10px] font-bold border transition ${
                      selectedDifficulty === d.id
                        ? 'bg-[#3d2c19]/95 border-[#e2a84b] text-[#fce8c3]'
                        : 'bg-[#0e131a]/75 border-white/12 text-[#b4bfd0] hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Iconic RimWorld Starting Crew Preview + Reroll + Launch */}
        <div className="bg-[#17181d]/78 backdrop-blur-md border border-[#e2a84b]/35 shadow-2xl rounded-xl p-2.5 flex flex-col justify-between min-h-0">
          <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#e2a84b]" />
              <span className="rim-display text-[11px] uppercase tracking-[0.14em] text-[#f3dfba] font-bold">
                Starting Crew ({startingCrew.length})
              </span>
            </div>
            <button
              type="button"
              onClick={onRerollCrew}
              className="rim-btn-steel px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 text-[#f3dfba]"
              title="Randomize Starting Colonists"
            >
              <Dices className="w-3 h-3 text-[#e2a84b]" />
              Reroll Crew
            </button>
          </div>

          <div className="space-y-1 overflow-y-auto flex-1 min-h-0 pr-0.5">
            {startingCrew.map((p) => {
              const topSkills = (
                [
                  ['Shoot', p.skills.shooting],
                  ['Melee', p.skills.melee],
                  ['Build', p.skills.construction],
                  ['Mine', p.skills.mining],
                  ['Grow', p.skills.growing],
                  ['Cook', p.skills.cooking],
                  ['Med', p.skills.medical],
                  ['Intel', p.skills.intellectual],
                ] as Array<[string, number]>
              )
                .sort((a, b) => b[1] - a[1])
                .slice(0, 2);

              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 bg-[#12161c]/85 border border-white/10 rounded-lg px-2 py-1"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PawnMiniAvatar pawn={p} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#f3efe6] truncate">
                          {p.name}
                        </span>
                        <span className="text-[9px] px-1 rounded bg-[#2a241b] text-[#e6ba6e] border border-[#e2a84b]/30">
                          {p.trait}
                        </span>
                        {p.hasArmor && <Shield className="w-2.5 h-2.5 text-[#e2a84b]" />}
                      </div>
                      <div className="text-[9px] text-[#9aa6b8] truncate">
                        {WEAPONS[p.weapon].name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {topSkills.map(([label, lv]) => (
                      <span
                        key={label}
                        className="rim-mono text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-[#1d232c] text-[#f1dfc0] border border-white/10"
                      >
                        {lv >= 9 ? '🔥' : ''}
                        {label} {lv}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 mt-1.5 border-t border-white/10 shrink-0">
            <button
              onClick={onStartNew}
              className="w-full py-2 px-3 rounded-lg rim-btn-brass rim-display text-sm font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-2 transition"
            >
              <Rocket className="w-4 h-4" />
              {selectedScenario === 'lost_tribe' ? 'Begin Tribal Journey' : 'Launch Drop Pods'}
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM SUBTLE HINT STRIP */}
      <div className="relative z-10 flex items-center justify-between text-[9.5px] text-[#c2cad6]/85 px-1">
        <span>Every landing rolls a unique Day-1 Arrival Event + Procedural Ancient Ruins</span>
        <span className="rim-mono text-[#e2b263]">RimFront v1.6 · Mobile Landscape</span>
      </div>
    </div>
  );
};
