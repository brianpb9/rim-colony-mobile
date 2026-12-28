import type { GameState, Pawn, ResearchState, TechId } from '../types';
import { TECH_TREE } from '../constants';
import { getColonyIndex } from '../colonyIndex';
import { emitLiving, handsFreeActive } from './living';
import { availableForAssignment } from '../character/journey';
import { getAmbientTemperature, hasLineOfSight } from '../engine';

const purpose: Record<TechId, string> = {
  weaving: 'sew specialist gear',
  horticulture: 'grow more food',
  irrigation: 'water our fields',
  milling: 'stretch grain supplies',
  metallurgy: 'forge hardened picks',
  herbalism: 'prepare remedies',
  electricity: 'power the camp',
  medicine_craft: 'treat wounds faster',
  stonecutting: 'get more from each vein',
  armory: 'make armor',
  precision_turrets: 'build automated defenses',
  starship: 'design a ship reactor',
};

const BASE_TECH_SCORE: Record<TechId, number> = {
  electricity: 38,
  stonecutting: 36,
  horticulture: 30,
  medicine_craft: 28,
  irrigation: 28,
  metallurgy: 28,
  milling: 27,
  weaving: 26,
  herbalism: 26,
  armory: 26,
  precision_turrets: 24,
  starship: 18,
};

export interface TechChoiceScore {
  techId: TechId;
  name: string;
  score: number;
  reason: string;
  factors: string[];
}

type ResearchWithFocus = ResearchState & { leaderResearchFocus?: TechId | null };

// Transient WeakMap so Leader LLM council focus never bloats colony saves,
// while also honoring an explicit research.leaderResearchFocus if present.
const leaderFocusMap = new WeakMap<GameState, TechId>();

export function setLeaderResearchFocus(s: GameState, techId: TechId | null): void {
  if (!techId) {
    leaderFocusMap.delete(s);
    return;
  }
  leaderFocusMap.set(s, techId);
}

export function clearLeaderResearchFocus(s: GameState): void {
  leaderFocusMap.delete(s);
}

export function getLeaderResearchFocus(s: GameState): TechId | undefined {
  const fromMap = leaderFocusMap.get(s);
  if (fromMap) return fromMap;
  const raw = (s.research as ResearchWithFocus | undefined)?.leaderResearchFocus;
  if (typeof raw === 'string' && TECH_TREE.some(t => t.id === raw)) {
    return raw as TechId;
  }
  return undefined;
}

/**
 * Pure multi-factor civilization tech scorer across all currently unlockable techs.
 * Evaluates leader research focus, food pressure & population growth, cold/winter coat need,
 * steel surplus / unarmed crew / recent raids, medical triage & shortages, and mature base progression.
 */
export function scoreTechChoicesForColony(state: GameState, pawn?: Pawn): TechChoiceScore[] {
  const lab = state.research;
  if (!lab) return [];
  const choices = TECH_TREE.filter(
    t => !lab.unlocked[t.id] && t.requires?.every(r => lab.unlocked[r]) !== false,
  );
  if (!choices.length) return [];

  const residents = state.pawns.filter(q => availableForAssignment(state, q));
  const pop = Math.max(1, residents.length);
  const meals = Math.max(0, state.resources.meal ?? 0);
  const rawFood = Math.max(0, state.resources.raw_food ?? 0);
  const foodEquiv = meals + Math.floor(rawFood / 2);
  const foodPressure = meals < pop * 2.5 || foodEquiv < pop * 3.5;
  const largePop = pop >= 5;

  const coldBiome = state.biome === 'tundra';
  const coldSeason = state.season === 'winter' || state.season === 'autumn';
  const coldWeather = state.weather?.type === 'cold_snap';
  const ambientTemp = getAmbientTemperature(state);
  const coatless = residents.filter(q => !q.worn || q.worn.condition <= 0).length;
  const shelfCoats = state.wardrobe?.shelf?.length ?? 0;
  const uncoatedNeed = Math.max(0, coatless - shelfCoats);

  const unarmed = residents.filter(q => !q.weapon || q.weapon === 'fists').length;
  const incident = state.living?.readiness?.report;
  const recentIncident = Boolean(incident && state.gameTime - incident.time <= 720);
  const recentRaid =
    (state.raidsDefeated ?? 0) > 0 ||
    (state.stats?.raidersDefeated ?? 0) > 0 ||
    (state.directorState?.raidMemory?.raidsCount ?? 0) > 0 ||
    recentIncident;
  const steel = Math.max(0, state.resources.steel ?? 0);
  const steelSurplus = steel >= 90;

  const wounded = residents.filter(
    q => q.hp < q.maxHp * 0.85 || q.bleeding > 0 || Boolean(q.illness),
  ).length;
  const medicine = Math.max(0, state.resources.medicine ?? 0);
  const medShortage = medicine < pop + 2;

  const idx = getColonyIndex(state);
  const counts = idx.structureCounts;
  const benches =
    (counts.research_bench ?? 0) +
    (counts.forge ?? 0) +
    (counts.sewing_table ?? 0) +
    (counts.loom ?? 0) +
    (counts.mill ?? 0) +
    (counts.herb_bench ?? 0) +
    (counts.stove ?? 0);
  const unlockedCount = TECH_TREE.filter(t => Boolean(lab.unlocked[t.id])).length;
  const leaderFocus = getLeaderResearchFocus(state);

  const scored: Array<TechChoiceScore & { order: number }> = choices.map((tech, order) => {
    let score = BASE_TECH_SCORE[tech.id] ?? 25;
    const factors: string[] = [];
    let bestDelta = 0;
    let bestReason = `We can ${purpose[tech.id]} with more research.`;

    const boost = (delta: number, factor: string, reason: string) => {
      if (delta <= 0) return;
      score += delta;
      factors.push(factor);
      if (delta > bestDelta) {
        bestDelta = delta;
        bestReason = reason;
      }
    };

    // 1. Leader / Player Research Focus (highest priority when prereqs are met)
    if (leaderFocus === tech.id) {
      boost(200, 'leader_focus', `Leader council focus sets ${tech.name} as top priority.`);
    }

    // 2. Food pressure / growing population >= 5 -> horticulture, irrigation, milling
    if (tech.id === 'horticulture' || tech.id === 'irrigation' || tech.id === 'milling') {
      if (foodPressure) {
        const d = tech.id === 'horticulture' ? 38 : tech.id === 'irrigation' ? 34 : 30;
        boost(
          d,
          'food_pressure',
          `With ${pop} mouths and ${meals} meals left, ${tech.name} comes first.`,
        );
      }
      if (largePop) {
        const d = tech.id === 'horticulture' ? 26 : tech.id === 'irrigation' ? 24 : 22;
        boost(d, 'growing_population', `With ${pop} mouths to feed, ${tech.name} comes first.`);
      }
      if (idx.growTiles.length >= 8 && lab.unlocked.horticulture && tech.id !== 'horticulture') {
        boost(
          tech.id === 'irrigation' ? 10 : 8,
          'expanded_fields',
          `Our ${idx.growTiles.length} field tiles make ${tech.name} pay off fast.`,
        );
      }
    }

    // 3. Cold biome / winter-autumn / colonists without coats -> weaving
    if (tech.id === 'weaving') {
      if (coldBiome || coldWeather || ambientTemp <= 6) {
        boost(
          36,
          coldBiome ? 'cold_biome' : 'cold_snap',
          `Cold ${coldBiome ? 'tundra air' : 'skies'} (${Math.round(ambientTemp)}°C) make ${tech.name} urgent for warm coats.`,
        );
      }
      if (coldSeason) {
        const d = state.season === 'winter' ? 26 : 18;
        boost(
          d,
          `season_${state.season}`,
          `With ${state.season} chill here and ${uncoatedNeed || coatless} colonists needing coats, ${tech.name} comes first.`,
        );
      }
      const coatContextActive =
        coldBiome ||
        coldSeason ||
        coldWeather ||
        ambientTemp <= 10 ||
        (state.wardrobe?.cloth ?? 0) >= 4 ||
        (counts.sewing_table ?? 0) > 0;
      if (uncoatedNeed > 0 && coatContextActive) {
        boost(
          Math.min(20, uncoatedNeed * 5),
          'coatless_crew',
          `${uncoatedNeed} colonists lack winter coats, so ${tech.name} takes priority.`,
        );
      }
    }

    // 4. Steel surplus / unarmed colonists / recent raid -> metallurgy, armory, precision_turrets
    if (tech.id === 'metallurgy' || tech.id === 'armory' || tech.id === 'precision_turrets') {
      if (unarmed > 0 && tech.id !== 'metallurgy') {
        boost(
          tech.id === 'armory' ? Math.min(36, unarmed * 14) : 14,
          'unarmed_crew',
          `${unarmed} unarmed colonists need ${tech.name} protection.`,
        );
      }
      if (recentRaid) {
        const d =
          tech.id === 'precision_turrets'
            ? 34
            : tech.id === 'armory'
              ? 30 + (steel >= 45 ? 10 : 0)
              : 14;
        boost(d, 'recent_raid', `After recent frontier raids, ${tech.name} hardens camp defense.`);
      }
      if (steelSurplus) {
        const d = tech.id === 'metallurgy' ? 24 : tech.id === 'armory' ? 20 : 18;
        boost(
          d,
          'steel_surplus',
          `With ${steel} steel stockpiled, ${tech.name} turns ore into lasting strength.`,
        );
      }
    }

    if (tech.id === 'stonecutting' && steel < 25) {
      boost(
        14,
        'low_steel',
        `With only ${steel} steel left, ${tech.name} boosts our mining yield first.`,
      );
    }

    // 5. Wounded / low medicine -> herbalism, medicine_craft
    if (tech.id === 'medicine_craft' || tech.id === 'herbalism') {
      if (medShortage) {
        boost(
          tech.id === 'medicine_craft' ? 38 : 30,
          'low_medicine',
          `${medicine} medicine left for ${pop} at camp — ${tech.name} comes first.`,
        );
      }
      if (wounded > 0) {
        const d =
          tech.id === 'medicine_craft'
            ? 26 + Math.min(18, wounded * 8)
            : 22 + Math.min(14, wounded * 6);
        boost(
          d,
          'wounded_crew',
          `With ${wounded} wounded colonists recovering, ${tech.name} speeds field care.`,
        );
      }
    }

    // 6. Mature base with benches -> electricity -> starship
    if (tech.id === 'electricity' && (benches >= 3 || idx.rooms.size >= 2)) {
      boost(
        24,
        'mature_benches',
        `With ${benches} workshop benches active, ${tech.name} powers the whole camp.`,
      );
    }
    if (tech.id === 'starship' && unlockedCount >= 5 && benches >= 2) {
      boost(
        46,
        'mature_colony',
        `Our mature colony (${unlockedCount} techs) is ready for the ${tech.name}.`,
      );
    }

    // 7. Subtle researcher skill synergy (tie-breaker only, <= 2 pts)
    if (pawn) {
      if (tech.id === 'horticulture' && pawn.skills.growing >= 7) score += 1;
      else if (tech.id === 'medicine_craft' && pawn.skills.medical >= 7) score += 1;
      else if (tech.id === 'metallurgy' && pawn.skills.mining >= 7) score += 1;
      else if ((tech.id === 'electricity' || tech.id === 'starship') && pawn.skills.intellectual >= 8) score += 1;
    }

    return {
      techId: tech.id,
      name: tech.name,
      score,
      reason: bestReason,
      factors,
      order,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map(({ order: _order, ...rest }) => rest);
}

// Uses the existing fallback slot. Player-selected tech (including a partially
// researched item) and its progress are never replaced by an AI priority.
export function chooseStudy(s: GameState, p: Pawn) {
  const lab = s.research;
  if (lab.activeTech && !lab.unlocked[lab.activeTech]) return;
  const choices = TECH_TREE.filter(
    t => !lab.unlocked[t.id] && t.requires?.every(r => lab.unlocked[r]) !== false,
  );
  const scored = scoreTechChoicesForColony(s, p);
  const topScored = scored[0];
  const normal = (topScored && choices.find(t => t.id === topScored.techId)) || choices[0];
  if (!normal) return;
  if (!handsFreeActive(s)) {
    lab.activeTech = normal.id;
    return;
  }

  const nearbyDoctor = s.pawns.find(
    q =>
      q !== p &&
      availableForAssignment(s, q) &&
      q.roles.doctor &&
      q.priorities?.doctor !== 0 &&
      !q.drafted &&
      !q.mentalBreakType &&
      q.job.type !== 'sleep' &&
      q.hp < q.maxHp * 0.8 &&
      Math.hypot(q.x - p.x, q.y - p.y) < 3.6 &&
      hasLineOfSight(s, q.x, q.y, p.x, p.y),
  );
  const residents = s.pawns.filter(q => availableForAssignment(s, q)).length;
  const supply = s.resources.medicine;
  const shortage = supply < residents + 2;
  const medicine = choices.find(t => t.id === 'medicine_craft');

  // A local account can move body armor ahead of the next discretionary
  // study. Urgent care and explicit leader/player selections always take precedence.
  const incident = s.living?.readiness?.report;
  const witness =
    incident &&
    s.gameTime - incident.time <= 720 &&
    s.pawns.find(
      q =>
        q.id === incident.witness &&
        availableForAssignment(s, q) &&
        q.job.type !== 'sleep' &&
        !q.drafted &&
        !q.mentalBreakType &&
        Math.hypot(q.x - p.x, q.y - p.y) < 4 &&
        hasLineOfSight(s, q.x, q.y, p.x, p.y),
    );
  const armory = choices.find(t => t.id === 'armory');
  const leaderFocus = getLeaderResearchFocus(s);
  const hasLeaderFocus = Boolean(leaderFocus && choices.some(t => t.id === leaderFocus));

  const chosen = hasLeaderFocus
    ? normal
    : medicine && (shortage || nearbyDoctor)
      ? medicine
      : witness && armory && s.resources.steel >= 45
        ? armory
        : normal;

  const baselineChoice = choices[0];
  const reprioritized = !hasLeaderFocus && chosen === armory && !!witness && baselineChoice !== armory;
  const changed = reprioritized
    ? witness !== p
    : !hasLeaderFocus && chosen === medicine && !!nearbyDoctor && !shortage && baselineChoice !== medicine;
  const reporter = reprioritized ? witness! : changed ? nearbyDoctor! : p;
  const plan = 'research-' + chosen.id;
  const team = changed ? [p.id, reporter.id] : [p.id];
  const scoredChosen = scored.find(sc => sc.techId === chosen.id);
  const why = reprioritized
    ? 'I saw someone hit. We have steel for armor.'
    : changed
      ? 'I’m hurt. Can we study field care first?'
      : chosen === medicine && shortage
        ? `${supply} medicine left for ${residents} at camp.`
        : scoredChosen?.reason ?? `We can ${purpose[chosen.id]} with more research.`;

  const common = { plan, knownBy: team, x: p.x, y: p.y };
  const fact = emitLiving(s, {
    ...common,
    kind: 'fact',
    actor: reporter.id,
    other: changed ? p.id : undefined,
    text: why,
  });
  lab.activeTech = chosen.id;
  const deferred = choices.find(t => t.id !== chosen.id);
  lab.study = {
    tech: chosen.id,
    decision: emitLiving(s, {
      ...common,
      kind: 'decision',
      actor: p.id,
      choice: chosen.id,
      causes: [fact],
      why,
      other: changed ? reporter.id : undefined,
      alternative: deferred?.name ?? 'Postpone research.',
      text: reprioritized
        ? 'Armor first. Mining can wait.'
        : changed
          ? 'Field care first. The other work can wait.'
          : `Next I’ll study ${chosen.name}.`,
      next: `Finish the study to ${purpose[chosen.id]}.`,
      debate: changed
        ? {
            speakers: team,
            reporter: reporter.id,
            before: baselineChoice.id,
            evidence: fact,
            exchange: why,
            revision: `${baselineChoice.name} deferred for ${chosen.name}`,
          }
        : undefined,
    }),
  };
}

export function finishStudy(s: GameState, p: Pawn, tech: TechId) {
  const study = s.research.study;
  delete s.research.study;
  if (leaderFocusMap.get(s) === tech) {
    leaderFocusMap.delete(s);
  }
  if (!study || study.tech !== tech || !s.research.unlocked[tech]) return;
  emitLiving(s, {
    kind: 'effect',
    action: 'learn',
    plan: 'research-' + tech,
    actor: p.id,
    decision: study.decision,
    before: 'locked',
    after: 'unlocked',
    target: tech,
    x: p.x,
    y: p.y,
    text:
      tech === 'medicine_craft'
        ? 'Field care unlocked. We gained 4 medicine.'
        : `Now we can ${purpose[tech]}.`,
  });
}

