import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MAX_RECENT_CATEGORIES,
  NATURAL_DISASTER_CATALOG,
  NATURAL_DISASTER_KINDS,
  THREAT_CATEGORIES,
  THREAT_DIRECTOR_MAX_SAVE_BYTES,
  WILDLIFE_ARCHETYPES,
  computePawnToxicBuildup,
  computeSeismicWallDamage,
  computeThreatEscalationPoints,
  createInitialThreatDirectorState,
  deserializeThreatDirectorState,
  formatEntryModeLabel,
  formatThreatCategoryLabel,
  generateThreatEncounterSpec,
  getActiveDisasterModifiers,
  getBiomeWildlifePool,
  getEligibleThreatCategories,
  getThreatDirectorSaveBytes,
  getThreatDirectorSummary,
  selectNextDynamicThreat,
  serializeThreatDirectorState,
  stepActiveDisaster,
  type NaturalDisasterKind,
  type ThreatCategory,
  type ThreatDirectorContext,
  type ThreatDirectorState,
  type ThreatEncounterSpec,
  type ThreatNeighborContext,
  type ThreatTechEra,
} from '../src/game/systems/dynamicThreatDirector';

const SNAKE_CASE_LEAK_RE = /\b[a-z]{2,}_[a-z]{2,}\b/;

function eraForDay(day: number): ThreatTechEra {
  if (day <= 5) return 'frontier';
  if (day <= 11) return 'masonry';
  if (day <= 17) return 'industrial';
  if (day <= 28) return 'mechanized';
  if (day <= 42) return 'cybernetic';
  return 'orbital';
}

function makeArcContext(
  eventIndex: number,
  biome: 'temperate' | 'desert' | 'tundra' = 'temperate',
  neighbors?: readonly ThreatNeighborContext[]
): ThreatDirectorContext {
  const day = 2 + eventIndex * 2; // Day 2 -> Day 60 across 30 events
  const techEra = eraForDay(day);
  const colonyWealth = Math.round(1800 + eventIndex * 2400 + eventIndex * eventIndex * 35);
  const colonistCount = Math.min(14, 3 + Math.floor(eventIndex / 3));
  const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
  return {
    day,
    colonyWealth,
    colonistCount,
    techEra,
    biome,
    season: seasons[Math.floor(day / 15) % seasons.length],
    difficulty: 'classic',
    directorId: 'kestrel',
    hasRiverOrCoast: true,
    hasWalledPerimeter: day >= 12,
    colonyDefenseScore: Math.floor(day / 3),
    neighbors,
  };
}

export async function runWave36DynamicThreatDirectorModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  let worstCaseBytes = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL: ${label}`);
    }
  };

  // =========================================================================
  // 1. Static Audit: Zero Non-Deterministic Math.random() in Source
  // =========================================================================
  {
    const modulePath = resolve(process.cwd(), 'src/game/systems/dynamicThreatDirector.ts');
    const source = readFileSync(modulePath, 'utf8');
    const forbiddenCall = ['Math', 'random'].join('.');
    check(!source.includes(forbiddenCall), 'dynamicThreatDirector.ts contains ZERO Math.random calls');
    check(THREAT_CATEGORIES.length === 6, 'Exactly 6 escalating ThreatCategory definitions');
    check(NATURAL_DISASTER_KINDS.length === 7, 'Exactly 7 distinct NaturalDisasterKind definitions');
    check(Object.keys(WILDLIFE_ARCHETYPES).length === 5, 'All 5 RimWorld wildlife manhunter packs defined');
  }

  // =========================================================================
  // 2. 30-Event Colony Lifecycle Sequence: Zero Back-to-Back Repetition & Broad Distribution
  // =========================================================================
  {
    const neighbors: ThreatNeighborContext[] = [
      {
        factionId: 'nord_fjord',
        factionName: 'Frostblade Longship Clan',
        archetype: 'viking_clan',
        relation: -55,
        atWar: true,
        rulerName: 'Jarl Sigurd',
        strength: 7,
      },
      {
        factionId: 'crown_valen',
        factionName: 'Valenhold Kingdom',
        archetype: 'feudal_kingdom',
        relation: -60,
        atWar: true,
        rulerName: 'King Edric',
        strength: 8,
      },
      {
        factionId: 'orbit_syndicate',
        factionName: 'Helios Orbital Mercenaries',
        archetype: 'spacer_enclave',
        relation: -45,
        atWar: true,
        rulerName: 'Commander Rhea',
        strength: 9,
      },
    ];

    let state = createInitialThreatDirectorState();
    const history: ThreatEncounterSpec[] = [];
    const counts: Record<ThreatCategory, number> = {
      wildlife_manhunter: 0,
      natural_disaster: 0,
      outlaw_gang: 0,
      viking_longship: 0,
      kingdom_army: 0,
      hightech_spacer_or_mech: 0,
    };

    let backToBackRepeats = 0;
    let withinLast2ViolationsWhenPoolLarge = 0;

    for (let i = 0; i < 30; i++) {
      // Advance 2 game days between events so disasters count down authentically.
      if (i > 0) {
        state = stepActiveDisaster(state, 2.0).state;
      }
      const ctx = makeArcContext(i, 'temperate', neighbors);
      const prevStateSnapshot = JSON.stringify(state);
      const result = selectNextDynamicThreat(state, ctx, 36001 + i * 17);

      // Pure immutability check
      check(
        JSON.stringify(state) === prevStateSnapshot,
        `selectNextDynamicThreat event #${i + 1} does not mutate input state`
      );

      const enc = result.encounter;
      if (history.length >= 1 && history[history.length - 1].category === enc.category) {
        backToBackRepeats += 1;
      }
      if (
        history.length >= 2 &&
        ctx.day >= 6 &&
        !state.activeDisaster &&
        (history[history.length - 1].category === enc.category ||
          history[history.length - 2].category === enc.category)
      ) {
        withinLast2ViolationsWhenPoolLarge += 1;
      }

      // Check early-day pacing (Days 1-5): no Viking/Kingdom/Spacer strikes yet
      if (ctx.day <= 5) {
        check(
          enc.category === 'wildlife_manhunter' ||
            enc.category === 'natural_disaster' ||
            enc.category === 'outlaw_gang',
          `Early Day ${ctx.day} restricts threats to wildlife/mild disaster/outlaw (got ${enc.category})`
        );
        if (enc.category === 'natural_disaster' && enc.disaster) {
          check(
            enc.disaster.kind === 'eclipse' ||
              enc.disaster.kind === 'crop_blight' ||
              enc.disaster.kind === 'flash_wildfire',
            `Early Day ${ctx.day} selects mild early disaster (got ${enc.disaster.kind})`
          );
        }
      }

      // Zero raw snake_case leaks in English headlines/hints/labels
      check(
        !SNAKE_CASE_LEAK_RE.test(enc.chronicleHeadline) &&
          !SNAKE_CASE_LEAK_RE.test(enc.counterplayHint) &&
          !SNAKE_CASE_LEAK_RE.test(enc.archetypeLabel) &&
          !SNAKE_CASE_LEAK_RE.test(enc.categoryLabel) &&
          !SNAKE_CASE_LEAK_RE.test(enc.tacticLabel),
        `Event #${i + 1} (${enc.archetype}) has clean 100% English copy without raw snake_case`
      );

      counts[enc.category] += 1;
      history.push(enc);
      state = result.state;
    }

    check(backToBackRepeats === 0, `ZERO back-to-back category repetitions across 30 events (got ${backToBackRepeats})`);
    check(
      withinLast2ViolationsWhenPoolLarge === 0,
      `ZERO within-last-2 repetitions when mid/late pool allows (got ${withinLast2ViolationsWhenPoolLarge})`
    );

    // Broad distribution across ALL 6 categories!
    check(counts.wildlife_manhunter >= 2, `Broad distribution: wildlife_manhunter >= 2 (got ${counts.wildlife_manhunter})`);
    check(counts.natural_disaster >= 3, `Broad distribution: natural_disaster >= 3 (got ${counts.natural_disaster})`);
    check(counts.outlaw_gang >= 2, `Broad distribution: outlaw_gang >= 2 (got ${counts.outlaw_gang})`);
    check(counts.viking_longship >= 3, `Broad distribution: viking_longship >= 3 (got ${counts.viking_longship})`);
    check(counts.kingdom_army >= 3, `Broad distribution: kingdom_army >= 3 (got ${counts.kingdom_army})`);
    check(
      counts.hightech_spacer_or_mech >= 3,
      `Broad distribution: hightech_spacer_or_mech >= 3 (got ${counts.hightech_spacer_or_mech})`
    );

    // Verify Viking longships all arrive via longship_landing with axes/shields/war horns
    const vikingEvents = history.filter((e) => e.category === 'viking_longship');
    check(
      vikingEvents.every((e) => e.entryMode === 'longship_landing'),
      'Every Viking raid uses entryMode === longship_landing'
    );
    check(
      vikingEvents.every(
        (e) =>
          e.weapons.includes('battle_axe') &&
          e.weapons.includes('heavy_shield') &&
          e.weapons.includes('war_horn') &&
          e.weaponTraits.includes('armor_shatter') &&
          e.objectives.includes('plunder_silver') &&
          e.objectives.includes('abduct_captives')
      ),
      'Viking raids carry battle_axe (armor_shatter), heavy_shield, war_horn, and plunder/captive objectives'
    );
    check(
      vikingEvents.some((e) => e.factionName === 'Frostblade Longship Clan'),
      'Viking raids tie into hostile living-world Viking neighbor'
    );

    // Verify Kingdom armies bring formal tributary demands & disciplined infantry
    const kingdomEvents = history.filter((e) => e.category === 'kingdom_army');
    check(
      kingdomEvents.every(
        (e) =>
          e.tributaryDemand !== null &&
          e.tributaryDemand.silverAmount >= 180 &&
          e.tributaryDemand.ifRefused === 'siege_assault' &&
          e.weapons.includes('heavy_crossbow') &&
          e.weapons.includes('war_banner')
      ),
      'Kingdom armies bring formal tributary demands, heavy_crossbow, and war_banner commander'
    );
    check(
      kingdomEvents.some((e) => e.factionName === 'Valenhold Kingdom' && e.tributaryDemand?.rulerName === 'King Edric'),
      'Kingdom armies tie into hostile living-world Feudal Kingdom neighbor'
    );

    // Verify High-Tech Spacer Drop-Pod strikes AND Rogue Mechanoid Clusters both appear
    const spacerDropPods = history.filter((e) => e.archetype === 'spacer_drop_pod_strike');
    const mechClusters = history.filter((e) => e.archetype === 'rogue_mechanoid_cluster');
    check(spacerDropPods.length >= 1, `High-Tech Spacer Drop-Pod strikes appear (got ${spacerDropPods.length})`);
    check(mechClusters.length >= 1, `Rogue Mechanoid Clusters appear (got ${mechClusters.length})`);
    check(
      spacerDropPods.every(
        (e) =>
          e.entryMode === 'drop_pod' &&
          e.weapons.includes('charge_rifle') &&
          e.weapons.includes('shield_belt')
      ),
      'Spacer drop-pod strikes arrive via drop_pod with charge_rifle and shield_belt'
    );
    check(
      mechClusters.every(
        (e) =>
          e.emiPulse !== null &&
          e.emiPulse.active === true &&
          e.emiPulse.disablesTurretsUntilDestroyed === true &&
          e.armorTier === 'mechanoid_plasteel'
      ),
      'Rogue Mechanoid Clusters deploy armored automatons with active EMI pulse'
    );

    // Verify state counters match dispatched events
    check(state.vikingRaidCount === counts.viking_longship, 'state.vikingRaidCount tracks Viking raids accurately');
    check(state.kingdomInvasionCount === counts.kingdom_army, 'state.kingdomInvasionCount tracks Kingdom invasions');
    check(state.spacerRaidCount === counts.hightech_spacer_or_mech, 'state.spacerRaidCount tracks high-tech strikes');
  }

  // =========================================================================
  // 3. Fixed Late-Game 30-Event Sequence (Strict 2-Step Anti-Repetition)
  // =========================================================================
  {
    let state = createInitialThreatDirectorState();
    const fixedLateCtx: ThreatDirectorContext = {
      day: 24,
      colonyWealth: 32000,
      colonistCount: 9,
      techEra: 'mechanized',
      biome: 'tundra',
      season: 'winter',
      difficulty: 'classic',
      hasRiverOrCoast: true,
      hasWalledPerimeter: true,
      colonyDefenseScore: 10,
    };

    const categories: ThreatCategory[] = [];
    let backToBack = 0;
    let within2 = 0;

    for (let i = 0; i < 30; i++) {
      state = stepActiveDisaster(state, 4.0).state; // clear disaster between draws so full 6-pool is active
      const res = selectNextDynamicThreat(state, fixedLateCtx, 88201 + i * 31);
      const cat = res.category;
      if (categories.length >= 1 && categories[categories.length - 1] === cat) backToBack += 1;
      if (
        categories.length >= 2 &&
        (categories[categories.length - 1] === cat || categories[categories.length - 2] === cat)
      ) {
        within2 += 1;
      }
      categories.push(cat);
      state = res.state;
    }

    const distinctCats = new Set(categories);
    check(backToBack === 0, `Fixed late-game 30 events: ZERO back-to-back repeats (got ${backToBack})`);
    check(within2 === 0, `Fixed late-game 30 events: ZERO within-last-2 repeats (got ${within2})`);
    check(distinctCats.size === 6, `Fixed late-game 30 events hit all 6 categories (got ${distinctCats.size})`);
  }

  // =========================================================================
  // 4. Biome-Specific Wildlife Packs (Tundra vs Desert vs Temperate)
  // =========================================================================
  {
    const tundraPool = getBiomeWildlifePool('tundra').map((w) => w.id);
    const desertPool = getBiomeWildlifePool('desert').map((w) => w.id);
    const temperatePool = getBiomeWildlifePool('temperate').map((w) => w.id);

    check(
      tundraPool.includes('tundra_polar_bear_pack') &&
        tundraPool.includes('mad_wolf_pack') &&
        !tundraPool.includes('feral_boar_herd') &&
        !tundraPool.includes('fleshwolf_swarm'),
      'Tundra wildlife pool contains Polar Bear Pack & Mad Wolf Pack only'
    );
    check(
      desertPool.includes('stalking_cougar') &&
        desertPool.includes('fleshwolf_swarm') &&
        !desertPool.includes('tundra_polar_bear_pack') &&
        !desertPool.includes('feral_boar_herd'),
      'Desert wildlife pool contains Stalking Cougar & Fleshwolf Swarm only'
    );
    check(
      temperatePool.includes('mad_wolf_pack') &&
        temperatePool.includes('feral_boar_herd') &&
        temperatePool.includes('stalking_cougar') &&
        !temperatePool.includes('tundra_polar_bear_pack'),
      'Temperate wildlife pool contains Mad Wolf, Feral Boar & Stalking Cougar (no polar bears)'
    );

    const seenTundra = new Set<string>();
    const seenDesert = new Set<string>();
    const seenTemperate = new Set<string>();

    for (let i = 0; i < 24; i++) {
      const baseCtx = {
        day: 8,
        colonyWealth: 6500,
        colonistCount: 5,
        techEra: 'masonry' as const,
      };
      seenTundra.add(
        generateThreatEncounterSpec('wildlife_manhunter', { ...baseCtx, biome: 'tundra' }, 500 + i * 19).archetype
      );
      seenDesert.add(
        generateThreatEncounterSpec('wildlife_manhunter', { ...baseCtx, biome: 'desert' }, 500 + i * 19).archetype
      );
      seenTemperate.add(
        generateThreatEncounterSpec('wildlife_manhunter', { ...baseCtx, biome: 'temperate' }, 500 + i * 19).archetype
      );
    }

    check(seenTundra.has('tundra_polar_bear_pack'), 'Tundra spawns Tundra Polar Bear Pack');
    check(!seenTundra.has('feral_boar_herd') && !seenTundra.has('fleshwolf_swarm'), 'Tundra never spawns boars/fleshwolves');
    check(seenDesert.has('fleshwolf_swarm') && seenDesert.has('stalking_cougar'), 'Desert spawns Fleshwolf Swarm & Cougar');
    check(!seenDesert.has('tundra_polar_bear_pack') && !seenDesert.has('feral_boar_herd'), 'Desert never spawns polar bears/boars');
    check(seenTemperate.has('feral_boar_herd') && seenTemperate.has('mad_wolf_pack'), 'Temperate spawns Boar Herd & Wolf Pack');
    check(!seenTemperate.has('tundra_polar_bear_pack'), 'Temperate never spawns polar bears');
  }

  // =========================================================================
  // 5. All 7 Natural Disasters, Exact Modifiers, Indoor Toxic Block & Countdown
  // =========================================================================
  {
    const midCtx: ThreatDirectorContext = {
      day: 14,
      colonyWealth: 14000,
      colonistCount: 6,
      techEra: 'industrial',
      biome: 'temperate',
    };

    // Neutral modifiers when no disaster active
    const neutral = getActiveDisasterModifiers(null);
    check(
      !neutral.active &&
        neutral.temperatureDeltaC === 0 &&
        neutral.solarMultiplier === 1 &&
        neutral.outdoorToxicBuildupPerDay === 0 &&
        neutral.cropBlightRisk === 0,
      'Neutral modifiers when activeDisaster is null'
    );

    // Toxic Fallout: outdoor toxic buildup > 0, strictly 0 indoors!
    const toxicSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 901, undefined, {
      forcedDisasterKind: 'toxic_fallout',
    });
    const toxicMods = getActiveDisasterModifiers(toxicSpec.disaster);
    check(toxicSpec.disaster !== null, 'Toxic Fallout generates ActiveDisaster');
    check(
      toxicSpec.disaster!.durationDays >= 1 && toxicSpec.disaster!.durationDays <= 4,
      `Toxic Fallout duration strictly within 1..4 days (got ${toxicSpec.disaster!.durationDays})`
    );
    check(
      toxicMods.active &&
        toxicMods.outdoorToxicBuildupPerDay > 0 &&
        toxicMods.indoorToxicBuildupPerDay === 0 &&
        toxicMods.blockedIndoors === true,
      'Toxic Fallout applies outdoor toxic buildup and blocks indoors'
    );
    check(
      computePawnToxicBuildup(toxicSpec.disaster, 0.5, false) > 0,
      'Outdoor pawn accumulates real toxic buildup during Toxic Fallout'
    );
    check(
      computePawnToxicBuildup(toxicSpec.disaster, 0.5, true) === 0,
      'Indoor pawn receives ZERO toxic buildup during Toxic Fallout'
    );

    // Volcanic Winter: exact -10°C and -45% solar (solarMultiplier === 0.55)
    const volcanicSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 902, undefined, {
      forcedDisasterKind: 'volcanic_winter',
    });
    const volcanicMods = getActiveDisasterModifiers(volcanicSpec.disaster);
    check(volcanicMods.temperatureDeltaC === -10, `Volcanic Winter temperatureDeltaC === -10 (got ${volcanicMods.temperatureDeltaC})`);
    check(volcanicMods.solarMultiplier === 0.55, `Volcanic Winter solarMultiplier === 0.55 (-45% solar, got ${volcanicMods.solarMultiplier})`);

    // Eclipse: exact zero solar midday (solarMultiplier === 0)
    const eclipseSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 903, undefined, {
      forcedDisasterKind: 'eclipse',
    });
    const eclipseMods = getActiveDisasterModifiers(eclipseSpec.disaster);
    check(eclipseMods.solarMultiplier === 0, `Eclipse solarMultiplier === 0 midday (got ${eclipseMods.solarMultiplier})`);

    // Flash Wildfire: ignition & spread risk
    const fireSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 904, undefined, {
      forcedDisasterKind: 'flash_wildfire',
    });
    const fireMods = getActiveDisasterModifiers(fireSpec.disaster);
    check(fireMods.fireIgnitionRisk >= 0.8 && fireMods.fireSpreadMultiplier >= 1.5, 'Flash Wildfire boosts ignition & fire spread');

    // Seismic Tremor: damages timber walls severely vs stone/steel upgrades
    const quakeSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 905, undefined, {
      forcedDisasterKind: 'seismic_tremor',
    });
    const woodDmg = computeSeismicWallDamage(quakeSpec.disaster, 'wood', 100);
    const stoneDmg = computeSeismicWallDamage(quakeSpec.disaster, 'stone', 100);
    const steelDmg = computeSeismicWallDamage(quakeSpec.disaster, 'steel', 100);
    check(
      woodDmg > stoneDmg && stoneDmg > steelDmg && woodDmg >= 30 && steelDmg >= 1,
      `Seismic Tremor damages timber (${woodDmg}) >> stone (${stoneDmg}) > steel (${steelDmg})`
    );

    // Frontier Pox: outbreak risk & medicine requirement
    const poxSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 906, undefined, {
      forcedDisasterKind: 'frontier_pox',
    });
    const poxMods = getActiveDisasterModifiers(poxSpec.disaster);
    check(poxMods.outbreakInfectionRisk >= 0.6 && poxMods.medicineRequiredPerPatient >= 2, 'Frontier Pox demands medicine & triage');

    // Crop Blight: high blight risk
    const blightSpec = generateThreatEncounterSpec('natural_disaster', midCtx, 907, undefined, {
      forcedDisasterKind: 'crop_blight',
    });
    const blightMods = getActiveDisasterModifiers(blightSpec.disaster);
    check(blightMods.cropBlightRisk >= 0.7 && blightMods.cropGrowthMultiplier < 0.5, 'Crop Blight threatens untended crops');

    // Verify all 7 disaster kinds have durations in 1..4 days
    for (const kind of NATURAL_DISASTER_KINDS) {
      const spec = generateThreatEncounterSpec('natural_disaster', midCtx, 950, undefined, {
        forcedDisasterKind: kind as NaturalDisasterKind,
      });
      check(
        spec.disaster !== null &&
          spec.disaster.durationDays >= 1 &&
          spec.disaster.durationDays <= 4 &&
          NATURAL_DISASTER_CATALOG[kind].label.length > 0,
        `Disaster ${kind} generates valid 1..4 day ActiveDisaster`
      );
    }

    // Pure countdown stepping via stepActiveDisaster
    let dState: ThreatDirectorState = {
      ...createInitialThreatDirectorState(),
      activeDisaster: toxicSpec.disaster,
    };
    const origRemaining = dState.activeDisaster!.remainingDays;
    const step1 = stepActiveDisaster(dState, 0.5);
    check(dState.activeDisaster!.remainingDays === origRemaining, 'stepActiveDisaster does not mutate input state');
    check(
      step1.activeDisaster !== null &&
        Math.abs(step1.activeDisaster.remainingDays - (origRemaining - 0.5)) < 0.002 &&
        step1.expiredDisaster === null,
      'stepActiveDisaster decrements remainingDays accurately'
    );
    const stepDone = stepActiveDisaster(step1.state, 5.0);
    check(
      stepDone.activeDisaster === null &&
        stepDone.expiredDisaster !== null &&
        stepDone.expiredDisaster.kind === 'toxic_fallout' &&
        stepDone.modifiers.active === false &&
        stepDone.modifiers.solarMultiplier === 1,
      'stepActiveDisaster expires disaster cleanly and restores neutral modifiers'
    );
  }

  // =========================================================================
  // 6. Real Wealth, Population & Era Escalation (ZERO Enemy Nerfs!)
  // =========================================================================
  {
    const base: ThreatDirectorContext = {
      day: 16,
      colonyWealth: 2000,
      colonistCount: 4,
      techEra: 'frontier',
      biome: 'temperate',
      difficulty: 'classic',
    };

    const ptsW1 = computeThreatEscalationPoints({ ...base, colonyWealth: 2000 });
    const ptsW2 = computeThreatEscalationPoints({ ...base, colonyWealth: 15000 });
    const ptsW3 = computeThreatEscalationPoints({ ...base, colonyWealth: 45000 });
    const ptsW4 = computeThreatEscalationPoints({ ...base, colonyWealth: 95000 });
    check(
      ptsW1 < ptsW2 && ptsW2 < ptsW3 && ptsW3 < ptsW4,
      `Wealth escalation strictly monotonic (${ptsW1} < ${ptsW2} < ${ptsW3} < ${ptsW4})`
    );

    const ptsP1 = computeThreatEscalationPoints({ ...base, colonistCount: 3 });
    const ptsP2 = computeThreatEscalationPoints({ ...base, colonistCount: 7 });
    const ptsP3 = computeThreatEscalationPoints({ ...base, colonistCount: 14 });
    check(
      ptsP1 < ptsP2 && ptsP2 < ptsP3,
      `Population escalation strictly monotonic (${ptsP1} < ${ptsP2} < ${ptsP3})`
    );

    const eras: ThreatTechEra[] = ['frontier', 'masonry', 'industrial', 'mechanized', 'cybernetic', 'orbital'];
    const eraPts = eras.map((techEra) => computeThreatEscalationPoints({ ...base, techEra }));
    let eraStrictlyRising = true;
    for (let i = 1; i < eraPts.length; i++) {
      if (!(eraPts[i] > eraPts[i - 1])) eraStrictlyRising = false;
    }
    check(eraStrictlyRising, `Tech era escalation strictly monotonic (${eraPts.join(' < ')})`);

    const ptsChill = computeThreatEscalationPoints({ ...base, difficulty: 'chill' });
    const ptsClassic = computeThreatEscalationPoints({ ...base, difficulty: 'classic' });
    const ptsMerciless = computeThreatEscalationPoints({ ...base, difficulty: 'merciless' });
    check(
      ptsChill < ptsClassic && ptsClassic < ptsMerciless && ptsChill >= 120,
      `Difficulty scales authentically without gutting threats (${ptsChill} < ${ptsClassic} < ${ptsMerciless})`
    );

    // Encounter power scaling check (ZERO enemy nerfs on rich colonies!)
    const lowWealthCtx: ThreatDirectorContext = {
      day: 20,
      colonyWealth: 3500,
      colonistCount: 4,
      techEra: 'industrial',
      biome: 'temperate',
    };
    const highWealthCtx: ThreatDirectorContext = {
      day: 20,
      colonyWealth: 65000,
      colonistCount: 10,
      techEra: 'orbital',
      biome: 'temperate',
    };

    for (const cat of ['viking_longship', 'kingdom_army', 'hightech_spacer_or_mech', 'outlaw_gang'] as const) {
      const lowSpec = generateThreatEncounterSpec(cat, lowWealthCtx, 777, undefined, {
        forcedSpacerOrMechVariant: 'spacer_drop_pod_strike',
      });
      const highSpec = generateThreatEncounterSpec(cat, highWealthCtx, 777, undefined, {
        forcedSpacerOrMechVariant: 'spacer_drop_pod_strike',
      });
      check(
        highSpec.powerRating > lowSpec.powerRating && highSpec.unitCount >= lowSpec.unitCount,
        `ZERO NERF: ${cat} scales powerRating (${lowSpec.powerRating} -> ${highSpec.powerRating}) & squad (${lowSpec.unitCount} -> ${highSpec.unitCount})`
      );
    }

    // Riverless landlocked eligibility excludes viking_longship cleanly
    const landlockedEligible = getEligibleThreatCategories({
      ...lowWealthCtx,
      hasRiverOrCoast: false,
    });
    check(
      !landlockedEligible.includes('viking_longship'),
      'Landlocked maps without rivers/coasts exclude viking_longship from random deck'
    );
  }

  // =========================================================================
  // 7. Deterministic Parity & Reproducibility Across Identical Seeds
  // =========================================================================
  {
    const runSequence = (seedBase: number) => {
      let s = createInitialThreatDirectorState();
      const out: ThreatEncounterSpec[] = [];
      for (let i = 0; i < 18; i++) {
        s = stepActiveDisaster(s, 2.0).state;
        const r = selectNextDynamicThreat(s, makeArcContext(i, 'desert'), seedBase + i * 13);
        out.push(r.encounter);
        s = r.state;
      }
      return { state: s, encounters: out };
    };

    const runA = runSequence(424242);
    const runB = runSequence(424242);
    const runC = runSequence(999111);

    check(
      JSON.stringify(runA) === JSON.stringify(runB),
      '100% deterministic parity: identical seed produces byte-for-byte identical 18-event arc'
    );
    check(
      JSON.stringify(runA.encounters) !== JSON.stringify(runC.encounters),
      'Distinct seeds generate genuinely varied threat sequences'
    );
  }

  // =========================================================================
  // 8. Compact Serialization (< 4 KB Save Footprint) & Round-Trip Integrity
  // =========================================================================
  {
    let state = createInitialThreatDirectorState();
    for (let i = 0; i < 60; i++) {
      state = stepActiveDisaster(state, 1.5).state;
      const res = selectNextDynamicThreat(state, makeArcContext(i % 30, 'tundra'), 12345 + i * 29);
      state = res.state;
    }

    // Force an active disaster to test worst-case payload size
    const toxic = generateThreatEncounterSpec('natural_disaster', makeArcContext(12, 'tundra'), 555, state, {
      forcedDisasterKind: 'toxic_fallout',
    });
    state = { ...state, activeDisaster: toxic.disaster };

    const raw = serializeThreatDirectorState(state);
    const bytes = getThreatDirectorSaveBytes(state);
    check(
      bytes < THREAT_DIRECTOR_MAX_SAVE_BYTES,
      `Worst-case save payload strictly < 4 KB (got ${bytes} bytes / ${THREAT_DIRECTOR_MAX_SAVE_BYTES} limit)`
    );
    check(
      state.recentCategories.length <= MAX_RECENT_CATEGORIES,
      `recentCategories stays bounded <= ${MAX_RECENT_CATEGORIES} after 60 events (got ${state.recentCategories.length})`
    );

    const restored = deserializeThreatDirectorState(raw);
    check(
      JSON.stringify(restored.recentCategories) === JSON.stringify(state.recentCategories) &&
        restored.threatEscalationPoints === state.threatEscalationPoints &&
        restored.vikingRaidCount === state.vikingRaidCount &&
        restored.kingdomInvasionCount === state.kingdomInvasionCount &&
        restored.spacerRaidCount === state.spacerRaidCount &&
        restored.activeDisaster?.kind === 'toxic_fallout' &&
        restored.activeDisaster?.remainingDays === state.activeDisaster?.remainingDays,
      'Serialize -> Deserialize round-trip preserves all ThreatDirectorState fields cleanly'
    );

    // Malformed JSON resilience (zero crash, zero NaN)
    const recovered = deserializeThreatDirectorState('{broken json');
    check(
      recovered.recentCategories.length === 0 &&
        recovered.activeDisaster === null &&
        Number.isFinite(recovered.threatEscalationPoints),
      'deserializeThreatDirectorState recovers gracefully from corrupted input'
    );

    // Read-only summary & label helpers (100% English, zero snake_case)
    const summary = getThreatDirectorSummary(restored);
    check(
      summary.serializedBytes === bytes &&
        summary.totalThreatsDispatched === 60 &&
        summary.activeDisasterLabel === 'Toxic Fallout' &&
        !SNAKE_CASE_LEAK_RE.test(formatThreatCategoryLabel('viking_longship')) &&
        !SNAKE_CASE_LEAK_RE.test(formatEntryModeLabel('longship_landing')),
      'Read-only ThreatDirectorSummary and label formatters return clean English text'
    );
    worstCaseBytes = bytes;
  }

  // =========================================================================
  // 9. Multi-Seed Stress Test (150 Draws), Disaster Rotation, Edge Rotation & Sapper Adaptation
  // =========================================================================
  {
    const seeds = [10101, 20202, 30303, 40404, 50505];
    const biomes = ['temperate', 'desert', 'tundra'] as const;
    let totalBackToBack = 0;
    let totalEdgeBackToBack = 0;

    for (let sIdx = 0; sIdx < seeds.length; sIdx++) {
      let st = createInitialThreatDirectorState();
      let prevCat: ThreatCategory | null = null;
      let prevEdge: string | null = null;
      const biome = biomes[sIdx % biomes.length];
      const seenCats = new Set<ThreatCategory>();

      for (let i = 0; i < 30; i++) {
        if (i > 0) st = stepActiveDisaster(st, 2.0).state;
        const r = selectNextDynamicThreat(st, makeArcContext(i, biome), seeds[sIdx] + i * 23);
        if (prevCat === r.category) totalBackToBack += 1;
        if (prevEdge === r.encounter.entryEdge) totalEdgeBackToBack += 1;
        prevCat = r.category;
        prevEdge = r.encounter.entryEdge;
        seenCats.add(r.category);
        st = r.state;
      }

      check(
        seenCats.size === 6,
        `Seed ${seeds[sIdx]} (${biome}) visits all 6 ThreatCategory types across 30-event arc (got ${seenCats.size})`
      );
    }

    check(totalBackToBack === 0, `150-draw multi-seed stress test: ZERO back-to-back category repeats (got ${totalBackToBack})`);
    check(totalEdgeBackToBack === 0, `150-draw multi-seed stress test: ZERO back-to-back entry edge repeats (got ${totalEdgeBackToBack})`);

    // Early-game corner case: active disaster on Day 3 with 3-category pool still NEVER repeats back-to-back!
    const earlyCtx: ThreatDirectorContext = {
      day: 3,
      colonyWealth: 2200,
      colonistCount: 3,
      techEra: 'frontier',
      biome: 'temperate',
    };
    const earlyDisaster = generateThreatEncounterSpec('natural_disaster', earlyCtx, 610, undefined, {
      forcedDisasterKind: 'eclipse',
    }).disaster;
    let tightState: ThreatDirectorState = {
      ...createInitialThreatDirectorState(),
      recentCategories: ['outlaw_gang', 'wildlife_manhunter'],
      activeDisaster: earlyDisaster,
    };
    const tightRes = selectNextDynamicThreat(tightState, earlyCtx, 611);
    check(
      tightRes.category === 'outlaw_gang' &&
        tightRes.avoidedCategories.includes('wildlife_manhunter') &&
        tightRes.avoidedCategories.includes('natural_disaster'),
      `Early-game active-disaster tight pool still avoids back-to-back repeat & disaster overlap (picked ${tightRes.category})`
    );

    // Sequential disaster rotation: never repeats same disaster kind back-to-back and hits all 7 kinds
    let disState = createInitialThreatDirectorState();
    const midCtx: ThreatDirectorContext = {
      day: 16,
      colonyWealth: 18000,
      colonistCount: 7,
      techEra: 'industrial',
      biome: 'temperate',
    };
    let prevKind: NaturalDisasterKind | null = null;
    let disasterBackToBack = 0;
    const seenDisasters = new Set<NaturalDisasterKind>();
    for (let i = 0; i < 18; i++) {
      const spec = generateThreatEncounterSpec('natural_disaster', midCtx, 7100 + i * 41, disState);
      const k = spec.disaster!.kind;
      if (prevKind === k) disasterBackToBack += 1;
      prevKind = k;
      seenDisasters.add(k);
      disState = {
        ...disState,
        recentDisasters: [...(disState.recentDisasters ?? []), k].slice(-6),
      };
    }
    check(disasterBackToBack === 0, `18 sequential disasters: ZERO back-to-back disaster kind repeats (got ${disasterBackToBack})`);
    check(seenDisasters.size === 7, `18 sequential disasters rotate across all 7 disaster kinds (got ${seenDisasters.size})`);

    // Walled colony tactical adaptation: Kingdom Army switches to sapper_breach with battering_ram
    const walledKingdom = generateThreatEncounterSpec(
      'kingdom_army',
      {
        day: 20,
        colonyWealth: 28000,
        colonistCount: 8,
        techEra: 'mechanized',
        biome: 'temperate',
        hasWalledPerimeter: true,
        colonyDefenseScore: 12,
      },
      7901
    );
    check(
      walledKingdom.entryMode === 'sapper_breach' && walledKingdom.weapons.includes('battering_ram'),
      'Walled colony prompts Kingdom Army to deploy sapper_breach with battering_ram'
    );
  }

  if (failures.length > 0) {
    return {
      passed: false,
      assertions,
      summary: `${failures.length} failure(s) out of ${assertions} assertions:\n${failures.join('\n')}`,
    };
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (6 escalating RimWorld threat categories, 150-draw multi-seed zero-repetition stress + 30-event colony arc + fixed late-game arc, biome-specific wildlife tundra/desert/temperate, all 7 disasters + Toxic Fallout indoor block + Volcanic Winter -10C/-45% solar + Eclipse 0 solar, Viking longship_landing + Kingdom tributary/sapper siege + Spacer drop_pod + Mechanoid EMI, monotonic zero-nerf wealth/era scaling, 100% deterministic parity / 0 Math.random(), worst-case save ${worstCaseBytes} B < 4 KB)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave36DynamicThreatDirectorModule')) {
  runWave36DynamicThreatDirectorModuleTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave36DynamicThreatDirectorModule]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
