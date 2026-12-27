import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  FlaskConical,
  Hammer,
  Hand,
  Home,
  Layers,
  MapPin,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { SCENARIOS, TECH_TREE } from '../game/constants';
import {
  countBuiltStructure,
  getAmbientTemperature,
  getCurrentMilestone,
  getShelterStatus,
  hasBuiltStructure,
} from '../game/engine';
import { ActiveTool, GameState } from '../game/types';

export interface EarlyGameGuideProps {
  state: GameState;
  onSelectBuild: (structure: Extract<ActiveTool, { category: 'build' }>['structure']) => void;
  onSelectZone: (zone: 'grow' | 'stockpile') => void;
  onOpenTech: () => void;
  onLocate?: (x: number, y: number) => void;
  onTriggerSampleEvent?: () => void;
  onClose: () => void;
}

export const EarlyGameGuide: React.FC<EarlyGameGuideProps> = ({
  state,
  onSelectBuild,
  onSelectZone,
  onOpenTech,
  onLocate,
  onTriggerSampleEvent,
  onClose,
}) => {
  const milestone = getCurrentMilestone(state);
  const shelter = getShelterStatus(state);
  const { exposedBeds, blueprintBeds, exposedBedCoords } = shelter;
  const ambientTemp = getAmbientTemperature(state);
  const scenarioDef = SCENARIOS.find((s) => s.id === (state.scenario ?? 'crashlanded')) ?? SCENARIOS[0];
  const elecDef = TECH_TREE.find((t) => t.id === 'electricity')!;

  const hearth = countBuiltStructure(state, 'campfire') + countBuiltStructure(state, 'stove');
  const table = countBuiltStructure(state, 'table');
  const desk = countBuiltStructure(state, 'research_bench');
  const hasElec = Boolean(state.research.unlocked.electricity);
  const solar = countBuiltStructure(state, 'solar_panel');
  const battery = countBuiltStructure(state, 'battery');
  const cover = countBuiltStructure(state, 'sandbag') + countBuiltStructure(state, 'turret');
  const hasShip = Boolean(state.research.unlocked.starship) && hasBuiltStructure(state, 'ship_reactor');

  const scenarioTip =
    state.scenario === 'naked_brutality'
      ? `Zero-Manifest start: chop 35+ Wood and harvest wild berries first (${ambientTemp}°C outside), then build a tiny 4x4 shelter with 1 Bed & Campfire.`
      : state.scenario === 'lost_tribe'
        ? 'Wayfarer Clan start: you begin with 5 settlers and 0 Steel — build a 5-bed dorm and mine Steel Ore early for your Research Desk.'
        : state.scenario === 'rich_explorer'
          ? 'Charter Envoy start: your elite pioneer has an Arc-Rail Carbine & Armor — rush a small enclosed cabin, Campfire, and Research Desk.'
          : `Drop-Pod Survivors start: enclose ${state.firstLight?.enabled && state.firstLight.stage !== 'skipped' ? 2 : 3} Sheltered Beds first, pair a Campfire with a Dining Table, then build a Research Desk to unlock Solar Grids.`;

  const step1Progress = [
    `Beds Built ${shelter.beds}/${shelter.neededBeds}`,
    `Sheltered ${shelter.shelteredBeds}/${shelter.neededBeds}`,
    ...(exposedBeds > 0 ? [`Exposed ${exposedBeds}`] : []),
    ...(blueprintBeds > 0 ? [`Building ${blueprintBeds}`] : []),
    `Rooms ${shelter.enclosedRooms}`,
  ].join(' · ');

  const step1Desc =
    exposedBeds > 0
      ? `${exposedBeds} built bed${exposedBeds > 1 ? 's are' : ' is'} outdoors or unenclosed${
          blueprintBeds > 0
            ? `, and ${blueprintBeds} bed blueprint${blueprintBeds > 1 ? 's are' : ' is'} still waiting to be built`
            : ''
        }. Enclose beds inside walls/rock + a Door so they count as Sheltered!`
      : blueprintBeds > 0
        ? `${blueprintBeds} bed blueprint${blueprintBeds > 1 ? 's are' : ' is'} still waiting to be built. Open-air beds do not count as shelter — enclose with walls + a Door.`
        : 'Open-air beds do not count as shelter! Drag a 3x3+ Wood Wall rectangle for an automatic hollow room, tap a wall to swap in a Door, and place Beds inside.';

  const steps = [
    {
      num: 1,
      title: `Enclosed Shelter (${shelter.neededBeds} Sheltered Bed${shelter.neededBeds > 1 ? 's' : ''})`,
      desc: step1Desc,
      done: shelter.shelteredBeds >= shelter.neededBeds,
      progress: step1Progress,
      ctaLabel: shelter.beds < shelter.neededBeds ? 'Build Bed' : 'Build Wall',
      ctaIcon: shelter.beds < shelter.neededBeds ? Hammer : Home,
      action: () => {
        onSelectBuild(shelter.beds < shelter.neededBeds ? 'bed' : 'wood_wall');
        onClose();
      },
    },
    {
      num: 2,
      title: 'Campfire, Rice Farm & Dining Table',
      desc: 'Paint a Rice Grow Zone on fertile soil, light a Campfire for meals & evening warmth, and place a Dining Table so colonists avoid floor-eating penalties.',
      done: hearth >= 1 && table >= 1,
      progress: `Hearth ${Math.min(1, hearth)}/1 · Table ${Math.min(1, table)}/1`,
      ctaLabel: hearth < 1 ? 'Build Campfire' : 'Build Table',
      ctaIcon: Hammer,
      action: () => {
        onSelectBuild(hearth < 1 ? 'campfire' : 'table');
        onClose();
      },
    },
    {
      num: 3,
      title: 'Construct a Research Desk',
      desc: 'Solar Panels, Power Batteries, Electric Stoves, Freezers, and Auto-Turrets begin locked. Place a Research Desk so your scholars can unlock tech.',
      done: desk >= 1,
      progress: `Desk ${Math.min(1, desk)}/1`,
      ctaLabel: 'Build Desk',
      ctaIcon: Hammer,
      action: () => {
        onSelectBuild('research_bench');
        onClose();
      },
    },
    {
      num: 4,
      title: 'Research "Solar & Batteries"',
      desc: `Unlocks electric grids, overnight Batteries, Heaters, and Freezers. Mine steel ore to trigger a +20% Discovery Boost toward ${elecDef.cost} RP!`,
      done: hasElec,
      progress: hasElec
        ? 'Unlocked'
        : `${Math.min(elecDef.cost, Math.round(state.research.progress.electricity ?? 0))}/${elecDef.cost} RP`,
      ctaLabel: 'Open Research',
      ctaIcon: FlaskConical,
      action: () => {
        onOpenTech();
        onClose();
      },
    },
    {
      num: 5,
      title: 'Power Grid & Perimeter Defenses',
      desc: 'Solar Panels & Batteries auto-connect colony-wide with no wire distance limit! Pair 1 Solar Panel with 1 Battery for night power, lay Sandbags & Spike Traps before raiders escalate, and dispatch scouts on the Sector Map.',
      done: solar >= 1 && battery >= 1 && cover >= 2,
      progress: `Solar ${Math.min(1, solar)}/1 · Battery ${Math.min(1, battery)}/1 · Cover ${Math.min(2, cover)}/2`,
      ctaLabel: hasElec && solar < 1 ? 'Build Solar' : hasElec && battery < 1 ? 'Build Battery' : 'Build Sandbags',
      ctaIcon: Shield,
      action: () => {
        onSelectBuild(hasElec && solar < 1 ? 'solar_panel' : hasElec && battery < 1 ? 'battery' : 'sandbag');
        onClose();
      },
    },
    {
      num: 6,
      title: 'Orbital Launch Drive or Echo Network',
      desc: 'Research Orbital Launch Drive and hold 200W power across 3 defense waves to escape Drift-7 — or migrate veterans via the Echo Network!',
      done: hasShip,
      progress: hasShip ? 'Reactor Built' : 'Endgame Goal',
      ctaLabel: 'Tech Tree',
      ctaIcon: FlaskConical,
      action: () => {
        onOpenTech();
        onClose();
      },
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const milestonePct = Math.min(100, Math.round((milestone.done / Math.max(1, milestone.total)) * 100));

  const activeTech = state.research.activeTech
    ? TECH_TREE.find((t) => t.id === state.research.activeTech) ?? null
    : null;
  const recommendedTech =
    activeTech && !state.research.unlocked[activeTech.id]
      ? activeTech
      : TECH_TREE.find(
          (t) =>
            !state.research.unlocked[t.id] &&
            (!t.requires || t.requires.every((req) => state.research.unlocked[req]))
        ) ?? null;
  const recTechProgress = recommendedTech
    ? Math.min(recommendedTech.cost, Math.round(state.research.progress[recommendedTech.id] ?? 0))
    : 0;
  const recTechPct = recommendedTech
    ? Math.min(100, Math.round((recTechProgress / Math.max(1, recommendedTech.cost)) * 100))
    : 100;

  return (
    <div className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
      <div className="w-full max-w-2xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#11191C] border-b border-[#AEC0C1]/20 shrink-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2B281E] border border-[#E8AD55]/65 flex items-center justify-center text-[#E8AD55] shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                Frontier Survival Field Guide · {scenarioDef.name}
              </div>
              <h2 className="rim-display text-lg sm:text-xl font-bold text-[#F1EDE2] leading-tight">
                Colony Progression (<span className="rf-nums">{completedCount}/{steps.length}</span>)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2]"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-[#11191C]/65">
          {/* 1. Primary Objective (Single Source of Truth matching Home & HUD) */}
          <div className="rounded-2xl bg-[#202C30] border border-[#E8AD55]/60 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#E8AD55]" />
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                  Primary Objective · Next Objective
                </span>
              </div>
              <span className="text-xs font-extrabold text-[#F1EDE2] rf-nums">
                {milestone.done}/{milestone.total} ({milestonePct}%)
              </span>
            </div>

            <div className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] leading-snug">
              {milestone.label}
            </div>
            <p className="text-xs text-[#AEC0C1] leading-relaxed">{milestone.tip}</p>

            <div className="w-full h-2 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#E8AD55] transition-all"
                style={{ width: `${milestonePct}%` }}
              />
            </div>

            {/* Real Adaptive Shelter Counters */}
            <div className="grid grid-cols-3 gap-2 pt-1" data-testid="guide-shelter-breakdown">
              <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 px-2.5 py-1.5 text-center">
                <div className="text-[11px] text-[#AEC0C1]">Beds Built</div>
                <div className="text-xs font-extrabold text-[#F1EDE2] rf-nums">
                  {shelter.beds}/{shelter.neededBeds}
                </div>
                {(exposedBeds > 0 || blueprintBeds > 0) && (
                  <div className="text-[10px] text-[#65B5CE] rf-nums leading-tight mt-0.5">
                    {shelter.enclosedRooms} room{shelter.enclosedRooms === 1 ? '' : 's'}
                  </div>
                )}
              </div>
              <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 px-2.5 py-1.5 text-center">
                <div className="text-[11px] text-[#AEC0C1]">Sheltered</div>
                <div
                  className={`text-xs font-extrabold rf-nums ${
                    shelter.shelteredBeds >= shelter.neededBeds ? 'text-[#71BD88]' : 'text-[#F1A543]'
                  }`}
                >
                  {shelter.shelteredBeds}/{shelter.neededBeds}
                </div>
              </div>
              {exposedBeds > 0 || blueprintBeds > 0 ? (
                <div className="rounded-xl bg-[#11191C]/80 border border-[#F1A543]/45 px-2.5 py-1.5 text-center">
                  <div className="text-[11px] text-[#AEC0C1]">Exposed / Building</div>
                  <div className="text-xs font-extrabold text-[#F1A543] rf-nums leading-tight">
                    {exposedBeds > 0 && blueprintBeds > 0
                      ? `${exposedBeds} out · ${blueprintBeds} plan`
                      : exposedBeds > 0
                        ? `${exposedBeds} outdoors`
                        : `${blueprintBeds} building`}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#11191C]/80 border border-[#AEC0C1]/20 px-2.5 py-1.5 text-center">
                  <div className="text-[11px] text-[#AEC0C1]">Enclosed Rooms</div>
                  <div className="text-xs font-extrabold text-[#65B5CE] rf-nums">
                    {shelter.enclosedRooms}
                  </div>
                </div>
              )}
            </div>

            {exposedBeds > 0 && (
              <div
                data-testid="guide-exposed-beds-banner"
                className="rounded-xl bg-[#2B2418] border border-[#F1A543]/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-[#F1A543] font-semibold leading-snug">
                  {exposedBeds} bed{exposedBeds > 1 ? 's' : ''} outdoors — enclose with walls &amp; door
                </span>
                {onLocate && exposedBedCoords[0] && (
                  <button
                    type="button"
                    data-testid="guide-locate-exposed-bed-btn"
                    onClick={() => {
                      onLocate(exposedBedCoords[0].x, exposedBedCoords[0].y);
                      onClose();
                    }}
                    className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Locate Exposed Bed</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. Recommended Research (Clearly separated from Primary Objective) */}
          <div className="rounded-2xl bg-[#1A242B] border border-[#A799D6]/45 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 text-[#A799D6]" />
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#A799D6]">
                  {activeTech && recommendedTech?.id === activeTech.id
                    ? 'Active Research · Tech Track'
                    : 'Recommended Research · Tech Track'}
                </span>
              </div>
              {recommendedTech && (
                <span className="text-xs font-bold text-[#F1EDE2] rf-nums">
                  {recTechProgress}/{recommendedTech.cost} RP
                </span>
              )}
            </div>

            {recommendedTech ? (
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-bold text-[#F1EDE2]">{recommendedTech.name}</div>
                  <p className="text-[11px] text-[#AEC0C1] leading-snug">
                    {recommendedTech.effectSummary}
                  </p>
                  {desk < 1 && (
                    <p className="text-[11px] text-[#E8AD55] leading-snug">
                      Build a Research Desk first — focus on your Primary Objective above, then study this tech.
                    </p>
                  )}
                  <div className="w-full h-1.5 rounded-full bg-[#11191C] border border-[#AEC0C1]/15 overflow-hidden pt-0">
                    <div
                      className="h-full rounded-full bg-[#A799D6] transition-all"
                      style={{ width: `${recTechPct}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onOpenTech();
                    onClose();
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#A799D6] flex items-center gap-1.5 shrink-0"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>Open Tech</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#71BD88] font-medium">
                All frontier technologies unlocked — ready for Orbital Launch!
              </p>
            )}
          </div>

          {/* Scenario-Aware Tip */}
          <div className="rounded-xl bg-[#1C282D] border border-[#65B5CE]/35 px-3 py-2.5 text-xs text-[#F1EDE2] leading-relaxed">
            <strong className="text-[#65B5CE]">Scenario Briefing:</strong> {scenarioTip}
          </div>

          {/* Adaptive 6-Step Checklist */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#AEC0C1] px-0.5">
              Full Colony Roadmap
            </div>
            {steps.map((s) => {
              const CtaIcon = s.ctaIcon;
              const isPrimaryStep = !s.done && s.num === milestone.step;
              return (
                <div
                  key={s.num}
                  className={`rounded-xl border p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 ${
                    s.done
                      ? 'bg-[#172821] border-[#71BD88]/50'
                      : isPrimaryStep
                        ? 'bg-[#222F34] border-[#E8AD55]/70'
                        : 'bg-[#1C282D] border-[#AEC0C1]/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {s.done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#71BD88] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#E8AD55] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#F1EDE2]">
                          {s.num}. {s.title}
                        </span>
                        {isPrimaryStep && (
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/50 text-[#E8AD55]">
                            Primary Objective
                          </span>
                        )}
                        <span className="text-[11px] font-bold rf-nums px-2 py-0.5 rounded bg-[#11191C] text-[#E8AD55]">
                          {s.progress}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#AEC0C1] leading-snug">{s.desc}</p>
                    </div>
                  </div>

                  {!s.done && (
                    <button
                      type="button"
                      onClick={s.action}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                    >
                      <CtaIcon className="w-4 h-4" />
                      {s.ctaLabel}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Touch & Mobile Controls Reference Card */}
          <div className="rim-panel rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Hand className="w-4 h-4 text-[#E8AD55]" />
              <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                Touch &amp; Building Controls
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 p-2.5">
                <div className="font-bold text-[#65B5CE]">1-Finger Pan &amp; Paint</div>
                <p className="text-[11px] text-[#AEC0C1] mt-0.5">
                  Drag with 1 finger to pan in Select mode, or drag-paint across tiles when Build,
                  Orders, or Zones are active.
                </p>
              </div>
              <div className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 p-2.5">
                <div className="font-bold text-[#71BD88]">2-Finger Pinch &amp; Pan</div>
                <p className="text-[11px] text-[#AEC0C1] mt-0.5">
                  Pinch with 2 fingers to zoom smoothly or pan the camera anytime — even while a
                  build blueprint tool is selected.
                </p>
              </div>
              <div className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 p-2.5">
                <div className="font-bold text-[#E8AD55]">Hollow 3x3+ Wall Drag</div>
                <p className="text-[11px] text-[#AEC0C1] mt-0.5">
                  Dragging Wood or Stone Walls in a 3x3 or larger rectangle builds only the outer
                  perimeter walls. Tap any wall with Door selected to swap it directly!
                </p>
              </div>
              <div className="rounded-xl bg-[#26363B]/80 border border-[#AEC0C1]/18 p-2.5">
                <div className="font-bold text-[#A799D6] flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5" /> Instant Build Undo
                </div>
                <p className="text-[11px] text-[#AEC0C1] mt-0.5">
                  Misplaced a blueprint stroke? Tap the Undo button on the HUD to revert your last
                  build batch with a 100% resource refund.
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Quick Actions */}
          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectZone('grow');
                onClose();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#71BD88] flex items-center gap-1.5"
            >
              <Layers className="w-4 h-4" /> Paint Rice Farm Zone
            </button>

            {onTriggerSampleEvent && (
              <button
                type="button"
                onClick={() => {
                  onTriggerSampleEvent();
                  onClose();
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#65B5CE] flex items-center gap-1.5"
              >
                <Compass className="w-4 h-4" /> Call Passing Stranger / Caravan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
