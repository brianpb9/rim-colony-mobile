import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import {
  evaluateCivilizationPhase,
  hasActiveBreachRepair,
  stepCivilizationArchitect,
  stepNeighborhood,
  stepSettlementExpansion,
} from '../src/game/ai/neighborhood';
import { focusProject, getBiomePriorityPlan, setPolicy, stepProjects } from '../src/game/ai/projects';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { applyToolAtTile, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { BiomeType, GameState, Structure } from '../src/game/types';

function makeBaseColony(
  biome: BiomeType,
  colonistCount: number,
  seed: number,
  scenario: 'crashlanded' | 'lost_tribe' = 'crashlanded',
  difficulty: 'chill' | 'classic' = 'classic'
): GameState {
  const s = createInitialGameState(
    `CivArch-${biome}-${seed}`,
    biome,
    difficulty,
    scenario,
    generateStartingCrew(scenario, true),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const idx = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-extra-${idx}`,
      name: `Settler ${idx + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 3,
    hour: 10,
    season: biome === 'tundra' ? 'spring' : 'summer',
    gameTime: 260,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  Object.assign(s.resources, {
    wood: 220,
    steel: 160,
    stone: 90,
    meal: colonistCount * 5,
    raw_food: colonistCount * 4,
    medicine: 10,
    silver: 150,
  });

  const terrain = biome === 'desert' ? 'sand' : biome === 'tundra' ? 'dirt' : 'grass';
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain,
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 2][x + 4 + i].terrain = 'grass';
    s.tiles[y + 2][x + 4 + i].zone = 'grow';
  }

  // Place starter dorms covering colonistCount.
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -8 + d * 6;
    const oy = -6;
    for (const c of dorm.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + (i % 3) - 1 + 0.5,
      y: y + Math.floor(i / 3) + 1.5,
      food: 95,
      rest: 95,
      joy: 90,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      mentalBreakUntil: 0,
      weapon: 'rifle',
      hasArmor: true,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
    });
    p.roles.builder = true;
    p.roles.grower = true;
    p.roles.miner = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.grower = 1;
      p.priorities.miner = 1;
    }
  }

  markGridDirty(s);
  return s;
}

function finishBlueprints(s: GameState, builderId: string): number {
  let count = 0;
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = { type: st, hp, maxHp: hp, history: { id: `h-${count}`, builtDay: s.day, builtById: builderId } };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

export function runCivArchitectBiomes18Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`CivArchitectBiomes18 · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Biome-Aware Priority Differentiation (Temperate vs Desert vs Tundra)
  // =========================================================================
  {
    const tempS = makeBaseColony('temperate', 3, 18001);
    const desS = makeBaseColony('desert', 3, 18002);
    desS.season = 'summer';
    desS.hour = 14;
    const tunS = makeBaseColony('tundra', 5, 18003, 'lost_tribe');
    tunS.season = 'spring';
    tunS.hour = 10;

    const pTemp = getBiomePriorityPlan(tempS);
    const pDes = getBiomePriorityPlan(desS);
    const pTun = getBiomePriorityPlan(tunS);

    check(pTemp.biome === 'temperate' && pTemp.thermalFocus === 'balanced', 'Temperate profile balanced');
    check(
      pDes.biome === 'desert' &&
        pDes.thermalFocus === 'cooling' &&
        pDes.extremeHeat &&
        pDes.compactRadius <= 13 &&
        pDes.goalOrder[0] === 'dorm' &&
        pDes.goalOrder.indexOf('farm') < pDes.goalOrder.indexOf('heater'),
      `Desert profile focuses on shaded dorm, food, and cooling (got ${JSON.stringify(pDes)})`
    );
    check(
      pTun.biome === 'tundra' &&
        pTun.thermalFocus === 'heating' &&
        pTun.extremeCold &&
        pTun.woodTargetBuffer >= 100 &&
        pTun.compactRadius <= 12 &&
        pTun.goalOrder[0] === 'campfire' &&
        pTun.goalOrder.indexOf('heater') < pTun.goalOrder.indexOf('farm'),
      `Tundra profile focuses on hearth, shelter, heater, and 100+ wood buffer (got ${JSON.stringify(pTun)})`
    );
    check(
      JSON.stringify(pDes.goalOrder) !== JSON.stringify(pTun.goalOrder) &&
        JSON.stringify(pTun.goalOrder) !== JSON.stringify(pTemp.goalOrder),
      'Biome priority orders are genuinely differentiated across temperate, desert, and tundra'
    );
  }

  // =========================================================================
  // 2. Tundra Cold Timber Unblock (Normal Spring OK, Cold Snap Still Suspended)
  // =========================================================================
  {
    const s = makeBaseColony('tundra', 5, 18004, 'lost_tribe');
    const { x, y } = s.landing!;
    // Remove research_bench and set low wood so colony must chop a nearby tree at distance 8 (outside 5-tile campfire!).
    s.tiles[y + 1][x - 2].structure = null;
    s.resources.wood = 15;
    s.tiles[y][x + 8].natural = 'tree';
    s.tiles[y][x + 8].naturalHp = 30;
    markGridDirty(s);

    startHandsFree(s);
    s.autonomy!.nextCheck = 0;
    stepProjects(s);
    const deskProj = s.autonomy!.projects.find((p) => p.goal === 'desk');
    check(
      !!deskProj &&
        (deskProj.status === 'gathering' || deskProj.status === 'proposed') &&
        !deskProj.blocked &&
        s.tiles[y][x + 8].designation === 'chop',
      `Tundra normal spring unblocks compact nearby timber for desk (status=${deskProj?.status}, blocked=${deskProj?.blocked})`
    );

    // Trigger genuine cold_snap -> must immediately suspend outdoor timber chopping!
    s.weather = { type: 'cold_snap', endsAt: s.gameTime + 200 };
    s.gameTime += 2;
    s.autonomy!.nextCheck = 0;
    stepProjects(s);
    check(
      s.tiles[y][x + 8].designation === 'none' && !!deskProj?.blocked,
      'Tundra cold_snap still suspends outdoor timber routes safely'
    );
    endHandsFree(s);
  }

  // =========================================================================
  // 3. Desert Cooling (Freezer Cooler) & Infirmary Med Bed Under Real Costs
  // =========================================================================
  {
    const s = makeBaseColony('desert', 3, 18005);
    s.hour = 8; // 40C desert summer morning (hot enough for cooling, below 44C extreme heatwave halt)
    const { x, y } = s.landing!;
    // Add an enclosed 4x4 storage/utility room so a solid non-walkable cooler never blocks the dorm doorway.
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        if (dx === 0 || dx === 3 || dy === 0 || dy === 3) {
          const type: Structure['type'] = dy === 3 && dx === 1 ? 'door' : 'wood_wall';
          const hp = STRUCTURES[type].maxHp;
          s.tiles[y - 6 + dy][x + 2 + dx].structure = { type, hp, maxHp: hp };
        }
      }
    }
    s.research.unlocked.electricity = true;
    s.research.unlocked.medicine_craft = true;
    s.tiles[y + 4][x - 4].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 4][x - 3].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 400;
    s.resources.steel = 120;
    s.resources.wood = 140;
    markGridDirty(s);

    startHandsFree(s);
    // Step 1: Should place Infirmary Med Bed indoors first (medicine_craft unlocked, real 15 steel + 12 wood paid).
    const steel0 = s.resources.steel;
    const wood0 = s.resources.wood;
    const placedMed = stepCivilizationArchitect(s);
    const medBp = getColonyIndex(s).blueprints.find((t) => t.blueprint?.structure === 'med_bed');
    check(
      placedMed &&
        !!medBp &&
        s.resources.steel === steel0 - (STRUCTURES.med_bed.cost.steel ?? 0) &&
        s.resources.wood === wood0 - (STRUCTURES.med_bed.cost.wood ?? 0),
      'Desert colony pays exact real cost for indoor Med Bed after Field Medicine unlock'
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s); // records completion effect

    // Step 2: Next tick should place Freezer Cooler indoors (desert heat protection, exact 18 steel paid).
    s.gameTime += 5;
    const steel1 = s.resources.steel;
    const placedCooler = stepCivilizationArchitect(s);
    const coolerBp = getColonyIndex(s).blueprints.find((t) => t.blueprint?.structure === 'cooler');
    check(
      placedCooler && !!coolerBp && s.resources.steel === steel1 - (STRUCTURES.cooler.cost.steel ?? 0),
      'Desert colony pays exact real cost for indoor Freezer Cooler on solar+battery grid'
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);
    check(
      (getColonyIndex(s).structureCounts.med_bed ?? 0) === 1 &&
        (getColonyIndex(s).structureCounts.cooler ?? 0) === 1,
      'Both Med Bed and Freezer Cooler completed cleanly'
    );
    endHandsFree(s);
  }

  // =========================================================================
  // 4. Breached Shelter Wall Repair (5-10 Wood Patch Instead of 139-Wood Dorm)
  // =========================================================================
  {
    const s = makeBaseColony('tundra', 3, 18006);
    const { x, y } = s.landing!;
    // Knock out 2 north wall tiles of the starter dorm (at x-8..x-4, y-6..y-3).
    s.tiles[y - 6][x - 7].structure = null;
    s.tiles[y - 6][x - 6].structure = null;
    markGridDirty(s);
    check(getColonyIndex(s).shelteredBeds === 0 && getColonyIndex(s).totalBeds === 3, '2 breached walls expose all 3 beds');

    startHandsFree(s);
    const woodBefore = s.resources.wood;
    const patched = stepCivilizationArchitect(s);
    check(
      patched &&
        hasActiveBreachRepair(s) &&
        s.resources.wood === woodBefore - 10 &&
        getColonyIndex(s).blueprints.length === 2,
      `Breach repair places exact 2 wood_wall blueprints for 10 wood (woodDelta=${woodBefore - s.resources.wood})`
    );

    // stepProjects must defer creating a redundant 139-wood dorm while breach repair is active!
    s.autonomy!.nextCheck = 0;
    stepProjects(s);
    check(
      !s.autonomy!.projects.some((p) => p.goal === 'dorm'),
      'Projects AI defers duplicate 139-wood dorm while 10-wood breach repair is active'
    );

    // Run real simulation ticks so builders patch the breach and restore shelteredBeds === 3!
    for (let i = 0; i < 600 && getColonyIndex(s).shelteredBeds < 3; i++) {
      stepSimulation(s, 1 / 30);
    }
    stepCivilizationArchitect(s);
    check(
      getColonyIndex(s).shelteredBeds === 3 && !hasActiveBreachRepair(s),
      'Builders physically repair breached wall tiles and restore all 3 sheltered beds'
    );

    // Verify player cancellation veto on breach patch:
    s.tiles[y - 6][x - 5].structure = null;
    markGridDirty(s);
    stepCivilizationArchitect(s);
    const bp = getColonyIndex(s).blueprints[0];
    check(!!bp, 'Second breach detected');
    applyToolAtTile(s, bp.x, bp.y, { category: 'orders', action: 'cancel' }, true);
    stepCivilizationArchitect(s);
    s.gameTime += 10;
    stepCivilizationArchitect(s);
    check(
      getColonyIndex(s).blueprints.length === 0,
      'Cancelled breach repair blueprint is respected and never silently re-placed'
    );
    endHandsFree(s);
  }

  // =========================================================================
  // 5. Zero Trivial Nagging Popups in Autopilot (Packed Starter Dorm Heater Bug)
  // =========================================================================
  {
    const s = makeBaseColony('tundra', 3, 18007);
    const { x, y } = s.landing!;
    s.research.unlocked.electricity = true;
    s.tiles[y + 4][x - 4].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 4][x - 3].structure = { type: 'battery', hp: 100, maxHp: 100 };
    // Pack EVERY interior tile of the starter dorm (x-7..x-5, y-5..y-4) so 0 empty indoor tiles exist!
    for (let dy = -5; dy <= -4; dy++) {
      for (let dx = -7; dx <= -5; dx++) {
        if (!s.tiles[y + dy][x + dx].structure) {
          s.tiles[y + dy][x + dx].structure = { type: 'bed', hp: 90, maxHp: 90 };
        }
      }
    }
    markGridDirty(s);
    activateAutopilot(s);
    s.autonomy!.nextCheck = 0;
    stepProjects(s);

    const naggingHeater = s.autonomy!.projects.find(
      (p) => p.goal === 'heater' && p.status === 'blocked' && !p.paid
    );
    check(!naggingHeater, 'Autopilot NEVER creates a nagging blocked heater card when dorm is packed');
    check(
      focusProject(s)?.blocked !== 'Clear one tile inside a sheltered room.',
      'focusProject never surfaces a nagging room-clearing heater prompt under Autopilot'
    );

    // Even if a legacy save had a blocked delegated heater card, stepProjects clears it silently!
    s.autonomy!.projects.unshift({
      id: 'legacy-heater',
      version: 1,
      goal: 'heater',
      proposerId: s.pawns[0].id,
      ownerId: s.pawns[0].id,
      beneficiaryIds: [s.pawns[0].id],
      reason: 'Could we warm a sheltered room?',
      status: 'blocked',
      blocked: 'Clear one tile inside a sheltered room.',
      sites: [],
      trees: [],
      marked: [],
      cost: { wood: 0, steel: 16 },
      woodLeft: 200,
      target: 0,
      paid: false,
      usedBy: [],
      completed: 0,
      total: 1,
      retryAt: 0,
    });
    s.gameTime += 2;
    s.autonomy!.nextCheck = 0;
    stepProjects(s);
    check(
      !s.autonomy!.projects.some((p) => p.id === 'legacy-heater'),
      'Legacy unpaid nagging heater card is silently retired under Autopilot'
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 6. Multi-Phase Civilization Progression (Camp -> Homestead -> Town -> Frontier Power)
  //    & Day-14 Huge Surplus Spending (979 Wood, 543 Steel, 7 Colonists)
  // =========================================================================
  {
    const s = makeBaseColony('temperate', 7, 18008);
    const { x, y } = s.landing!;
    // Strip table/desk initially to verify Phase 1 (Camp).
    s.tiles[y + 1][x + 2].structure = null;
    s.tiles[y + 1][x - 2].structure = null;
    markGridDirty(s);
    const phase1 = evaluateCivilizationPhase(s);
    check(phase1.phase === 'camp' && phase1.phaseNumber === 1, `Expected Phase 1 Camp (got ${phase1.phase})`);

    // Restore table + desk + shelf -> Phase 2 (Homestead).
    s.tiles[y + 1][x + 2].structure = { type: 'table', hp: 85, maxHp: 85 };
    s.tiles[y + 1][x - 2].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
    s.tiles[y + 1][x + 3].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    markGridDirty(s);
    const phase2 = evaluateCivilizationPhase(s);
    check(phase2.phase === 'homestead' && phase2.phaseNumber === 2, `Expected Phase 2 Homestead (got ${phase2.phase})`);

    // Now simulate the Day 14 huge-surplus Autopilot state (979 wood, 543 steel, 120 stone, 7 colonists)!
    s.day = 14;
    s.gameTime = 1600;
    s.resources.wood = 979;
    s.resources.steel = 543;
    s.resources.stone = 120;
    s.resources.meal = 34;
    s.stats.raidersDefeated = 4;
    s.research.unlocked.electricity = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.metallurgy = true;
    s.research.unlocked.precision_turrets = true;
    s.tiles[y + 4][x - 4].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 4][x - 3].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 4][x + 1].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.tiles[y + 4][x + 3].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.batteryCharge = 500;
    markGridDirty(s);

    const phase3 = evaluateCivilizationPhase(s);
    check(phase3.phase === 'town' && phase3.phaseNumber === 3, `Expected Phase 3 Town (got ${phase3.phase})`);

    // Drive autonomous Civilization Architect + Expansion across multiple build cycles!
    activateAutopilot(s);
    const builtKinds = new Set<string>();
    const woodStart = s.resources.wood;
    const steelStart = s.resources.steel;
    for (let step = 0; step < 18; step++) {
      s.gameTime += 5;
      stepNeighborhood(s);
      for (const bp of getColonyIndex(s).blueprints) {
        if (bp.blueprint) builtKinds.add(bp.blueprint.structure);
      }
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepNeighborhood(s);
      }
    }

    const counts = getColonyIndex(s).structureCounts;
    const phase4 = evaluateCivilizationPhase(s);
    check(
      s.resources.wood < woodStart && s.resources.steel < steelStart,
      'Autopilot actively invests real surplus wood & steel instead of stalling idle'
    );
    check(
      (counts.solar_panel ?? 0) >= 2 && (counts.turret ?? 0) >= 1 && (counts.med_bed ?? 0) >= 1,
      `Surplus town built power redundancy, turret, and clinic (solar=${counts.solar_panel}, turret=${counts.turret}, med_bed=${counts.med_bed})`
    );
    check(
      (counts.forge ?? 0) >= 1 || (counts.horseshoe_pin ?? 0) >= 1 || (counts.lamp ?? 0) >= 1,
      `Surplus town built workshops/amenities (builtKinds=${Array.from(builtKinds).join(',')})`
    );
    check(
      phase4.phase === 'frontier_power' && phase4.phaseNumber === 4,
      `Colony organically graduated to Phase 4 Frontier Power (got ${phase4.phase}, rooms=${phase4.metrics.enclosedRooms})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 7. Combat-Readiness Steel Shield, Milestone Yield & Policy Veto Respect
  // =========================================================================
  {
    // 7A: Combat-Readiness Steel Shield protects steel for rifles when crew is unarmed!
    const s = makeBaseColony('tundra', 5, 18009, 'lost_tribe');
    const { x, y } = s.landing!;
    s.day = 8;
    s.research.unlocked.electricity = true;
    s.research.unlocked.metallurgy = true;
    s.tiles[y + 4][x - 4].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 4][x - 3].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 400;
    for (const p of s.pawns) {
      p.weapon = 'bow';
      p.hasArmor = false;
    }
    s.resources.steel = 55; // Above 30 reserve, but needed by readiness.ts for Bolt Rifles!
    s.resources.wood = 220;
    markGridDirty(s);
    startHandsFree(s);
    stepCivilizationArchitect(s);
    check(
      !getColonyIndex(s).blueprints.some((t) =>
        ['solar_panel', 'lamp', 'forge', 'spike_trap'].includes(t.blueprint?.structure ?? '')
      ) && s.resources.steel === 55,
      'Combat-Readiness Steel Shield prevents stealing rifle steel for lamps/forges/traps/extra solar'
    );
    endHandsFree(s);

    // 7B: Strict Milestone Yield (starship unlocked & reactor unbuilt -> zero discretionary expansion!)
    const m = makeBaseColony('temperate', 5, 18010);
    m.day = 12;
    m.resources.wood = 500;
    m.resources.steel = 300;
    m.research.unlocked.electricity = true;
    m.research.unlocked.starship = true;
    m.research.unlocked.medicine_craft = true;
    markGridDirty(m);
    activateAutopilot(m);
    const evalM = evaluateCivilizationPhase(m);
    const actedM = stepCivilizationArchitect(m);
    const waveM = stepSettlementExpansion(m);
    check(
      evalM.milestoneYielding && !actedM && !waveM && getColonyIndex(m).blueprints.length === 0,
      'Discretionary Civilization Architect & Expansion strictly yield when Ship Reactor milestone is pending'
    );
    stopAutopilot(m);

    // 7C: Policy manual override blocks autonomous placement cleanly.
    const v = makeBaseColony('desert', 3, 18011);
    v.day = 8;
    v.research.unlocked.electricity = true;
    v.research.unlocked.medicine_craft = true;
    setPolicy(v, { mode: 'manual' });
    check(!stepCivilizationArchitect(v) && getColonyIndex(v).blueprints.length === 0, 'Manual policy blocks autonomous architect builds');
  }

  return {
    assertions,
    detail:
      'Biome priority differentiation, tundra cold-timber unblock, desert cooling/clinic, breach wall repair, zero Autopilot heater nag, 4-phase surplus growth, readiness steel shield, and milestone yield.',
  };
}
