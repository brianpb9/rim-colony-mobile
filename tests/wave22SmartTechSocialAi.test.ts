import {
  acceptLiveAdviceResult,
  adviserContext,
  ALLOWED_LEADER_VOTE_KEYS,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  requestCouncilAdvice,
  VALID_TECH_IDS,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import {
  chooseStudy,
  clearLeaderResearchFocus,
  getLeaderResearchFocus,
  scoreTechChoicesForColony,
  setLeaderResearchFocus,
} from '../src/game/ai/research';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES, TECH_TREE } from '../src/game/constants';
import { addAlert, addThought } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  adjustRelation,
  evaluateColonyInnovationPitch,
  getActiveInspiration,
  INSPIRATION_DURATION_SEC,
  performSocialInteraction,
  selectInspirationKind,
} from '../src/game/social/social';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, Pawn, ResearchState, StructureType, TechId } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

const RAW_TECH_SLUG_RE = /\b(?:medicine_craft|precision_turrets)\b/i;

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 74,
    tenureDays: 10,
  };
}

function makeTestColony(seed = 220401, crewCount = 4): GameState {
  const s = runWithClock({ rng: seed, sequence: 94000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 22 Colony ${seed}`,
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  );

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead);
  while (crew.length < crewCount) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(29 + crew.length, 21, crew.length, 'pistol', used));
  }
  s.pawns = crew.slice(0, crewCount);
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 480;
  s.day = 6;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.raidsDefeated = 0;
  if (s.stats) s.stats.raidersDefeated = 0;
  s.relationships = {};
  Object.assign(s.resources, {
    meal: 36,
    raw_food: 24,
    wood: 180,
    steel: 45,
    stone: 35,
    medicine: 12,
    silver: 160,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        cropGrowth: 0,
        filth: 0,
      });
    }
  }

  const place = (x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) => {
    const maxHp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  };

  for (let y = 18; y <= 23; y++) {
    for (let x = 27; x <= 35; x++) {
      const border = y === 18 || y === 23 || x === 27 || x === 35;
      if (border) {
        if (x === 31 && y === 23) place(x, y, 'door');
        else place(x, y, 'wood_wall');
      } else {
        s.tiles[y][x].structure = { type: 'wood_floor', hp: 50, maxHp: 50 };
      }
    }
  }
  place(29, 20, 'campfire');
  place(33, 20, 'research_bench');
  for (let i = 0; i < Math.min(crewCount, 6); i++) {
    place(28 + i, 19, 'bed');
  }
  for (const [ry, rx] of [[25, 30], [25, 31], [25, 32]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[25][28].blueprint = {
    structure: 'bed',
    progress: 0,
    workRequired: 2.5,
  };

  const baseNames = ['MayorAlden', 'ScholarMira', 'FarmerKael', 'SmithOrin', 'CookTessa', 'MedicSera', 'ScoutJuno'];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: `w22-pawn-${i + 1}`,
      name: baseNames[i % baseNames.length],
      age: 24 + i * 2,
      isYouth: false,
      x: 29.5 + (i % 4) * 0.5,
      y: 20.5 + Math.floor(i / 4) * 0.5,
      mood: 76,
      joy: 76,
      social: 60,
      food: 90,
      rest: 90,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      drafted: false,
      carrying: null,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      speechBubble: null,
      secretTrait: undefined,
      trait: 'Kind',
      isMayor: i === 0,
      weapon: i === 0 ? 'rifle' : 'pistol',
      memories: [],
    });
    if (p.psych) p.psych.stress = 10;
    p.roles = {
      doctor: i === 5,
      builder: true,
      hauler: false,
      researcher: i === 1,
      grower: true,
      cook: true,
      miner: i === 3,
    };
    p.priorities = {
      doctor: i === 5 ? 1 : 0,
      builder: 2,
      hauler: 0,
      researcher: i === 1 ? 1 : 0,
      grower: 2,
      cook: 2,
      miner: i === 3 ? 2 : 0,
    };
    p.skills.construction = 6;
    p.skills.cooking = 6;
    p.skills.growing = 6;
    p.skills.intellectual = i === 1 ? 7 : 2;
    delete p.aim;
  }
  s.mayorId = s.pawns[0].id;
  markGridDirty(s);
  return s;
}

export async function runWave22SmartTechSocialAiTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave22SmartTechSocialAi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Goal-Driven Civilization Tech AI (scoreTechChoicesForColony & chooseStudy)
  // =========================================================================
  {
    // 1A. Food pressure / growing pop >= 5 -> horticulture, then irrigation/milling
    const foodColony = makeTestColony(220402, 6);
    startHandsFree(foodColony);
    foodColony.research.activeTech = null;
    foodColony.resources.meal = 4;
    foodColony.resources.raw_food = 2;
    const foodScores = scoreTechChoicesForColony(foodColony, foodColony.pawns[1]);
    check(
      foodScores.length > 0 && foodScores[0].techId === 'horticulture',
      `Food-pressured 6-person colony scores horticulture #1 (got ${foodScores[0]?.techId})`,
    );
    chooseStudy(foodColony, foodColony.pawns[1]);
    check(
      foodColony.research.activeTech === 'horticulture',
      'chooseStudy selects horticulture under food pressure & pop >= 5',
    );
    const livingFact = foodColony.living?.events.find(
      e => e.kind === 'fact' && e.plan === 'research-horticulture',
    );
    check(
      Boolean(livingFact && livingFact.text.includes('6 mouths') && livingFact.text.includes('Horticulture')),
      `emitLiving records clear human tech reasoning ("${livingFact?.text ?? ''}")`,
    );

    // Once horticulture is unlocked, irrigation / milling step up
    foodColony.research.unlocked.horticulture = true;
    foodColony.research.activeTech = null;
    const tier2FoodScores = scoreTechChoicesForColony(foodColony, foodColony.pawns[1]);
    check(
      tier2FoodScores[0]?.techId === 'irrigation' || tier2FoodScores[0]?.techId === 'milling',
      `After horticulture unlock, food-pressured colony picks irrigation/milling (got ${tier2FoodScores[0]?.techId})`,
    );

    // 1B. Cold biome / winter + coatless colonists -> weaving
    const coldColony = makeTestColony(220403, 4);
    startHandsFree(coldColony);
    coldColony.biome = 'tundra';
    coldColony.season = 'winter';
    coldColony.research.activeTech = null;
    for (const p of coldColony.pawns) p.worn = undefined;
    const coldScores = scoreTechChoicesForColony(coldColony, coldColony.pawns[1]);
    check(
      coldScores[0]?.techId === 'weaving',
      `Tundra winter coatless colony scores weaving #1 (got ${coldScores[0]?.techId})`,
    );
    chooseStudy(coldColony, coldColony.pawns[1]);
    check(
      coldColony.research.activeTech === 'weaving',
      'chooseStudy selects weaving in cold winter conditions',
    );

    // 1C. Combat / unarmed / steel surplus / recent raid -> armory, precision_turrets, metallurgy
    const raidColony = makeTestColony(220404, 4);
    startHandsFree(raidColony);
    raidColony.research.unlocked.electricity = true;
    raidColony.research.activeTech = null;
    raidColony.raidsDefeated = 1;
    raidColony.resources.steel = 110;
    raidColony.pawns[2].weapon = 'fists';
    raidColony.pawns[3].weapon = 'fists';
    const raidScores = scoreTechChoicesForColony(raidColony, raidColony.pawns[1]);
    check(
      raidScores[0]?.techId === 'armory',
      `Post-raid steel-rich colony with unarmed crew scores armory #1 (got ${raidScores[0]?.techId})`,
    );
    // Once armory is unlocked, precision_turrets steps up!
    raidColony.research.unlocked.armory = true;
    const turretScores = scoreTechChoicesForColony(raidColony, raidColony.pawns[1]);
    check(
      turretScores[0]?.techId === 'precision_turrets',
      `Post-raid colony with armory unlocked scores precision_turrets #1 (got ${turretScores[0]?.techId})`,
    );
    // Steel surplus with stonecutting unlocked boosts metallurgy!
    const metalColony = makeTestColony(220405, 4);
    startHandsFree(metalColony);
    metalColony.research.unlocked.electricity = true;
    metalColony.research.unlocked.stonecutting = true;
    metalColony.research.unlocked.armory = true;
    metalColony.research.unlocked.precision_turrets = true;
    metalColony.resources.steel = 120;
    const metalScores = scoreTechChoicesForColony(metalColony, metalColony.pawns[1]);
    check(
      metalScores[0]?.techId === 'metallurgy',
      `Steel-surplus colony with stonecutting unlocked boosts metallurgy #1 (got ${metalScores[0]?.techId})`,
    );

    // 1D. Wounded / low medicine -> medicine_craft & herbalism
    const medColony = makeTestColony(220406, 4);
    startHandsFree(medColony);
    medColony.research.activeTech = null;
    medColony.resources.medicine = 1;
    medColony.pawns[0].hp = Math.floor(medColony.pawns[0].maxHp * 0.45);
    medColony.pawns[2].hp = Math.floor(medColony.pawns[2].maxHp * 0.5);
    const medScores = scoreTechChoicesForColony(medColony, medColony.pawns[1]);
    check(
      medScores[0]?.techId === 'medicine_craft',
      `Wounded colony with 1 medicine scores medicine_craft #1 (got ${medScores[0]?.techId})`,
    );
    medColony.research.unlocked.medicine_craft = true;
    medColony.research.unlocked.horticulture = true;
    const herbScores = scoreTechChoicesForColony(medColony, medColony.pawns[1]);
    check(
      herbScores[0]?.techId === 'herbalism',
      `Wounded low-med colony with medicine_craft unlocked scores herbalism #1 (got ${herbScores[0]?.techId})`,
    );

    // 1E. Mature base with benches -> electricity -> starship
    const matureColony = makeTestColony(220407, 4);
    startHandsFree(matureColony);
    matureColony.research.activeTech = null;
    matureColony.tiles[21][28].structure = { type: 'forge', hp: 120, maxHp: 120 };
    matureColony.tiles[21][30].structure = { type: 'stove', hp: 100, maxHp: 100 };
    matureColony.tiles[21][32].structure = { type: 'sewing_table', hp: 90, maxHp: 90 };
    markGridDirty(matureColony);
    const elecScores = scoreTechChoicesForColony(matureColony, matureColony.pawns[1]);
    check(
      elecScores[0]?.techId === 'electricity' && elecScores[0].factors.includes('mature_benches'),
      `Mature base with benches boosts electricity #1 (got ${elecScores[0]?.techId})`,
    );
    // Unlock 6 techs including electricity & precision_turrets -> starship rises to #1
    for (const id of ['electricity', 'stonecutting', 'armory', 'precision_turrets', 'horticulture', 'weaving'] as TechId[]) {
      matureColony.research.unlocked[id] = true;
    }
    const shipScores = scoreTechChoicesForColony(matureColony, matureColony.pawns[1]);
    check(
      shipScores[0]?.techId === 'starship' && shipScores[0].factors.includes('mature_colony'),
      `Mature 6-tech colony with benches boosts starship #1 (got ${shipScores[0]?.techId})`,
    );

    // 1F. Leader Research Focus override (valid prereqs wins, unmet prereqs ignored)
    const focusColony = makeTestColony(220408, 4);
    startHandsFree(focusColony);
    focusColony.research.activeTech = null;
    (focusColony.research as ResearchState & { leaderResearchFocus?: TechId }).leaderResearchFocus = 'weaving';
    check(getLeaderResearchFocus(focusColony) === 'weaving', 'getLeaderResearchFocus reads state.research.leaderResearchFocus');
    const focusedScores = scoreTechChoicesForColony(focusColony, focusColony.pawns[1]);
    check(
      focusedScores[0]?.techId === 'weaving' && focusedScores[0].factors.includes('leader_focus'),
      'leaderResearchFocus puts valid prereq-met tech at #1',
    );
    // Unmet prereq (starship) is filtered out and never forced
    setLeaderResearchFocus(focusColony, 'starship');
    const lockedFocusScores = scoreTechChoicesForColony(focusColony, focusColony.pawns[1]);
    check(
      !lockedFocusScores.some(x => x.techId === 'starship'),
      'scoreTechChoicesForColony never unlocks or prioritizes prereq-unmet starship',
    );
    clearLeaderResearchFocus(focusColony);

    // Existing active tech is never overwritten by chooseStudy
    focusColony.research.activeTech = 'stonecutting';
    setLeaderResearchFocus(focusColony, 'horticulture');
    chooseStudy(focusColony, focusColony.pawns[1]);
    check(
      focusColony.research.activeTech === 'stonecutting',
      'chooseStudy preserves an existing unfinished activeTech selection',
    );
  }

  // =========================================================================
  // 2. Purposeful Socialization: Eureka Breakthroughs, RimWorld Inspirations & Pitches
  // =========================================================================
  {
    const soc = makeTestColony(220410, 4);
    startHandsFree(soc);
    const scholar = soc.pawns[1]; // Intellectual 7, researcher: true
    const farmer = soc.pawns[2]; // Growing 6, grower: true
    scholar.x = 30.0;
    scholar.y = 20.5;
    farmer.x = 30.5;
    farmer.y = 20.5;
    scholar.mood = 55; // Below inspiration threshold so we isolate Eureka first
    farmer.mood = 55;
    soc.research.activeTech = 'horticulture';
    soc.research.progress.horticulture = 10;

    const beforeRes = { ...soc.resources };
    runWithClock({ rng: 220411, sequence: 1, remainder: 0 }, () => {
      performSocialInteraction(soc, scholar, farmer, addThought, addAlert);
    });
    const afterFirstRp = soc.research.progress.horticulture;
    const gain1 = afterFirstRp - 10;
    check(
      gain1 >= 3 && gain1 <= 6,
      `Eureka Breakthrough grants bounded +3..+6 research progress (got +${gain1})`,
    );
    check(
      soc.resources.wood === beforeRes.wood &&
        soc.resources.steel === beforeRes.steel &&
        soc.resources.meal === beforeRes.meal &&
        soc.resources.medicine === beforeRes.medicine &&
        soc.resources.silver === beforeRes.silver,
      'Eureka Breakthrough spawns ZERO free physical resources',
    );
    check(
      scholar.speechBubble?.icon === '💡' &&
        Boolean(scholar.speechBubble?.text?.includes('Research!')) &&
        !RAW_TECH_SLUG_RE.test(scholar.speechBubble?.text ?? ''),
      `Eureka emits crisp grounded speech bubble ("${scholar.speechBubble?.text ?? ''}")`,
    );
    check(
      Boolean(soc.living?.events.some(e => e.action === 'eureka' && e.actor === scholar.id)),
      'Eureka emits a living event beat for the Drama Ribbon / AI Mind',
    );

    // Daily cooldown blocks a second Eureka on the same day!
    soc.gameTime += 30;
    runWithClock({ rng: 220412, sequence: 2, remainder: 0 }, () => {
      performSocialInteraction(soc, scholar, farmer, addThought, addAlert);
    });
    check(
      soc.research.progress.horticulture === afterFirstRp,
      'Eureka daily cooldown prevents repeated RP farming on the same day',
    );

    // After 1 full game day, Eureka triggers again!
    soc.gameTime += SECONDS_PER_DAY + 5;
    soc.day += 1;
    runWithClock({ rng: 220413, sequence: 3, remainder: 0 }, () => {
      performSocialInteraction(soc, scholar, farmer, addThought, addAlert);
    });
    const gain2 = soc.research.progress.horticulture - afterFirstRp;
    check(
      gain2 >= 3 && gain2 <= 6,
      `Eureka Breakthrough refreshes after 1 game day cooldown (+${gain2})`,
    );

    // 2B. RimWorld-Style Colony Inspiration: mood >= 68 AND opinion >= 15 gates
    const inspColony = makeTestColony(220420, 4);
    startHandsFree(inspColony);
    const [pA, pB] = inspColony.pawns;
    pA.x = 30.0;
    pA.y = 20.5;
    pB.x = 30.5;
    pB.y = 20.5;
    pA.skills.intellectual = 1;
    pA.roles.researcher = false;
    pB.skills.intellectual = 1;
    pB.roles.researcher = false;

    // Gate 1: low mood (60 < 68) even with warm opinion (25) -> NO inspiration
    pA.mood = 60;
    pB.mood = 75;
    adjustRelation(inspColony, pA.id, pB.id, 25, true);
    inspColony.gameTime += 20;
    runWithClock({ rng: 220421, sequence: 1, remainder: 0 }, () => {
      performSocialInteraction(inspColony, pA, pB, addThought, addAlert);
    });
    check(
      !getActiveInspiration(inspColony, pA) && !getActiveInspiration(inspColony, pB),
      'Inspiration blocked when either colonist mood < 68',
    );

    // Gate 2: high mood (80) but cold opinion (5 < 15) -> NO inspiration
    const inspCold = makeTestColony(220422, 4);
    const [cA, cB] = inspCold.pawns;
    cA.mood = 80;
    cB.mood = 80;
    cA.x = 30.0;
    cA.y = 20.5;
    cB.x = 30.5;
    cB.y = 20.5;
    adjustRelation(inspCold, cA.id, cB.id, 5, true);
    inspCold.gameTime += 20;
    runWithClock({ rng: 220423, sequence: 1, remainder: 0 }, () => {
      performSocialInteraction(inspCold, cA, cB, addThought, addAlert);
    });
    check(
      !getActiveInspiration(inspCold, cA) && !getActiveInspiration(inspCold, cB),
      'Inspiration blocked when opinion < 15',
    );

    // Gate 3: high mood (>= 68) AND warm opinion (>= 15) -> triggers real Inspiration!
    pA.mood = 78;
    pB.mood = 74;
    inspColony.gameTime += 20;
    const memCountBefore = pA.memories?.length ?? 0;
    runWithClock({ rng: 220424, sequence: 2, remainder: 0 }, () => {
      performSocialInteraction(inspColony, pA, pB, addThought, addAlert);
    });
    const activeInsp = getActiveInspiration(inspColony, pA);
    check(
      Boolean(
        activeInsp &&
          ['creative_craft', 'research_frenzy', 'master_cook', 'inspired_trade'].includes(activeInsp.kind) &&
          activeInsp.expiresAt === inspColony.gameTime + INSPIRATION_DURATION_SEC,
      ),
      `High mood + warm opinion triggers 1-day RimWorld Inspiration (${activeInsp?.kind ?? 'none'})`,
    );
    check(
      (pA.memories?.length ?? 0) > memCountBefore &&
        Boolean(pA.memories?.some(m => m.summary.includes('inspiration'))),
      'Inspiration records a lasting colonist memory',
    );
    check(
      Boolean(inspColony.living?.events.some(e => e.action === 'inspiration' && e.actor === pA.id)),
      'Inspiration emits a living beat',
    );
    // Max 1 active inspiration per pawn & expires cleanly after 1 game day
    const firstKind = activeInsp!.kind;
    inspColony.gameTime += INSPIRATION_DURATION_SEC + 1;
    check(
      getActiveInspiration(inspColony, pA) === null,
      'Inspiration expires cleanly after 1 game day',
    );
    // Cooldown (2 days) blocks immediate re-trigger on pA right after expiry
    runWithClock({ rng: 220425, sequence: 3, remainder: 0 }, () => {
      performSocialInteraction(inspColony, pA, pB, addThought, addAlert);
    });
    check(
      getActiveInspiration(inspColony, pA) === null,
      `Inspiration cooldown blocks immediate re-trigger on ${pA.name} (was ${firstKind})`,
    );

    // Verify all 4 RimWorld inspiration archetypes map deterministically by skills/traits
    const makeArchetypePawn = (overrides: Partial<Pawn>): Pawn => ({
      ...structuredClone(pA),
      skills: { shooting: 2, melee: 2, construction: 2, mining: 2, growing: 2, cooking: 2, medical: 2, intellectual: 2 },
      roles: { doctor: false, builder: false, hauler: false, researcher: false, grower: false, cook: false, miner: false },
      trait: 'Steadfast',
      origin: { version: 1, profession: 'hand', ambition: 'build', limitation: 'none', reason: 'test', socialSkill: 1 },
      ...overrides,
    });
    check(
      selectInspirationKind(makeArchetypePawn({ roles: { doctor: false, builder: false, hauler: false, researcher: true, grower: false, cook: false, miner: false }, skills: { shooting: 1, melee: 1, construction: 2, mining: 2, growing: 2, cooking: 2, medical: 2, intellectual: 9 } })) === 'research_frenzy',
      'Scholar maps to research_frenzy',
    );
    check(
      selectInspirationKind(makeArchetypePawn({ roles: { doctor: false, builder: false, hauler: false, researcher: false, grower: false, cook: true, miner: false }, skills: { shooting: 1, melee: 1, construction: 2, mining: 2, growing: 2, cooking: 9, medical: 2, intellectual: 2 } })) === 'master_cook',
      'Cook maps to master_cook',
    );
    check(
      selectInspirationKind(makeArchetypePawn({ roles: { doctor: false, builder: true, hauler: false, researcher: false, grower: false, cook: false, miner: false }, skills: { shooting: 1, melee: 1, construction: 9, mining: 4, growing: 2, cooking: 2, medical: 2, intellectual: 2 } })) === 'creative_craft',
      'Builder maps to creative_craft',
    );
    check(
      selectInspirationKind(makeArchetypePawn({ trait: 'Socialite', origin: { version: 1, profession: 'trader', ambition: 'trade', limitation: 'none', reason: 'test', socialSkill: 6 } })) === 'inspired_trade',
      'Socialite negotiator maps to inspired_trade',
    );

    // 2C. Organic Innovation Pitch (pure read-only + concrete bottleneck ideas)
    const kitchenColony = makeTestColony(220430, 7);
    kitchenColony.tiles[21][30].structure = { type: 'stove', hp: 100, maxHp: 100 };
    markGridDirty(kitchenColony);
    const snapBeforePitch = exportCurrentProgress(kitchenColony);
    const stovePitch = evaluateColonyInnovationPitch(kitchenColony, kitchenColony.pawns[4], kitchenColony.pawns[0]);
    check(
      exportCurrentProgress(kitchenColony) === snapBeforePitch,
      'evaluateColonyInnovationPitch is strictly read-only (zero state mutation)',
    );
    check(
      Boolean(stovePitch && stovePitch.category === 'kitchen' && stovePitch.pitch.includes('2nd stove') && stovePitch.pitch.includes('7 mouths')),
      `7-mouth 1-stove colony pitches 2nd stove ("${stovePitch?.pitch ?? ''}")`,
    );

    const winterColony = makeTestColony(220431, 4);
    winterColony.biome = 'tundra';
    winterColony.season = 'winter';
    for (const p of winterColony.pawns) p.worn = undefined;
    const coatPitch = evaluateColonyInnovationPitch(winterColony, winterColony.pawns[0], winterColony.pawns[1]);
    check(
      Boolean(coatPitch && coatPitch.category === 'wardrobe' && coatPitch.pitch.toLowerCase().includes('winter coats')),
      `Tundra winter coatless colony pitches spare winter coats ("${coatPitch?.pitch ?? ''}")`,
    );

    const unarmedColony = makeTestColony(220432, 4);
    unarmedColony.pawns[2].weapon = 'fists';
    unarmedColony.pawns[3].weapon = 'fists';
    const armoryPitch = evaluateColonyInnovationPitch(unarmedColony, unarmedColony.pawns[3], unarmedColony.pawns[0]);
    check(
      Boolean(armoryPitch && armoryPitch.category === 'armory' && armoryPitch.pitch.toLowerCase().includes('armory')),
      `Unarmed colony pitches forging armory weapons ("${armoryPitch?.pitch ?? ''}")`,
    );

    // Evening talk surfaces concrete innovation pitch in speech bubble when Eureka/Inspiration don't claim it
    winterColony.hour = 19;
    winterColony.pawns[0].mood = 55;
    winterColony.pawns[1].mood = 55;
    winterColony.pawns[0].skills.intellectual = 1;
    winterColony.pawns[1].skills.intellectual = 1;
    winterColony.pawns[0].roles.researcher = false;
    winterColony.pawns[1].roles.researcher = false;
    winterColony.pawns[0].x = 30.0;
    winterColony.pawns[0].y = 20.5;
    winterColony.pawns[1].x = 30.5;
    winterColony.pawns[1].y = 20.5;
    runWithClock({ rng: 220433, sequence: 1, remainder: 0 }, () => {
      performSocialInteraction(winterColony, winterColony.pawns[0], winterColony.pawns[1], addThought, addAlert);
    });
    check(
      Boolean(winterColony.pawns[0].speechBubble?.text?.toLowerCase().includes('winter coats')),
      `Evening social talk surfaces concrete innovation pitch bubble ("${winterColony.pawns[0].speechBubble?.text ?? ''}")`,
    );
  }

  // =========================================================================
  // 3. Leader + Crew LLM Tech & Innovation Steering (adviser.ts)
  // =========================================================================
  {
    const fresh = makeTestColony(220440, 4);
    fresh.wardrobe = {
      version: 1,
      fiber: 6,
      cloth: 4,
      serial: 2,
      shelf: [
        { id: 'c1', maker: 'w22-pawn-1', madeFor: 'w22-pawn-2', tint: '#5a7d9a', condition: 100, pattern: 'coat' },
        { id: 'c2', maker: 'w22-pawn-1', madeFor: 'w22-pawn-3', tint: '#8c564b', condition: 100, pattern: 'parka' },
      ],
    };
    fresh.weaponStash = { bow: 2, rifle: 1 };
    fresh.tiles[21][30].structure = { type: 'stove', hp: 100, maxHp: 100 };
    markGridDirty(fresh);
    startHandsFree(fresh);
    fresh.autonomy!.nextCheck = 1e6;

    const beforeSave = exportCurrentProgress(fresh);
    const ctx = adviserContext(fresh);
    const brief = buildColonyBrief(fresh);
    const afterSave = exportCurrentProgress(fresh);

    check(afterSave === beforeSave, 'adviserContext & buildColonyBrief are strictly read-only (zero save mutation)');
    check(
      (fresh as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined &&
        (fresh as GameState & { civicPolitics16?: unknown }).civicPolitics16 === undefined,
      'adviserContext never allocates societyLegacy16 or civicPolitics16 on fresh saves',
    );
    check(
      ctx.tech.active === 'electricity' &&
        ctx.tech.unlockedCount === 0 &&
        ctx.tech.nextOptions.length >= 1 &&
        ctx.tech.nextOptions.every(id => (VALID_TECH_IDS as readonly string[]).includes(id)),
      `civ.tech populates active, unlockedCount, and valid nextOptions (${JSON.stringify(ctx.tech)})`,
    );
    check(
      ctx.depot.coats === 2 &&
        ctx.depot.weapons === 3 &&
        ctx.depot.growTiles === 3 &&
        ctx.depot.stoves === 1,
      `civ.depot accurately reports coats/weapons/growTiles/stoves (${JSON.stringify(ctx.depot)})`,
    );

    const freshJson = JSON.stringify(brief);
    check(
      freshJson.length <= 1600,
      `fresh buildColonyBrief with tech & depot stays <= 1600 chars (${freshJson.length} chars)`,
    );
    for (const p of fresh.pawns) {
      check(
        !freshJson.includes(p.name) && !freshJson.includes(p.id),
        `buildColonyBrief leaks ZERO PII (${p.name} / ${p.id})`,
      );
    }

    // Stress-test <= 1650 char compaction budget with 3 Echo cities + market + contracts + relics + tech + depot!
    const stressed = makeTestColony(220441, 4);
    startHandsFree(stressed);
    stressed.autonomy!.nextCheck = 1e6;
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(stressed, {
        cityId: `echo_w22_city_${i}`,
        cityName: `Horizon Bastion ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w22_${i}`, `Mayor Hara ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 8 + i,
        reserves: { meals: 60, steel: 90, wood: 120, silver: 180 },
        officialRelations: { colony_home: 40 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(stressed);
    generateArtisanContract(stressed, { force: true });
    awardFrontierRelic(stressed, 'archon_solar_lens');
    const stressedBrief = buildColonyBrief(stressed);
    const stressedJson = JSON.stringify(stressedBrief);
    check(
      stressedJson.length <= 1650,
      `stressed buildColonyBrief (3 Echo cities + market + contract + relic + tech + depot) stays <= 1650 chars (${stressedJson.length} chars)`,
    );
    check(
      Boolean(stressedBrief.civ.tech && stressedBrief.civ.depot),
      'stressed buildColonyBrief preserves civ.tech and civ.depot after compaction',
    );

    // 3B. ALLOWED_LEADER_VOTE_KEYS & parseLeaderDirectives validation
    const secret = 'sk-proj-w22SecretTechKey99887766';
    check(ALLOWED_LEADER_VOTE_KEYS.has('research_focus'), 'ALLOWED_LEADER_VOTE_KEYS includes research_focus');
    check(
      parseLeaderDirectives({ research_focus: 'horticulture' }, secret)?.research_focus === 'horticulture',
      'parseLeaderDirectives accepts valid research_focus TechId',
    );
    check(
      parseLeaderDirectives({ research_focus: 'fake_quantum_lasers' }, secret) === undefined,
      'parseLeaderDirectives rejects unknown research_focus cleanly without throwing',
    );
    check(
      parseLeaderDirectives({ research_focus: secret }, secret) === undefined,
      'parseLeaderDirectives rejects secret string in research_focus cleanly without throwing',
    );
    check(
      parseLeaderDirectives({ research_focus: 42 }, secret) === undefined,
      'parseLeaderDirectives rejects non-string research_focus cleanly without throwing',
    );

    // 3C. applyCivDirectives: valid switch, unlocked rejection, unmet prereq rejection
    const execState = makeTestColony(220442, 4);
    startHandsFree(execState);
    execState.autonomy!.nextCheck = 1e6;
    execState.research.activeTech = 'electricity';

    // Reject unmet prereqs (starship requires electricity & precision_turrets)
    const unmetRes = applyCivDirectives(execState, { research_focus: 'starship' }, { secrets: [secret] });
    check(
      !unmetRes.researchFocused &&
        unmetRes.rejected.length > 0 &&
        execState.research.activeTech === 'electricity',
      'applyCivDirectives rejects research_focus with unmet prerequisites without mutating activeTech',
    );

    // Reject already-unlocked tech
    execState.research.unlocked.weaving = true;
    const unlockedRes = applyCivDirectives(execState, { research_focus: 'weaving' }, { secrets: [secret] });
    check(
      !unlockedRes.researchFocused &&
        unlockedRes.rejected.length > 0 &&
        execState.research.activeTech === 'electricity',
      'applyCivDirectives rejects already-unlocked research_focus without mutating activeTech',
    );

    // Accept valid unlockable tech -> switches activeTech, sets 👑 bubble, emits living beat & campNews decree
    const okRes = applyCivDirectives(execState, { research_focus: 'horticulture' }, { secrets: [secret] });
    const leaderPawn = execState.pawns[0];
    check(
      okRes.ok &&
        okRes.researchFocused === 'horticulture' &&
        execState.research.activeTech === 'horticulture' &&
        getCivDirectives(execState)?.researchFocus === 'horticulture',
      'applyCivDirectives switches activeTech and records leader researchFocus on valid research_focus',
    );
    check(
      leaderPawn.speechBubble?.icon === '👑' &&
        Boolean(leaderPawn.speechBubble?.text?.includes('Horticulture')) &&
        !RAW_TECH_SLUG_RE.test(leaderPawn.speechBubble?.text ?? ''),
      `Leader emits 👑 research decree speech bubble ("${leaderPawn.speechBubble?.text ?? ''}")`,
    );
    const newsItems = execState.campNews?.entries ?? [];
    check(
      newsItems.some(n => n.title.includes('Leader Research') && n.text.includes('Horticulture')),
      'applyCivDirectives announces Leader research decree to campNews',
    );

    // 3D. Strict Crew Isolation + Suite 149 exact wording + Suite 108 zero unexecuted mutation + zero secret leaks
    const councilState = makeTestColony(220443, 4);
    startHandsFree(councilState);
    councilState.autonomy!.nextCheck = 1e6;
    councilState.research.activeTech = 'electricity';

    const workBrief = briefFor(councilState);
    const crewProfiles = crewFor(councilState, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Council brief has >= 2 work options & crew profiles');

    const unexecutedBefore = exportCurrentProgress(councilState);
    let observedCrewInstr = '';
    let observedLeaderPrompt = '';
    const poisonedCtx = adviserContext(councilState);
    poisonedCtx.tech.topBottleneck = `leak ${secret}`;

    const vote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: poisonedCtx,
        secretToBlock: secret,
      },
      workBrief,
      crewProfiles,
      async req => {
        if (req.role === 'leader') {
          observedLeaderPrompt = req.prompt;
          return JSON.stringify({
            choice: 0,
            reason: 'Focus harvests and study Horticulture for growing crew.',
            research_focus: 'horticulture',
            strategic_note: 'Prioritize food yield tech before winter.',
          });
        }
        observedCrewInstr = req.instructions;
        // Crew maliciously tries to emit research_focus -> MUST be rejected!
        return JSON.stringify({
          choice: 0,
          reason: 'Ready for shift.',
          research_focus: 'weaving',
        });
      },
    );

    check(
      !observedLeaderPrompt.includes(secret),
      'Poisoned civ.tech.topBottleneck secret is scrubbed before reaching Leader prompt',
    );
    check(
      observedCrewInstr.includes('never emit colony-wide district or quota directives'),
      'Crew instructions preserve exact Suite 149 guardrail wording',
    );
    check(
      vote.directives?.research_focus === 'horticulture' && vote.memberFailed === true,
      'Leader research_focus accepted while Crew attempt to emit research_focus is rejected via strict isolation',
    );
    check(
      exportCurrentProgress(councilState) === unexecutedBefore &&
        councilState.research.activeTech === 'electricity',
      'Suite 108 invariant: unexecuted council advice with research_focus causes ZERO state mutation',
    );

    // Execute via acceptLiveAdviceResult and verify zero secret leaks across feed & campNews
    const applied = acceptLiveAdviceResult(councilState, workBrief, vote.choice, vote.reason, 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: vote.directives,
      secrets: [secret],
    });
    check(
      applied.ok && councilState.research.activeTech === 'horticulture',
      'acceptLiveAdviceResult executes Leader research_focus cleanly',
    );
    const feedJson = JSON.stringify(getCouncilFeed(councilState));
    const newsJson = JSON.stringify(councilState.campNews ?? {});
    const saveJson = exportCurrentProgress(councilState);
    check(
      !feedJson.includes(secret) && !newsJson.includes(secret) && !saveJson.includes(secret),
      'Zero secret leaks in council feed, campNews, or exported colony save',
    );
    check(
      TECH_TREE.every(t => (VALID_TECH_IDS as readonly string[]).includes(t.id)),
      'VALID_TECH_IDS matches full TECH_TREE catalog',
    );
    clearAdvice(councilState);
    clearCouncilFeed(councilState);
  }

  return {
    assertions,
    detail:
      'Wave 22 Smart Tech & Purposeful Social AI: multi-factor scoreTechChoicesForColony across food/cold/combat/medical/mature/leader-focus scenarios, bounded +3..+6 Eureka breakthroughs with daily cooldown & zero freebies, RimWorld Inspirations with mood/opinion/cooldown gates, read-only evaluateColonyInnovationPitch, Leader research_focus parsing/execution/Crew isolation, <=1650 char brief, and zero secret leaks',
  };
}
