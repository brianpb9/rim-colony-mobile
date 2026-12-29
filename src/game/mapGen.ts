import { surveyLandscape } from './landscape';
import { runWithClock, simulationRandom, simulationId } from './simulation';
import { appearanceSeed, freezeAppearance, type HeroKey } from './character/appearance';
import { mealCast, professions, trainCandidate } from './crew';
import { newAutonomy } from './ai/planTypes';
import { getSteamGeysers } from './colonyIndex';
import {
  EXOPLANET_CATALOG,
  createOffworldMigrationState,
  formatPlainAlienBlueprintName,
  serializeOffworldMigration,
  type ExoplanetId,
  type ExoplanetWorldModifiers,
  type LaunchVesselMode,
  type NewWorldSeedManifest,
  type OffworldMigrationState,
} from './systems/offworldMigration';
import {
  ALIEN_BLUEPRINT_CATALOG,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienBlueprintId,
  type AlienTechAscensionState,
} from './systems/alienTechAscension';
import {
  COLONIST_BACKSTORIES,
  COLONIST_FIRST_NAMES,
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  DIRECTORS,
  HAIR_COLORS,
  HERO_CREW_PRESETS,
  HeroCrewPreset,
  MAP_HEIGHT,
  MAP_WIDTH,
  SCENARIOS,
  SECRET_TRAITS,
  SHIRT_COLORS,
  SKIN_TONES,
  TRAIT_POOL,
} from './constants';
import {
  BiomeType,
  BodyPartSlot,
  BodyPartState,
  CrashPodAnim,
  DifficultyType,
  DirectorId,
  EchoColonyRecord,
  GameAlert,
  GameState,
  GroundItem,
  Pawn,
  PawnLifeStats,
  ScenarioType,
  SkillKey,
  Tile,
  WeaponType,
} from './types';
import { createInitialFactions, createWorldNodes } from './world/livingWorld';
import { prepareLastMeal, remember } from './story/campLife';
import { initFirstLightState } from './story/firstLight';
import { initStoryPrototypes } from './story/earlyPrototypes';

const heroKeys: HeroKey[] = ['lina','bram','dax','raya'];

const BODY_PART_WEIGHTS: Record<BodyPartSlot, number> = {
  head: 0.25,
  torso: 0.4,
  left_arm: 0.22,
  right_arm: 0.22,
  left_leg: 0.25,
  right_leg: 0.25,
};

export function createHealthyBodyParts(maxHp = 100): Record<BodyPartSlot, BodyPartState> {
  const parts = {} as Record<BodyPartSlot, BodyPartState>;
  (Object.keys(BODY_PART_WEIGHTS) as BodyPartSlot[]).forEach((slot) => {
    const partMax = Math.max(15, Math.round(maxHp * BODY_PART_WEIGHTS[slot]));
    parts[slot] = {
      slot,
      hp: partMax,
      maxHp: partMax,
      status: 'healthy',
      bleeding: 0,
      treated: true,
    };
  });
  return parts;
}

export function createInitialLifeStats(joinedDay = 1): PawnLifeStats {
  return {
    joinedDay,
    structuresBuilt: 0,
    mealsCooked: 0,
    raidersDowned: 0,
    alliesRescued: 0,
    patientsTended: 0,
    cropsHarvested: 0,
    tilesMined: 0,
    researchPoints: 0,
    expeditionsReturned: 0,
  };
}

let idCounter = 1;
export function uid(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function createColonist(
  x: number,
  y: number,
  index: number,
  weapon: WeaponType,
  usedNames: Set<string>,
  preset?: HeroCrewPreset
): Pawn {
  const available = COLONIST_FIRST_NAMES.filter((n) => !usedNames.has(n));
  const name =
    preset && !usedNames.has(preset.name)
      ? preset.name
      : available.length > 0
        ? available[Math.floor(simulationRandom() * available.length)]
        : `Settler ${index + 1}`;
  usedNames.add(name);

  const traitObj = preset
    ? { name: preset.trait, desc: preset.traitDesc }
    : TRAIT_POOL[Math.floor(simulationRandom() * TRAIT_POOL.length)];
  const maxHp = traitObj.name === 'Tough' ? 130 : 100;
  const backstory =
    preset?.backstory ?? COLONIST_BACKSTORIES[Math.floor(simulationRandom() * COLONIST_BACKSTORIES.length)];
  const age = preset?.age ?? 20 + Math.floor(simulationRandom() * 28);

  const skills = {
    shooting: 4 + Math.floor(simulationRandom() * 7),
    melee: 3 + Math.floor(simulationRandom() * 7),
    construction: 4 + Math.floor(simulationRandom() * 7),
    mining: 4 + Math.floor(simulationRandom() * 7),
    growing: 4 + Math.floor(simulationRandom() * 7),
    cooking: 3 + Math.floor(simulationRandom() * 7),
    medical: 3 + Math.floor(simulationRandom() * 7),
    intellectual: 4 + Math.floor(simulationRandom() * 7),
  };

  const passions: Record<SkillKey, 0 | 1 | 2> = {
    shooting: 0,
    melee: 0,
    construction: 0,
    mining: 0,
    growing: 0,
    cooking: 0,
    medical: 0,
    intellectual: 0,
  };
  const keys = Object.keys(skills) as SkillKey[];
  const sorted = [...keys].sort((a, b) => skills[b] - skills[a]);
  passions[sorted[0]] = 2; // Burning passion
  passions[sorted[1]] = 1; // Interested
  if (simulationRandom() < 0.65) passions[sorted[2]] = 1;

  const secretRoll =
    simulationRandom() < 0.38
      ? { ...SECRET_TRAITS[Math.floor(simulationRandom() * SECRET_TRAITS.length)], revealed: false }
      : undefined;

  const id = uid('col');
  return {
    id,
    appearanceSeed: appearanceSeed(id),
    heroKey: preset ? heroKeys[HERO_CREW_PRESETS.indexOf(preset)] : undefined,
    name,
    faction: 'colony',
    x,
    y,
    hp: maxHp,
    maxHp,
    bleeding: 0,
    downed: false,
    dead: false,
    backstory,
    age,
    skinColor: preset?.skinColor ?? SKIN_TONES[index % SKIN_TONES.length],
    shirtColor: preset?.shirtColor ?? SHIRT_COLORS[index % SHIRT_COLORS.length],
    hairColor: preset?.hairColor ?? HAIR_COLORS[(index * 2) % HAIR_COLORS.length],
    hatColor: preset?.hatColor,
    bodyParts: createHealthyBodyParts(maxHp),
    lifeStats: createInitialLifeStats(1),
    lastDecisionTrace: [],
    food: 84 + simulationRandom() * 12,
    rest: 86 + simulationRandom() * 12,
    joy: 80 + simulationRandom() * 14,
    social: 76 + simulationRandom() * 16,
    comfort: 75,
    mood: 76,
    targetMood: 76,
    thoughts: [
      {
        id: 'new_colony',
        label: 'Initial optimism',
        moodDelta: 12,
        expiresAt: 240,
      },
    ],
    // The profile already renders arrival from joinedDay and backstory.
    memories: [],
    scars: [],
    mentalBreakUntil: 0,
    trait: traitObj.name,
    traitDesc: traitObj.desc,
    secretTrait: secretRoll,
    skills,
    passions,
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: index !== 0,
      doctor: true,
      hauler: true,
      researcher: index === 1,
    },
    priorities: {
      doctor: index === 2 ? 1 : 2,
      cook: index === 1 ? 1 : index === 0 ? 0 : 2,
      builder: index === 0 ? 1 : 2,
      grower: index === 1 ? 2 : 3,
      miner: index === 2 ? 2 : 3,
      researcher: index === 1 ? 2 : 0,
      hauler: 3,
    },
    schedule: traitObj.name === 'Night Owl' ? 'night_owl' : 'standard',
    weapon,
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    carrying: null,
    facing: 0,
    bobPhase: simulationRandom() * Math.PI * 2,
  };
}

export function createDeer(x: number, y: number): Pawn {
  return {
    id: uid('deer'),
    name: 'Wild Deer',
    faction: 'wildlife',
    x,
    y,
    hp: 45,
    maxHp: 45,
    bleeding: 0,
    downed: false,
    dead: false,
    markedForHunt: false,
    skinColor: '#b47b48',
    shirtColor: '#a16207',
    hairColor: '#713f12',
    food: 100,
    rest: 100,
    mood: 60,
    targetMood: 60,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Wildlife',
    traitDesc: 'Hunt for fresh meat',
    skills: { shooting: 0, melee: 2, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
    roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Grazing' },
    carrying: null,
    facing: 0,
    bobPhase: simulationRandom() * Math.PI * 2,
  };
}

export function generateCandidates(scenario: ScenarioType, count: number, avoid: Pawn[] = []) {
  const def = SCENARIOS.find(s => s.id === scenario)!;
  const used = new Set(avoid.map(p => p.name.trim().toLowerCase()));
  const names = new Set(COLONIST_FIRST_NAMES.filter(n => used.has(n.toLowerCase())));
  const half = Math.floor((def.pawnsCount-1)/2);
  return Array.from({length:count}, (_,i) => {
    const x = Math.floor(MAP_WIDTH/2) + i - half + 0.5;
    const y = Math.floor(MAP_HEIGHT/2) + 2.5;
    const pawn = createColonist(x, y, i, def.weapons[i%def.weapons.length], names);
    pawn.appearanceSeed = Math.floor(simulationRandom()*0x100000000);
    pawn.skinColor = SKIN_TONES[Math.floor(simulationRandom()*SKIN_TONES.length)];
    pawn.hairColor = HAIR_COLORS[Math.floor(simulationRandom()*HAIR_COLORS.length)];
    pawn.hasArmor = !!def.startArmor;
    return trainCandidate(pawn, def.pawnsCount === 1, undefined, true);
  });
}

export function suggestedMealCrew() {
  const crew = generateStartingCrew('crashlanded').map((p,i) =>
    trainCandidate(p, false, professions.find(job => job.id === ['chef','builder','scout'][i])));
  const [chef,mentor,guard] = crew;
  chef.name = 'Nara';
  chef.origin!.mentorId = mentor.id;
  chef.backstory = 'Galley apprentice';
  chef.heroKey = undefined;
  chef.appearanceSeed = 3;
  chef.hairColor = '#984023';
  chef.coatTint = '#4e6245';
  // Give the knife to the poor shot and the rifle to the lookout. Bram can
  // actually teach Cooking (10+) without exceeding the same 16-point cap.
  [chef.weapon,guard.weapon] = [guard.weapon,chef.weapon];
  mentor.skills.melee = 5;
  mentor.skills.cooking = 10;
  return crew;
}

export function generateStartingCrew(
  scenario: ScenarioType = 'crashlanded',
  useHeroPresets = true
): Pawn[] {
  const def = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  if (!useHeroPresets) return generateCandidates(scenario, def.pawnsCount);
  const cx = Math.floor(MAP_WIDTH / 2);
  const cy = Math.floor(MAP_HEIGHT / 2);
  const usedNames = new Set<string>();
  const crew: Pawn[] = [];
  const half = Math.floor((def.pawnsCount - 1) / 2);

  for (let i = 0; i < def.pawnsCount; i++) {
    const weapon = def.weapons[i % def.weapons.length];
    let preset: HeroCrewPreset | undefined;
    if (scenario === 'rich_explorer') preset = HERO_CREW_PRESETS[2];
    else if (scenario === 'naked_brutality') preset = HERO_CREW_PRESETS[0];
    else preset = HERO_CREW_PRESETS[i];
    const col = createColonist(cx + (i - half) + 0.5, cy + 2 + 0.5, i, weapon, usedNames, preset);
    if (def.startArmor) col.hasArmor = true;
    if (scenario === 'rich_explorer') {
      col.skills.shooting = Math.max(col.skills.shooting, 10);
      col.skills.construction = Math.max(col.skills.construction, 9);
      col.skills.intellectual = Math.max(col.skills.intellectual, 9);
      col.skills.medical = Math.max(col.skills.medical, 8);
      col.roles.cook = true;
      col.roles.researcher = true;
      if (col.priorities) {
        col.priorities.cook = 2;
        col.priorities.researcher = 2;
      }
    } else if (scenario === 'naked_brutality') {
      col.skills.growing = Math.max(col.skills.growing, 7);
      col.skills.construction = Math.max(col.skills.construction, 7);
      col.skills.medical = Math.max(col.skills.medical, 7);
      col.roles.cook = true;
      col.roles.researcher = true;
      if (col.priorities) {
        col.priorities.cook = 2;
        col.priorities.researcher = 2;
      }
    } else if (i === 0) {
      col.skills.shooting = Math.max(col.skills.shooting, 9);
      col.skills.construction = Math.max(col.skills.construction, 9);
    } else if (i === 1) {
      col.skills.growing = Math.max(col.skills.growing, 9);
      col.skills.cooking = Math.max(col.skills.cooking, 9);
      col.skills.intellectual = Math.max(col.skills.intellectual, 9);
    } else if (i === 2) {
      col.skills.melee = Math.max(col.skills.melee, 9);
      col.skills.mining = Math.max(col.skills.mining, 9);
      col.skills.medical = Math.max(col.skills.medical, 9);
    } else if (i === 3) {
      col.skills.medical = Math.max(col.skills.medical, 11);
      col.skills.intellectual = Math.max(col.skills.intellectual, 8);
    }
    crew.push(col);
  }
  return crew;
}

export function getStartingResources(scenario: ScenarioType, biome: GameState['biome'], difficulty: GameState['difficulty'], lastMeal = false) {
  const scenDef = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  // Scenario-based starting resources + biome/difficulty balance
  const defaultComponents =
    scenario === 'crashlanded' ? 6 : scenario === 'rich_explorer' ? 10 : 0;
  const res = {
    ...scenDef.startResources,
    component: scenDef.startResources.component ?? defaultComponents,
  };
  if (scenario !== 'naked_brutality') {
    if (biome === 'tundra') res.wood += 20;
    if (biome === 'desert') res.silver += 50;
    if (difficulty === 'chill') {
      res.meal += 4;
      res.medicine += 2;
    }
  }
  if (lastMeal && scenario === 'crashlanded') {
    res.raw_food = 2;
    res.meal = 0;
  }
  return res;
}

export function createInitialGameState(
  colonyName = 'New Horizon',
  biome: GameState['biome'] = 'temperate',
  difficulty: GameState['difficulty'] = 'classic',
  scenario: ScenarioType = 'crashlanded',
  presetCrew?: Pawn[],
  echoColonies?: EchoColonyRecord[],
  firstLightPrototype = false,
  earlyStoryPrototypes = false,
  firstRoof = false,
  lastMeal = false,
  landingSeed?: number
): GameState {
  lastMeal = lastMeal && scenario === 'crashlanded' && !!mealCast(presetCrew ?? []);
  if (lastMeal) {
    firstLightPrototype = false;
    earlyStoryPrototypes = false;
  }
  const useFirstLight = firstLightPrototype === true && scenario === 'crashlanded';
  const scenDef = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  const seed = landingSeed ?? Math.floor(simulationRandom() * 1000000);
  const {w,h,cx,cy,tiles,stock,ruins,deer,name:landform} = surveyLandscape(biome,seed);

  // Starter Campfire (except Naked Brutality!)
  if (scenario !== 'naked_brutality') {
    tiles[cy][cx].structure = {
      type: 'campfire',
      hp: 70,
      maxHp: 70,
    };
  }

  const groundItems:GroundItem[]=[];
  if(scenario!=='naked_brutality'){
    const cargo= [
      ['wood',45],[scenario==='lost_tribe'?'raw_food':'steel',30],['meal',8],['medicine',6],
    ] as const;
    for(const [i,[type,amount]] of cargo.entries()){
      const t=stock[i+3];
      groundItems.push({id:uid('item'),type,amount,x:t.x+.5,y:t.y+.5});
    }
  }
  for (const [i,ruin] of ruins.entries()) {
    const r = {rx:ruin.x, ry:ruin.y, lootType:i===0?'silver' as const:'steel' as const, lootAmt:i===0?55:35};
    if (scenario !== 'naked_brutality') {
      groundItems.push({
        id: uid('ruin_loot'),
        type: r.lootType,
        amount: r.lootAmt,
        x: r.rx + 0.5,
        y: r.ry + 0.5,
      });
      groundItems.push({
        id: uid('ruin_med'),
        type: 'medicine',
        amount: 2,
        x: r.rx - 0.5,
        y: r.ry + 0.5,
      });
    }
  }

  const starterColonists =
    presetCrew && presetCrew.length > 0
      ? presetCrew.map(p => {
          // Supplied pawns also include Echo migrants. Never re-train a veteran
          // or reassign a person by slot when launching a customized party.
          p = structuredClone(p);
          freezeAppearance(p);
          return {
            ...p,
            bodyParts: p.bodyParts ?? createHealthyBodyParts(p.maxHp),
            lifeStats: p.lifeStats ?? createInitialLifeStats(1),
            lastDecisionTrace: p.lastDecisionTrace ?? [],
            lastAiEval: Math.min(0, p.lastAiEval ?? 0),
            idleWaitUntil: Math.min(0, p.idleWaitUntil ?? 0),
            repathCooldown: Math.min(0, p.repathCooldown ?? 0),
            mentalBreakUntil: Math.min(0, p.mentalBreakUntil ?? 0),
            medicalRecoveryUntil: Math.min(0, p.medicalRecoveryUntil ?? 0),
            path: [],
          };
        })
      : generateStartingCrew(scenario);
  starterColonists.forEach((p,i)=>{
    p.x = cx+i-Math.floor((starterColonists.length-1)/2)+.5;
    p.y = cy+2.5;
  });

  const pawns: Pawn[] = [...starterColonists];

  // Animated Orbital Drop Pods streaking down on landing (for pod-entry scenarios!)
  const crashPods: CrashPodAnim[] =
    scenario !== 'lost_tribe'
      ? starterColonists.map((c, idx) => ({
          x: c.x,
          y: c.y,
          startX: c.x - 9 - idx * 1.4,
          startY: c.y - 11 - idx * 0.8,
          progress: 0,
          landed: false,
        }))
      : [];

  // Loyal Starter Frontier Hound
  if (scenDef.hasPet) {
    pawns.push({
      id: uid('pet'),
      name: 'Rex',
      faction: 'pet',
      x: cx - 0.5,
      y: cy + 1.5,
      hp: 75,
      maxHp: 75,
      bleeding: 0,
      downed: false,
      dead: false,
      skinColor: '#d97706',
      shirtColor: '#b45309',
      hairColor: '#78350f',
      food: 100,
      rest: 100,
      mood: 90,
      targetMood: 90,
      thoughts: [],
      mentalBreakUntil: 0,
      trait: 'Loyal Pet',
      traitDesc: 'Nuzzles colonists (+5 Mood)',
      skills: { shooting: 0, melee: 6, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
      roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
      weapon: 'club',
      hasArmor: false,
      drafted: false,
      attackCooldown: 0,
      inCover: false,
      path: [],
      job: { type: 'idle', label: 'Following colonists' },
      carrying: null,
      facing: 0,
      bobPhase: 0,
    });
  }

  for(const {x,y} of deer)pawns.push(createDeer(x+.5,y+.5));

  const res = getStartingResources(scenario, biome, difficulty, lastMeal);
  if (lastMeal) {
    for (let i = groundItems.length - 1; i >= 0; i--) {
      if (groundItems[i].type === 'meal' || groundItems[i].type === 'raw_food') groundItems.splice(i,1);
    }
  }

  // 6 DISTINCT RANDOMIZED DAY-1 OPENING ARRIVAL EVENTS (Zero-Manifest gets pure survival weather/briefing;
  // First Light opt-in prototype opens calmly with Rex & the swiped wrench)
  const openingRoll =
    scenario === 'naked_brutality'
      ? 99
      : useFirstLight
        ? 98
        : firstRoof ? 3 : Math.floor(simulationRandom() * 6);
  const alerts: GameAlert[] = [];
  const eventLog: string[] = [];
  const eventHistory: NonNullable<GameState['eventHistory']> = [];
  let weather: GameState['weather'] = { type: 'clear', endsAt: 99999 };
  let trader: GameState['trader'] = {
    available: false,
    leavesAt: 0,
    name: 'Orbital Bulk Goods',
    stock: {},
    traderSilver: 0,
  };
  let openingEventTitle = 'Orbital Touchdown';

  const recordInitEvent = (
    severity: 'info' | 'good' | 'warn' | 'danger',
    title: string,
    detail: string,
    focusX = cx,
    focusY = cy
  ) => {
    alerts.push({
      id: uid('alert'),
      title,
      detail,
      severity,
      createdAt: 0,
      focusX,
      focusY,
    });
    eventHistory.push({
      id: uid('hist'),
      day: 1,
      hour: 7.5,
      severity,
      title,
      detail,
      focusX,
      focusY,
    });
  };

  if (lastMeal) {
    openingEventTitle = 'The Last Meal';
  } else if (openingRoll === 98) {
    openingEventTitle = 'First Light Touchdown';
    recordInitEvent(
      'info',
      'First Light on Drift-7',
      'The drop-pods cooled in a quiet clearing. Rex already slipped into the grass with a wrench.'
    );
    eventLog.push(`D1 07:30 — First Light: ${starterColonists.length} survivors and Rex touched down in ${colonyName}.`);
  } else if (openingRoll === 99) {
    openingEventTitle = 'Zero-Manifest Drop';
    recordInitEvent(
      'warn',
      'Zero-Manifest Survival',
      'Zero cargo, zero weapons, zero safety net. Chop timber, gather wild berries, and build a shelter before nightfall!'
    );
    eventLog.push(`D1 07:30 — Zero-Manifest: ${starterColonists[0]?.name ?? 'Survivor'} landed empty-handed in ${colonyName}.`);
  } else if (openingRoll === 0) {
    openingEventTitle = 'Escape Pod Survivor';
    const podX = cx + 6 + 0.5;
    const podY = cy - 4 + 0.5;
    const used = new Set(pawns.map((p) => p.name));
    const survivor = createColonist(podX, podY, pawns.length, 'pistol', used);
    survivor.hp = 24;
    survivor.downed = true;
    survivor.bleeding = 0.25;
    if (survivor.bodyParts) {
      survivor.bodyParts.torso.hp = Math.round(survivor.bodyParts.torso.maxHp * 0.35);
      survivor.bodyParts.torso.status = 'wounded';
      survivor.bodyParts.torso.injuryLabel = 'Drop-pod impact trauma';
      survivor.bodyParts.torso.bleeding = 0.25;
      survivor.bodyParts.torso.treated = false;
    }
    survivor.job = { type: 'idle', label: 'Injured Survivor! Needs Rescue' };
    pawns.push(survivor);
    crashPods.push({ x: podX, y: podY, startX: podX - 8, startY: podY - 10, progress: 0, landed: false });
    recordInitEvent(
      'good',
      `Opening: Escape Pod (${survivor.name})!`,
      'Another survivor crashed nearby. Check the rescue route or use a field medkit.',
      podX,
      podY
    );
    eventLog.push(`D1 07:30 — Escape Pod Crash! ${survivor.name} landed injured near ${colonyName}.`);
  } else if (openingRoll === 1) {
    openingEventTitle = 'Ship Chunk Shower';
    const dropX = cx - 6 + 0.5;
    const dropY = cy + 4 + 0.5;
    groundItems.push(
      { id: uid('chunk_st'), type: 'steel', amount: 45, x: dropX, y: dropY },
      { id: uid('chunk_ag'), type: 'silver', amount: 50, x: dropX + 1, y: dropY }
    );
    crashPods.push({ x: dropX, y: dropY, startX: dropX - 7, startY: dropY - 9, progress: 0, landed: false });
    recordInitEvent(
      'good',
      'Opening: Ship Chunk Shower!',
      'Glowing orbital hull debris rained down nearby (+45 Steel, +50 Silver to haul!).',
      dropX,
      dropY
    );
    eventLog.push(`D1 07:30 — Ship Chunk Shower dropped +45 Steel & +50 Silver nearby.`);
  } else if (openingRoll === 2) {
    openingEventTitle = 'Passing Orbital Trader';
    trader = {
      available: true,
      leavesAt: 110,
      name: 'Drift Starfarer Guild',
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK },
      traderSilver: DEFAULT_TRADER_SILVER,
      visitId: uid('trv'),
    };
    recordInitEvent(
      'good',
      'Opening: Orbital Trader Overhead!',
      'Drift Starfarer Guild picked up your distress beacon! Open Trade for Day-1 supplies.'
    );
    eventLog.push(`D1 07:30 — Drift Starfarer Guild hailed ${colonyName} upon touchdown.`);
  } else if (openingRoll === 3) {
    openingEventTitle = 'Wild Fruit Sprout';
    const gx = cx + 6;
    const gy = cy + 4;
    groundItems.push({ id: uid('ambrosia'), type: 'raw_food', amount: 20, x: gx + 0.5, y: gy + 0.5 });
    for (const c of starterColonists) {
      c.thoughts.push({ id: 'bountiful_land', label: 'Bountiful landing', moodDelta: 6, expiresAt: 180 });
    }
    recordInitEvent(
      'good',
      'Opening: Frontier Fruit Grove!',
      'Lush wild fruit sprouted nearby (+20 Food & +6 Colony Mood!).',
      gx,
      gy
    );
    eventLog.push(`D1 07:30 — Wild Fruit Grove discovered near camp (+20 Food, +6 Mood).`);
  } else if (openingRoll === 4) {
    openingEventTitle = 'Spring Rainfront';
    weather = { type: 'rain', endsAt: 75 };
    recordInitEvent(
      'info',
      'Opening: Spring Rainfront!',
      'Gentle rain greets your landing — rice crops grow 40% faster while it falls!'
    );
    eventLog.push(`D1 07:30 — Gentle Spring Rainfront welcomed ${colonyName} (+40% crop speed).`);
  } else {
    openingEventTitle = 'Ancient Cache Signal';
    const sx = cx - 6 + 0.5;
    const sy = cy - 4 + 0.5;
    groundItems.push(
      { id: uid('cache_med'), type: 'medicine', amount: 4, x: sx, y: sy },
      { id: uid('cache_meal'), type: 'meal', amount: 6, x: sx + 1, y: sy }
    );
    recordInitEvent(
      'good',
      'Opening: Ancient Distress Cache!',
      'Your scanner pinpointed emergency rations & medkits nearby (+6 Meals, +4 Meds)!',
      sx,
      sy
    );
    eventLog.push(`D1 07:30 — Ancient Distress Cache located near camp (+6 Meals, +4 Meds).`);
  }

  eventLog.push(
    `D1 07:30 — ${scenDef.name}: ${starterColonists.length} colonist${starterColonists.length > 1 ? 's' : ''} landed in ${colonyName}.`
  );

  const startStash: Partial<Record<WeaponType, number>> =
    scenario === 'naked_brutality'
      ? {}
      : scenario === 'lost_tribe'
        ? { club: 1, bow: 1 }
        : { knife: 1, pistol: 1 };

  const matchedDirector = DIRECTORS.find((d) => d.difficulty === difficulty) ?? DIRECTORS[1];
  const directorId: DirectorId = matchedDirector.id;
  const colonyId = `col_${Date.now().toString(36)}_${seed.toString(36)}`;

  const worldNodes = createWorldNodes(echoColonies);
  if (useFirstLight && worldNodes.length > 0) {
    let revealedOne = false;
    for (const node of worldNodes) {
      if (node.id === 'node_signal_404') {
        node.discovered = true;
        revealedOne = true;
      } else {
        node.discovered = false;
      }
    }
    if (!revealedOne) {
      const closestSignal = worldNodes.find((n) => n.kind === 'signal') ?? worldNodes[0];
      if (closestSignal) closestSignal.discovered = true;
    }
  }

  const state: GameState = {
    version: 3,
    colonyId,
    saveRevision: 1,
    colonyName,
    scenario,
    openingEventTitle,
    biome,
    difficulty,
    directorId,
    season: 'spring',
    year: 1,
    gridVersion: 1,
    width: w,
    height: h,
    tiles,
    pawns,
    groundItems,
    projectiles: [],
    particles: [],
    decals: [],
    floatingTexts: [],
    crashPods,
    screenShake: crashPods.length > 0 ? 6 : 0,
    resources: res,
    weaponStash: startStash,
    batteryCharge: 0,
    relationships: {},
    factions: createInitialFactions(echoColonies),
    worldNodes,
    activeExpeditions: [],
    worldNews: useFirstLight
      ? ['Day 1: Touchdown on Drift-7. Short-range receiver picks up a faint pulse beyond the treeline.']
      : [`Day 1: Frontier radio online. Signal 404 detected in the north-west sector!`],
    marketMultipliers: { wood: 1, stone: 1, meal: 1, steel: 1, medicine: 1 },
    activeEdict: 'balanced',
    mayorId: null,
    exiledNames: [],
    echoColonies: echoColonies ? [...echoColonies] : [],
    timelapseFrames: [],
    directorState: {
      directorId,
      tension: 10,
      lastThreatAt: 0,
      lastGoodAt: 0,
      lastMajorThreatDay: 0,
      playerDefenseScore: 1,
      manInBlackTriggered: false,
      raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
    },
    autoRebuild: true,
    autoFastNight: false,
    manInBlackTriggered: false,
    lastPlayedRealTime: Date.now(),
    pauseReason: null,
    pauseDetail: undefined,
    lastActiveSpeed: 1,
    alerts,
    eventLog,
    eventHistory,
    resourceFlowSamples: [{ day: 1, hour: 7.5, resources: { ...res } }],
    memorials: [],
    discoveryFlags: {},
    undoStack: [],
    owedLifeArc: null,
    firstLight: null,
    hudPrefs: { reducedMotion: false, noShake: false, noHaptics: false, lowPerf: false },
    pendingEvent: null,
    autonomy: newAutonomy('ask'),
    pendingSuggestion: null,
    pendingRaidNegotiation: null,
    gameTime: 0,
    day: 1,
    hour: 7.5,
    speed: 1,
    weather,
    research: {
      activeTech: 'electricity',
      progress: {
        electricity: 0,
        stonecutting: 0,
        armory: 0,
        medicine_craft: 0,
        precision_turrets: 0,
        starship: 0,
        weaving: 0, horticulture: 0, irrigation: 0, milling: 0, metallurgy: 0, herbalism: 0,
      },
      unlocked: {
        electricity: false,
        stonecutting: false,
        armory: false,
        medicine_craft: false,
        precision_turrets: false,
        starship: false,
        weaving: false, horticulture: false, irrigation: false, milling: false, metallurgy: false, herbalism: false,
      },
    },
    trader,
    shipLaunch: {
      active: false,
      progress: 0,
      nextWaveAt: 0,
      wavesSpawned: 0,
    },
    mapSeed: seed,
    landing: {x:cx,y:cy,landform},
    simulation: firstRoof ? { rng: seed, sequence: 0, remainder: 0 } : undefined,
    nextEventAt: lastMeal || firstRoof ? 210 : useFirstLight ? 180 : 70,
    raidsDefeated: 0,
    gameOver: false,
    victory: false,
    stats: {
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDefeated: 0,
      animalsHunted: 0,
      expeditionsCompleted: 0,
      weddingsHeld: 0,
    },
  };

  if (useFirstLight) {
    initFirstLightState(state);
  }
  initStoryPrototypes(state, earlyStoryPrototypes, seed);
  if (lastMeal) prepareLastMeal(state);
  // The link comes from the editor. Keep it on every start, even when
  // the chef's special supper scene is disabled. Never infer from a name.
  for (const student of state.pawns) {
    const id = student.origin?.mentorId;
    if (!id || student.faction !== 'colony' || id === student.id) continue;
    const teacher = state.pawns.find(p => p.id === id && p.faction === 'colony');
    if (!teacher) continue;
    const arc = state.campLife?.arc;
    if (arc && arc.cook === student.id && arc.patient === id) continue;
    const lesson = 'life-mentor-' + student.id;
    remember(state, student, teacher, lesson, teacher.name + ' was my mentor before we landed.', 8);
    remember(state, teacher, student, lesson, 'I taught ' + student.name + ' before we landed.', 6);
  }

  return state;
}

// ============================================================================
// Wave 51 Track 1 — Real Playable New-World Exoplanet Colony Engine
//
// Deterministic (0 unseeded RNG, 0 runtime-bridge imports), zero-freebie
// playable Day-1 World #2+ Exoplanet colony builder with authentic planetary
// terrain/world modifiers, Interstellar Legacy carryover, compact persistence
// (< 450 B activeExoplanet, < 1.4 KB offworld), and pure read-only profile
// inspection. Ordinary World #1 createInitialGameState stays 100% unchanged.
// ============================================================================

const NEW_WORLD_MAX_FOUNDERS = 6;
const NEW_WORLD_MAX_ANDROIDS = 3;
const NEW_WORLD_MAX_BOOKS = 8;
const NEW_WORLD_MAX_BLUEPRINTS = 14;
const NEW_WORLD_ACTIVE_PROFILE_MAX_BYTES = 450;
const NEW_WORLD_OFFWORLD_MAX_BYTES = 1380;
const NEW_WORLD_ALIEN_ASCENSION_MAX_BYTES = 490;
const VERDANT_GAIA_RICH_SOIL_TARGET = 14;
const CRYSTALLINE_FORGE_GEOTHERMAL_SPOTS = 2;
const CRYSTALLINE_FORGE_ORE_TARGET = 10;
const ARCHON_PRIME_RUIN_SITES = 2;

export interface ActiveExoplanetProfile {
  id: ExoplanetId;
  name: string;
  worldNumber: number;
  dynastyName: string;
  vesselMode: Exclude<LaunchVesselMode, 'none'>;
  originColonyName: string;
  modifiers: ExoplanetWorldModifiers;
  booksCarried: number;
  blueprintsCarried: number;
  foundersCarried: number;
  androidsCarried: number;
  geo?: Array<[number, number]>;
}

export interface CompactExoplanetAlienTechCarryover {
  v: 1;
  decodedBlueprints: string[];
  xenoAndroids: Array<{ id: string; name: string; chassisTier: string }>;
  archonSignalResonance: number;
  archonRuinSites?: Array<[number, number]>;
}

export interface CompactExoplanetOffworldEnvelope {
  v: 1;
  d: number;
  p: Record<string, unknown>;
}

export interface CompactExoplanetAlienAscensionEnvelope {
  v: 1;
  d: number;
  p: Record<string, unknown>;
}

export type ExoplanetNewWorldManifestInput = Omit<
  NewWorldSeedManifest,
  'decodedAlienBlueprints'
> & {
  decodedAlienBlueprints?: readonly string[];
  /** Optional manifest alias for carried decoded alien blueprints. */
  carriedAlienBlueprints?: readonly string[];
};

export interface CreateExoplanetNewWorldOptions {
  difficulty?: DifficultyType;
  colonyName?: string;
  originColonyName?: string;
}

interface ExoplanetAugmentedGameState extends GameState {
  livingExpansion?: {
    version: number;
    lastExpansionDay: number;
    activeExoplanet?: ActiveExoplanetProfile;
    offworld?: CompactExoplanetOffworldEnvelope;
    alienTech?: CompactExoplanetAlienTechCarryover;
    alienAscension?: CompactExoplanetAlienAscensionEnvelope;
    [key: string]: unknown;
  };
}

const EXOPLANET_ID_ALIASES: Readonly<Record<string, ExoplanetId>> = {
  verdant_gaia: 'verdant_gaia',
  verdant_gaia_iv: 'verdant_gaia',
  crystalline_forge: 'crystalline_forge',
  crystalline_forge_ix: 'crystalline_forge',
  archon_relic_world: 'archon_relic_world',
  archon_prime: 'archon_relic_world',
  crimson_frontier: 'crimson_frontier',
};

const ALIEN_BLUEPRINT_ID_ALIASES: Readonly<Record<string, AlienBlueprintId>> = {
  plasma_lance: 'phase_lance_rifle',
  phase_lance: 'phase_lance_rifle',
  plasma_lance_rifle: 'phase_lance_rifle',
  xeno_forge: 'phase_lance_rifle',
  xeno_forge_foundry: 'phase_lance_rifle',

  singularity_cannon: 'singularity_arc_cannon',
  arc_cannon: 'singularity_arc_cannon',

  plasma_glaive: 'plasma_edge_glaive',
  phase_glaive: 'plasma_edge_glaive',
  edge_glaive: 'plasma_edge_glaive',

  phase_exo_armor: 'adaptive_phase_exo_armor',
  adaptive_exo_armor: 'adaptive_phase_exo_armor',
  exo_armor: 'adaptive_phase_exo_armor',
  phase_armor: 'adaptive_phase_exo_armor',

  android_chassis: 'xeno_android_chassis',
  android_cradle: 'xeno_android_chassis',
  android_ascension_cradle: 'xeno_android_chassis',
  xeno_android: 'xeno_android_chassis',

  grav_pad: 'anti_grav_skimmer',
  anti_grav_skimmer_pad: 'anti_grav_skimmer',
  grav_skimmer: 'anti_grav_skimmer',
  skimmer: 'anti_grav_skimmer',

  phase_gate: 'phase_gate_teleporter',
  teleporter: 'phase_gate_teleporter',

  xeno_gravship: 'xeno_drive_gravship',
  gravship: 'xeno_drive_gravship',

  dream_dome: 'holographic_dream_dome',
  holographic_dome: 'holographic_dream_dome',

  zero_g: 'zero_g_arena',
  zero_g_chamber: 'zero_g_arena',

  empathic_spire: 'empathic_resonance_spire',
  resonance_spire: 'empathic_resonance_spire',
  xeno_lab: 'empathic_resonance_spire',
  xeno_decoding_lab: 'empathic_resonance_spire',

  zero_point_reactor: 'zero_point_generator',
  zero_point_gen: 'zero_point_generator',
  zero_point: 'zero_point_generator',

  bio_wall: 'bio_alloy_wall',
  bio_alloy: 'bio_alloy_wall',
  bio_alloy_citadel_wall: 'bio_alloy_wall',

  synth_kitchen: 'molecular_synth_kitchen',
  molecular_kitchen: 'molecular_synth_kitchen',
};

const VALID_BIOMES: ReadonlySet<BiomeType> = new Set<BiomeType>(['temperate', 'desert', 'tundra']);

const VESSEL_PLAIN_LABELS: Readonly<Record<Exclude<LaunchVesselMode, 'none'>, string>> = {
  modular_starship: 'Modular Starship',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  dual_fleet: 'Modular Starship and Xeno-Drive Gravship Fleet',
};

function resolveCanonicalExoplanetId(rawId: unknown): ExoplanetId | null {
  if (typeof rawId !== 'string') return null;
  const key = rawId.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXOPLANET_ID_ALIASES, key)
    ? EXOPLANET_ID_ALIASES[key]
    : null;
}

export function resolveCanonicalAlienBlueprintId(rawId: unknown): AlienBlueprintId | null {
  if (typeof rawId !== 'string') return null;
  const key = rawId
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(ALIEN_BLUEPRINT_CATALOG, key)) {
    return key as AlienBlueprintId;
  }
  if (Object.prototype.hasOwnProperty.call(ALIEN_BLUEPRINT_ID_ALIASES, key)) {
    return ALIEN_BLUEPRINT_ID_ALIASES[key];
  }
  return null;
}

function resolveValidVesselMode(rawMode: unknown): Exclude<LaunchVesselMode, 'none'> {
  if (rawMode === 'xeno_drive_gravship' || rawMode === 'dual_fleet' || rawMode === 'modular_starship') {
    return rawMode;
  }
  return 'modular_starship';
}

function normalizeExoSeed(seed: number): number {
  const n = typeof seed === 'number' && Number.isFinite(seed) ? Math.trunc(seed) : 5101;
  return (n >>> 0) || 5101;
}

function exoHash32(seed: number, ...parts: readonly (number | string)[]): number {
  let h = (normalizeExoSeed(seed) ^ 0x811c9dc5) >>> 0;
  for (const part of parts) {
    if (typeof part === 'number') {
      const n = Math.trunc(part) >>> 0;
      h ^= n & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= (n >>> 16) & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= (n >>> 24) & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
    } else {
      for (let i = 0; i < part.length; i += 1) {
        h ^= part.charCodeAt(i) & 0xff;
        h = Math.imul(h, 16777619) >>> 0;
      }
      h ^= 0xff;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

function sanitizeExoPlainEnglish(text: unknown, fallback: string, maxLen: number): string {
  if (typeof text !== 'string') return fallback;
  const cleaned = text
    .replace(/_/g, ' ')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen).trim() || fallback;
}

function sanitizeExoIdentifier(text: unknown, fallback: string, maxLen: number): string {
  if (typeof text !== 'string') return fallback;
  const cleaned = text
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function clampFiniteInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.max(min, Math.min(max, num));
}

function clampFiniteNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, Math.round(num * 100) / 100));
}

function matchFounderSpecialtySkill(specialty: string | undefined, seed: number, idx: number): SkillKey {
  const text = (specialty ?? '').toLowerCase();
  if (/research|science|intellect|xeno|scholar|decode|tech/.test(text)) return 'intellectual';
  if (/defense|shoot|marksman|marshal|sniper|combat|security|tactic/.test(text)) return 'shooting';
  if (/melee|warden|guard|brawl|blade|vanguard/.test(text)) return 'melee';
  if (/build|architect|engineer|construct|smith|craft|forge/.test(text)) return 'construction';
  if (/mine|geolog|quarry|excavat|ore|drill/.test(text)) return 'mining';
  if (/farm|grow|botan|agricult|harvest|flora|garden/.test(text)) return 'growing';
  if (/cook|chef|galley|culinar|kitchen|brew/.test(text)) return 'cooking';
  if (/medic|doctor|surgeon|heal|triage|nurse/.test(text)) return 'medical';
  const keys: readonly SkillKey[] = [
    'shooting',
    'construction',
    'growing',
    'mining',
    'intellectual',
    'medical',
    'cooking',
    'melee',
  ];
  return keys[exoHash32(seed, 'founder_skill', idx) % keys.length];
}

function buildOccupiedTileSet(state: GameState): Set<number> {
  const occupied = new Set<number>();
  const w = state.width;
  for (const p of state.pawns) {
    const px = Math.floor(p.x);
    const py = Math.floor(p.y);
    if (px >= 0 && py >= 0 && px < w && py < state.height) {
      occupied.add(py * w + px);
    }
  }
  for (const item of state.groundItems) {
    const ix = Math.floor(item.x);
    const iy = Math.floor(item.y);
    if (ix >= 0 && iy >= 0 && ix < w && iy < state.height) {
      occupied.add(iy * w + ix);
    }
  }
  return occupied;
}

function findSafeLandingSpot(
  state: GameState,
  preferredX: number,
  preferredY: number,
  usedKeys: Set<number>
): { x: number; y: number } {
  const w = state.width;
  const h = state.height;
  const tryCoord = (tx: number, ty: number): boolean => {
    if (tx < 2 || ty < 2 || tx >= w - 2 || ty >= h - 2) return false;
    const key = ty * w + tx;
    if (usedKeys.has(key)) return false;
    const tile = state.tiles[ty]?.[tx];
    if (!tile || tile.terrain === 'water') return false;
    if (tile.structure || tile.natural === 'rock' || tile.natural === 'steel_ore') return false;
    return true;
  };
  if (tryCoord(preferredX, preferredY)) {
    usedKeys.add(preferredY * w + preferredX);
    return { x: preferredX + 0.5, y: preferredY + 0.5 };
  }
  for (let radius = 1; radius <= 6; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const tx = preferredX + dx;
        const ty = preferredY + dy;
        if (tryCoord(tx, ty)) {
          usedKeys.add(ty * w + tx);
          return { x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
  }
  return { x: preferredX + 0.5, y: preferredY + 0.5 };
}

function applyVerdantGaiaTerrain(
  state: GameState,
  cx: number,
  cy: number,
  seed: number,
  occupied: Set<number>
): number {
  const w = state.width;
  const h = state.height;
  const candidates: Array<{ x: number; y: number; score: number }> = [];

  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < 3 || dist > 14) continue;
      if (occupied.has(y * w + x)) continue;
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      if (tile.terrain !== 'grass' && tile.terrain !== 'dirt' && tile.terrain !== 'sand') continue;
      if (tile.natural !== 'none') continue;
      if (tile.structure || tile.blueprint || tile.zone !== 'none') continue;
      const hash = exoHash32(seed, 'verdant_soil', x, y);
      const distBias = Math.floor(dist * 1000000);
      candidates.push({ x, y, score: (hash >>> 4) + distBias });
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  let enriched = 0;
  for (let i = 0; i < candidates.length && enriched < VERDANT_GAIA_RICH_SOIL_TARGET; i += 1) {
    const c = candidates[i];
    state.tiles[c.y][c.x].terrain = 'rich_soil';
    enriched += 1;
  }
  return enriched;
}

function applyCrystallineForgeTerrain(
  state: GameState,
  cx: number,
  cy: number,
  seed: number,
  occupied: Set<number>
): { geothermalSites: Array<[number, number]>; oreEnriched: number } {
  const w = state.width;
  const h = state.height;
  const baseGeysers = getSteamGeysers(state);

  // 1. Seed 2 extra safe geothermal steam geyser clearings (avoiding landing, water, structures, base geysers)
  const geyserCandidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = 4; y < h - 4; y += 1) {
    for (let x = 4; x < w - 4; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < 8 || dist > 20) continue;
      if (occupied.has(y * w + x)) continue;
      const tile = state.tiles[y]?.[x];
      if (!tile || tile.terrain === 'water' || tile.terrain === 'stone_floor') continue;
      if (tile.structure || tile.blueprint || tile.zone !== 'none') continue;
      if (tile.natural === 'rock' || tile.natural === 'steel_ore') continue;
      if (baseGeysers.some((g) => Math.hypot(g.x - x, g.y - y) < 4)) continue;

      let walkableNeighbors = 0;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const;
      for (const [dx, dy] of dirs) {
        const nb = state.tiles[y + dy]?.[x + dx];
        if (nb && nb.terrain !== 'water' && !nb.structure && nb.natural !== 'rock' && nb.natural !== 'steel_ore') {
          walkableNeighbors += 1;
        }
      }
      if (walkableNeighbors < 3) continue;

      geyserCandidates.push({ x, y, score: exoHash32(seed, 'forge_geyser', x, y) });
    }
  }
  geyserCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);

  const geothermalSites: Array<[number, number]> = [];
  for (const cand of geyserCandidates) {
    if (geothermalSites.length >= CRYSTALLINE_FORGE_GEOTHERMAL_SPOTS) break;
    if (geothermalSites.some(([gx, gy]) => Math.hypot(gx - cand.x, gy - cand.y) < 6)) continue;
    const tile = state.tiles[cand.y][cand.x];
    tile.terrain = 'dirt';
    tile.natural = 'none';
    tile.naturalHp = 0;
    tile.cropGrowth = 0;
    tile.designation = 'none';
    geothermalSites.push([cand.x, cand.y]);
  }

  const geoSet = new Set<number>(geothermalSites.map(([gx, gy]) => gy * w + gx));

  // 2. Enrich 10 safe rocky/mountain tiles into rich steel_ore veins
  const rockCandidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      if (Math.hypot(x - cx, y - cy) < 6) continue;
      if (occupied.has(y * w + x) || geoSet.has(y * w + x)) continue;
      const tile = state.tiles[y]?.[x];
      if (!tile || tile.terrain === 'water' || tile.structure || tile.blueprint || tile.zone !== 'none') continue;
      if (tile.natural !== 'rock') continue;
      rockCandidates.push({ x, y, score: exoHash32(seed, 'forge_ore', x, y) });
    }
  }
  rockCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);

  let oreEnriched = 0;
  for (let i = 0; i < rockCandidates.length && oreEnriched < CRYSTALLINE_FORGE_ORE_TARGET; i += 1) {
    const c = rockCandidates[i];
    const tile = state.tiles[c.y][c.x];
    tile.natural = 'steel_ore';
    tile.naturalHp = 100;
    oreEnriched += 1;
  }

  // Fallback if an unusual seed has fewer than 10 rock tiles: enrich safe outer ground ridges
  if (oreEnriched < CRYSTALLINE_FORGE_ORE_TARGET) {
    const fallbackCandidates: Array<{ x: number; y: number; score: number }> = [];
    for (let y = 3; y < h - 3; y += 1) {
      for (let x = 3; x < w - 3; x += 1) {
        if (Math.hypot(x - cx, y - cy) < 10) continue;
        if (occupied.has(y * w + x) || geoSet.has(y * w + x)) continue;
        const tile = state.tiles[y]?.[x];
        if (!tile || tile.terrain === 'water' || tile.terrain === 'stone_floor') continue;
        if (tile.structure || tile.blueprint || tile.zone !== 'none' || tile.natural !== 'none') continue;
        if (baseGeysers.some((g) => g.x === x && g.y === y)) continue;
        fallbackCandidates.push({ x, y, score: exoHash32(seed, 'forge_ore_fb', x, y) });
      }
    }
    fallbackCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (let i = 0; i < fallbackCandidates.length && oreEnriched < CRYSTALLINE_FORGE_ORE_TARGET; i += 1) {
      const c = fallbackCandidates[i];
      const tile = state.tiles[c.y][c.x];
      tile.terrain = 'dirt';
      tile.natural = 'steel_ore';
      tile.naturalHp = 100;
      oreEnriched += 1;
    }
  }

  return { geothermalSites, oreEnriched };
}

function applyArchonPrimeRuins(
  state: GameState,
  cx: number,
  cy: number,
  seed: number,
  occupied: Set<number>
): Array<[number, number]> {
  const w = state.width;
  const h = state.height;
  const baseGeysers = getSteamGeysers(state);
  const candidates: Array<{ x: number; y: number; score: number }> = [];

  for (let y = 5; y < h - 5; y += 1) {
    for (let x = 5; x < w - 5; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < 13) continue;
      let footprintSafe = true;
      for (let dy = -1; dy <= 1 && footprintSafe; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const tx = x + dx;
          const ty = y + dy;
          if (occupied.has(ty * w + tx)) {
            footprintSafe = false;
            break;
          }
          const t = state.tiles[ty]?.[tx];
          if (
            !t ||
            t.terrain === 'water' ||
            t.terrain === 'stone_floor' ||
            t.structure ||
            t.blueprint ||
            t.zone !== 'none'
          ) {
            footprintSafe = false;
            break;
          }
          if (baseGeysers.some((g) => g.x === tx && g.y === ty)) {
            footprintSafe = false;
            break;
          }
        }
      }
      if (!footprintSafe) continue;
      candidates.push({ x, y, score: exoHash32(seed, 'archon_ruin', x, y) });
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  const sites: Array<[number, number]> = [];

  for (const cand of candidates) {
    if (sites.length >= ARCHON_PRIME_RUIN_SITES) break;
    if (sites.some(([rx, ry]) => Math.hypot(rx - cand.x, ry - cand.y) < 8)) continue;

    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const tile = state.tiles[cand.y + dy][cand.x + dx];
        tile.terrain = 'stone_floor';
        tile.natural = 'none';
        tile.naturalHp = 0;
        tile.cropGrowth = 0;
        tile.designation = 'none';
        // Place ancient sealed stone pillars on the 4 corners, leaving all 4 cardinal entrances open
        if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
          tile.structure = {
            type: 'stone_wall',
            hp: 260,
            maxHp: 340,
            isAncientSeal: true,
          };
        }
      }
    }
    sites.push([cand.x, cand.y]);
  }

  return sites;
}

function buildCompactOffworldEnvelopeForNewWorld(
  offworldState: OffworldMigrationState
): CompactExoplanetOffworldEnvelope {
  const payloadObj = JSON.parse(serializeOffworldMigration(offworldState)) as Record<string, unknown>;
  const envelope: CompactExoplanetOffworldEnvelope = {
    v: 1,
    d: 1,
    p: payloadObj,
  };

  let bytes = utf8Bytes(JSON.stringify(envelope));
  while (bytes >= NEW_WORLD_OFFWORLD_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = utf8Bytes(JSON.stringify(envelope));
  }
  if (bytes >= NEW_WORLD_OFFWORLD_MAX_BYTES && Array.isArray(payloadObj.la)) {
    for (const row of payloadObj.la) {
      if (Array.isArray(row) && row.length >= 15) {
        if (Array.isArray(row[8]) && row[8].length > 3) row[8] = row[8].slice(0, 3);
        if (Array.isArray(row[11]) && row[11].length > 8) row[11] = row[11].slice(0, 8);
      }
    }
  }
  return envelope;
}

function buildCompactAlienAscensionEnvelopeForNewWorld(
  seed: number,
  worldNumber: number,
  carriedBlueprints: readonly AlienBlueprintId[]
): CompactExoplanetAlienAscensionEnvelope {
  const alienState: AlienTechAscensionState = createAlienTechAscensionState(seed, 1);
  alienState.unlockedTechs = [...carriedBlueprints];
  alienState.chronicle.push({
    day: 1,
    kind: 'unlocked',
    text: sanitizeExoPlainEnglish(
      `World ${worldNumber} archive hydrated ${carriedBlueprints.length} decoded alien blueprint${carriedBlueprints.length === 1 ? '' : 's'}.`,
      'World archive hydrated decoded alien blueprints.',
      72
    ),
  });

  const payloadObj = JSON.parse(serializeAlienTechAscension(alienState)) as Record<string, unknown>;
  const envelope: CompactExoplanetAlienAscensionEnvelope = {
    v: 1,
    d: 1,
    p: payloadObj,
  };

  if (
    utf8Bytes(JSON.stringify(envelope)) >= NEW_WORLD_ALIEN_ASCENSION_MAX_BYTES &&
    Array.isArray(payloadObj.ch)
  ) {
    payloadObj.ch = [];
  }
  return envelope;
}

/**
 * Generates a real playable Day-1 World #2+ Exoplanet colony from a
 * `NewWorldSeedManifest` produced by off-world planet migration.
 *
 * Purely deterministic from `manifest.seed` (zero unseeded RNG), zero freebies,
 * zero enemy nerfs, valid `types.ts` tiles/structures only, compact persistence
 * (`< 450 B` activeExoplanet, `< 1.4 KB` offworld, `< 500 B` alienAscension),
 * and plain-English Chronicle.
 */
export function createExoplanetNewWorldState(
  manifest: ExoplanetNewWorldManifestInput,
  options?: CreateExoplanetNewWorldOptions
): GameState {
  const exoId: ExoplanetId = resolveCanonicalExoplanetId(manifest?.exoplanetId) ?? 'verdant_gaia';
  const exoSpec = EXOPLANET_CATALOG[exoId];
  const normalizedSeed = normalizeExoSeed(manifest?.seed ?? 5101);
  const worldNumber = clampFiniteInt(manifest?.worldNumber, 2, 999, 2);
  const originWorldNumber = clampFiniteInt(
    manifest?.originWorldNumber,
    1,
    Math.max(1, worldNumber - 1),
    Math.max(1, worldNumber - 1)
  );
  const biome: BiomeType =
    manifest?.recommendedBiome && VALID_BIOMES.has(manifest.recommendedBiome)
      ? manifest.recommendedBiome
      : exoSpec.recommendedBiome;
  const difficulty: DifficultyType = options?.difficulty ?? 'classic';
  const vesselMode = resolveValidVesselMode(manifest?.vesselMode);
  const vesselLabel = VESSEL_PLAIN_LABELS[vesselMode];

  const originColonyName = sanitizeExoPlainEnglish(
    options?.originColonyName ?? manifest?.originColonyName,
    `Frontier World ${originWorldNumber}`,
    20
  );
  const dynastyName = sanitizeExoPlainEnglish(manifest?.dynastyName, 'Starborn Vanguard', 20);
  const defaultNewColonyName = sanitizeExoPlainEnglish(
    `${exoSpec.name.split(' ')[0]} Haven`,
    'Exoplanet Haven',
    22
  );
  const resolvedColonyName = sanitizeExoPlainEnglish(options?.colonyName, defaultNewColonyName, 22);

  // Deduplicate & bound Interstellar Legacy carryover
  const carriedFounders: Array<{
    id: string;
    name: string;
    dynastyRole: string;
    generation: number;
    specialty?: string;
  }> = [];
  const seenFounderIds = new Set<string>();
  const seenFounderNames = new Set<string>();
  for (const rawFounder of manifest?.heirloomFounders ?? []) {
    if (carriedFounders.length >= NEW_WORLD_MAX_FOUNDERS) break;
    const fId = sanitizeExoIdentifier(rawFounder?.id, `founder-${carriedFounders.length + 1}`, 18);
    if (seenFounderIds.has(fId)) continue;
    seenFounderIds.add(fId);
    let fName = sanitizeExoPlainEnglish(rawFounder?.name, `Founder ${carriedFounders.length + 1}`, 20);
    if (seenFounderNames.has(fName.toLowerCase())) {
      fName = sanitizeExoPlainEnglish(`${fName} ${carriedFounders.length + 1}`, `Founder ${carriedFounders.length + 1}`, 20);
    }
    seenFounderNames.add(fName.toLowerCase());
    carriedFounders.push({
      id: fId,
      name: fName,
      dynastyRole: sanitizeExoPlainEnglish(rawFounder?.dynastyRole, 'Founder', 18),
      generation: clampFiniteInt(rawFounder?.generation, 1, 99, 1),
      specialty: rawFounder?.specialty
        ? sanitizeExoPlainEnglish(rawFounder.specialty, 'Pioneer', 18)
        : undefined,
    });
  }

  const carriedAndroids: Array<{ id: string; name: string; chassisTier: string }> = [];
  const seenAndroidIds = new Set<string>();
  for (const rawAndroid of manifest?.xenoAndroids ?? []) {
    if (carriedAndroids.length >= NEW_WORLD_MAX_ANDROIDS) break;
    const aId = sanitizeExoIdentifier(rawAndroid?.id, `android-${carriedAndroids.length + 1}`, 18);
    if (seenAndroidIds.has(aId)) continue;
    seenAndroidIds.add(aId);
    carriedAndroids.push({
      id: aId,
      name: sanitizeExoPlainEnglish(rawAndroid?.name, `Vega-${carriedAndroids.length + 1}`, 20),
      chassisTier: sanitizeExoPlainEnglish(rawAndroid?.chassisTier, 'Xeno-Android', 20),
    });
  }

  const carriedBooks: Array<{ id: string; title: string; doctrineId: string }> = [];
  const seenBookIds = new Set<string>();
  for (const rawBook of manifest?.knowledgeBooks ?? []) {
    if (carriedBooks.length >= NEW_WORLD_MAX_BOOKS) break;
    const bId = sanitizeExoIdentifier(rawBook?.id, `book-${carriedBooks.length + 1}`, 18);
    if (seenBookIds.has(bId)) continue;
    seenBookIds.add(bId);
    carriedBooks.push({
      id: bId,
      title: sanitizeExoPlainEnglish(rawBook?.title, 'Frontier Codex', 30),
      doctrineId: sanitizeExoIdentifier(rawBook?.doctrineId, 'frontier', 24),
    });
  }

  const carriedBlueprints: AlienBlueprintId[] = [];
  const seenBlueprintIds = new Set<AlienBlueprintId>();
  const rawBlueprintInputs: unknown[] = [
    ...(Array.isArray(manifest?.decodedAlienBlueprints) ? manifest.decodedAlienBlueprints : []),
    ...(Array.isArray(manifest?.carriedAlienBlueprints) ? manifest.carriedAlienBlueprints : []),
  ];
  for (const rawBp of rawBlueprintInputs) {
    if (carriedBlueprints.length >= NEW_WORLD_MAX_BLUEPRINTS) break;
    const canonicalBp = resolveCanonicalAlienBlueprintId(rawBp);
    if (!canonicalBp || seenBlueprintIds.has(canonicalBp)) continue;
    seenBlueprintIds.add(canonicalBp);
    carriedBlueprints.push(canonicalBp);
  }

  const resolvedModifiers: ExoplanetWorldModifiers = {
    richSoilMultiplier: clampFiniteNumber(
      manifest?.worldModifiers?.richSoilMultiplier,
      0.5,
      2.5,
      exoSpec.worldModifiers.richSoilMultiplier
    ),
    mineralMultiplier: clampFiniteNumber(
      manifest?.worldModifiers?.mineralMultiplier,
      0.5,
      2.5,
      exoSpec.worldModifiers.mineralMultiplier
    ),
    geothermalBonus: clampFiniteInt(
      manifest?.worldModifiers?.geothermalBonus,
      0,
      6,
      exoSpec.worldModifiers.geothermalBonus
    ),
    wildlifeDensity: clampFiniteNumber(
      manifest?.worldModifiers?.wildlifeDensity,
      0.4,
      2.5,
      exoSpec.worldModifiers.wildlifeDensity
    ),
    threatScale: clampFiniteNumber(
      manifest?.worldModifiers?.threatScale,
      1.0,
      2.5,
      exoSpec.worldModifiers.threatScale
    ),
    alienRuinDensity: clampFiniteNumber(
      manifest?.worldModifiers?.alienRuinDensity,
      0.1,
      3.0,
      exoSpec.worldModifiers.alienRuinDensity
    ),
  };

  // Run entire base world generation & any extra founder creation under a deterministic seeded SimulationClock
  const simClock = { rng: normalizedSeed, sequence: 0, remainder: 0 };
  const state = runWithClock(simClock, () => {
    const baseState = createInitialGameState(
      resolvedColonyName,
      biome,
      difficulty,
      'crashlanded',
      undefined,
      undefined,
      false,
      false,
      false,
      false,
      normalizedSeed
    );

    // Deterministic colonyId (no wall-clock drift across runs with same seed/manifest)
    const idTag = exoHash32(normalizedSeed, exoId, worldNumber, resolvedColonyName)
      .toString(36)
      .slice(0, 5);
    baseState.colonyId = `col_exo_w${worldNumber}_${normalizedSeed.toString(36)}_${idTag}`;

    const cx = baseState.landing?.x ?? Math.floor(baseState.width / 2);
    const cy = baseState.landing?.y ?? Math.floor(baseState.height / 2);

    // Map up to 6 Heirloom Founders onto starter colonists (spawning extra starter slots for founders 4..6)
    const starterColonists = baseState.pawns.filter(
      (p) => p.faction === 'colony' && !p.dead && !p.downed
    );
    const usedNames = new Set<string>(baseState.pawns.map((p) => p.name));
    const standardWeapons: readonly WeaponType[] = ['rifle', 'pistol', 'knife'];

    const usedLandingTiles = new Set<number>(
      starterColonists.map((p) => Math.floor(p.y) * baseState.width + Math.floor(p.x))
    );
    usedLandingTiles.add(cy * baseState.width + cx);

    while (starterColonists.length < carriedFounders.length) {
      const idx = starterColonists.length;
      const offset = idx - Math.floor((carriedFounders.length - 1) / 2);
      const spot = findSafeLandingSpot(baseState, cx + offset, cy + 2, usedLandingTiles);
      const extraCol = createColonist(
        spot.x,
        spot.y,
        idx,
        standardWeapons[idx % standardWeapons.length],
        usedNames
      );
      extraCol.hasArmor = false;
      baseState.pawns.push(extraCol);
      starterColonists.push(extraCol);
      if (Array.isArray(baseState.crashPods)) {
        baseState.crashPods.push({
          x: extraCol.x,
          y: extraCol.y,
          startX: extraCol.x - 9 - idx * 1.4,
          startY: extraCol.y - 11 - idx * 0.8,
          progress: 0,
          landed: false,
        });
      }
    }

    const mappedFounderNames = new Set<string>(carriedFounders.map((f) => f.name.toLowerCase()));
    for (let i = 0; i < starterColonists.length; i += 1) {
      const pawn = starterColonists[i];
      if (i < carriedFounders.length) {
        const founder = carriedFounders[i];
        pawn.name = founder.name;
        pawn.backstory = sanitizeExoPlainEnglish(
          `${founder.dynastyRole} of ${dynastyName} (Gen ${founder.generation}, ${originColonyName})`,
          'Interstellar Pioneer',
          64
        );
        pawn.epithet = sanitizeExoPlainEnglish(
          `World ${worldNumber} ${founder.dynastyRole}`,
          'World Pioneer',
          32
        );

        // Ensure valid TRAIT_POOL entry deterministically if needed
        const validTrait =
          TRAIT_POOL.find((t) => t.name === pawn.trait) ??
          TRAIT_POOL[exoHash32(normalizedSeed, 'founder_trait', founder.id, i) % TRAIT_POOL.length];
        pawn.trait = validTrait.name;
        pawn.traitDesc = validTrait.desc;

        // Align specialty skill & bound all 8 skills strictly in [1, 14] (zero god-pawns)
        const specialtySkill = matchFounderSpecialtySkill(founder.specialty, normalizedSeed, i);
        const skillKeys = Object.keys(pawn.skills) as SkillKey[];
        for (const key of skillKeys) {
          pawn.skills[key] = clampFiniteInt(pawn.skills[key], 1, 14, 5);
        }
        pawn.skills[specialtySkill] = Math.min(12, Math.max(pawn.skills[specialtySkill], 9));
        if (!pawn.passions) {
          pawn.passions = {
            shooting: 0,
            melee: 0,
            construction: 0,
            mining: 0,
            growing: 0,
            cooking: 0,
            medical: 0,
            intellectual: 0,
          };
        }
        pawn.passions[specialtySkill] = 2;

        if (!Array.isArray(pawn.memories)) pawn.memories = [];
        pawn.memories.push({
          id: `mem_exo_w${worldNumber}_f${i + 1}`,
          day: 1,
          hour: 7.5,
          kind: 'expedition',
          place: exoSpec.name,
          moodDelta: 2,
          opinionDelta: 0,
          expiresAt: 360,
          summary: sanitizeExoPlainEnglish(
            `Voyaged aboard ${vesselLabel} from ${originColonyName} (World ${originWorldNumber}) to settle ${resolvedColonyName} on ${exoSpec.name} as ${founder.dynastyRole} of ${dynastyName}.`,
            `Voyaged from ${originColonyName} to settle ${exoSpec.name}.`,
            180
          ),
        });
      } else if (mappedFounderNames.has(pawn.name.toLowerCase())) {
        const replacement =
          COLONIST_FIRST_NAMES.find(
            (n) => !mappedFounderNames.has(n.toLowerCase()) && !usedNames.has(n)
          ) ?? `Pioneer ${i + 1}`;
        pawn.name = replacement;
        usedNames.add(replacement);
      }
    }

    // Record carried Knowledge Books in lead scholar's memory (pure cultural archive, zero free unlocks)
    if (carriedBooks.length > 0 && starterColonists.length > 0) {
      const leadScholar = [...starterColonists].sort(
        (a, b) => (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) || a.id.localeCompare(b.id)
      )[0];
      if (!Array.isArray(leadScholar.memories)) leadScholar.memories = [];
      const firstTitle = carriedBooks[0].title;
      leadScholar.memories.push({
        id: `mem_exo_w${worldNumber}_books`,
        day: 1,
        hour: 7.5,
        kind: 'expedition',
        place: exoSpec.name,
        moodDelta: 1,
        opinionDelta: 0,
        expiresAt: 360,
        summary: sanitizeExoPlainEnglish(
          `Preserved ${carriedBooks.length} heirloom codex archive${carriedBooks.length === 1 ? '' : 's'} from ${originColonyName}, led by ${firstTitle}.`,
          `Preserved heirloom codex archives from ${originColonyName}.`,
          160
        ),
      });
    }

    // Record up to 3 carried Xeno-Androids in starter colonist memories/lineage
    if (carriedAndroids.length > 0 && starterColonists.length > 0) {
      for (let aIdx = 0; aIdx < carriedAndroids.length; aIdx += 1) {
        const android = carriedAndroids[aIdx];
        const partner = starterColonists[aIdx % starterColonists.length];
        if (!Array.isArray(partner.memories)) partner.memories = [];
        partner.memories.push({
          id: `mem_exo_w${worldNumber}_and${aIdx + 1}`,
          day: 1,
          hour: 7.5,
          kind: 'expedition',
          place: exoSpec.name,
          moodDelta: 1,
          opinionDelta: 0,
          expiresAt: 360,
          summary: sanitizeExoPlainEnglish(
            `Descended alongside Xeno-Android companion ${android.name} (${android.chassisTier}) from ${originColonyName} onto ${exoSpec.name}.`,
            `Descended alongside Xeno-Android ${android.name} onto ${exoSpec.name}.`,
            160
          ),
        });
      }
    }

    return baseState;
  });

  // Apply authentic deterministic planetary terrain & world modifiers (strictly valid types.ts values!)
  const cx = state.landing?.x ?? Math.floor(state.width / 2);
  const cy = state.landing?.y ?? Math.floor(state.height / 2);
  const occupied = buildOccupiedTileSet(state);

  let richSoilEnriched = 0;
  let geothermalSites: Array<[number, number]> = [];
  let oreEnriched = 0;
  let archonRuinSites: Array<[number, number]> = [];

  if (exoId === 'verdant_gaia') {
    richSoilEnriched = applyVerdantGaiaTerrain(state, cx, cy, normalizedSeed, occupied);
  } else if (exoId === 'crystalline_forge') {
    const forgeRes = applyCrystallineForgeTerrain(state, cx, cy, normalizedSeed, occupied);
    geothermalSites = forgeRes.geothermalSites;
    oreEnriched = forgeRes.oreEnriched;
  } else if (exoId === 'archon_relic_world') {
    archonRuinSites = applyArchonPrimeRuins(state, cx, cy, normalizedSeed, occupied);
  } else if (exoId === 'crimson_frontier') {
    // Authentic heightened frontier threat readiness (tighter initial nextEventAt — NEVER nerfs enemies!)
    state.nextEventAt = Math.max(30, Math.round(state.nextEventAt * 0.65));
    if (state.directorState) {
      state.directorState.tension = Math.min(45, (state.directorState.tension ?? 10) + 18);
    }
  }

  // Build compact activeExoplanet profile (< 450 B guaranteed)
  const activeExoplanet: ActiveExoplanetProfile = {
    id: exoId,
    name: exoSpec.name,
    worldNumber,
    dynastyName,
    vesselMode,
    originColonyName,
    modifiers: resolvedModifiers,
    booksCarried: carriedBooks.length,
    blueprintsCarried: carriedBlueprints.length,
    foundersCarried: carriedFounders.length,
    androidsCarried: carriedAndroids.length,
    ...(geothermalSites.length > 0 ? { geo: geothermalSites } : {}),
  };

  if (utf8Bytes(JSON.stringify(activeExoplanet)) >= NEW_WORLD_ACTIVE_PROFILE_MAX_BYTES) {
    activeExoplanet.dynastyName = activeExoplanet.dynastyName.slice(0, 14);
    activeExoplanet.originColonyName = activeExoplanet.originColonyName.slice(0, 14);
  }

  // Build plain-English landing Chronicle & planetary survey details (100% English, 0 snake_case!)
  const planetFeatureNote =
    exoId === 'verdant_gaia'
      ? `Survey logged ${richSoilEnriched} fertile soil plots near camp.`
      : exoId === 'crystalline_forge'
        ? `Survey logged ${geothermalSites.length} extra geothermal vents and ${oreEnriched} rich steel ore veins.`
        : exoId === 'archon_relic_world'
          ? `Survey logged ${archonRuinSites.length} ancient Archon ruin sites and active relic signal resonance.`
          : `Storm scanners report heightened frontier threat readiness across the frozen border.`;

  const heirloomParts: string[] = [];
  if (carriedFounders.length > 0) {
    heirloomParts.push(`${carriedFounders.length} founder${carriedFounders.length === 1 ? '' : 's'}`);
  }
  if (carriedAndroids.length > 0) {
    heirloomParts.push(`${carriedAndroids.length} xeno-android${carriedAndroids.length === 1 ? '' : 's'}`);
  }
  if (carriedBooks.length > 0) {
    heirloomParts.push(`${carriedBooks.length} codex book${carriedBooks.length === 1 ? '' : 's'}`);
  }
  if (carriedBlueprints.length > 0) {
    heirloomParts.push(
      `${carriedBlueprints.length} decoded alien blueprint${carriedBlueprints.length === 1 ? '' : 's'}`
    );
  }
  const heirloomSummary =
    heirloomParts.length > 0 ? `Manifest carried ${heirloomParts.join(', ')}.` : 'Manifest recorded fresh frontier pioneers.';

  const blueprintPreview =
    exoId === 'archon_relic_world' && carriedBlueprints.length > 0
      ? ` Alien archive online: ${carriedBlueprints
          .slice(0, 2)
          .map((bp) => formatPlainAlienBlueprintName(bp))
          .join(', ')}.`
      : '';

  const landingDetail = sanitizeExoPlainEnglish(
    `${dynastyName} landed on ${exoSpec.name} (World ${worldNumber}) from ${originColonyName} aboard ${vesselLabel}. ${heirloomSummary} ${planetFeatureNote}${blueprintPreview}`,
    `${dynastyName} landed on ${exoSpec.name} (World ${worldNumber}) from ${originColonyName}.`,
    280
  );

  const landingLogLine = sanitizeExoPlainEnglish(
    `D1 07:30 - World ${worldNumber} Landfall (${exoSpec.name}): ${dynastyName} arrived from ${originColonyName} aboard ${vesselLabel}. ${planetFeatureNote}`,
    `D1 07:30 - World ${worldNumber} Landfall on ${exoSpec.name}.`,
    220
  );

  state.openingEventTitle = sanitizeExoPlainEnglish(
    `World ${worldNumber} Landfall: ${exoSpec.name}`,
    `World ${worldNumber} Landfall`,
    64
  );
  if (!Array.isArray(state.eventLog)) state.eventLog = [];
  state.eventLog.push(landingLogLine);

  if (!Array.isArray(state.eventHistory)) state.eventHistory = [];
  state.eventHistory.push({
    id: `hist_exo_w${worldNumber}_${normalizedSeed.toString(36)}`,
    day: 1,
    hour: 7.5,
    severity: exoId === 'crimson_frontier' ? 'warn' : 'good',
    title: sanitizeExoPlainEnglish(`World ${worldNumber} Landfall: ${exoSpec.name}`, 'Exoplanet Landfall', 64),
    detail: landingDetail,
    focusX: cx,
    focusY: cy,
  });

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  state.worldNews.unshift(
    sanitizeExoPlainEnglish(
      `Day 1: ${dynastyName} established ${resolvedColonyName} on ${exoSpec.name} (World ${worldNumber}). ${planetFeatureNote}`,
      `Day 1: Established ${resolvedColonyName} on ${exoSpec.name}.`,
      180
    )
  );

  // Build compact OffworldMigrationState envelope (< 1.4 KB matching Wave 50 Track 1)
  const offworldState = createOffworldMigrationState(normalizedSeed, 1);
  offworldState.worldNumber = worldNumber;
  offworldState.currentPlanetName = exoSpec.name;
  offworldState.currentExoplanetId = exoId;
  offworldState.totalMigrationsCompleted = Math.max(1, worldNumber - 1);
  offworldState.totalLegacyPrestige = Math.max(
    exoSpec.legacyPrestige,
    clampFiniteInt(manifest?.legacyPrestigeTotal, 0, 999999, exoSpec.legacyPrestige)
  );
  offworldState.alliedStarFederationPartners = clampFiniteInt(
    manifest?.alliedStarFederationPartners,
    0,
    999,
    0
  );
  offworldState.lastLaunchDay = 1;
  offworldState.chartedExoplanets = [exoId];
  offworldState.daughterColonies = [];
  offworldState.legacyArchive = [
    {
      worldNumber: originWorldNumber,
      colonyName: originColonyName,
      originPlanetName:
        originWorldNumber === 1 ? 'RimFront Prime' : `Frontier World ${originWorldNumber}`,
      destinationExoplanetId: exoId,
      destinationPlanetName: exoSpec.name,
      launchDay: 1,
      eraReached:
        carriedBlueprints.length > 0 || vesselMode !== 'modular_starship' ? 'alien' : 'spacer',
      vesselMode,
      foundingDynastyName: dynastyName,
      departedFounderNames: carriedFounders.map((f) => f.name).slice(0, NEW_WORLD_MAX_FOUNDERS),
      androidCount: carriedAndroids.length,
      knowledgeBookCount: carriedBooks.length,
      alienBlueprintsCarried: [...carriedBlueprints],
      alliedDaughterColoniesLeftBehind: offworldState.alliedStarFederationPartners,
      alliedPartnerNames: [],
      legacyPrestigeAwarded: exoSpec.legacyPrestige,
    },
  ];
  offworldState.chronicle = [
    {
      day: 1,
      kind: 'planet_migration',
      text: sanitizeExoPlainEnglish(
        `Day 1: ${dynastyName} settled ${exoSpec.name} as World ${worldNumber} from ${originColonyName}.`,
        `Day 1: Settled ${exoSpec.name} as World ${worldNumber}.`,
        108
      ),
    },
  ];

  const compactOffworld = buildCompactOffworldEnvelopeForNewWorld(offworldState);

  // Build compact livingExpansion.alienTech whenever Archon Prime, blueprints, or xeno-androids apply
  const archonSignalResonance =
    exoId === 'archon_relic_world'
      ? Math.min(100, 40 + archonRuinSites.length * 15 + carriedBlueprints.length * 3)
      : 0;
  const shouldAttachAlienTech =
    exoId === 'archon_relic_world' || carriedBlueprints.length > 0 || carriedAndroids.length > 0;

  // Hydrate compact livingExpansion.alienAscension (< 500 B, zero freebie salvage) whenever valid carried blueprints exist
  const compactAlienAscension =
    carriedBlueprints.length > 0
      ? buildCompactAlienAscensionEnvelopeForNewWorld(
          exoHash32(normalizedSeed, 'alien_ascension', exoId, worldNumber) || 4501,
          worldNumber,
          carriedBlueprints
        )
      : undefined;

  const aug = state as ExoplanetAugmentedGameState;
  const existingExp =
    aug.livingExpansion && typeof aug.livingExpansion === 'object' ? aug.livingExpansion : undefined;
  aug.livingExpansion = {
    ...(existingExp ?? {}),
    version: 1,
    lastExpansionDay: 1,
    activeExoplanet,
    offworld: compactOffworld,
    ...(shouldAttachAlienTech
      ? {
          alienTech: {
            v: 1,
            decodedBlueprints: [...carriedBlueprints],
            xenoAndroids: carriedAndroids.map((a) => ({ ...a })),
            archonSignalResonance,
            ...(archonRuinSites.length > 0
              ? { archonRuinSites: archonRuinSites.map(([rx, ry]) => [rx, ry] as [number, number]) }
              : {}),
          },
        }
      : {}),
    ...(compactAlienAscension ? { alienAscension: compactAlienAscension } : {}),
  };

  return state;
}

/**
 * Pure read-only zero-mutation reader for an active World #2+ Exoplanet profile.
 * Returns `null` on ordinary World #1 homeworld colonies.
 */
export function readActiveExoplanetProfile(state: GameState): ActiveExoplanetProfile | null {
  if (!state || typeof state !== 'object') return null;
  const aug = state as ExoplanetAugmentedGameState;
  const raw = aug.livingExpansion?.activeExoplanet;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const rec = raw as unknown as Record<string, unknown>;
  const id = resolveCanonicalExoplanetId(rec.id);
  if (!id) return null;

  const worldNumber = clampFiniteInt(rec.worldNumber, 0, 999, 0);
  if (worldNumber < 2) return null;

  const spec = EXOPLANET_CATALOG[id];
  const rawMods =
    rec.modifiers && typeof rec.modifiers === 'object' && !Array.isArray(rec.modifiers)
      ? (rec.modifiers as Record<string, unknown>)
      : {};

  const geoRaw = Array.isArray(rec.geo) ? rec.geo : null;
  const geo: Array<[number, number]> | undefined = geoRaw
    ? geoRaw
        .filter(
          (pair): pair is [number, number] =>
            Array.isArray(pair) &&
            pair.length >= 2 &&
            typeof pair[0] === 'number' &&
            Number.isFinite(pair[0]) &&
            typeof pair[1] === 'number' &&
            Number.isFinite(pair[1])
        )
        .slice(0, 4)
        .map((pair) => [Math.floor(pair[0]), Math.floor(pair[1])])
    : undefined;

  return {
    id,
    name: sanitizeExoPlainEnglish(rec.name, spec.name, 24),
    worldNumber,
    dynastyName: sanitizeExoPlainEnglish(rec.dynastyName, 'Starborn Vanguard', 22),
    vesselMode: resolveValidVesselMode(rec.vesselMode),
    originColonyName: sanitizeExoPlainEnglish(rec.originColonyName, 'RimFront Prime', 22),
    modifiers: {
      richSoilMultiplier: clampFiniteNumber(
        rawMods.richSoilMultiplier,
        0.5,
        2.5,
        spec.worldModifiers.richSoilMultiplier
      ),
      mineralMultiplier: clampFiniteNumber(
        rawMods.mineralMultiplier,
        0.5,
        2.5,
        spec.worldModifiers.mineralMultiplier
      ),
      geothermalBonus: clampFiniteInt(
        rawMods.geothermalBonus,
        0,
        6,
        spec.worldModifiers.geothermalBonus
      ),
      wildlifeDensity: clampFiniteNumber(
        rawMods.wildlifeDensity,
        0.4,
        2.5,
        spec.worldModifiers.wildlifeDensity
      ),
      threatScale: clampFiniteNumber(
        rawMods.threatScale,
        1.0,
        2.5,
        spec.worldModifiers.threatScale
      ),
      alienRuinDensity: clampFiniteNumber(
        rawMods.alienRuinDensity,
        0.1,
        3.0,
        spec.worldModifiers.alienRuinDensity
      ),
    },
    booksCarried: clampFiniteInt(rec.booksCarried, 0, NEW_WORLD_MAX_BOOKS, 0),
    blueprintsCarried: clampFiniteInt(rec.blueprintsCarried, 0, NEW_WORLD_MAX_BLUEPRINTS, 0),
    foundersCarried: clampFiniteInt(rec.foundersCarried, 0, NEW_WORLD_MAX_FOUNDERS, 0),
    androidsCarried: clampFiniteInt(rec.androidsCarried, 0, NEW_WORLD_MAX_ANDROIDS, 0),
    ...(geo && geo.length > 0 ? { geo } : {}),
  };
}

