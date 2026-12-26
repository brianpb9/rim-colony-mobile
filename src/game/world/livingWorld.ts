import {
  BiomeType,
  BodyPartSlot,
  BodyPartState,
  EchoColonyRecord,
  Expedition,
  FactionId,
  FactionState,
  GameState,
  Pawn,
  PawnLifeStats,
  ResourceType,
  SeasonType,
  WorldNode,
} from '../types';
import {
  BASE_UNIT_PRICES,
  COLONIST_FIRST_NAMES,
  DAYS_PER_SEASON,
  HAIR_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  TRAIT_POOL,
  TradeOffer,
} from '../constants';
import {
  addPawnMemory,
  adjustRelation,
  maybeAdvanceOwedLifeArc,
  setSpeechBubble,
} from '../social/social';
import { sound } from '../sound';

const MIN_MARKET_MULT = 0.82;
const MAX_MARKET_MULT = 1.25;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function clampMarketMult(mult: number | undefined): number {
  if (typeof mult !== 'number' || !Number.isFinite(mult)) return 1;
  return Math.max(MIN_MARKET_MULT, Math.min(MAX_MARKET_MULT, mult));
}

function createHealthyParts(maxHp = 100): Record<BodyPartSlot, BodyPartState> {
  const mk = (slot: BodyPartSlot, weight: number): BodyPartState => {
    const partMax = Math.max(15, Math.round(maxHp * weight));
    return {
      slot,
      hp: partMax,
      maxHp: partMax,
      status: 'healthy',
      bleeding: 0,
      treated: true,
    };
  };
  return {
    head: mk('head', 0.28),
    torso: mk('torso', 0.45),
    left_arm: mk('left_arm', 0.22),
    right_arm: mk('right_arm', 0.22),
    left_leg: mk('left_leg', 0.24),
    right_leg: mk('right_leg', 0.24),
  };
}

function createLifeStats(joinedDay: number): PawnLifeStats {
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

function createRescuedKinPawn(state: GameState, savedName: string, x: number, y: number): Pawn {
  const usedNames = new Set(state.pawns.map((p) => p.name));
  const freeNames = COLONIST_FIRST_NAMES.filter((n) => !usedNames.has(n));
  const name =
    freeNames.length > 0
      ? freeNames[Math.floor(Math.random() * freeNames.length)]
      : `Kin-${Math.floor(10 + Math.random() * 89)}`;
  const traitPool = TRAIT_POOL.filter((t) => !t.flaw);
  const pickedTrait = traitPool[Math.floor(Math.random() * traitPool.length)] ?? TRAIT_POOL[0];
  const maxHp = pickedTrait.name === 'Tough' ? 130 : 100;

  return {
    id: uid('kin'),
    name,
    faction: 'colony',
    x,
    y,
    hp: maxHp,
    maxHp,
    bleeding: 0,
    downed: false,
    dead: false,
    backstory: `${savedName}'s Rescued Kin`,
    age: 22 + Math.floor(Math.random() * 14),
    skinColor: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
    shirtColor: SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)],
    hairColor: HAIR_COLORS[Math.floor(Math.random() * HAIR_COLORS.length)],
    bodyParts: createHealthyParts(maxHp),
    lifeStats: createLifeStats(state.day),
    food: 75,
    rest: 72,
    joy: 80,
    social: 85,
    comfort: 70,
    mood: 82,
    targetMood: 82,
    thoughts: [
      {
        id: 'reunited_kin',
        label: `Reunited with ${savedName} on Drift-7!`,
        moodDelta: 18,
        expiresAt: state.gameTime + 600,
      },
    ],
    memories: [],
    mentalBreakUntil: 0,
    trait: pickedTrait.name,
    traitDesc: pickedTrait.desc,
    skills: {
      shooting: 4 + Math.floor(Math.random() * 5),
      melee: 3 + Math.floor(Math.random() * 5),
      construction: 4 + Math.floor(Math.random() * 5),
      mining: 3 + Math.floor(Math.random() * 5),
      growing: 4 + Math.floor(Math.random() * 5),
      cooking: 3 + Math.floor(Math.random() * 5),
      medical: 3 + Math.floor(Math.random() * 5),
      intellectual: 3 + Math.floor(Math.random() * 5),
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    },
    priorities: {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 3,
    },
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Reunited!' },
    facing: 1,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

export function createInitialFactions(echoColonies?: EchoColonyRecord[]): FactionState[] {
  const base: FactionState[] = [
    {
      id: 'outlander_union',
      name: 'Outlander Union',
      kind: 'outlander',
      color: '#38bdf8',
      goodwill: 15,
      strength: 5,
      description: 'Independent Drift-7 homesteads. Friendly travelers & trade partners.',
    },
    {
      id: 'starfarer_guild',
      name: 'Starfarer Guild',
      kind: 'guild',
      color: '#eab308',
      goodwill: 22,
      strength: 7,
      description: 'Wealthy Coreworld caravan merchants dealing in steel, medicine & lost tech.',
    },
    {
      id: 'bloodclaw_pirates',
      name: 'Bloodclaw Raiders',
      kind: 'pirate',
      color: '#ef4444',
      goodwill: -65,
      strength: 6,
      description: 'Ruthless adaptive raiders who scout defenses and demand silver tribute.',
    },
    {
      id: 'mechanoid_hive',
      name: 'Drift Automatons',
      kind: 'mech',
      color: '#a855f7',
      goodwill: -100,
      strength: 9,
      description: 'Ancient autonomous Drift-7 warframes awakened by radio relays and orbital reactors.',
    },
  ];
  if (echoColonies && echoColonies.length > 0) {
    for (const ec of echoColonies) {
      base.push({
        id: `echo_${ec.id}`,
        name: `${ec.name} (Legacy)`,
        kind: 'echo_colony',
        color: '#34d399',
        goodwill: ec.goodwill,
        strength: Math.max(4, Math.min(10, Math.round(ec.population * 1.1))),
        description: `Your previous colony from Day ${ec.dayFounded}–${ec.dayArchived} (${ec.biome}). Sends supply caravans or reinforcements!`,
        isEchoColony: true,
      });
    }
  }
  return base;
}

export function createWorldNodes(echoColonies?: EchoColonyRecord[]): WorldNode[] {
  const nodes: WorldNode[] = [
    {
      id: 'node_signal_404',
      name: 'Signal 404 Crater',
      kind: 'signal',
      x: 24,
      y: 26,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'A looping distress beacon pulses every dusk from an impact crater north-west.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Steel, Silver, Field Cache or coordinates to Buried Bunker Delta-7',
      nextNodeId: 'node_bunker_d7',
    },
    {
      id: 'node_bunker_d7',
      name: 'Buried Bunker Delta-7',
      kind: 'bunker',
      x: 52,
      y: 18,
      distanceDays: 2,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'Sealed blast doors stamped with pre-collapse Starfarer insignia.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Lost Tech RP (+42), Medicine, Supply Cache & key to Orbital Vault',
      nextNodeId: 'node_ancient_vault',
    },
    {
      id: 'node_ancient_vault',
      name: 'Archon Orbital Vault',
      kind: 'shipwreck',
      x: 82,
      y: 22,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'A fractured ark-ship core humming with dormant Drift-7 intelligence.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Arc-Rail Carbine, +220 Silver, +60 Tech RP & Coreworld Relic',
    },
    {
      id: 'node_dead_town',
      name: 'Ashen Crossing (Ruins)',
      kind: 'ruined_city',
      x: 34,
      y: 66,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'An abandoned Drift-7 market town overgrown with wild rice and salvage.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Meals, Wood, Steel & sealed vault salvage',
    },
    {
      id: 'node_smuggler_cove',
      name: 'Black-Market Relay',
      kind: 'smuggler',
      x: 74,
      y: 58,
      distanceDays: 1,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'Unlicensed trade relay dealing in Coreworld medicine & frontier rifles.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Heavy SMG, Medicine stash or Starfarer supply line',
    },
    {
      id: 'node_shrine',
      name: 'Whispering Monolith',
      kind: 'shrine',
      x: 18,
      y: 78,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'An ancient stone obelisk that inspires clarity in visiting colonists.',
      discovered: true,
      resolved: false,
      rewardSummary: '+45 Research RP, Pilgrim Cache or colony-wide Inspiration boost',
    },
    {
      id: 'node_pirate_camp',
      name: 'Bloodclaw Staging Camp',
      kind: 'pirate_camp',
      x: 86,
      y: 78,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'Raider outpost hoarding stolen silver and weapons. Striking it delays raids!',
      discovered: true,
      resolved: false,
      rewardSummary: '+185 Silver, Bolt Rifle, +25 Union Goodwill & reduced raid pressure',
    },
  ];
  if (echoColonies && echoColonies.length > 0) {
    echoColonies.forEach((ec, i) => {
      nodes.push({
        id: `node_echo_${ec.id}`,
        name: `${ec.name} (Your Legacy)`,
        kind: 'echo_city',
        x: 48 + (i % 3) * 14,
        y: 80 - Math.floor(i / 3) * 12,
        distanceDays: 1,
        risk: 'low',
        mysteryStage: 0,
        clueText: `Your archived settlement (${ec.population} citizens, $${ec.wealth} wealth). Visit to request aid!`,
        discovered: true,
        resolved: false,
        rewardSummary: 'Allied Supply Drop, Tech Exchange or Trade Waystation',
      });
    });
  }
  return nodes;
}

export function getSeasonForDay(day: number): { season: SeasonType; year: number } {
  const zeroDay = Math.max(0, day - 1);
  const seasonIdx = Math.floor(zeroDay / DAYS_PER_SEASON) % 4;
  const year = Math.floor(zeroDay / (DAYS_PER_SEASON * 4)) + 1;
  const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
  return { season: seasons[seasonIdx], year };
}

export function adjustFactionGoodwill(
  state: GameState,
  factionId: FactionId | undefined,
  delta: number
): FactionState | null {
  if (!factionId || !state.factions) return null;
  const f = state.factions.find((x) => x.id === factionId);
  if (!f) return null;
  f.goodwill = Math.max(-100, Math.min(100, Math.round(f.goodwill + delta)));
  return f;
}

export function captureTimelapseFrame(state: GameState) {
  if (!state.timelapseFrames) state.timelapseFrames = [];
  // Downsample 54x36 -> 27x18 compact single-char grid (486 bytes/day!)
  const w2 = Math.floor(state.width / 2);
  const h2 = Math.floor(state.height / 2);
  let cells = '';
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const t = state.tiles[y * 2]?.[x * 2];
      if (!t) {
        cells += 'g';
        continue;
      }
      if (t.structure) {
        const st = t.structure.type;
        if (st === 'wood_wall' || st === 'door') cells += 'W';
        else if (st === 'stone_wall') cells += 'S';
        else if (st === 'solar_panel' || st === 'battery' || st === 'turret') cells += 'E';
        else if (st === 'ship_reactor') cells += 'R';
        else cells += 'B';
      } else if (t.zone === 'grow') {
        cells += 'C';
      } else if (t.terrain === 'water') {
        cells += 'w';
      } else if (t.terrain === 'wood_floor' || t.terrain === 'stone_floor') {
        cells += 'f';
      } else if (t.natural === 'tree') {
        cells += 't';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        cells += 'r';
      } else {
        cells += 'g';
      }
    }
  }
  state.timelapseFrames.push({ day: state.day, cells });
  if (state.timelapseFrames.length > 45) {
    state.timelapseFrames.shift();
  }
}

export function stepLivingWorldDay(
  state: GameState,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void
) {
  if (!state.factions) state.factions = createInitialFactions(state.echoColonies);
  if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
  if (!state.worldNews) state.worldNews = [];
  if (!state.marketMultipliers) state.marketMultipliers = {};

  // Update Season & Year
  const prevSeason = state.season ?? 'spring';
  const { season, year } = getSeasonForDay(state.day);
  state.season = season;
  state.year = year;

  if (season !== prevSeason) {
    const seasonTips: Record<SeasonType, string> = {
      spring: 'Spring thaw! Crops grow at full speed and caravans resume.',
      summer: 'Summer heat! Watch for Heatwaves and stock a Cooler to stop spoilage.',
      autumn: 'Autumn harvest! Stockpile Meals & build a Heater before Winter.',
      winter: 'Winter freeze! Outdoor crops halt — keep Heaters & Campfires lit!',
    };
    pushAlertFn(
      state,
      `Season Changed: ${season.toUpperCase()} (Year ${year})`,
      seasonTips[season],
      season === 'winter' ? 'warn' : 'info'
    );
  }

  // Daily Time-Lapse snapshot
  captureTimelapseFrame(state);

  // Advance Owed Life vertical slice arc if bonded
  maybeAdvanceOwedLifeArc(state, pushAlertFn);

  // Dynamic Regional World Events & Supply/Demand Market Shifts (clamped to [0.82, 1.25])
  const roll = Math.random();
  let headline = '';
  const market: Partial<Record<ResourceType, number>> = {
    wood: 1,
    stone: 1,
    meal: 1,
    steel: 1,
    medicine: 1,
  };

  if (roll < 0.22) {
    headline = `Day ${state.day}: Border clash between Outlander Union & Bloodclaw Raiders! Medicine silver rates rise (+25%).`;
    market.medicine = 1.25;
    market.steel = 1.15;
  } else if (roll < 0.44) {
    headline = `Day ${state.day}: Starfarer Guild opened a timber corridor — Wood & Meals trade higher (+20%)!`;
    market.wood = 1.2;
    market.meal = 1.18;
  } else if (roll < 0.66) {
    headline = `Day ${state.day}: Mining boom in Drift-7 Sector 9 — Steel silver prices drop (-18%)!`;
    market.steel = 0.82;
  } else if (roll < 0.84) {
    headline = `Day ${state.day}: Lean harvest across southern homesteads — Meal prices rise (+24%)!`;
    market.meal = 1.24;
  } else {
    headline = `Day ${state.day}: Clear skies across Drift-7. Coreworld caravan routes are steady.`;
  }
  state.marketMultipliers = market;
  state.worldNews.unshift(headline);
  if (state.worldNews.length > 14) state.worldNews.length = 14;

  // Echo Colony friendly tribute / aid if allied!
  const echoAlly = state.factions.find((f) => f.isEchoColony && f.goodwill >= 35);
  if (echoAlly && state.day % 3 === 0) {
    state.resources.silver += 35;
    state.resources.meal += 3;
    pushAlertFn(
      state,
      `Supply Pod from ${echoAlly.name}!`,
      `Your legacy settlement dropped +35 Silver & +3 Meals to support your Drift-7 expansion!`,
      'good'
    );
  }

  // Mayor Election once colony hits 4+ colonists
  const colonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
  const currentMayor = colonists.find((c) => c.id === state.mayorId);
  if (colonists.length >= 4 && !currentMayor) {
    let best = colonists[0];
    let bestScore = -999;
    for (const c of colonists) {
      let avgOp = 0;
      for (const other of colonists) {
        if (other.id === c.id) continue;
        avgOp += state.relationships?.[other.id]?.[c.id]?.opinion ?? 0;
      }
      const score = avgOp + c.skills.intellectual * 2 + (c.trait === 'Kind' || c.trait === 'Socialite' ? 12 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    for (const c of state.pawns) c.isMayor = false;
    best.isMayor = true;
    state.mayorId = best.id;
    pushAlertFn(
      state,
      `Colony Mayor Elected: ${best.name}!`,
      `Colonists elected ${best.name} as Mayor! Open Colony → Politics to enact Frontier Edicts.`,
      'good',
      best.x,
      best.y
    );
  }

  // Proactive Colonist Suggestion ("Boss, I have an idea!")
  if (!state.pendingSuggestion && colonists.length >= 2) {
    const thinker = [...colonists].sort((a, b) => b.skills.intellectual - a.skills.intellectual)[0];
    const hasHeater = state.tiles.some((r) => r.some((t) => t.structure?.type === 'heater'));
    const hasCooler = state.tiles.some((r) => r.some((t) => t.structure?.type === 'cooler'));
    const hasDesk = state.tiles.some((r) => r.some((t) => t.structure?.type === 'research_bench'));
    if (!hasDesk && state.day >= 2) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Boss, if we build a Research Desk now, I can unlock Solar & Batteries!"`,
        actionKind: 'build_desk',
        createdAt: state.gameTime,
      };
    } else if ((season === 'autumn' || season === 'winter') && state.research.unlocked.electricity && !hasHeater) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Winter chill is coming — should we place an Electric Heater inside our rooms?"`,
        actionKind: 'build_heater',
        createdAt: state.gameTime,
      };
    } else if (season === 'summer' && state.research.unlocked.electricity && !hasCooler) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Summer heat is spoiling our food! Let's build a Freezer Cooler?"`,
        actionKind: 'build_cooler',
        createdAt: state.gameTime,
      };
    } else if (state.resources.meal < colonists.length * 2) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Meals are running thin — let's expand our Rice Farm zone!"`,
        actionKind: 'expand_farm',
        createdAt: state.gameTime,
      };
    }
  }
}

export function launchExpedition(
  state: GameState,
  nodeId: string,
  pawnIds: string[],
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void
): boolean {
  if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
  if (!state.activeExpeditions) state.activeExpeditions = [];
  const node = state.worldNodes.find((n) => n.id === nodeId);
  if (!node || !node.discovered || pawnIds.length === 0) return false;
  if (state.activeExpeditions.some((e) => e.nodeId === nodeId)) return false;

  const validPawns = state.pawns.filter(
    (p) => pawnIds.includes(p.id) && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId
  );
  if (validPawns.length === 0) return false;

  const expId = uid('exp');
  const travelSec = Math.max(22, node.distanceDays * 28);
  for (const p of validPawns) {
    p.awayOnExpeditionId = expId;
    p.drafted = false;
    p.path = [];
    p.job = { type: 'idle', label: `Expedition: ${node.name}` };
  }

  state.activeExpeditions.push({
    id: expId,
    nodeId: node.id,
    nodeName: node.name,
    pawnIds: validPawns.map((p) => p.id),
    departedAt: state.gameTime,
    arrivesAt: state.gameTime + travelSec,
    returnsAt: state.gameTime + travelSec * 2,
    status: 'traveling',
  });

  sound.play('click');
  pushAlertFn(
    state,
    `Expedition Departed: ${node.name}`,
    `${validPawns.map((p) => p.name).join(', ')} headed out (${Math.round(travelSec)}s travel).`,
    'info'
  );
  return true;
}

export function stepExpeditions(
  state: GameState,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void
) {
  if (!state.activeExpeditions || state.activeExpeditions.length === 0) return;
  const remaining: Expedition[] = [];

  for (const exp of state.activeExpeditions) {
    if (exp.status === 'traveling' && state.gameTime >= exp.arrivesAt) {
      const node = state.worldNodes?.find((n) => n.id === exp.nodeId);
      exp.status = 'dilemma';
      exp.dilemmaTitle = `Expedition Arrived: ${exp.nodeName}`;

      if (exp.nodeId === 'owed_life_kin') {
        const savedName = state.owedLifeArc?.savedName ?? 'your colonist';
        exp.dilemmaText = `${savedName}'s missing kin is pinned inside a collapsed relay culvert while Bloodclaw scouts sweep the ridge! Choose your extraction plan:`;
        exp.choices = [
          {
            id: 'rescue_assault',
            label: 'Breach Ambush & Extract (Shooting)',
            desc: 'High reward: rescue kin, seize +95 Silver & forge an Unbreakable Bond!',
            skillCheck: 'shooting',
            difficulty: 6,
          },
          {
            id: 'rescue_triage',
            label: 'Smoke Cover & Field Triage (Medical)',
            desc: 'Controlled extraction: rescue kin safely + recover +3 Medicine & +60 Silver.',
            skillCheck: 'medical',
            difficulty: 5,
          },
          {
            id: 'rescue_cache',
            label: 'Drop Extraction Beacon & Field Cache',
            desc: 'Guaranteed safe rescue: extract kin cleanly + leave a cache (+35 Steel, +4 Meals).',
          },
        ];
      } else if (node?.kind === 'signal') {
        exp.dilemmaText =
          'Inside the smoking crater lies a humming Starfarer black-box surrounded by unstable cells.';
        exp.choices = [
          {
            id: 'strip',
            label: 'Salvage Safely',
            desc: 'Zero risk: +40 Steel, +55 Silver & Buried Bunker Delta-7 coordinates.',
          },
          {
            id: 'decode',
            label: 'Repair Relay & Decode (Intellect)',
            desc: 'High reward: +50 Steel, +95 Silver, +18 Tech RP & Bunker coordinates.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Field Cache (Construction)',
            desc: 'Build a waystation: +30 Steel, +6 Meals, +15 Outlander Goodwill & Bunker map.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'bunker') {
        exp.dilemmaText =
          'The blast door opens to a cold vault of cryopods, medical crates, and a blinking Archon data terminal.';
        exp.choices = [
          {
            id: 'loot',
            label: 'Salvage Armory Safely',
            desc: 'Zero risk: +65 Steel, +4 Medicine & unlock Archon Orbital Vault.',
          },
          {
            id: 'hack',
            label: 'Hack Archon Terminal (Intellect)',
            desc: 'High reward: +42 Research RP, +5 Medicine & unlock Archon Orbital Vault!',
            skillCheck: 'intellectual',
            difficulty: 7,
          },
          {
            id: 'cache',
            label: 'Convert to Forward Cache (Construction)',
            desc: 'Reinforce vault: +45 Steel, +120 Silver, +4 Medicine & unlock Orbital Vault.',
            skillCheck: 'construction',
            difficulty: 6,
          },
        ];
      } else if (node?.kind === 'shipwreck') {
        exp.dilemmaText =
          'An ancient Drift Automaton core flickers inside the wrecked ark-ship. Defense turrets track your team!';
        exp.choices = [
          {
            id: 'salvage',
            label: 'Strip Outer Hull Safely',
            desc: 'Zero risk: +120 Silver, +55 Steel & +20 Research RP from hull plating.',
          },
          {
            id: 'assault',
            label: 'Disable Turrets & Claim Core (Shooting)',
            desc: 'High risk/reward: Arc-Rail Carbine, +220 Silver & +60 Research RP!',
            skillCheck: 'shooting',
            difficulty: 8,
          },
          {
            id: 'commune',
            label: 'Hack Dormant Relay (Intellect)',
            desc: 'Precision sync: +55 Research RP, +140 Silver & +3 Coreworld Medkits.',
            skillCheck: 'intellectual',
            difficulty: 7,
          },
        ];
      } else if (node?.kind === 'pirate_camp') {
        exp.dilemmaText =
          'Bloodclaw scouts are resting around crates of stolen guild silver, fuel drums, and rifles.';
        exp.choices = [
          {
            id: 'sneak',
            label: 'Stealth Heist (Safe)',
            desc: 'Zero risk: quietly lift +95 Silver & +3 Medicine.',
          },
          {
            id: 'ambush',
            label: 'Night Ambush (Shooting)',
            desc: 'High reward: +185 Silver, Bolt Rifle & +25 Outlander Goodwill!',
            skillCheck: 'shooting',
            difficulty: 7,
          },
          {
            id: 'sabotage',
            label: 'Sabotage Fuel & Establish Cache (Construction)',
            desc: 'Disrupt raiders: +120 Silver, +40 Steel & +18 Starfarer Goodwill!',
            skillCheck: 'construction',
            difficulty: 6,
          },
        ];
      } else if (node?.kind === 'smuggler') {
        exp.dilemmaText =
          'An unlicensed Drift-7 relay operator flashes a landing strobe beside crates of Coreworld contraband.';
        exp.choices = [
          {
            id: 'barter',
            label: 'Salvage & Fair Barter (Safe)',
            desc: 'Guaranteed deal: +4 Medicine & +80 Silver with zero conflict.',
          },
          {
            id: 'hack',
            label: 'Hack Cipher & Crack Vault (Intellect)',
            desc: 'High reward: Heavy SMG & +115 Silver from locked courier pods.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Smuggler Supply Cache (Cooking)',
            desc: 'Trade rations for a standing drop: +50 Steel, +6 Meals & +15 Guild Goodwill.',
            skillCheck: 'cooking',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'shrine') {
        exp.dilemmaText =
          'Wind hums across the carved basalt monolith, echoing harmonic pulses across Drift-7.';
        exp.choices = [
          {
            id: 'meditate',
            label: 'Quiet Vigil (Safe)',
            desc: 'Guaranteed clarity: +24 Research RP & colony-wide +10 Inspiration Mood!',
          },
          {
            id: 'study',
            label: 'Decode Monolith Glyphs (Intellect)',
            desc: 'Deep study: +45 Research RP & +90 Silver in ancient offerings.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Build Pilgrim Field Cache (Construction)',
            desc: 'Shelter travelers: +35 Stone, +4 Medicine & +20 Outlander Goodwill.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'echo_city') {
        exp.dilemmaText =
          'Your former colonists welcome your expedition team with cheers and open the depot gates!';
        exp.choices = [
          {
            id: 'aid',
            label: 'Accept Supply Drop (Safe)',
            desc: 'Guaranteed aid: +45 Steel, +8 Meals & +100 Silver!',
          },
          {
            id: 'exchange',
            label: 'Technical Archive Exchange (Intellect)',
            desc: 'Share blueprints: +40 Research RP, +3 Medicine & +65 Silver.',
            skillCheck: 'intellectual',
            difficulty: 5,
          },
          {
            id: 'cache',
            label: 'Establish Shared Relay Cache (Construction)',
            desc: 'Link supply lines: +35 Wood, +35 Steel, +80 Silver & +15 Legacy Goodwill.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      } else {
        exp.dilemmaText =
          'Your scouts found intact market crates, overgrown terraces, and a sealed basement hatch.';
        exp.choices = [
          {
            id: 'quick',
            label: 'Salvage Safely',
            desc: 'Zero risk: +4 Meals, +3 Medicine & +55 Silver.',
          },
          {
            id: 'explore',
            label: 'Breach Sealed Vault (Mining)',
            desc: 'High reward: +50 Wood, +55 Steel, +90 Silver & +24 Tech RP.',
            skillCheck: 'mining',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Field Cache (Construction)',
            desc: 'Fortify ruin depot: +40 Wood, +30 Steel, +6 Meals & +65 Silver.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      }
      pushAlertFn(
        state,
        `Expedition Ready: ${exp.nodeName}`,
        `Open World Map to pick 1 of 3 tactical approaches for your expedition team!`,
        'good'
      );
      sound.play('alert');
      remaining.push(exp);
    } else if (exp.status === 'returning' && state.gameTime >= exp.returnsAt) {
      // Return pawns to colony center!
      const cx = Math.floor(state.width / 2);
      const cy = Math.floor(state.height / 2);
      for (const pid of exp.pawnIds) {
        const p = state.pawns.find((x) => x.id === pid);
        if (p) {
          p.awayOnExpeditionId = null;
          p.x = Math.max(2, Math.min(state.width - 3, cx + (Math.random() - 0.5) * 4));
          p.y = Math.max(2, Math.min(state.height - 3, cy + (Math.random() - 0.5) * 4));
          p.job = { type: 'idle', label: 'Returned from Expedition!' };
          if (!p.lifeStats) p.lifeStats = createLifeStats(1);
          p.lifeStats.expeditionsReturned += 1;
          setSpeechBubble(p, '🗺️', state.gameTime, 6, 'Home!');
          addPawnMemory(state, p, {
            kind: 'expedition',
            moodDelta: 10,
            opinionDelta: 0,
            summary: `Explored ${exp.nodeName} and returned safely on Day ${state.day}.`,
          });
        }
      }
      state.stats.expeditionsCompleted = (state.stats.expeditionsCompleted ?? 0) + 1;

      // Owed Life Act 3 Resolution when returning from 'owed_life_kin'!
      if (exp.nodeId === 'owed_life_kin') {
        const arc = state.owedLifeArc;
        const saved = arc ? state.pawns.find((x) => x.id === arc.savedId && !x.dead) : undefined;
        const rescuer = arc ? state.pawns.find((x) => x.id === arc.rescuerId && !x.dead) : undefined;
        const savedName = saved?.name ?? arc?.savedName ?? 'our colonist';

        if (arc) {
          arc.stage = 'resolved';
          arc.outcome = `Rescued ${savedName}'s kin and fulfilled the Owed Life bond!`;
        }

        if (saved) {
          addPawnMemory(state, saved, {
            kind: 'owed_life',
            otherId: rescuer?.id,
            otherName: rescuer?.name,
            moodDelta: 20,
            opinionDelta: 30,
            durationSec: 960,
            summary: `The colony brought my missing kin home safe! My loyalty is unbreakable.`,
          });
          saved.thoughts.push({
            id: 'owed_life_fulfilled',
            label: 'Kin rescued — unbreakable loyalty!',
            moodDelta: 20,
            expiresAt: state.gameTime + 600,
          });
          setSpeechBubble(saved, '💖', state.gameTime, 7, 'Reunited!');
        }
        if (rescuer && saved) {
          addPawnMemory(state, rescuer, {
            kind: 'owed_life',
            otherId: saved.id,
            otherName: saved.name,
            moodDelta: 14,
            opinionDelta: 20,
            durationSec: 720,
            summary: `Honored our Owed Life bond and rescued ${saved.name}'s missing kin.`,
          });
        }

        // Potential survivor rescue if colony has room (< 10 living colonists)
        const livingCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
        let reunionDetail = exp.lootLog || `Brought ${savedName}'s kin back safely!`;
        if (livingCount < 10) {
          const spawnX = Math.max(2, Math.min(state.width - 3, cx + (Math.random() - 0.5) * 3));
          const spawnY = Math.max(2, Math.min(state.height - 3, cy + (Math.random() - 0.5) * 3));
          const kin = createRescuedKinPawn(state, savedName, spawnX, spawnY);
          state.pawns.push(kin);
          if (saved) {
            adjustRelation(state, kin.id, saved.id, 45, true);
          }
          if (rescuer) {
            adjustRelation(state, kin.id, rescuer.id, 30, true);
          }
          addPawnMemory(state, kin, {
            kind: 'owed_life',
            otherId: rescuer?.id ?? saved?.id,
            otherName: rescuer?.name ?? savedName,
            moodDelta: 20,
            opinionDelta: 25,
            durationSec: 960,
            summary: `Rescued from the relay canyon and reunited with ${savedName}!`,
          });
          setSpeechBubble(kin, '🙌', state.gameTime, 7, 'Thank you!');
          reunionDetail = `${kin.name} (${savedName}'s rescued kin) joined the colony! (+20 Loyalty Mood & Unbreakable Bond)`;
        } else {
          state.resources.silver += 100;
          state.resources.medicine += 4;
          reunionDetail = `${savedName}'s kin reached safety via allied shuttle and gifted +100 Silver & +4 Medicine! (+20 Loyalty Mood)`;
        }

        sound.play('milestone');
        pushAlertFn(state, `Owed Life Fulfilled: ${savedName}'s Kin Rescued!`, reunionDetail, 'good');
      } else {
        sound.play('research');
        pushAlertFn(
          state,
          `Expedition Returned: ${exp.nodeName}!`,
          exp.lootLog || 'Your explorers arrived home safely with spoils!',
          'good'
        );
      }
    } else {
      remaining.push(exp);
    }
  }

  state.activeExpeditions = remaining;
}

export function resolveExpeditionChoice(
  state: GameState,
  expeditionId: string,
  choiceId: string
): string {
  const exp = state.activeExpeditions?.find((e) => e.id === expeditionId);
  if (!exp || exp.status !== 'dilemma') return '';
  const node = state.worldNodes?.find((n) => n.id === exp.nodeId);
  const team = state.pawns.filter((p) => exp.pawnIds.includes(p.id));
  const choice = exp.choices?.find((c) => c.id === choiceId);

  let passed = true;
  if (choice?.skillCheck && choice.difficulty) {
    const bestSkill = Math.max(
      0,
      ...team.map((p) => p.skills[choice.skillCheck!] + (p.hasBionic ? 3 : 0))
    );
    passed = bestSkill + Math.floor(Math.random() * 4) >= choice.difficulty;
  }

  let lootMsg = '';
  if (!state.weaponStash) state.weaponStash = {};

  if (exp.nodeId === 'owed_life_kin') {
    if (choiceId === 'rescue_assault') {
      if (passed) {
        state.resources.silver += 95;
        state.resources.steel += 25;
        lootMsg = 'Clean breach! Extracted missing kin and seized +95 Silver & +25 Steel!';
      } else {
        state.resources.silver += 50;
        team.forEach((p) => (p.hp = Math.max(30, p.hp - 12)));
        lootMsg = 'Scraped past Bloodclaw fire — kin extracted safely with +50 Silver!';
      }
    } else if (choiceId === 'rescue_triage') {
      state.resources.medicine += passed ? 3 : 2;
      state.resources.silver += passed ? 60 : 35;
      lootMsg = passed
        ? 'Flawless field triage under smoke cover! Kin stabilized (+3 Meds, +60 Silver).'
        : 'Extracted kin safely through smoke cover (+2 Meds, +35 Silver).';
    } else {
      state.resources.steel += 35;
      state.resources.meal += 4;
      state.resources.silver += 40;
      lootMsg = 'Extraction beacon worked! Kin rescued cleanly + Field Cache (+35 Steel, +4 Meals, +40 Silver).';
    }
  } else if (node?.kind === 'signal') {
    if (choiceId === 'decode') {
      state.resources.steel += passed ? 50 : 28;
      state.resources.silver += passed ? 95 : 48;
      if (passed && state.research.activeTech) {
        state.research.progress[state.research.activeTech] += 18;
      }
      lootMsg = passed
        ? 'Repaired relay & decoded Signal 404! +50 Steel, +95 Silver, +18 Tech RP & Bunker Delta-7 unlocked!'
        : 'Partial relay decode: +28 Steel, +48 Silver & Bunker Delta-7 coordinates.';
    } else if (choiceId === 'cache') {
      state.resources.steel += passed ? 30 : 20;
      state.resources.meal += passed ? 6 : 3;
      adjustFactionGoodwill(state, 'outlander_union', passed ? 15 : 8);
      lootMsg = passed
        ? 'Established crater Field Cache! +30 Steel, +6 Meals, +15 Outlander Goodwill & Bunker Delta-7 map!'
        : 'Built basic waystation: +20 Steel, +3 Meals, +8 Goodwill & Bunker coordinates.';
    } else {
      state.resources.steel += 40;
      state.resources.silver += 55;
      lootMsg = 'Salvaged crater safely: +40 Steel, +55 Silver & Buried Bunker Delta-7 coordinates!';
    }
  } else if (node?.kind === 'bunker') {
    if (choiceId === 'hack') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 42 : 22;
      }
      state.resources.medicine += passed ? 5 : 3;
      lootMsg = passed
        ? 'Hacked Archon terminal (+42 Tech RP, +5 Meds) & unlocked Archon Orbital Vault!'
        : 'Recovered partial schematics (+22 Tech RP, +3 Meds) & unlocked Orbital Vault.';
    } else if (choiceId === 'cache') {
      state.resources.steel += passed ? 45 : 30;
      state.resources.silver += passed ? 120 : 65;
      state.resources.medicine += 4;
      lootMsg = passed
        ? 'Converted bunker into Supply Cache (+45 Steel, +120 Silver, +4 Meds) & unlocked Orbital Vault!'
        : 'Secured forward depot (+30 Steel, +65 Silver, +4 Meds) & unlocked Orbital Vault.';
    } else {
      state.resources.medicine += 4;
      state.resources.steel += 65;
      lootMsg = 'Salvaged bunker armory safely (+65 Steel, +4 Meds) & unlocked Archon Orbital Vault!';
    }
  } else if (node?.kind === 'shipwreck') {
    if (choiceId === 'assault') {
      if (passed) {
        state.weaponStash.charge_rifle = (state.weaponStash.charge_rifle ?? 0) + 1;
        state.resources.silver += 220;
        if (state.research.activeTech) state.research.progress[state.research.activeTech] += 60;
        lootMsg = 'Legendary haul! Claimed 1x Arc-Rail Carbine, +220 Silver & +60 Tech RP!';
      } else {
        state.resources.silver += 110;
        team.forEach((p) => (p.hp = Math.max(25, p.hp - 18)));
        lootMsg = 'Automaton turrets grazed the team, but they escaped with +110 Silver!';
      }
    } else if (choiceId === 'commune') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 55 : 30;
      }
      state.resources.silver += passed ? 140 : 80;
      state.resources.medicine += passed ? 3 : 1;
      lootMsg = passed
        ? 'Synced with dormant relay! +55 Tech RP, +140 Silver & +3 Coreworld Medkits!'
        : 'Partial relay sync: +30 Tech RP, +80 Silver & +1 Medicine.';
    } else {
      state.resources.silver += 120;
      state.resources.steel += 55;
      if (state.research.activeTech) state.research.progress[state.research.activeTech] += 20;
      lootMsg = 'Stripped outer ark-ship hull safely: +120 Silver, +55 Steel & +20 Tech RP!';
    }
  } else if (node?.kind === 'pirate_camp') {
    if (choiceId === 'ambush') {
      if (passed) {
        state.resources.silver += 185;
        state.weaponStash.rifle = (state.weaponStash.rifle ?? 0) + 1;
        adjustFactionGoodwill(state, 'outlander_union', 25);
        lootMsg = 'Crushed Bloodclaw camp! +185 Silver, 1x Bolt Rifle & +25 Outlander Goodwill!';
      } else {
        state.resources.silver += 80;
        team.forEach((p) => (p.hp = Math.max(30, p.hp - 14)));
        lootMsg = 'Skirmished with Bloodclaw guards and withdrew with +80 Silver.';
      }
    } else if (choiceId === 'sabotage') {
      state.resources.silver += passed ? 120 : 70;
      state.resources.steel += passed ? 40 : 25;
      adjustFactionGoodwill(state, 'starfarer_guild', passed ? 18 : 10);
      lootMsg = passed
        ? 'Sabotaged raider fuel depot & cached loot! +120 Silver, +40 Steel & +18 Guild Goodwill!'
        : 'Damaged raider supplies and grabbed +70 Silver, +25 Steel & +10 Guild Goodwill.';
    } else {
      state.resources.silver += 95;
      state.resources.medicine += 3;
      lootMsg = 'Clean stealth heist! +95 Silver & +3 Medicine secured without a scratch.';
    }
  } else if (node?.kind === 'smuggler') {
    if (choiceId === 'hack') {
      if (passed) {
        state.weaponStash.smg = (state.weaponStash.smg ?? 0) + 1;
        state.resources.silver += 115;
        lootMsg = 'Cracked smuggler vault! Claimed 1x Heavy SMG & +115 Silver!';
      } else {
        state.resources.silver += 65;
        lootMsg = 'Cipher tripped an alarm — team escaped with +65 Silver.';
      }
    } else if (choiceId === 'cache') {
      state.resources.steel += passed ? 50 : 30;
      state.resources.meal += passed ? 6 : 3;
      adjustFactionGoodwill(state, 'starfarer_guild', passed ? 15 : 8);
      lootMsg = passed
        ? 'Brokered smuggler supply cache: +50 Steel, +6 Meals & +15 Starfarer Goodwill!'
        : 'Secured small cache: +30 Steel, +3 Meals & +8 Starfarer Goodwill.';
    } else {
      state.resources.medicine += 4;
      state.resources.silver += 80;
      lootMsg = 'Fair relay barter complete: +4 Medicine & +80 Silver!';
    }
  } else if (node?.kind === 'shrine') {
    if (choiceId === 'study') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 45 : 25;
      }
      state.resources.silver += passed ? 90 : 45;
      lootMsg = passed
        ? 'Decoded Monolith glyphs! +45 Research RP & +90 Silver in ancient offerings.'
        : 'Sketched partial glyphs: +25 Research RP & +45 Silver.';
    } else if (choiceId === 'cache') {
      state.resources.stone += passed ? 35 : 20;
      state.resources.medicine += passed ? 4 : 2;
      adjustFactionGoodwill(state, 'outlander_union', passed ? 20 : 10);
      lootMsg = passed
        ? 'Built Pilgrim Field Cache! +35 Stone, +4 Medicine & +20 Outlander Goodwill!'
        : 'Left pilgrim supplies: +20 Stone, +2 Medicine & +10 Outlander Goodwill.';
    } else {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += 24;
      }
      for (const p of state.pawns) {
        if (p.faction === 'colony' && !p.dead) {
          p.thoughts.push({
            id: 'monolith_clarity',
            label: 'Whispering Monolith clarity',
            moodDelta: 10,
            expiresAt: state.gameTime + 260,
          });
        }
      }
      lootMsg = 'Quiet vigil complete: +24 Research RP & colony-wide +10 Inspiration Mood!';
    }
  } else if (node?.kind === 'echo_city') {
    if (choiceId === 'exchange') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 40 : 24;
      }
      state.resources.medicine += passed ? 3 : 2;
      state.resources.silver += passed ? 65 : 40;
      lootMsg = `Archive exchange with ${node.name}: +${passed ? 40 : 24} Tech RP, +${passed ? 3 : 2} Meds & +${passed ? 65 : 40} Silver!`;
    } else if (choiceId === 'cache') {
      state.resources.wood += 35;
      state.resources.steel += 35;
      state.resources.silver += 80;
      const echoFactionId = node.id.replace('node_', '');
      adjustFactionGoodwill(state, echoFactionId, 15);
      lootMsg = `Linked relay waystation with ${node.name}: +35 Wood, +35 Steel, +80 Silver & +15 Legacy Goodwill!`;
    } else {
      state.resources.steel += 45;
      state.resources.meal += 8;
      state.resources.silver += 100;
      lootMsg = `Received allied aid from ${node.name}: +45 Steel, +8 Meals, +100 Silver!`;
    }
  } else {
    if (choiceId === 'explore') {
      state.resources.wood += passed ? 50 : 30;
      state.resources.steel += passed ? 55 : 28;
      state.resources.silver += passed ? 90 : 45;
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 24 : 12;
      }
      lootMsg = passed
        ? 'Breached sealed market vault: +50 Wood, +55 Steel, +90 Silver & +24 Tech RP!'
        : 'Cleared collapsed doorway: +30 Wood, +28 Steel, +45 Silver & +12 Tech RP.';
    } else if (choiceId === 'cache') {
      state.resources.wood += 40;
      state.resources.steel += 30;
      state.resources.meal += 6;
      state.resources.silver += 65;
      lootMsg = 'Established ruins Field Cache: +40 Wood, +30 Steel, +6 Meals & +65 Silver!';
    } else {
      state.resources.meal += 4;
      state.resources.medicine += 3;
      state.resources.silver += 55;
      lootMsg = 'Safe surface salvage: +4 Meals, +3 Medicine & +55 Silver!';
    }
  }

  // Unlock next chained mystery node!
  if (node) {
    node.resolved = node.kind !== 'echo_city';
    node.mysteryStage = 2;
    if (node.nextNodeId) {
      const next = state.worldNodes?.find((n) => n.id === node.nextNodeId);
      if (next) next.discovered = true;
    }
  }

  exp.status = 'returning';
  exp.lootLog = lootMsg;
  exp.returnsAt = state.gameTime + 16;
  sound.play('trade');
  return lootMsg;
}

export function buildEchoRecordFromState(state: GameState, wealth: number): EchoColonyRecord {
  const pop = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  const avgMood =
    pop > 0
      ? state.pawns
          .filter((p) => p.faction === 'colony' && !p.dead)
          .reduce((a, b) => a + b.mood, 0) / pop
      : 60;
  return {
    id: uid('echo'),
    name: state.colonyName,
    biome: state.biome,
    dayFounded: 1,
    dayArchived: state.day,
    population: pop,
    wealth,
    goodwill: avgMood >= 55 ? 65 : 20,
    legacyBonus: avgMood >= 55 ? 'Allied Supply Drops & Trade Caravans' : 'Independent Drift-7 Rival',
  };
}

/**
 * P0-02 Arbitrage-Proof Market Pricing:
 * Market multipliers ONLY scale the Silver leg (never item quantity!), clamped to [0.82, 1.25].
 * Enforces canonical spread bounds relative to BASE_UNIT_PRICES so for every resource R:
 *   sellUnitPrice <= 0.88 * base * mult
 *   buyUnitPrice  >= 1.25 * base * mult
 * Guaranteeing buyUnitPrice >= 1.42 * sellUnitPrice (> 1.35x) — ZERO arbitrage possible.
 */
export function getOfferEffectivePrice(
  offer: TradeOffer,
  marketMultipliers?: Partial<Record<ResourceType, number>>
): { giveAmount: number; receiveAmount: number; unitPrice: number } {
  const mult = clampMarketMult(marketMultipliers?.[offer.resource]);
  const baseUnit = BASE_UNIT_PRICES[offer.resource];
  const fairUnit = baseUnit * mult;

  if (offer.side === 'sell') {
    const giveAmount = offer.give.amount; // Item quantity is NEVER scaled
    const scaledSilver = Math.max(1, Math.round(offer.receive.amount * mult));
    const maxAllowedSilver = Math.max(1, Math.floor(giveAmount * fairUnit * 0.88));
    const receiveAmount = Math.min(scaledSilver, maxAllowedSilver);
    const unitPrice = Number((receiveAmount / Math.max(1, giveAmount)).toFixed(2));
    return { giveAmount, receiveAmount, unitPrice };
  }

  // Buy offer: give silver, receive fixed item quantity
  const receiveAmount = offer.receive.amount; // Item quantity is NEVER scaled
  const scaledSilver = Math.max(1, Math.round(offer.give.amount * mult));
  const minAllowedSilver = Math.max(1, Math.ceil(receiveAmount * fairUnit * 1.25));
  const giveAmount = Math.max(scaledSilver, minAllowedSilver);
  const unitPrice = Number((giveAmount / Math.max(1, receiveAmount)).toFixed(2));
  return { giveAmount, receiveAmount, unitPrice };
}

/**
 * Legacy wrapper kept for backwards compatibility: NEVER scales non-silver item quantities,
 * and clamps any silver multiplier to [0.82, 1.25]. Prefer getOfferEffectivePrice(offer, mults).
 */
export function getDynamicTradeAmount(
  state: GameState,
  resType: ResourceType,
  baseAmount: number
): number {
  if (resType !== 'silver') {
    return Math.max(1, Math.round(baseAmount));
  }
  const mult = clampMarketMult(state.marketMultipliers?.silver);
  return Math.max(1, Math.round(baseAmount * mult));
}

export function getNextBiome(current: BiomeType): BiomeType {
  if (current === 'temperate') return 'tundra';
  if (current === 'tundra') return 'desert';
  return 'temperate';
}

