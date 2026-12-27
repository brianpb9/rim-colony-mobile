import { simulationRandom, simulationId } from './simulation';
import { appearanceSeed, freezeAppearance, type HeroKey } from './character/appearance';
import { mealCast, professions, trainCandidate } from './crew';
import { newAutonomy } from './ai/planTypes';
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
  BodyPartSlot,
  BodyPartState,
  CrashPodAnim,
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

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x0 + 1, y0, seed);
  const c = hash2D(x0, y0 + 1, seed);
  const d = hash2D(x0 + 1, y0 + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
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
  const res = { ...scenDef.startResources };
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
  lastMeal = false
): GameState {
  lastMeal = lastMeal && scenario === 'crashlanded' && !!mealCast(presetCrew ?? []);
  if (lastMeal) {
    firstLightPrototype = false;
    earlyStoryPrototypes = false;
  }
  const useFirstLight = firstLightPrototype === true && scenario === 'crashlanded';
  const scenDef = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  const seed = Math.floor(simulationRandom() * 999999);
  const w = MAP_WIDTH;
  const h = MAP_HEIGHT;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);

  const tiles: Tile[][] = [];

  for (let y = 0; y < h; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < w; x++) {
      const distCenter = Math.hypot(x - cx, y - cy);
      const elev =
        smoothNoise(x, y, 7.5, seed) * 0.65 + smoothNoise(x, y, 3.2, seed + 17) * 0.35;
      const moist = smoothNoise(x, y, 8.5, seed + 41);
      const oreNoise = smoothNoise(x, y, 2.8, seed + 93);

      const riverCenter = w - 9 + Math.sin(y * 0.22 + seed) * 3.2;
      const distRiver = Math.abs(x - riverCenter);

      let terrain: Tile['terrain'] =
        biome === 'desert' ? 'sand' : biome === 'tundra' ? 'snow' : 'grass';
      let natural: Tile['natural'] = 'none';
      let naturalHp = 0;
      let cropGrowth = 0;

      if (distRiver < 1.9 && distCenter > 8) {
        terrain = 'water';
      } else if (distRiver < 3.1 && distCenter > 8) {
        terrain = biome === 'tundra' ? 'dirt' : 'sand';
      } else if (moist > 0.64) {
        terrain = biome === 'desert' ? 'dirt' : biome === 'tundra' ? 'grass' : 'rich_soil';
      } else if (moist < 0.32) {
        terrain = 'dirt';
      }

      if (distCenter > 8.5 && terrain !== 'water' && (biome === 'desert' || terrain !== 'sand')) {
        const edgeBoost = x < 4 || x > w - 5 || y < 3 || y > h - 4 ? 0.14 : 0;
        if (elev + edgeBoost > (biome === 'desert' ? 0.69 : 0.72)) {
          if (oreNoise > (biome === 'desert' ? 0.56 : 0.64)) {
            natural = 'steel_ore';
            naturalHp = 100;
          } else {
            natural = 'rock';
            naturalHp = 100;
          }
          terrain = 'dirt';
        }
      }

      if (natural === 'none' && terrain !== 'water') {
        const r = hash2D(x, y, seed + 211);
        const treeChance = biome === 'desert' ? 0.055 : biome === 'tundra' ? 0.11 : 0.145;
        if (distCenter > 5.5 && (biome === 'desert' || terrain !== 'sand')) {
          if (r < treeChance) {
            natural = 'tree';
            naturalHp = 100;
          } else if (r > 0.965) {
            natural = 'berry_bush';
            naturalHp = 60;
            cropGrowth = 0.85 + simulationRandom() * 0.15;
          }
        }
      }

      row.push({
        x,
        y,
        terrain,
        natural,
        naturalHp,
        cropGrowth,
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
      });
    }
    tiles.push(row);
  }

  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 5; x <= cx + 5; x++) {
      if (tiles[y]?.[x]) {
        tiles[y][x].natural = 'none';
        if (tiles[y][x].terrain === 'water') {
          tiles[y][x].terrain = biome === 'desert' ? 'dirt' : biome === 'tundra' ? 'snow' : 'grass';
        }
      }
    }
  }

  // Starter Stockpile Zone
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 5; x <= cx - 2; x++) {
      tiles[y][x].zone = 'stockpile';
    }
  }

  // Starter Grow Zone on rich soil
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx + 2; x <= cx + 5; x++) {
      tiles[y][x].terrain = 'rich_soil';
      tiles[y][x].zone = 'grow';
    }
  }

  // Starter Campfire (except Naked Brutality!)
  if (scenario !== 'naked_brutality') {
    tiles[cy][cx].structure = {
      type: 'campfire',
      hp: 70,
      maxHp: 70,
    };
  }

  const groundItems: GroundItem[] =
    scenario === 'naked_brutality'
      ? []
      : [
          { id: uid('item'), type: 'wood', amount: 45, x: cx - 4 + 0.5, y: cy - 1 + 0.5 },
          {
            id: uid('item'),
            type: scenario === 'lost_tribe' ? 'raw_food' : 'steel',
            amount: 30,
            x: cx - 3 + 0.5,
            y: cy - 1 + 0.5,
          },
          { id: uid('item'), type: 'meal', amount: 8, x: cx - 4 + 0.5, y: cy + 0.5 },
          { id: uid('item'), type: 'medicine', amount: 6, x: cx - 3 + 0.5, y: cy + 0.5 },
        ];

  // Ancient Stone Ruins with salvageable walls (loot caches omitted on Zero-Manifest!)
  const ruinCenters = [
    { rx: cx - 10, ry: cy - 7, lootType: 'silver' as const, lootAmt: 55 },
    { rx: cx + 9, ry: cy + 7, lootType: 'steel' as const, lootAmt: 35 },
  ];
  for (const r of ruinCenters) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = r.rx + dx;
        const ty = r.ry + dy;
        const tile = tiles[ty]?.[tx];
        if (!tile || tile.terrain === 'water') continue;
        tile.natural = 'none';
        tile.terrain = 'stone_floor';
        const isEdge = Math.abs(dx) === 2 || Math.abs(dy) === 2;
        const isDoorGap = (dx === 0 && dy === 2) || (dx === 2 && dy === 0);
        if (isEdge && !isDoorGap && hash2D(tx, ty, seed + 505) > 0.22) {
          tile.structure = {
            type: 'stone_wall',
            hp: 240,
            maxHp: 240,
          };
        }
      }
    }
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
      ? presetCrew.map((p, idx) => {
          // Supplied pawns also include Echo migrants. Never re-train a veteran
          // or reassign a person by slot when launching a customized party.
          p = structuredClone(p);
          freezeAppearance(p);
          const half = Math.floor((presetCrew.length - 1) / 2);
          return {
            ...p,
            x: cx + (idx - half) + 0.5,
            y: cy + 2 + 0.5,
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

  // Spawn 5 roaming Wild Deer around the map for hunting
  const deerOffsets = [
    { dx: -11, dy: -7 },
    { dx: 10, dy: -8 },
    { dx: -12, dy: 8 },
    { dx: 9, dy: 9 },
    { dx: 0, dy: -11 },
  ];
  for (const off of deerOffsets) {
    const dx = Math.max(3, Math.min(w - 4, cx + off.dx));
    const dy = Math.max(3, Math.min(h - 4, cy + off.dy));
    if (tiles[dy][dx].natural === 'none' && tiles[dy][dx].terrain !== 'water') {
      pawns.push(createDeer(dx + 0.5, dy + 0.5));
    }
  }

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
    const dropY = cy + 5 + 0.5;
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
    const sx = cx - 7 + 0.5;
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
      },
      unlocked: {
        electricity: false,
        stonecutting: false,
        armory: false,
        medicine_craft: false,
        precision_turrets: false,
        starship: false,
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
