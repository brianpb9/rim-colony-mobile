import {
  RAIDER_NAMES,
  SECONDS_PER_DAY,
  STRUCTURES,
  TECH_TREE,
  TRADE_OFFERS,
  WEAPONS,
} from './constants';
import { createColonist, createDeer, uid } from './mapGen';
import { findNearestWalkable, findPath, getTileMoveCost, isTileWalkable } from './pathfinding';
import { sound } from './sound';
import {
  ActiveTool,
  GameAlert,
  GameState,
  Pawn,
  PawnFaction,
  ResourceType,
  TechId,
  Tile,
  WeaponType,
} from './types';

export function addAlert(
  state: GameState,
  title: string,
  detail: string,
  severity: GameAlert['severity'],
  focusX?: number,
  focusY?: number
) {
  state.alerts.unshift({
    id: uid('alert'),
    title,
    detail,
    severity,
    createdAt: state.gameTime,
    focusX,
    focusY,
  });
  if (state.alerts.length > 10) {
    state.alerts.length = 10;
  }
  if (!state.eventLog) state.eventLog = [];
  const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
  state.eventLog.unshift(`D${state.day} ${hh}:00 — ${title}: ${detail}`);
  if (state.eventLog.length > 18) state.eventLog.length = 18;
  if (severity === 'danger') sound.play('alert');
  else if (severity === 'good') sound.play('good');
}

export function completeActiveQuest(state: GameState): boolean {
  const q = state.activeQuest;
  if (!q) return false;
  if ((state.resources[q.needType] ?? 0) < q.needAmount) return false;
  state.resources[q.needType] -= q.needAmount;
  state.resources.silver += q.rewardSilver;
  state.resources.medicine += q.rewardMed;
  state.activeQuest = null;
  sound.play('victory');
  haptic(25);
  addAlert(
    state,
    `Quest Completed: ${q.title}`,
    `Orbital drop received: +${q.rewardSilver} Silver & +${q.rewardMed} Medicine!`,
    'good'
  );
  return true;
}

export function addFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color = '#f8fafc'
) {
  state.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.2,
    maxLife: 1.2,
  });
}

export function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count = 6,
  speed = 2.2
) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.3 + Math.random() * 0.7) * speed;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 0.35 + Math.random() * 0.35,
      maxLife: 0.7,
      size: 2 + Math.random() * 2.8,
      color,
    });
  }
}

export function addThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  gameTime: number
) {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = gameTime + durationSec;
  } else {
    pawn.thoughts.push({
      id,
      label,
      moodDelta,
      expiresAt: gameTime + durationSec,
    });
  }
}

export function canAfford(
  state: GameState,
  cost: Partial<Record<ResourceType, number>>
): boolean {
  for (const [k, v] of Object.entries(cost)) {
    if ((state.resources[k as ResourceType] ?? 0) < (v ?? 0)) return false;
  }
  return true;
}

export function spendResources(
  state: GameState,
  cost: Partial<Record<ResourceType, number>>
) {
  for (const [k, v] of Object.entries(cost)) {
    state.resources[k as ResourceType] = Math.max(
      0,
      (state.resources[k as ResourceType] ?? 0) - (v ?? 0)
    );
  }
}

export function refundResources(
  state: GameState,
  cost: Partial<Record<ResourceType, number>>,
  ratio = 1
) {
  for (const [k, v] of Object.entries(cost)) {
    if (v) {
      state.resources[k as ResourceType] =
        (state.resources[k as ResourceType] ?? 0) + Math.round(v * ratio);
    }
  }
}

export function executeTrade(state: GameState, offerId: string): boolean {
  const offer = TRADE_OFFERS.find((o) => o.id === offerId);
  if (!offer) return false;
  if ((state.resources[offer.give.type] ?? 0) < offer.give.amount) return false;
  state.resources[offer.give.type] -= offer.give.amount;
  state.resources[offer.receive.type] =
    (state.resources[offer.receive.type] ?? 0) + offer.receive.amount;
  sound.play('trade');
  return true;
}

export function haptic(ms = 18) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore
    }
  }
}

export function craftFlakArmor(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn || pawn.hasArmor) return false;
  if (!state.research.unlocked.armory) return false;
  if (state.resources.steel < 15) return false;
  state.resources.steel -= 15;
  pawn.hasArmor = true;
  sound.play('build');
  haptic(20);
  addFloatingText(state, pawn.x, pawn.y - 0.5, '+Flak Armor!', '#fbbf24');
  return true;
}

export function recruitDownedRaider(state: GameState, raiderId: string): boolean {
  const raider = state.pawns.find(
    (p) => p.id === raiderId && p.faction === 'raider' && p.downed && !p.dead
  );
  if (!raider) return false;
  if (state.resources.silver < 25) return false;

  state.resources.silver -= 25;
  raider.faction = 'colony';
  raider.downed = false;
  raider.bleeding = 0;
  raider.hp = Math.round(raider.maxHp * 0.65);
  raider.shirtColor = '#0ea5e9';
  raider.hatColor = undefined;
  raider.trait = 'Reformed';
  raider.traitDesc = 'Recruited former pirate';
  raider.roles = {
    builder: true,
    miner: true,
    grower: true,
    cook: false,
    doctor: false,
    hauler: true,
    researcher: false,
  };
  raider.food = 75;
  raider.rest = 75;
  raider.mood = 72;
  raider.job = { type: 'idle', label: 'Recruited!' };
  addThought(raider, 'recruited', 'New beginning', 12, 180, state.gameTime);
  addFloatingText(state, raider.x, raider.y - 0.6, `${raider.name} Joined!`, '#4ade80');
  addAlert(
    state,
    `Recruited ${raider.name}!`,
    `${raider.name} joined your colony with their ${WEAPONS[raider.weapon].name}!`,
    'good',
    raider.x,
    raider.y
  );
  haptic(30);
  return true;
}

export function ransomPrisoner(state: GameState, raiderId: string): boolean {
  const idx = state.pawns.findIndex(
    (p) => p.id === raiderId && p.faction === 'raider' && p.downed && !p.dead
  );
  if (idx === -1) return false;
  const pris = state.pawns[idx];
  state.resources.silver += 90;
  addFloatingText(state, pris.x, pris.y - 0.5, '+90 Silver (Ransom!)', '#facc15');
  addAlert(
    state,
    `Prisoner Ransomed: ${pris.name}`,
    `A passing faction paid +90 Silver to ransom ${pris.name}.`,
    'good'
  );
  state.pawns.splice(idx, 1);
  sound.play('trade');
  haptic(25);
  return true;
}

export function openVisitorProfile(state: GameState, visitorId: string): boolean {
  const v = state.pawns.find(
    (p) => p.id === visitorId && (p.faction === 'visitor' || p.faction === 'trader') && !p.dead
  );
  if (!v) return false;
  state.pendingEvent = {
    id: uid('ev'),
    kind: 'traveler_offer',
    title: v.faction === 'trader' ? `Caravan Merchant: ${v.name}` : `Passing Traveler: ${v.name}`,
    story:
      v.faction === 'trader'
        ? `${v.name} is traveling with the frontier caravan. You can recruit them for your settlement, send them on their way, or arrest them (risky!).`
        : `${v.name} is passing near ${state.colonyName}. Inspect their skills — invite them to settle, let them pass, or arrest them into prison!`,
    backstory: v.backstory ?? 'Frontier Drifter',
    age: v.age ?? 28,
    giftNote: v.faction === 'trader' ? 'Carries merchant supplies (+35 Silver)' : undefined,
    giftSilver: v.faction === 'trader' ? 35 : 0,
    candidate: v,
  };
  state.speed = 0;
  sound.play('click');
  return true;
}

export function resolveArrivalEvent(
  state: GameState,
  decision: 'accept' | 'decline' | 'arrest'
): boolean {
  const ev = state.pendingEvent;
  if (!ev) return false;
  const cand = ev.candidate;
  const center = getColonyCenter(state);
  const existingIdx = state.pawns.findIndex((p) => p.id === cand.id);

  if (decision === 'accept') {
    const spot =
      existingIdx >= 0
        ? { x: state.pawns[existingIdx].x, y: state.pawns[existingIdx].y }
        : findNearestWalkable(state, center.x + (Math.random() - 0.5) * 4, center.y + (Math.random() - 0.5) * 4, 'colony');
    const joined: Pawn = {
      ...cand,
      faction: 'colony',
      x: spot.x,
      y: spot.y,
      downed: false,
      dead: false,
      leavesAt: undefined,
      mood: 76,
      food: 82,
      rest: 82,
      job: { type: 'idle', label: 'Settling in' },
      path: [],
    };
    addThought(joined, 'welcomed', 'Welcomed to colony', 10, 180, state.gameTime);
    if (existingIdx >= 0) {
      state.pawns[existingIdx] = joined;
    } else {
      state.pawns.push(joined);
    }
    if (ev.giftSilver) state.resources.silver += ev.giftSilver;
    if (ev.giftMed) state.resources.medicine += ev.giftMed;
    addFloatingText(state, joined.x, joined.y - 0.6, `${joined.name} Joined!`, '#4ade80');
    addAlert(
      state,
      `${joined.name} Joined ${state.colonyName}!`,
      `${joined.name} (${joined.trait} · ${ev.backstory}) is now a colonist!`,
      'good',
      joined.x,
      joined.y
    );
    sound.play('good');
    if (ev.pursuersCount && ev.pursuersCount > 0) {
      // Spawn chasing raiders from map edge!
      triggerStorytellerEvent(state, 'raid');
    }
  } else if (decision === 'arrest') {
    const spot =
      existingIdx >= 0
        ? { x: state.pawns[existingIdx].x, y: state.pawns[existingIdx].y }
        : findNearestWalkable(state, center.x + 2, center.y + 1, 'colony');
    const prisoner: Pawn = {
      ...cand,
      faction: 'raider',
      x: spot.x,
      y: spot.y,
      hp: Math.max(30, Math.round(cand.maxHp * 0.45)),
      downed: true,
      bleeding: 0,
      leavesAt: undefined,
      hatColor: '#450a0a',
      job: { type: 'idle', label: 'Captured Prisoner' },
      path: [],
    };
    if (existingIdx >= 0) {
      state.pawns[existingIdx] = prisoner;
    } else {
      state.pawns.push(prisoner);
    }
    addFloatingText(state, prisoner.x, prisoner.y - 0.6, `Arrested ${prisoner.name}!`, '#f59e0b');
    addAlert(
      state,
      `Captured Prisoner: ${prisoner.name}`,
      `Tap ${prisoner.name} to Recruit (25 Silver) or Ransom (+90 Silver)!`,
      'warn',
      prisoner.x,
      prisoner.y
    );
    sound.play('draft');
  } else {
    // Decline / turn away
    if (existingIdx >= 0) {
      state.pawns[existingIdx].leavesAt = state.gameTime;
    }
    addAlert(
      state,
      `Turned Away ${cand.name}`,
      `${cand.name} moved on down the frontier trail.`,
      'info'
    );
    sound.play('click');
  }

  state.pendingEvent = null;
  if (state.speed === 0 && !(ev.pursuersCount && decision === 'accept')) {
    state.speed = 1;
  }
  haptic(25);
  return true;
}

export function useFieldMedkit(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) return false;
  if (state.resources.medicine < 1) return false;
  if (pawn.hp >= pawn.maxHp && pawn.bleeding <= 0 && !pawn.downed) return false;

  state.resources.medicine -= 1;
  pawn.bleeding = 0;
  pawn.downed = false;
  pawn.hp = Math.min(pawn.maxHp, pawn.hp + 40);
  addThought(pawn, 'tended', 'Field Medkit patched', 6, 120, state.gameTime);
  spawnParticles(state, pawn.x, pawn.y, '#4ade80', 10, 2.2);
  addFloatingText(state, pawn.x, pawn.y - 0.6, '+40 HP Medkit!', '#4ade80');
  sound.play('good');
  haptic(20);
  return true;
}

export function installBionicUpgrade(state: GameState, pawnId: string): boolean {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn || pawn.hasBionic) return false;
  if (!state.research.unlocked.medicine_craft && !state.research.unlocked.armory) return false;
  if (state.resources.steel < 40 || state.resources.medicine < 2) return false;

  state.resources.steel -= 40;
  state.resources.medicine -= 2;
  pawn.hasBionic = true;
  pawn.maxHp += 25;
  pawn.hp = Math.min(pawn.maxHp, pawn.hp + 25);
  spawnParticles(state, pawn.x, pawn.y, '#22d3ee', 14, 2.8);
  addFloatingText(state, pawn.x, pawn.y - 0.6, '🦾 Bionic Installed!', '#22d3ee');
  addThought(pawn, 'bionic_joy', 'Bionic body', 8, 240, state.gameTime);
  sound.play('good');
  haptic(30);
  return true;
}

function maybeLevelSkill(
  state: GameState,
  pawn: Pawn,
  skill: keyof Pawn['skills'],
  chance = 0.22
) {
  if (pawn.faction !== 'colony' || pawn.skills[skill] >= 15) return;
  if (Math.random() < chance) {
    pawn.skills[skill] += 1;
    const label = skill.charAt(0).toUpperCase() + skill.slice(1);
    addFloatingText(state, pawn.x, pawn.y - 0.75, `★ ${label} Lv.${pawn.skills[skill]}!`, '#fde047');
    sound.play('nuzzle');
  }
}

export function startShipLaunch(state: GameState): boolean {
  if (state.shipLaunch.active || state.victory) return false;
  const hasReactor = hasBuiltStructure(state, 'ship_reactor');
  if (!hasReactor) return false;
  state.shipLaunch = {
    active: true,
    progress: 0,
    nextWaveAt: state.gameTime + 6,
    wavesSpawned: 0,
  };
  addAlert(
    state,
    'Ship Reactor Charging!',
    'Defend the Ship Reactor against final pirate waves until launch reaches 100%!',
    'danger'
  );
  return true;
}

export function hasBuiltStructure(state: GameState, type: string): boolean {
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (state.tiles[y][x].structure?.type === type) return true;
    }
  }
  return false;
}

export function countBuiltStructure(state: GameState, type: string): number {
  let count = 0;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (state.tiles[y][x].structure?.type === type) count++;
    }
  }
  return count;
}

export function getColonyPower(state: GameState): {
  generated: number;
  demand: number;
  powered: boolean;
} {
  const demand =
    (countBuiltStructure(state, 'stove') +
      countBuiltStructure(state, 'turret') +
      countBuiltStructure(state, 'research_bench')) *
    200;
  if (state.weather.type === 'solar_flare') {
    return { generated: 0, demand, powered: false };
  }
  const isDay = state.hour >= 6 && state.hour <= 20;
  const solars = countBuiltStructure(state, 'solar_panel');
  const batteries = countBuiltStructure(state, 'battery');
  const generated = solars * (isDay ? 600 : 180) + batteries * 350;
  return {
    generated,
    demand,
    powered: generated > 0 && generated >= demand,
  };
}

export function getAmbientTemperature(state: GameState): number {
  const base = state.biome === 'desert' ? 31 : state.biome === 'tundra' ? -6 : 20;
  const diurnal = Math.sin(((state.hour - 8) / 24) * Math.PI * 2) * (state.biome === 'desert' ? 9 : 6);
  let weatherDelta = 0;
  if (state.weather.type === 'heatwave') weatherDelta = 14;
  else if (state.weather.type === 'cold_snap') weatherDelta = -16;
  else if (state.weather.type === 'rain') weatherDelta = -3;
  return Math.round(base + diurnal + weatherDelta);
}

export function triggerColonyRally(state: GameState): boolean {
  if (state.resources.silver < 30) return false;
  if (state.rallyUntil && state.rallyUntil > state.gameTime) return false;
  state.resources.silver -= 30;
  state.rallyUntil = state.gameTime + 35;
  for (const c of state.pawns) {
    if (c.faction === 'colony' && !c.dead) {
      addThought(c, 'inspired_rally', 'Inspired Rally!', 10, 60, state.gameTime);
      spawnParticles(state, c.x, c.y, '#facc15', 10, 2.5);
      addFloatingText(state, c.x, c.y - 0.65, '⚡ RALLY +10!', '#fde047');
    }
  }
  sound.play('victory');
  haptic(25);
  addAlert(
    state,
    'Colony Rally Active!',
    'All colonists gain +10 Mood and +25% move & fire speed for 35s!',
    'good'
  );
  return true;
}

export function getColonyWealth(state: GameState): number {
  const r = state.resources;
  const resWealth =
    r.wood * 2 +
    r.steel * 4 +
    r.stone * 3 +
    r.raw_food * 2 +
    r.meal * 10 +
    r.medicine * 18 +
    r.silver;
  return Math.round(resWealth + state.stats.structuresBuilt * 45);
}

export function getCurrentMilestone(state: GameState): {
  step: number;
  label: string;
  tip: string;
  done: number;
  total: number;
} {
  const beds = countBuiltStructure(state, 'bed') + countBuiltStructure(state, 'med_bed');
  if (beds < 3) {
    return {
      step: 1,
      label: 'Step 1: Build 3 Beds & Shelter',
      tip: 'Build Wood Walls + Door + 3 Beds so colonists rest well (+5 Mood).',
      done: beds,
      total: 3,
    };
  }
  const hearth = countBuiltStructure(state, 'campfire') + countBuiltStructure(state, 'stove');
  const tables = countBuiltStructure(state, 'table');
  if (hearth < 1 || tables < 1) {
    return {
      step: 2,
      label: 'Step 2: Build Campfire & Table',
      tip: 'Build a Campfire to cook meals & a Dining Table (+4 Mood).',
      done: (hearth >= 1 ? 1 : 0) + (tables >= 1 ? 1 : 0),
      total: 2,
    };
  }
  const desks = countBuiltStructure(state, 'research_bench');
  if (desks < 1) {
    return {
      step: 3,
      label: 'Step 3: Build Research Desk',
      tip: 'Build a Research Desk so colonists can unlock Solar Panels & Batteries!',
      done: 0,
      total: 1,
    };
  }
  if (!state.research.unlocked.electricity) {
    const pct = Math.min(35, Math.round(state.research.progress.electricity ?? 0));
    return {
      step: 4,
      label: 'Step 4: Research Solar & Batteries',
      tip: 'Your researcher is studying Electricity at the Research Desk!',
      done: pct,
      total: 35,
    };
  }
  const powerAndDef =
    Math.min(1, countBuiltStructure(state, 'solar_panel')) +
    Math.min(2, countBuiltStructure(state, 'sandbag') + countBuiltStructure(state, 'turret'));
  if (powerAndDef < 3) {
    return {
      step: 5,
      label: 'Step 5: Build Solar & Defenses',
      tip: 'Build 1 Solar Panel (+600W) and 2 Sandbags/Turrets for raid defense.',
      done: powerAndDef,
      total: 3,
    };
  }
  if (!state.research.unlocked.starship) {
    const unlockedCount = Object.values(state.research.unlocked).filter(Boolean).length;
    return {
      step: 6,
      label: 'Step 6: Research Starship Escape',
      tip: 'Unlock Turrets, Flak Armor & Starship Escape to leave the rimworld!',
      done: unlockedCount,
      total: TECH_TREE.length,
    };
  }
  if (!hasBuiltStructure(state, 'ship_reactor')) {
    return {
      step: 6,
      label: 'Final: Build Ship Reactor',
      tip: 'Build the Escape Ship Reactor and fortify your perimeter!',
      done: 0,
      total: 1,
    };
  }
  return {
    step: 6,
    label: state.shipLaunch.active ? 'Defend Ship Launch!' : 'Activate Ship Launch!',
    tip: 'Hold off 3 final pirate & mechanoid waves to escape orbit!',
    done: Math.round(state.shipLaunch.progress),
    total: 100,
  };
}

export function applyToolAtTile(
  state: GameState,
  tx: number,
  ty: number,
  tool: ActiveTool
): boolean {
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;
  const tile = state.tiles[ty][tx];

  if (tool.category === 'orders') {
    if (tool.action === 'cancel') {
      let changed = false;
      if (tile.designation !== 'none') {
        tile.designation = 'none';
        changed = true;
      }
      if (tile.blueprint) {
        refundResources(state, STRUCTURES[tile.blueprint.structure].cost, 1);
        tile.blueprint = null;
        changed = true;
      }
      for (const p of state.pawns) {
        if (p.faction === 'wildlife' && !p.dead && Math.floor(p.x) === tx && Math.floor(p.y) === ty && p.markedForHunt) {
          p.markedForHunt = false;
          changed = true;
        }
      }
      return changed;
    }
    if (tool.action === 'hunt') {
      let changed = false;
      for (const p of state.pawns) {
        if (
          p.faction === 'wildlife' &&
          !p.dead &&
          !p.markedForHunt &&
          Math.hypot(p.x - (tx + 0.5), p.y - (ty + 0.5)) < 1.25
        ) {
          p.markedForHunt = true;
          addFloatingText(state, p.x, p.y - 0.5, 'Marked: Hunt', '#f59e0b');
          changed = true;
        }
      }
      return changed;
    }
    if (tool.action === 'chop' && tile.natural === 'tree' && tile.designation !== 'chop') {
      tile.designation = 'chop';
      return true;
    }
    if (
      tool.action === 'mine' &&
      (tile.natural === 'rock' || tile.natural === 'steel_ore') &&
      tile.designation !== 'mine'
    ) {
      tile.designation = 'mine';
      return true;
    }
    if (
      tool.action === 'harvest' &&
      (tile.natural === 'berry_bush' || tile.natural === 'crop_rice') &&
      tile.designation !== 'harvest'
    ) {
      tile.designation = 'harvest';
      return true;
    }
    if (
      tool.action === 'deconstruct' &&
      tile.structure &&
      tile.designation !== 'deconstruct'
    ) {
      tile.designation = 'deconstruct';
      return true;
    }
    return false;
  }

  if (tool.category === 'zones') {
    if (tool.zone === 'clear') {
      if (tile.zone !== 'none') {
        tile.zone = 'none';
        return true;
      }
      return false;
    }
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (tool.zone === 'grow' && (tile.terrain === 'wood_floor' || tile.terrain === 'stone_floor' || tile.terrain === 'sand')) {
      return false;
    }
    if (tile.zone !== tool.zone) {
      tile.zone = tool.zone;
      return true;
    }
    return false;
  }

  if (tool.category === 'build') {
    const structType = tool.structure;
    const def = STRUCTURES[structType];
    if (def.requiresTech && !state.research.unlocked[def.requiresTech]) {
      addFloatingText(state, tx + 0.5, ty + 0.3, `Requires ${def.requiresTech} tech!`, '#f87171');
      return false;
    }
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      return false;
    }
    if (tile.blueprint) return false;

    const isFloor = structType === 'wood_floor' || structType === 'stone_floor';
    if (isFloor) {
      if (tile.terrain === structType) return false;
    } else {
      if (tile.structure) return false;
    }

    if (!canAfford(state, def.cost)) {
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Not enough resources!', '#f87171');
      return false;
    }

    spendResources(state, def.cost);
    if (tile.natural === 'tree' || tile.natural === 'berry_bush') {
      tile.natural = 'none';
    }
    tile.blueprint = {
      structure: structType,
      progress: 0,
      workRequired: def.work,
    };
    sound.play('click');
    return true;
  }

  return false;
}

export function toggleDraft(state: GameState, pawnId: string) {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead && !p.downed);
  if (!pawn) return;
  pawn.drafted = !pawn.drafted;
  pawn.path = [];
  pawn.draftTargetX = undefined;
  pawn.draftTargetY = undefined;
  pawn.draftAttackId = undefined;
  pawn.job = { type: 'idle', label: pawn.drafted ? 'Drafted (Hold)' : 'Idle' };
  sound.play('draft');
}

export function setAllDrafted(state: GameState, drafted: boolean) {
  for (const p of state.pawns) {
    if (p.faction === 'colony' && !p.dead && !p.downed) {
      p.drafted = drafted;
      p.path = [];
      p.draftTargetX = undefined;
      p.draftTargetY = undefined;
      p.draftAttackId = undefined;
      p.job = { type: 'idle', label: drafted ? 'Drafted (Hold)' : 'Idle' };
    }
  }
  sound.play('draft');
}

export function commandDraftedMove(state: GameState, pawnIds: string[], tx: number, ty: number) {
  const draftedPawns = state.pawns.filter(
    (p) => pawnIds.includes(p.id) && p.faction === 'colony' && p.drafted && !p.dead && !p.downed
  );
  if (draftedPawns.length === 0) return;

  const n = draftedPawns.length;
  const half = Math.floor((n - 1) / 2);

  draftedPawns.forEach((p, idx) => {
    const dx = idx - half;
    const dy = 0;
    const dest = findNearestWalkable(state, tx + dx, ty + dy, 'colony');
    p.draftTargetX = dest.x;
    p.draftTargetY = dest.y;
    p.draftAttackId = undefined;
    p.path = findPath(state, p.x, p.y, dest.x, dest.y, { faction: 'colony' });
    p.job = { type: 'move', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Line Formation' };
  });
  sound.play('click');
}

export function commandDraftedAttack(state: GameState, pawnIds: string[], targetId: string) {
  const target = state.pawns.find((p) => p.id === targetId && !p.dead);
  if (!target) return;
  for (const p of state.pawns) {
    if (pawnIds.includes(p.id) && p.faction === 'colony' && p.drafted && !p.dead && !p.downed) {
      p.draftAttackId = targetId;
      p.job = { type: 'attack', targetId, label: `Attacking ${target.name}` };
    }
  }
  sound.play('draft');
}

export function commandDraftedAutoCover(state: GameState): number {
  const drafted = state.pawns.filter(
    (p) => p.faction === 'colony' && p.drafted && !p.dead && !p.downed
  );
  if (drafted.length === 0) return 0;

  // Collect all walkable tiles adjacent to sandbags or walls
  const coverSpots: Array<{ x: number; y: number; priority: number }> = [];
  for (let y = 1; y < state.height - 1; y++) {
    for (let x = 1; x < state.width - 1; x++) {
      const tile = state.tiles[y][x];
      if (!isTileWalkable(tile, 'colony') || tile.terrain === 'water') continue;
      let prio = 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const st = state.tiles[y + dy]?.[x + dx]?.structure?.type;
        if (st === 'sandbag') prio = Math.max(prio, 2);
        else if (st === 'wood_wall' || st === 'stone_wall') prio = Math.max(prio, 1);
      }
      if (prio > 0) coverSpots.push({ x, y, priority: prio });
    }
  }

  if (coverSpots.length === 0) {
    addFloatingText(state, drafted[0].x, drafted[0].y - 0.6, 'Build Sandbags for cover!', '#f59e0b');
    return 0;
  }

  const claimed = new Set<string>();
  let assigned = 0;
  for (const p of drafted) {
    let best: { x: number; y: number; score: number } | null = null;
    for (const spot of coverSpots) {
      const key = `${spot.x},${spot.y}`;
      if (claimed.has(key)) continue;
      const dist = Math.hypot(spot.x + 0.5 - p.x, spot.y + 0.5 - p.y);
      const score = dist - spot.priority * 4;
      if (!best || score < best.score) {
        best = { x: spot.x, y: spot.y, score };
      }
    }
    if (best) {
      claimed.add(`${best.x},${best.y}`);
      p.draftTargetX = best.x + 0.5;
      p.draftTargetY = best.y + 0.5;
      p.path = findPath(state, p.x, p.y, best.x + 0.5, best.y + 0.5, { faction: 'colony' });
      p.job = { type: 'move', targetX: best.x, targetY: best.y, label: 'Taking cover!' };
      addFloatingText(state, p.x, p.y - 0.5, 'Taking Cover!', '#38bdf8');
      assigned++;
    }
  }
  sound.play('draft');
  haptic(20);
  return assigned;
}

function getColonyCenter(state: GameState): { x: number; y: number } {
  const cols = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  if (cols.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const c of cols) {
      sx += c.x;
      sy += c.y;
    }
    return { x: sx / cols.length, y: sy / cols.length };
  }
  return { x: state.width / 2, y: state.height / 2 };
}

function computeCoverBonus(state: GameState, defender: Pawn, attackerX: number, attackerY: number): number {
  const dx = attackerX - defender.x;
  const dy = attackerY - defender.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = Math.round(defender.x + (dx / len) * 0.9);
  const ny = Math.round(defender.y + (dy / len) * 0.9);

  let bestCover = 0;
  const checkTiles = [
    { x: Math.floor(defender.x), y: Math.floor(defender.y) },
    { x: nx, y: ny },
  ];
  for (const pos of checkTiles) {
    const t = state.tiles[pos.y]?.[pos.x];
    if (!t) continue;
    if (t.structure) {
      bestCover = Math.max(bestCover, STRUCTURES[t.structure.type].cover);
    } else if (t.natural === 'tree' || t.natural === 'rock' || t.natural === 'steel_ore') {
      bestCover = Math.max(bestCover, 0.35);
    }
  }
  return bestCover;
}

function isPawnNearCover(state: GameState, pawn: Pawn): boolean {
  const px = Math.floor(pawn.x);
  const py = Math.floor(pawn.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const t = state.tiles[py + dy]?.[px + dx];
      if (t?.structure && STRUCTURES[t.structure.type].cover >= 0.5) {
        return true;
      }
    }
  }
  return false;
}

function fireWeapon(state: GameState, attacker: Pawn, target: Pawn) {
  const w = WEAPONS[attacker.weapon];
  const rallyMult =
    attacker.faction === 'colony' && state.rallyUntil && state.rallyUntil > state.gameTime ? 0.78 : 1;
  const speedMult = (attacker.trait === 'Trigger-Happy' ? 0.75 : 1) * rallyMult;
  attacker.attackCooldown = w.cooldown * speedMult;
  attacker.facing = Math.atan2(target.y - attacker.y, target.x - attacker.x);

  if (w.melee) {
    const skillBonus = (attacker.skills.melee - 5) * 0.025;
    const hitChance = Math.min(0.95, Math.max(0.35, w.accuracy + skillBonus));
    sound.play('hit');
    if (Math.random() <= hitChance) {
      applyDamageToPawn(state, target, w.damage, attacker.weapon === 'knife');
    } else {
      addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
    }
    return;
  }

  sound.play(attacker.weapon === 'charge_rifle' ? 'charge' : 'shoot');
  const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
  const cover = computeCoverBonus(state, target, attacker.x, attacker.y);
  const skillBonus = (attacker.skills.shooting - 5) * 0.025;
  const hitChance = Math.min(0.94, Math.max(0.18, w.accuracy + skillBonus - cover * 0.55 - dist * 0.015));

  const willHit = Math.random() <= hitChance;
  const isCrit = willHit && attacker.skills.shooting >= 8 && Math.random() < 0.18;
  const finalDmg = willHit ? (isCrit ? Math.round(w.damage * 1.6) : w.damage) : 0;
  if (isCrit) {
    addFloatingText(state, attacker.x, attacker.y - 0.65, 'CRIT!', '#facc15');
    maybeLevelSkill(state, attacker, 'shooting', 0.35);
  }
  const jitter = willHit ? 0.12 : 0.95;
  const aimX = target.x + (Math.random() - 0.5) * jitter;
  const aimY = target.y + (Math.random() - 0.5) * jitter;
  const angle = Math.atan2(aimY - attacker.y, aimX - attacker.x);

  spawnParticles(state, attacker.x + Math.cos(angle) * 0.4, attacker.y + Math.sin(angle) * 0.4, '#fef08a', 3, 1.5);

  state.projectiles.push({
    id: uid('proj'),
    x: attacker.x,
    y: attacker.y,
    vx: Math.cos(angle) * w.projectileSpeed,
    vy: Math.sin(angle) * w.projectileSpeed,
    targetX: aimX,
    targetY: aimY,
    damage: finalDmg,
    sourceFaction: attacker.faction,
    color: isCrit ? '#facc15' : w.color,
    life: Math.min(1.4, (dist + 2) / w.projectileSpeed),
  });
}

function applyDamageToPawn(state: GameState, target: Pawn, rawDamage: number, causeBleed: boolean) {
  if (target.dead) return;
  const damage = target.hasArmor ? Math.max(2, Math.round(rawDamage * 0.65)) : rawDamage;
  target.hp -= damage;
  spawnParticles(state, target.x, target.y, '#ef4444', 7, 2.4);
  state.decals.push({
    x: target.x + (Math.random() - 0.5) * 0.35,
    y: target.y + (Math.random() - 0.5) * 0.35,
    radius: 4 + Math.random() * 4,
    color: 'rgba(153, 27, 27, 0.55)',
    life: 24,
    maxLife: 24,
  });
  if (state.decals.length > 45) state.decals.shift();
  state.screenShake = Math.min(7, state.screenShake + (damage >= 20 ? 3.5 : 1.6));
  addFloatingText(state, target.x, target.y - 0.5, `-${damage}`, '#f87171');

  if (causeBleed || damage >= 14) {
    target.bleeding = Math.min(2.2, target.bleeding + 0.32);
  }

  if (target.faction === 'colony') {
    addThought(target, 'pain', 'In pain', -10, 90, state.gameTime);
  }

  if (target.hp <= 0) {
    if (target.faction === 'colony' && !target.downed && target.hp > -30) {
      target.hp = 14;
      target.downed = true;
      target.drafted = false;
      target.path = [];
      target.job = { type: 'idle', label: 'Downed! Needs rescue' };
      haptic(40);
      addAlert(
        state,
        `${target.name} is Downed!`,
        'A colonist with Doctor role will rescue & tend them.',
        'danger',
        target.x,
        target.y
      );
    } else if (target.faction === 'raider' && !target.downed && Math.random() < 0.4) {
      target.hp = 15;
      target.downed = true;
      target.bleeding = 0;
      target.path = [];
      target.job = { type: 'idle', label: 'Downed Pirate (Tap to Recruit!)' };
      addFloatingText(state, target.x, target.y - 0.6, 'Downed!', '#fbbf24');
      addAlert(
        state,
        `Prisoner Downed: ${target.name}`,
        'Tap the downed pirate to Recruit them for 25 Silver!',
        'good',
        target.x,
        target.y
      );
    } else {
      target.hp = 0;
      target.dead = true;
      target.downed = false;
      target.drafted = false;
      target.path = [];
      spawnParticles(state, target.x, target.y, '#dc2626', 14, 3.2);

      if (target.faction === 'colony') {
        addAlert(state, `${target.name} died`, 'A tragic loss for the colony.', 'danger', target.x, target.y);
        for (const c of state.pawns) {
          if (c.faction === 'colony' && !c.dead) {
            addThought(c, 'colonist_died', 'Colonist died', -14, 180, state.gameTime);
          }
        }
      } else if (target.faction === 'wildlife') {
        state.stats.animalsHunted += 1;
        state.resources.raw_food += 10;
        addFloatingText(state, target.x, target.y - 0.6, '+10 Meat', '#4ade80');
      } else {
        state.stats.raidersDefeated += 1;
        // Drop silver + resource loot
        const silverDrop = 22 + Math.floor(Math.random() * 18);
        state.resources.silver += silverDrop;
        const lootType: ResourceType =
          target.faction === 'animal'
            ? 'raw_food'
            : Math.random() < 0.45
              ? 'steel'
              : Math.random() < 0.75
                ? 'medicine'
                : 'meal';
        const amount = lootType === 'steel' ? 14 : lootType === 'raw_food' ? 8 : 2;
        state.groundItems.push({
          id: uid('loot'),
          type: lootType,
          amount,
          x: target.x,
          y: target.y,
        });
        addFloatingText(state, target.x, target.y - 0.7, `+${silverDrop} Ag & ${lootType}`, '#fde047');

        const remainingHostiles = state.pawns.filter(
          (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
        );
        if (remainingHostiles.length === 0) {
          state.raidsDefeated += 1;
          addAlert(
            state,
            'Threat Defeated!',
            'All hostiles eliminated! Haul dropped supplies & tend the wounded.',
            'good',
            target.x,
            target.y
          );
          for (const c of state.pawns) {
            if (c.faction === 'colony' && !c.dead) {
              addThought(c, 'raid_won', 'Defended colony', 8, 120, state.gameTime);
            }
          }
        }
      }
    }
  }
}

const VISITOR_ARCHETYPES: Array<{
  backstory: string;
  specialty: keyof Pawn['skills'];
  weapon: WeaponType;
  giftSilver?: number;
  giftMed?: number;
}> = [
  { backstory: 'Ex-Space Marine', specialty: 'shooting', weapon: 'rifle' },
  { backstory: 'Glitterworld Surgeon', specialty: 'medical', weapon: 'pistol', giftMed: 3 },
  { backstory: 'Frontier Architect', specialty: 'construction', weapon: 'pistol' },
  { backstory: 'Tribal Sharpshooter', specialty: 'shooting', weapon: 'bow' },
  { backstory: 'Pit Brawler', specialty: 'melee', weapon: 'knife' },
  { backstory: 'Orbital Chef', specialty: 'cooking', weapon: 'knife', giftSilver: 45 },
  { backstory: 'Deep-Core Miner', specialty: 'mining', weapon: 'pistol' },
  { backstory: 'Xenobiologist', specialty: 'intellectual', weapon: 'pistol', giftSilver: 55 },
  { backstory: 'Botanist Nomad', specialty: 'growing', weapon: 'bow' },
];

function createProfiledStranger(
  state: GameState,
  x: number,
  y: number,
  faction: 'colony' | 'visitor' | 'trader'
): { pawn: Pawn; backstory: string; age: number; giftSilver: number; giftMed: number } {
  const used = new Set(state.pawns.map((p) => p.name));
  const arch = VISITOR_ARCHETYPES[Math.floor(Math.random() * VISITOR_ARCHETYPES.length)];
  const base = createColonist(x, y, state.pawns.length + Math.floor(Math.random() * 50), arch.weapon, used);
  const age = 21 + Math.floor(Math.random() * 29);
  // Make their specialty unmistakably strong (10–14) so profiling choices are super meaningful!
  base.skills[arch.specialty] = 10 + Math.floor(Math.random() * 5);
  base.faction = faction;
  base.backstory = arch.backstory;
  base.age = age;
  if (faction === 'trader') {
    base.shirtColor = '#d97706';
    base.hatColor = '#78350f';
    base.leavesAt = state.gameTime + 95;
    base.job = { type: 'move', label: 'Trading caravan' };
  } else if (faction === 'visitor') {
    base.shirtColor = '#0d9488';
    base.hatColor = '#134e4a';
    base.leavesAt = state.gameTime + 80;
    base.job = { type: 'move', label: 'Passing traveler' };
  }
  return {
    pawn: base,
    backstory: arch.backstory,
    age,
    giftSilver: arch.giftSilver ?? 0,
    giftMed: arch.giftMed ?? 0,
  };
}

export function triggerStorytellerEvent(
  state: GameState,
  forced?:
    | 'raid'
    | 'cargo'
    | 'wanderer'
    | 'refugee'
    | 'visitor'
    | 'manhunter'
    | 'rain'
    | 'trader'
    | 'flashstorm'
    | 'drop_pod_raid'
    | 'quest'
    | 'solar_flare'
    | 'heatwave'
    | 'cold_snap'
) {
  const roll = Math.random();
  let kind = forced;
  if (!kind) {
    const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    if (state.day === 1) {
      // Lively Day-1 RimWorld world: travelers, caravan, wanderer seeking settlement, or quest!
      if (roll < 0.34 && !state.pendingEvent) kind = 'wanderer';
      else if (roll < 0.64) kind = 'trader';
      else if (roll < 0.85) kind = 'visitor';
      else kind = 'quest';
    } else if (roll < 0.22) {
      kind = 'raid';
    } else if (roll < 0.31 && state.day >= 3) {
      kind = 'drop_pod_raid';
    } else if (roll < 0.44) {
      kind = 'trader';
    } else if (roll < 0.56 && !state.pendingEvent && colonistCount < 8) {
      kind = Math.random() < 0.5 ? 'wanderer' : 'refugee';
    } else if (roll < 0.66) {
      kind = 'visitor';
    } else if (roll < 0.74 && !state.activeQuest) {
      kind = 'quest';
    } else if (roll < 0.81) {
      kind = 'cargo';
    } else if (roll < 0.87) {
      kind = 'manhunter';
    } else if (roll < 0.91) {
      kind = 'flashstorm';
    } else if (roll < 0.94 && state.day >= 2) {
      kind = 'solar_flare';
    } else if (roll < 0.97 && state.day >= 2) {
      kind = state.biome === 'tundra' ? 'cold_snap' : 'heatwave';
    } else if (roll < 0.985 && state.day >= 2) {
      kind = 'cold_snap';
    } else {
      kind = 'rain';
    }
  }

  const edgeSpawn = () => {
    const side = Math.floor(Math.random() * 4);
    if (side === 0) return { x: 2, y: 4 + Math.floor(Math.random() * (state.height - 8)) };
    if (side === 1) return { x: state.width - 3, y: 4 + Math.floor(Math.random() * (state.height - 8)) };
    if (side === 2) return { x: 4 + Math.floor(Math.random() * (state.width - 8)), y: 2 };
    return { x: 4 + Math.floor(Math.random() * (state.width - 8)), y: state.height - 3 };
  };

  if (kind === 'raid') {
    const pos = edgeSpawn();
    const wealthBonus = Math.min(2, Math.floor(getColonyWealth(state) / 1400));
    const count = Math.min(7, Math.max(1, Math.floor(1 + state.day * 0.55) + wealthBonus));
    const weapons: WeaponType[] = ['club', 'knife', 'bow', 'pistol', 'smg'];
    for (let i = 0; i < count; i++) {
      const spot = findNearestWalkable(state, pos.x + (i % 3) - 1, pos.y + Math.floor(i / 3), 'raider');
      const weapon = weapons[Math.min(weapons.length - 1, Math.floor(Math.random() * (2 + state.day * 0.5)))];
      const name = RAIDER_NAMES[Math.floor(Math.random() * RAIDER_NAMES.length)];
      state.pawns.push({
        id: uid('raid'),
        name,
        faction: 'raider',
        x: spot.x,
        y: spot.y,
        hp: 75 + state.day * 6,
        maxHp: 75 + state.day * 6,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2b49a',
        shirtColor: '#991b1b',
        hairColor: '#111827',
        hatColor: '#450a0a',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Raider',
        traitDesc: 'Hostile pirate',
        skills: { shooting: 5, melee: 5, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1, intellectual: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon,
        hasArmor: state.day >= 4 && Math.random() < 0.35,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Raiding colony' },
        carrying: null,
        facing: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
    // Late-game Mechanoid threat (Day 4+ or Ship Launch!)
    if (state.day >= 4 || state.shipLaunch.active) {
      const spot = findNearestWalkable(state, pos.x, pos.y, 'raider');
      state.pawns.push({
        id: uid('mech'),
        name: 'Scyther Mech',
        faction: 'raider',
        x: spot.x,
        y: spot.y,
        hp: 155,
        maxHp: 155,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2e8f0',
        shirtColor: '#f8fafc',
        hairColor: '#06b6d4',
        hatColor: '#0891b2',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Mechanoid',
        traitDesc: 'Armored late-game mech',
        skills: { shooting: 9, melee: 10, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: 'smg',
        hasArmor: true,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Exterminating colony' },
        carrying: null,
        facing: 0,
        bobPhase: 0,
      });
    }
    state.speed = 0; // RimWorld Auto-Pause on Threat!
    addAlert(
      state,
      state.day >= 4 || state.shipLaunch.active
        ? `Mechanoid & Pirate Raid! (${count + 1})`
        : `Pirate Raid! (${count})`,
      'Auto-paused! Draft colonists behind cover, Spike Traps & Mortars.',
      'danger',
      pos.x,
      pos.y
    );
  } else if (kind === 'flashstorm') {
    const center = getColonyCenter(state);
    let litX = Math.floor(center.x);
    let litY = Math.floor(center.y);
    for (let i = 0; i < 3; i++) {
      const fx = Math.max(2, Math.min(state.width - 3, Math.floor(center.x + (Math.random() - 0.5) * 14)));
      const fy = Math.max(2, Math.min(state.height - 3, Math.floor(center.y + (Math.random() - 0.5) * 10)));
      const t = state.tiles[fy]?.[fx];
      if (t && t.terrain !== 'water' && t.structure?.type !== 'stone_wall') {
        t.fire = 0.85;
        litX = fx;
        litY = fy;
        spawnParticles(state, fx + 0.5, fy + 0.5, '#fde047', 12, 3.2);
      }
    }
    state.screenShake = 6;
    addAlert(
      state,
      'Dry Flashstorm!',
      'Lightning sparked a fire! Colonists will rush to extinguish it. Stone walls are fireproof!',
      'warn',
      litX,
      litY
    );
  } else if (kind === 'solar_flare') {
    state.weather = { type: 'solar_flare', endsAt: state.gameTime + 35 };
    addAlert(
      state,
      'Solar Flare!',
      'Electromagnetic interference knocked out your Power Grid temporarily!',
      'warn'
    );
  } else if (kind === 'drop_pod_raid') {
    const center = getColonyCenter(state);
    const angle = Math.random() * Math.PI * 2;
    const dist = 7 + Math.random() * 4;
    const dropX = Math.max(3, Math.min(state.width - 4, center.x + Math.cos(angle) * dist));
    const dropY = Math.max(3, Math.min(state.height - 4, center.y + Math.sin(angle) * dist));
    for (let i = 0; i < 2; i++) {
      const spot = findNearestWalkable(state, dropX + i, dropY, 'raider');
      spawnParticles(state, spot.x, spot.y, '#94a3b8', 16, 3.5);
      spawnParticles(state, spot.x, spot.y, '#f97316', 10, 2.5);
      state.pawns.push({
        id: uid('dropraid'),
        name: RAIDER_NAMES[Math.floor(Math.random() * RAIDER_NAMES.length)],
        faction: 'raider',
        x: spot.x,
        y: spot.y,
        hp: 90 + state.day * 5,
        maxHp: 90 + state.day * 5,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#e2b49a',
        shirtColor: '#7f1d1d',
        hairColor: '#0f172a',
        hatColor: '#991b1b',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Drop Trooper',
        traitDesc: 'Orbital drop-pod raider',
        skills: { shooting: 7, melee: 6, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1, intellectual: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: i === 0 ? 'smg' : 'pistol',
        hasArmor: true,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Drop-pod assault!' },
        carrying: null,
        facing: 0,
        bobPhase: 0,
      });
    }
    sound.play('droppod');
    state.screenShake = 7;
    haptic(50);
    state.speed = 0; // RimWorld Auto-Pause on Threat!
    addAlert(
      state,
      'Drop Pod Raid!',
      'Auto-paused! Enemy drop pods crashed near your colony! Draft & take cover!',
      'danger',
      dropX,
      dropY
    );
  } else if (kind === 'quest') {
    const quests: Array<{ title: string; needType: ResourceType; needAmount: number; rewardSilver: number; rewardMed: number }> = [
      { title: 'Timber Aid', needType: 'wood', needAmount: 40, rewardSilver: 95, rewardMed: 3 },
      { title: 'Rations Drop', needType: 'meal', needAmount: 4, rewardSilver: 110, rewardMed: 3 },
      { title: 'Stone Masonry', needType: 'stone', needAmount: 25, rewardSilver: 100, rewardMed: 2 },
    ];
    const q = quests[Math.floor(Math.random() * quests.length)];
    state.activeQuest = {
      id: uid('quest'),
      ...q,
      expiresAt: state.gameTime + 180,
    };
    addAlert(
      state,
      `Quest: ${q.title}`,
      `Send ${q.needAmount} ${q.needType} for +${q.rewardSilver} Silver & +${q.rewardMed} Med!`,
      'good'
    );
  } else if (kind === 'trader') {
    const names = ['Frontier Bulk Caravan', 'Rim Starfarer Guild', 'Outlander Trade Caravan'];
    const caravanName = names[Math.floor(Math.random() * names.length)];
    state.trader = {
      available: true,
      leavesAt: state.gameTime + 95,
      name: caravanName,
    };
    const pos = edgeSpawn();
    const center = getColonyCenter(state);
    for (let i = 0; i < 2; i++) {
      const spot = findNearestWalkable(state, pos.x + i, pos.y, 'trader');
      const { pawn } = createProfiledStranger(state, spot.x, spot.y, 'trader');
      const dest = findNearestWalkable(state, center.x + (i === 0 ? -3 : 3), center.y + 2, 'trader');
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'trader' });
      state.pawns.push(pawn);
    }
    addAlert(
      state,
      `Trade Caravan Arrived!`,
      `${caravanName} walked onto the map! Tap Trade or tap a merchant to barter.`,
      'good',
      pos.x,
      pos.y
    );
  } else if (kind === 'visitor') {
    const pos = edgeSpawn();
    const center = getColonyCenter(state);
    const spawnedNames: string[] = [];
    for (let i = 0; i < 2; i++) {
      const spot = findNearestWalkable(state, pos.x + i, pos.y, 'visitor');
      const { pawn } = createProfiledStranger(state, spot.x, spot.y, 'visitor');
      const dest = findNearestWalkable(state, center.x + (i === 0 ? -4 : 4), center.y - 2, 'visitor');
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'visitor' });
      state.pawns.push(pawn);
      spawnedNames.push(pawn.name);
    }
    addAlert(
      state,
      `Passing Travelers (${spawnedNames.join(' & ')})`,
      `Neutral travelers are visiting! Tap them to inspect skills, invite to join, or arrest.`,
      'info',
      pos.x,
      pos.y
    );
  } else if (kind === 'manhunter') {
    const pos = edgeSpawn();
    const count = Math.min(5, Math.max(2, Math.floor(1 + state.day * 0.45)));
    for (let i = 0; i < count; i++) {
      const spot = findNearestWalkable(state, pos.x + (i % 2), pos.y + Math.floor(i / 2), 'animal');
      state.pawns.push({
        id: uid('wolf'),
        name: 'Mad Wolf',
        faction: 'animal',
        x: spot.x,
        y: spot.y,
        hp: 60,
        maxHp: 60,
        bleeding: 0,
        downed: false,
        dead: false,
        skinColor: '#78716c',
        shirtColor: '#57534e',
        hairColor: '#292524',
        food: 100,
        rest: 100,
        mood: 50,
        targetMood: 50,
        thoughts: [],
        mentalBreakUntil: 0,
        trait: 'Manhunter',
        traitDesc: 'Fast melee attacker',
        skills: { shooting: 1, melee: 7, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1, intellectual: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
        weapon: 'club',
        hasArmor: false,
        drafted: false,
        attackCooldown: 0,
        inCover: false,
        path: [],
        job: { type: 'attack', label: 'Hunting colonists' },
        carrying: null,
        facing: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
    state.speed = 0; // RimWorld Auto-Pause on Threat!
    addAlert(
      state,
      `Manhunter Pack! (${count})`,
      'Auto-paused! Maddened wolves are charging your colony!',
      'danger',
      pos.x,
      pos.y
    );
  } else if (kind === 'cargo') {
    const center = getColonyCenter(state);
    const angle = Math.random() * Math.PI * 2;
    const dist = 5 + Math.random() * 6;
    const spot = findNearestWalkable(
      state,
      center.x + Math.cos(angle) * dist,
      center.y + Math.sin(angle) * dist
    );
    const dropPool: Array<{ type: ResourceType; amount: number }> = [
      { type: 'steel', amount: 38 },
      { type: 'meal', amount: 8 },
      { type: 'medicine', amount: 5 },
      { type: 'silver', amount: 90 },
    ];
    const drop = dropPool[Math.floor(Math.random() * dropPool.length)];
    state.groundItems.push({
      id: uid('pod'),
      type: drop.type,
      amount: drop.amount,
      x: spot.x,
      y: spot.y,
    });
    spawnParticles(state, spot.x, spot.y, '#38bdf8', 14, 3);
    addAlert(
      state,
      'Cargo Pods Dropped',
      `Orbital pods landed with +${drop.amount} ${drop.type.replace('_', ' ')}!`,
      'good',
      spot.x,
      spot.y
    );
  } else if (kind === 'wanderer' || kind === 'refugee') {
    const pos = edgeSpawn();
    const spot = findNearestWalkable(state, pos.x, pos.y);
    const { pawn, backstory, age, giftSilver, giftMed } = createProfiledStranger(state, spot.x, spot.y, 'colony');
    const isChased = kind === 'refugee';
    const giftParts: string[] = [];
    if (giftSilver > 0) giftParts.push(`+${giftSilver} Silver`);
    if (giftMed > 0) giftParts.push(`+${giftMed} Med`);
    state.pendingEvent = {
      id: uid('arr'),
      kind: isChased ? 'chased_refugee' : 'wanderer',
      title: isChased ? `Chased Refugee: ${pawn.name}` : `Wanderer Seeks Shelter: ${pawn.name}`,
      story: isChased
        ? `${pawn.name}, a ${age}-year-old ${backstory}, radios for asylum! Pirates are hunting them — accept them and defend, turn them away, or arrest them!`
        : `${pawn.name}, a ${age}-year-old ${backstory}, arrived looking for a settlement to call home. Review their skills and decide their fate!`,
      backstory,
      age,
      riskNote: isChased ? 'Warning: Accepting triggers a pursuing Pirate Raid!' : undefined,
      giftNote: giftParts.length > 0 ? `Brings supplies: ${giftParts.join(', ')}` : undefined,
      giftSilver,
      giftMed,
      pursuersCount: isChased ? 2 : 0,
      candidate: pawn,
    };
    state.speed = 0; // Pause so player can read the profile & decide!
    addAlert(
      state,
      isChased ? `Chased Refugee: ${pawn.name}!` : `Wanderer at Gate: ${pawn.name}`,
      `Inspect ${pawn.name}'s skills (${backstory}) — Accept, Turn Away, or Arrest!`,
      isChased ? 'warn' : 'good',
      spot.x,
      spot.y
    );
  } else if (kind === 'rain') {
    state.weather = { type: 'rain', endsAt: state.gameTime + 65 };
    addAlert(
      state,
      'Refreshing Rain',
      'Crops grow 40% faster while the gentle rain falls.',
      'info'
    );
  } else if (kind === 'heatwave') {
    state.weather = { type: 'heatwave', endsAt: state.gameTime + 55 };
    addAlert(
      state,
      'Heat Wave!',
      'Scorching heat! Keep colonists indoors on Wood/Stone Floors to stay cool.',
      'warn'
    );
  } else if (kind === 'cold_snap') {
    state.weather = { type: 'cold_snap', endsAt: state.gameTime + 55 };
    addAlert(
      state,
      'Cold Snap!',
      'Freezing winds! Build Campfires or Torches to keep colonists warm.',
      'warn'
    );
  }
}

function movePawnAlongPath(state: GameState, pawn: Pawn, dt: number): boolean {
  if (pawn.path.length === 0) return true;
  const next = pawn.path[0];
  const dx = next.x - pawn.x;
  const dy = next.y - pawn.y;
  const dist = Math.hypot(dx, dy);

  const curTile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
  // Never divide by 999 (solid wall moveCost) — prevents permanent freeze if a pawn ever clips a wall
  const safeCost = curTile ? Math.min(2.4, Math.max(0.75, getTileMoveCost(curTile))) : 1;
  const terrainSpeed = 1 / safeCost;
  const rallyMult =
    pawn.faction === 'colony' && state.rallyUntil && state.rallyUntil > state.gameTime ? 1.25 : 1;
  const traitMult = (pawn.trait === 'Fast Walker' ? 1.22 : 1) * (pawn.hasBionic ? 1.3 : 1) * rallyMult;
  const animalMult = pawn.faction === 'animal' ? 1.28 : pawn.faction === 'wildlife' ? 0.65 : 1;
  const baseSpeed = 3.1 * terrainSpeed * traitMult * animalMult;
  const step = baseSpeed * dt;

  pawn.facing = Math.atan2(dy, dx);
  pawn.bobPhase += dt * 11;

  if (dist <= step) {
    pawn.x = next.x;
    pawn.y = next.y;
    pawn.path.shift();
    return pawn.path.length === 0;
  } else {
    pawn.x += (dx / dist) * step;
    pawn.y += (dy / dist) * step;
    return false;
  }
}

function findBestExitTile(
  state: GameState,
  tx: number,
  ty: number,
  faction: PawnFaction = 'colony'
): { x: number; y: number } {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  let best: { x: number; y: number; score: number } | null = null;
  for (const [dx, dy] of dirs) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    const t = state.tiles[ny][nx];
    if (!isTileWalkable(t, faction)) continue;
    // Prefer open/outside tiles (more walkable neighbors & no unbuilt wall blueprint)
    let openNeighbors = 0;
    for (const [ox, oy] of dirs) {
      const nt = state.tiles[ny + oy]?.[nx + ox];
      if (nt && isTileWalkable(nt, faction) && !nt.blueprint) openNeighbors++;
    }
    const cardinalBonus = dx === 0 || dy === 0 ? 1.5 : 0;
    const bpPenalty = t.blueprint && !STRUCTURES[t.blueprint.structure].walkable ? -4 : 0;
    const score = openNeighbors + cardinalBonus + bpPenalty;
    if (!best || score > best.score) {
      best = { x: nx + 0.5, y: ny + 0.5, score };
    }
  }
  if (best) return { x: best.x, y: best.y };
  return findNearestWalkable(state, tx, ty, faction);
}

function findNearestTile(
  state: GameState,
  px: number,
  py: number,
  predicate: (t: Tile) => boolean
): Tile | null {
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = state.tiles[y][x];
      if (!predicate(t)) continue;
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
  }
  return best;
}

function isTileClaimedByOther(state: GameState, pawnId: string, tx: number, ty: number): boolean {
  for (const other of state.pawns) {
    if (other.id === pawnId || other.faction !== 'colony' || other.dead || other.downed || other.drafted) {
      continue;
    }
    if (other.job.targetX === tx && other.job.targetY === ty) return true;
  }
  return false;
}

function isItemClaimedByOther(state: GameState, pawnId: string, itemId: string): boolean {
  for (const other of state.pawns) {
    if (other.id === pawnId || other.faction !== 'colony' || other.dead || other.downed || other.drafted) {
      continue;
    }
    if (other.job.type === 'haul' && other.job.targetId === itemId) return true;
  }
  return false;
}

function assignColonistJob(state: GameState, pawn: Pawn) {
  // 0. Emergency Firefighting!
  const fireTile = findNearestTile(state, pawn.x, pawn.y, (t) => (t.fire ?? 0) > 0.05);
  if (fireTile) {
    pawn.path = findPath(state, pawn.x, pawn.y, fireTile.x, fireTile.y, { adjacentOk: true });
    pawn.job = {
      type: 'firefight',
      targetX: fireTile.x,
      targetY: fireTile.y,
      progress: 0,
      progressMax: 1.4,
      label: 'Extinguishing fire!',
    };
    return;
  }

  // 1. Eat if hungry (prefer Dining Table!)
  if (pawn.food < 34 && (state.resources.meal > 0 || state.resources.raw_food > 0)) {
    const table = findNearestTile(state, pawn.x, pawn.y, (t) => t.structure?.type === 'table');
    const fire =
      table ||
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) => t.structure?.type === 'campfire' || t.structure?.type === 'stove'
      );
    const tx = fire ? fire.x : Math.floor(pawn.x);
    const ty = fire ? fire.y : Math.floor(pawn.y);
    pawn.path = findPath(state, pawn.x, pawn.y, tx, ty, { adjacentOk: true });
    pawn.job = { type: 'eat', targetX: tx, targetY: ty, progress: 0, progressMax: 1.5, label: table ? 'Eating at table' : 'Eating meal' };
    return;
  }

  // 2. Sleep if exhausted or nighttime
  const isNight = state.hour >= 22 || state.hour < 5.5;
  if (pawn.rest < 26 || (isNight && pawn.rest < 72)) {
    const bed = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        (t.structure?.type === 'bed' || t.structure?.type === 'med_bed') &&
        (!t.structure.claimedBy || t.structure.claimedBy === pawn.id)
    );
    if (bed && bed.structure) {
      bed.structure.claimedBy = pawn.id;
      pawn.path = findPath(state, pawn.x, pawn.y, bed.x, bed.y);
      pawn.job = { type: 'sleep', targetX: bed.x, targetY: bed.y, label: 'Sleeping in bed' };
    } else {
      pawn.path = [];
      pawn.job = { type: 'sleep', targetX: Math.floor(pawn.x), targetY: Math.floor(pawn.y), label: 'Sleeping on ground' };
    }
    return;
  }

  // 3. Doctor: Rescue downed or tend injured colonists
  if (pawn.roles.doctor) {
    const downed = state.pawns.find(
      (p) => p.faction === 'colony' && p.id !== pawn.id && p.downed && !p.dead
    );
    if (downed) {
      pawn.path = findPath(state, pawn.x, pawn.y, downed.x, downed.y, { adjacentOk: true });
      pawn.job = { type: 'rescue', targetId: downed.id, progress: 0, progressMax: 2.2, label: `Tending ${downed.name}` };
      return;
    }
    const injured = state.pawns.find(
      (p) =>
        p.faction === 'colony' &&
        p.id !== pawn.id &&
        !p.dead &&
        (p.bleeding > 0 || p.hp < p.maxHp * 0.72)
    );
    if (injured) {
      pawn.path = findPath(state, pawn.x, pawn.y, injured.x, injured.y, { adjacentOk: true });
      pawn.job = { type: 'tend', targetId: injured.id, progress: 0, progressMax: 2.2, label: `Healing ${injured.name}` };
      return;
    }
  }

  // 4. Builder: Construct blueprints, repair damaged colony structures, or deconstruct (spread across tiles!)
  if (pawn.roles.builder) {
    const bpTile =
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) => t.blueprint !== null && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      ) || findNearestTile(state, pawn.x, pawn.y, (t) => t.blueprint !== null);
    if (bpTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, bpTile.x, bpTile.y, { adjacentOk: true });
      pawn.job = {
        type: 'build',
        targetX: bpTile.x,
        targetY: bpTile.y,
        label: `Building ${STRUCTURES[bpTile.blueprint!.structure].shortName}`,
      };
      return;
    }
    const repairTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        t.structure !== null &&
        t.structure.hp < t.structure.maxHp &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (repairTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, repairTile.x, repairTile.y, { adjacentOk: true });
      pawn.job = {
        type: 'repair',
        targetX: repairTile.x,
        targetY: repairTile.y,
        progress: 0,
        progressMax: 2.0,
        label: `Repairing ${STRUCTURES[repairTile.structure!.type].shortName}`,
      };
      return;
    }
    const deconTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        t.designation === 'deconstruct' &&
        t.structure !== null &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (deconTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, deconTile.x, deconTile.y, { adjacentOk: true });
      pawn.job = {
        type: 'deconstruct',
        targetX: deconTile.x,
        targetY: deconTile.y,
        progress: 0,
        progressMax: 1.5,
        label: 'Deconstructing',
      };
      return;
    }
  }

  // 5. Cook: Turn raw food into meals
  const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  if (pawn.roles.cook && state.resources.raw_food >= 2 && state.resources.meal < colonistCount * 4) {
    const cooker = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) => t.structure?.type === 'stove' || t.structure?.type === 'campfire'
    );
    if (cooker) {
      pawn.path = findPath(state, pawn.x, pawn.y, cooker.x, cooker.y, { adjacentOk: true });
      pawn.job = {
        type: 'cook',
        targetX: cooker.x,
        targetY: cooker.y,
        progress: 0,
        progressMax: 2.8,
        label: cooker.structure?.type === 'stove' ? 'Cooking fine meal' : 'Cooking meal',
      };
      return;
    }
  }

  // 6. Hunt marked wildlife
  const markedPrey = state.pawns.find((p) => p.faction === 'wildlife' && !p.dead && p.markedForHunt);
  if (markedPrey && !WEAPONS[pawn.weapon].melee) {
    pawn.path = findPath(state, pawn.x, pawn.y, markedPrey.x, markedPrey.y, { adjacentOk: true });
    pawn.job = { type: 'hunt', targetId: markedPrey.id, label: `Hunting ${markedPrey.name}` };
    return;
  }

  // 7. Miner / Orders: Mine rock/steel, Chop trees (spread across tiles!)
  if (pawn.roles.miner) {
    const mineTile =
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) =>
          t.designation === 'mine' &&
          (t.natural === 'rock' || t.natural === 'steel_ore') &&
          !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      ) ||
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) => t.designation === 'mine' && (t.natural === 'rock' || t.natural === 'steel_ore')
      );
    if (mineTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, mineTile.x, mineTile.y, { adjacentOk: true });
      pawn.job = { type: 'mine', targetX: mineTile.x, targetY: mineTile.y, label: 'Mining' };
      return;
    }
    const chopTile =
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) =>
          t.designation === 'chop' &&
          t.natural === 'tree' &&
          !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      ) ||
      findNearestTile(state, pawn.x, pawn.y, (t) => t.designation === 'chop' && t.natural === 'tree');
    if (chopTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, chopTile.x, chopTile.y, { adjacentOk: true });
      pawn.job = { type: 'chop', targetX: chopTile.x, targetY: chopTile.y, label: 'Chopping wood' };
      return;
    }
  }

  // 8. Grower: Harvest designated berries/crops, harvest mature crops, or sow Grow Zones (spread across tiles!)
  if (pawn.roles.grower) {
    const harvestTile =
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) =>
          ((t.designation === 'harvest' && (t.natural === 'berry_bush' || t.natural === 'crop_rice')) ||
            (t.zone === 'grow' && t.natural === 'crop_rice' && t.cropGrowth >= 0.99)) &&
          !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      ) ||
      findNearestTile(
        state,
        pawn.x,
        pawn.y,
        (t) =>
          (t.designation === 'harvest' && (t.natural === 'berry_bush' || t.natural === 'crop_rice')) ||
          (t.zone === 'grow' && t.natural === 'crop_rice' && t.cropGrowth >= 0.99)
      );
    if (harvestTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, harvestTile.x, harvestTile.y, { adjacentOk: true });
      pawn.job = { type: 'harvest', targetX: harvestTile.x, targetY: harvestTile.y, progress: 0, progressMax: 1.2, label: 'Harvesting' };
      return;
    }

    const sowTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        t.zone === 'grow' &&
        t.natural === 'none' &&
        !t.structure &&
        !t.blueprint &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (sowTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, sowTile.x, sowTile.y);
      pawn.job = { type: 'sow', targetX: sowTile.x, targetY: sowTile.y, progress: 0, progressMax: 1.1, label: 'Planting rice' };
      return;
    }
  }

  // 9. Researcher: Work at Research Desk (auto-select next unresearched tech if activeTech is done!)
  if (pawn.roles.researcher) {
    if (!state.research.activeTech || state.research.unlocked[state.research.activeTech]) {
      const nextTech = TECH_TREE.find((t) => !state.research.unlocked[t.id]);
      if (nextTech) state.research.activeTech = nextTech.id;
    }
    if (state.research.activeTech && !state.research.unlocked[state.research.activeTech]) {
      const desk = findNearestTile(state, pawn.x, pawn.y, (t) => t.structure?.type === 'research_bench');
      if (desk) {
        pawn.path = findPath(state, pawn.x, pawn.y, desk.x, desk.y, { adjacentOk: true });
        pawn.job = { type: 'research', targetX: desk.x, targetY: desk.y, label: 'Researching tech' };
        return;
      }
    }
  }

  // 10. Hauler: Pick up nearest unclaimed loose ground item outside stockpile
  if (pawn.roles.hauler && state.groundItems.length > 0) {
    let bestLoose = null as typeof state.groundItems[number] | null;
    let bestDist = Infinity;
    for (const item of state.groundItems) {
      const t = state.tiles[Math.floor(item.y)]?.[Math.floor(item.x)];
      if (!t || t.zone === 'stockpile') continue;
      if (isItemClaimedByOther(state, pawn.id, item.id)) continue;
      const d = Math.hypot(item.x - pawn.x, item.y - pawn.y);
      if (d < bestDist) {
        bestDist = d;
        bestLoose = item;
      }
    }
    if (bestLoose) {
      pawn.path = findPath(state, pawn.x, pawn.y, bestLoose.x, bestLoose.y);
      pawn.job = { type: 'haul', targetId: bestLoose.id, label: `Hauling ${bestLoose.type.replace('_', ' ')}` };
      return;
    }
  }

  // 10.2 Proactive Berry Foraging if Colony Food is Low (< 14 total)
  if (pawn.roles.grower && state.resources.meal + state.resources.raw_food < 14) {
    const nearBerry = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        t.natural === 'berry_bush' &&
        t.cropGrowth >= 0.6 &&
        Math.hypot(t.x - pawn.x, t.y - pawn.y) <= 12 &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (nearBerry) {
      pawn.path = findPath(state, pawn.x, pawn.y, nearBerry.x, nearBerry.y, { adjacentOk: true });
      pawn.job = {
        type: 'harvest',
        targetX: nearBerry.x,
        targetY: nearBerry.y,
        progress: 0,
        progressMax: 1.2,
        label: 'Foraging berries',
      };
      return;
    }
  }

  // 10.5 Recreation at Horseshoe Pin
  const hasFunThought = pawn.thoughts.some((t) => t.id === 'had_fun');
  if (!hasFunThought) {
    const pin = findNearestTile(state, pawn.x, pawn.y, (t) => t.structure?.type === 'horseshoe_pin');
    if (pin) {
      pawn.path = findPath(state, pawn.x, pawn.y, pin.x, pin.y, { adjacentOk: true });
      pawn.job = {
        type: 'recreation',
        targetX: pin.x,
        targetY: pin.y,
        progress: 0,
        progressMax: 2.4,
        label: 'Playing horseshoes',
      };
      return;
    }
  }

  // 11. Calm idle rest near colony hearth/center (pauses briefly instead of aimless nonstop jittering!)
  const center = getColonyCenter(state);
  const distToCenter = Math.hypot(pawn.x - center.x, pawn.y - center.y);
  if (distToCenter <= 5 && Math.random() < 0.6) {
    pawn.path = [];
    pawn.idleWaitUntil = state.gameTime + 2.4 + Math.random() * 2.2;
    pawn.job = { type: 'idle', label: 'Standing by' };
    return;
  }
  const wx = Math.floor(center.x + (Math.random() - 0.5) * 5);
  const wy = Math.floor(center.y + (Math.random() - 0.5) * 5);
  const dest = findNearestWalkable(state, wx, wy);
  pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y);
  pawn.idleWaitUntil = state.gameTime + 1.8;
  pawn.job = { type: 'idle', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Patrolling base' };
}

function updateColonistJob(state: GameState, pawn: Pawn, dt: number) {
  const workMult = pawn.trait === 'Industrious' ? 1.3 : 1.0;

  if (pawn.mentalBreakUntil > state.gameTime) {
    if (pawn.path.length === 0) {
      const dest = findNearestWalkable(
        state,
        pawn.x + (Math.random() - 0.5) * 10,
        pawn.y + (Math.random() - 0.5) * 10
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y);
    }
    movePawnAlongPath(state, pawn, dt * 0.7);
    pawn.job = { type: 'wander_break', label: 'Mental Break: Daze' };
    return;
  }

  // Self-defense against active hostiles (not downed prisoners or peaceful wildlife)
  if (!pawn.drafted) {
    const nearbyHostile = state.pawns.find(
      (h) =>
        (h.faction === 'raider' || h.faction === 'animal') &&
        !h.dead &&
        !h.downed &&
        Math.hypot(h.x - pawn.x, h.y - pawn.y) <= Math.min(7.5, WEAPONS[pawn.weapon].range)
    );
    if (nearbyHostile) {
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, nearbyHostile);
      }
      pawn.job = { type: 'attack', targetId: nearbyHostile.id, label: 'Self-defense!' };
      return;
    }
  }

  if (pawn.carrying) {
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (arrived) {
      state.resources[pawn.carrying.type] =
        (state.resources[pawn.carrying.type] ?? 0) + pawn.carrying.amount;
      addFloatingText(
        state,
        pawn.x,
        pawn.y - 0.4,
        `+${pawn.carrying.amount} ${pawn.carrying.type.replace('_', ' ')}`,
        '#38bdf8'
      );
      pawn.carrying = null;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  const job = pawn.job;
  if (job.type === 'idle') {
    const arrived = movePawnAlongPath(state, pawn, dt * 0.65);
    if (arrived) {
      // Immediately check for real work (or wait calmly if genuinely nothing to do)
      const hasUrgentWork =
        state.tiles.some((row) =>
          row.some((t) => t.blueprint !== null || t.designation !== 'none' || (t.fire ?? 0) > 0.05)
        ) ||
        (state.groundItems.length > 0 && pawn.roles.hauler);
      if (hasUrgentWork || !pawn.idleWaitUntil || state.gameTime >= pawn.idleWaitUntil) {
        assignColonistJob(state, pawn);
      }
    }
    return;
  }

  if (job.type === 'hunt') {
    const prey = state.pawns.find((p) => p.id === job.targetId && !p.dead && p.markedForHunt);
    if (!prey) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const w = WEAPONS[pawn.weapon];
    const dist = Math.hypot(prey.x - pawn.x, prey.y - pawn.y);
    if (dist <= w.range) {
      pawn.path = [];
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, prey);
      }
    } else {
      if (pawn.path.length === 0) {
        pawn.path = findPath(state, pawn.x, pawn.y, prey.x, prey.y, { adjacentOk: true });
      }
      movePawnAlongPath(state, pawn, dt);
    }
    return;
  }

  if (job.type === 'eat') {
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (!arrived) return;
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= 1.5) {
      if (state.resources.meal > 0) {
        state.resources.meal -= 1;
        pawn.food = Math.min(100, pawn.food + 74);
        addThought(pawn, 'ate_meal', 'Ate warm meal', 6, 110, state.gameTime);
        addFloatingText(state, pawn.x, pawn.y - 0.5, 'Yum! +Meal', '#4ade80');
      } else if (state.resources.raw_food > 0) {
        state.resources.raw_food -= 1;
        pawn.food = Math.min(100, pawn.food + 45);
        addThought(pawn, 'ate_raw', 'Ate raw food', -4, 80, state.gameTime);
      }
      const nearTable =
        job.targetX !== undefined &&
        job.targetY !== undefined &&
        state.tiles[job.targetY]?.[job.targetX]?.structure?.type === 'table';
      if (nearTable) {
        addThought(pawn, 'ate_table', 'Ate at table', 4, 120, state.gameTime);
      } else {
        addThought(pawn, 'no_table', 'Ate without table', -3, 90, state.gameTime);
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'sleep') {
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (!arrived) return;
    const tile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
    const inBed = tile?.structure?.type === 'bed' || tile?.structure?.type === 'med_bed';
    const isMedBed = tile?.structure?.type === 'med_bed';
    const medTechBonus = state.research.unlocked.medicine_craft ? 1.5 : 1.0;
    pawn.rest = Math.min(100, pawn.rest + (inBed ? 17 : 10) * dt);
    if (pawn.hp < pawn.maxHp) {
      pawn.hp = Math.min(pawn.maxHp, pawn.hp + (isMedBed ? 6.5 : inBed ? 3 : 1.2) * medTechBonus * dt);
    }
    if (inBed) {
      addThought(pawn, 'slept_bed', 'Slept in bed', 5, 130, state.gameTime);
      // Check for enclosed shelter (2+ nearby walls/doors)
      const px = Math.floor(pawn.x);
      const py = Math.floor(pawn.y);
      let wallCount = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const st = state.tiles[py + dy]?.[px + dx]?.structure?.type;
          if (st === 'wood_wall' || st === 'stone_wall' || st === 'door') wallCount++;
        }
      }
      if (wallCount >= 2) {
        addThought(pawn, 'cozy_shelter', 'Cozy shelter', 5, 150, state.gameTime);
      }
    } else {
      addThought(pawn, 'slept_ground', 'Slept on ground', -5, 100, state.gameTime);
    }
    if (pawn.rest >= 96) {
      if (tile?.structure?.claimedBy === pawn.id) tile.structure.claimedBy = undefined;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'rescue' || job.type === 'tend') {
    const patient = state.pawns.find((p) => p.id === job.targetId && !p.dead);
    if (!patient || (job.type === 'tend' && patient.bleeding <= 0 && patient.hp >= patient.maxHp * 0.92)) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const dist = Math.hypot(patient.x - pawn.x, patient.y - pawn.y);
    if (dist > 1.6) {
      if (pawn.path.length === 0) {
        pawn.path = findPath(state, pawn.x, pawn.y, patient.x, patient.y, { adjacentOk: true });
      }
      movePawnAlongPath(state, pawn, dt);
      return;
    }
    const medMult = state.research.unlocked.medicine_craft ? 1.5 : 1.0;
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.medical * 0.08) * medMult;
    if (job.progress >= 2.2) {
      const hasMed = state.resources.medicine > 0;
      if (hasMed) state.resources.medicine -= 1;
      patient.bleeding = 0;
      patient.hp = Math.min(patient.maxHp, patient.hp + (hasMed ? 42 : 20) * medMult);
      patient.downed = false;
      addThought(patient, 'tended', 'Received medical care', 6, 120, state.gameTime);
      addFloatingText(state, patient.x, patient.y - 0.5, hasMed ? '+Tended!' : '+Bandaged', '#4ade80');
      sound.play('good');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'haul') {
    const idx = state.groundItems.findIndex((i) => i.id === job.targetId);
    if (idx === -1) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const item = state.groundItems[idx];
    const arrived = movePawnAlongPath(state, pawn, dt);
    if (arrived || Math.hypot(item.x - pawn.x, item.y - pawn.y) < 1.1) {
      pawn.carrying = { type: item.type, amount: item.amount };
      state.groundItems.splice(idx, 1);
      const stock = findNearestTile(state, pawn.x, pawn.y, (t) => t.zone === 'stockpile');
      const dest = stock ? { x: stock.x + 0.5, y: stock.y + 0.5 } : getColonyCenter(state);
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y);
      pawn.job = { type: 'haul', label: `Storing ${pawn.carrying.type.replace('_', ' ')}` };
    }
    return;
  }

  const tx = job.targetX;
  const ty = job.targetY;
  if (tx === undefined || ty === undefined) {
    pawn.job = { type: 'idle', label: 'Idle' };
    return;
  }
  const tile = state.tiles[ty]?.[tx];
  if (!tile) {
    pawn.job = { type: 'idle', label: 'Idle' };
    return;
  }

  const dist = Math.hypot(tx + 0.5 - pawn.x, ty + 0.5 - pawn.y);
  if (dist > 1.55) {
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, tx, ty, { adjacentOk: job.type !== 'sow' });
      if (pawn.path.length === 0) {
        pawn.job = { type: 'idle', label: 'Idle' };
        return;
      }
    }
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  if (job.type === 'firefight') {
    if (!tile.fire || tile.fire <= 0) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    tile.fire = Math.max(0, tile.fire - dt * 0.72 * workMult);
    job.progress = 1 - tile.fire;
    job.progressMax = 1;
    if (Math.random() < dt * 4) spawnParticles(state, tx + 0.5, ty + 0.5, '#cbd5e1', 2, 1.4);
    if (tile.fire <= 0) {
      tile.fire = 0;
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Fire Out!', '#38bdf8');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'recreation') {
    if (tile.structure?.type !== 'horseshoe_pin') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt;
    if (job.progress >= 2.4) {
      addThought(pawn, 'had_fun', 'Played horseshoes', 6, 150, state.gameTime);
      addFloatingText(state, pawn.x, pawn.y - 0.5, '+6 Fun!', '#facc15');
      sound.play('nuzzle');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'research') {
    const techId = state.research.activeTech;
    if (!techId || state.research.unlocked[techId] || tile.structure?.type !== 'research_bench') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const def = TECH_TREE.find((t) => t.id === techId)!;
    const powerMult = getColonyPower(state).powered ? 1.35 : 1.0;
    const rate = (1.8 + pawn.skills.intellectual * 0.25) * workMult * powerMult;
    state.research.progress[techId] = Math.min(def.cost, state.research.progress[techId] + dt * rate);
    job.progress = state.research.progress[techId];
    job.progressMax = def.cost;

    if (state.research.progress[techId] >= def.cost) {
      state.research.unlocked[techId] = true;
      if (techId === 'medicine_craft') {
        state.resources.medicine += 4;
      }
      addAlert(
        state,
        `Tech Unlocked: ${def.name}!`,
        def.effectSummary,
        'good',
        tx,
        ty
      );
      addFloatingText(state, tx + 0.5, ty + 0.2, `Unlocked ${def.name}!`, '#c084fc');
      // Auto-select next locked tech
      const next = TECH_TREE.find((t) => !state.research.unlocked[t.id]);
      state.research.activeTech = next ? next.id : null;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'build') {
    if (!tile.blueprint) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const bpDef = STRUCTURES[tile.blueprint.structure];
    // Never build a solid wall directly under our own feet — step out to the best open adjacent tile first!
    if (!bpDef.walkable && Math.floor(pawn.x) === tx && Math.floor(pawn.y) === ty) {
      const exit = findBestExitTile(state, tx, ty, 'colony');
      pawn.x = exit.x;
      pawn.y = exit.y;
      pawn.path = [];
    }
    const rate = (1 + pawn.skills.construction * 0.09) * workMult;
    tile.blueprint.progress += dt * rate;
    job.progress = tile.blueprint.progress;
    job.progressMax = tile.blueprint.workRequired;
    if (Math.random() < dt * 3) spawnParticles(state, tx + 0.5, ty + 0.5, '#fbbf24', 2, 1.4);
    if (tile.blueprint.progress >= tile.blueprint.workRequired) {
      const st = tile.blueprint.structure;
      const def = STRUCTURES[st];
      let isMasterwork = false;
      let autoDoorTrapPrevented = false;
      if (st === 'wood_floor' || st === 'stone_floor') {
        tile.terrain = st;
      } else {
        isMasterwork = pawn.skills.construction >= 8 && Math.random() < 0.28;
        const finalHp = isMasterwork ? Math.round(def.maxHp * 1.35) : def.maxHp;
        tile.structure = {
          type: st,
          hp: finalHp,
          maxHp: finalHp,
          quality: isMasterwork ? 'masterwork' : 'normal',
          cooldown: 0,
        };
        // Eject any living pawn standing on the newly built solid tile
        if (!def.walkable) {
          for (const other of state.pawns) {
            if (other.dead) continue;
            if (Math.floor(other.x) === tx && Math.floor(other.y) === ty) {
              const exit = findBestExitTile(state, tx, ty, other.faction);
              other.x = exit.x;
              other.y = exit.y;
              other.path = [];
            }
          }
          // Anti-Trap Auto-Door: if building a wall completely sealed any colonist inside a room with no exit,
          // convert this closing wall into a Wood Door so mobile players never accidentally trap their pawns!
          if (st === 'wood_wall' || st === 'stone_wall') {
            const colonyAnchor = getColonyCenter(state);
            const anchorWalk = findNearestWalkable(state, colonyAnchor.x, colonyAnchor.y, 'colony');
            for (const col of state.pawns) {
              if (col.faction !== 'colony' || col.dead || col.downed) continue;
              if (Math.hypot(col.x - (tx + 0.5), col.y - (ty + 0.5)) > 6) continue;
              if (Math.hypot(col.x - anchorWalk.x, col.y - anchorWalk.y) <= 1.8) continue;
              const canReachCenter = findPath(state, col.x, col.y, anchorWalk.x, anchorWalk.y, {
                adjacentOk: true,
                faction: 'colony',
                maxIterations: 450,
              });
              if (canReachCenter.length === 0) {
                tile.structure = {
                  type: 'door',
                  hp: STRUCTURES.door.maxHp,
                  maxHp: STRUCTURES.door.maxHp,
                  quality: 'normal',
                  cooldown: 0,
                };
                autoDoorTrapPrevented = true;
                break;
              }
            }
          }
        }
      }
      tile.blueprint = null;
      state.stats.structuresBuilt += 1;
      sound.play(isMasterwork ? 'good' : 'build');
      addFloatingText(
        state,
        tx + 0.5,
        ty + 0.3,
        autoDoorTrapPrevented
          ? 'Auto-Door (Anti-Trap)!'
          : isMasterwork
            ? `★ Masterwork ${def.shortName}!`
            : `Built ${def.shortName}`,
        autoDoorTrapPrevented ? '#38bdf8' : isMasterwork ? '#facc15' : '#fde047'
      );
      maybeLevelSkill(state, pawn, 'construction', 0.25);
      if (st === 'ship_reactor') {
        addAlert(
          state,
          'Ship Reactor Built!',
          'Tap the "Launch Ship" button in the top bar when ready to defend & escape!',
          'good',
          tx,
          ty
        );
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'repair') {
    if (!tile.structure || tile.structure.hp >= tile.structure.maxHp) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const healRate = (24 + pawn.skills.construction * 3) * workMult;
    tile.structure.hp = Math.min(tile.structure.maxHp, tile.structure.hp + healRate * dt);
    job.progress = tile.structure.hp;
    job.progressMax = tile.structure.maxHp;
    if (Math.random() < dt * 2.5) spawnParticles(state, tx + 0.5, ty + 0.5, '#fde047', 2, 1.2);
    if (tile.structure.hp >= tile.structure.maxHp) {
      sound.play('build');
      addFloatingText(state, tx + 0.5, ty + 0.3, 'Repaired!', '#4ade80');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'deconstruct') {
    if (!tile.structure || tile.designation !== 'deconstruct') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * workMult;
    if (job.progress >= 1.5) {
      refundResources(state, STRUCTURES[tile.structure.type].cost, 0.75);
      tile.structure = null;
      tile.designation = 'none';
      sound.play('chop');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'chop') {
    if (tile.natural !== 'tree' || tile.designation !== 'chop') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    tile.naturalHp -= dt * 42 * workMult;
    job.progress = 100 - tile.naturalHp;
    job.progressMax = 100;
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, '#a16207', 2, 1.5);
      sound.play('chop');
    }
    if (tile.naturalHp <= 0) {
      tile.natural = 'none';
      tile.designation = 'none';
      state.resources.wood += 22;
      addFloatingText(state, tx + 0.5, ty + 0.4, '+22 Wood', '#d97706');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'mine') {
    if ((tile.natural !== 'rock' && tile.natural !== 'steel_ore') || tile.designation !== 'mine') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const rate = (30 + pawn.skills.mining * 3.5) * workMult;
    tile.naturalHp -= dt * rate;
    job.progress = 100 - tile.naturalHp;
    job.progressMax = 100;
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, tile.natural === 'steel_ore' ? '#93c5fd' : '#94a3b8', 2, 1.8);
      sound.play('mine');
    }
    if (tile.naturalHp <= 0) {
      const isSteel = tile.natural === 'steel_ore';
      const yieldMult = state.research.unlocked.stonecutting ? 1.5 : 1.0;
      tile.natural = 'none';
      tile.designation = 'none';
      if (isSteel) {
        const amt = Math.round(26 * yieldMult);
        state.resources.steel += amt;
        addFloatingText(state, tx + 0.5, ty + 0.4, `+${amt} Steel`, '#7dd3fc');
      } else {
        const amt = Math.round(18 * yieldMult);
        state.resources.stone += amt;
        addFloatingText(state, tx + 0.5, ty + 0.4, `+${amt} Stone`, '#cbd5e1');
      }
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'sow') {
    if (tile.zone !== 'grow' || tile.natural !== 'none') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.growing * 0.09) * workMult;
    if (job.progress >= 1.1) {
      tile.natural = 'crop_rice';
      tile.naturalHp = 30;
      tile.cropGrowth = 0.05;
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'harvest') {
    if (tile.natural !== 'berry_bush' && tile.natural !== 'crop_rice') {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.growing * 0.09) * workMult;
    if (job.progress >= 1.2) {
      const yieldAmt = tile.natural === 'crop_rice' ? 6 : 5;
      state.resources.raw_food += yieldAmt;
      addFloatingText(state, tx + 0.5, ty + 0.4, `+${yieldAmt} Food`, '#4ade80');
      if (tile.natural === 'crop_rice') {
        tile.natural = 'none';
        tile.cropGrowth = 0;
      } else {
        tile.cropGrowth = 0.1;
      }
      tile.designation = 'none';
      pawn.job = { type: 'idle', label: 'Idle' };
    }
    return;
  }

  if (job.type === 'cook') {
    if (!tile.structure || (tile.structure.type !== 'campfire' && tile.structure.type !== 'stove')) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    if (state.resources.raw_food < 2) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const stoveBonus = tile.structure.type === 'stove' ? 1.85 : 1.0;
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.cooking * 0.08) * stoveBonus * workMult;
    if (job.progress >= 2.8) {
      state.resources.raw_food -= 2;
      state.resources.meal += 1;
      state.stats.mealsCooked += 1;
      addFloatingText(state, tx + 0.5, ty + 0.3, '+1 Meal', '#fb923c');
      pawn.job = { type: 'idle', label: 'Idle' };
    }
  }
}

function updateDraftedColonist(state: GameState, pawn: Pawn, dt: number) {
  pawn.inCover = isPawnNearCover(state, pawn);

  if (pawn.path.length > 0) {
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  const w = WEAPONS[pawn.weapon];
  let target: Pawn | undefined;
  if (pawn.draftAttackId) {
    target = state.pawns.find((p) => p.id === pawn.draftAttackId && !p.dead && !p.downed);
    if (!target) pawn.draftAttackId = undefined;
  }
  if (!target) {
    let bestDist = w.range;
    for (const h of state.pawns) {
      if ((h.faction !== 'raider' && h.faction !== 'animal') || h.dead || h.downed) continue;
      const d = Math.hypot(h.x - pawn.x, h.y - pawn.y);
      if (d <= bestDist) {
        bestDist = d;
        target = h;
      }
    }
  }

  if (target) {
    const dist = Math.hypot(target.x - pawn.x, target.y - pawn.y);
    if (dist <= w.range) {
      pawn.job = { type: 'attack', targetId: target.id, label: `Firing at ${target.name}` };
      if (pawn.attackCooldown <= 0) {
        fireWeapon(state, pawn, target);
      }
    } else if (pawn.draftAttackId) {
      pawn.path = findPath(state, pawn.x, pawn.y, target.x, target.y, { adjacentOk: true });
      movePawnAlongPath(state, pawn, dt);
    }
  } else {
    pawn.job = { type: 'idle', label: pawn.inCover ? 'Drafted (In Cover)' : 'Drafted (Hold)' };
  }
}

function updateWildlifeAI(state: GameState, pawn: Pawn, dt: number) {
  if (pawn.path.length === 0) {
    if (Math.random() < dt * 0.4) {
      const dest = findNearestWalkable(
        state,
        pawn.x + (Math.random() - 0.5) * 6,
        pawn.y + (Math.random() - 0.5) * 6,
        'wildlife'
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'wildlife', maxIterations: 200 });
    }
  } else {
    movePawnAlongPath(state, pawn, dt);
  }
}

function updatePetAI(state: GameState, pawn: Pawn, dt: number) {
  // Defend against very close hostiles
  const nearbyHostile = state.pawns.find(
    (h) =>
      (h.faction === 'raider' || h.faction === 'animal') &&
      !h.dead &&
      !h.downed &&
      Math.hypot(h.x - pawn.x, h.y - pawn.y) <= 4.5
  );
  if (nearbyHostile) {
    const d = Math.hypot(nearbyHostile.x - pawn.x, nearbyHostile.y - pawn.y);
    if (d <= 1.45) {
      pawn.path = [];
      if (pawn.attackCooldown <= 0) {
        pawn.attackCooldown = 1.0;
        sound.play('hit');
        applyDamageToPawn(state, nearbyHostile, 10, true);
      }
      pawn.job = { type: 'attack', label: `Biting ${nearbyHostile.name}!` };
      return;
    }
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, nearbyHostile.x, nearbyHostile.y, {
        adjacentOk: true,
        faction: 'pet',
      });
    }
    movePawnAlongPath(state, pawn, dt);
    return;
  }

  // Occasionally nuzzle a nearby colonist (+5 Mood!)
  if (Math.random() < dt * 0.08) {
    const friend = state.pawns.find(
      (c) =>
        c.faction === 'colony' &&
        !c.dead &&
        Math.hypot(c.x - pawn.x, c.y - pawn.y) <= 2.4
    );
    if (friend) {
      addThought(friend, 'nuzzled', 'Nuzzled by Rex', 5, 140, state.gameTime);
      addFloatingText(state, friend.x, friend.y - 0.6, '♥ Nuzzled +5', '#f472b6');
      sound.play('nuzzle');
    }
  }

  if (pawn.path.length === 0) {
    if (Math.random() < dt * 0.55) {
      const center = getColonyCenter(state);
      const dest = findNearestWalkable(
        state,
        center.x + (Math.random() - 0.5) * 6,
        center.y + (Math.random() - 0.5) * 6,
        'pet'
      );
      pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: 'pet', maxIterations: 250 });
    }
  } else {
    movePawnAlongPath(state, pawn, dt * 0.85);
  }
  pawn.job = { type: 'idle', label: 'Guarding colony' };
}

function updateHostileAI(state: GameState, pawn: Pawn, dt: number) {
  // Check if hostile stepped on a Spike Trap!
  const curTile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
  if (curTile?.structure?.type === 'spike_trap') {
    curTile.structure = null;
    sound.play('trap');
    haptic(35);
    state.screenShake = Math.min(8, state.screenShake + 4.5);
    spawnParticles(state, pawn.x, pawn.y, '#ef4444', 14, 3.0);
    addFloatingText(state, pawn.x, pawn.y - 0.6, 'SNAP! -42', '#fbbf24');
    applyDamageToPawn(state, pawn, 42, true);
    if (pawn.dead || pawn.downed) return;
  }

  // RimWorld authentic "Raiders Fleeing!" morale check for injured lone pirate survivors
  if (
    !pawn.fleeing &&
    pawn.faction === 'raider' &&
    pawn.trait !== 'Mechanoid' &&
    pawn.hp < pawn.maxHp * 0.42
  ) {
    const activeRaiders = state.pawns.filter(
      (p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing
    );
    const fallenRaiders = state.pawns.filter((p) => p.faction === 'raider' && (p.dead || p.downed));
    if (activeRaiders.length === 1 && fallenRaiders.length >= 1) {
      pawn.fleeing = true;
      pawn.path = [];
      pawn.job = { type: 'move', label: 'Fleeing!' };
      addFloatingText(state, pawn.x, pawn.y - 0.65, 'Retreat!', '#fbbf24');
      addAlert(
        state,
        'Raider Fleeing!',
        `${pawn.name} panicked and is fleeing the map!`,
        'good',
        pawn.x,
        pawn.y
      );
    }
  }

  if (pawn.fleeing) {
    const edgeX = pawn.x < state.width / 2 ? 1 : state.width - 2;
    const edgeY = Math.max(2, Math.min(state.height - 3, Math.floor(pawn.y)));
    if (pawn.x <= 2.2 || pawn.x >= state.width - 2.2 || pawn.y <= 2.2 || pawn.y >= state.height - 2.2) {
      pawn.dead = true; // escaped off map edge
      pawn.hp = 0;
      const remaining = state.pawns.filter(
        (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
      );
      if (remaining.length === 0) {
        state.raidsDefeated += 1;
        addAlert(state, 'Raid Repelled!', 'Surviving raiders fled the map! Colony is safe.', 'good');
      }
      return;
    }
    if (pawn.path.length === 0) {
      pawn.path = findPath(state, pawn.x, pawn.y, edgeX, edgeY, { faction: 'raider', maxIterations: 400 });
      if (pawn.path.length === 0) {
        pawn.x += (edgeX > pawn.x ? 1 : -1) * dt * 2.8;
        return;
      }
    }
    movePawnAlongPath(state, pawn, dt * 1.12);
    return;
  }

  const w = WEAPONS[pawn.weapon];

  // Prioritize standing colonists over downed ones (gives Colony Doctors a rescue window!)
  const standingColonists = state.pawns.filter((c) => c.faction === 'colony' && !c.dead && !c.downed);
  const candidates =
    standingColonists.length > 0
      ? standingColonists
      : state.pawns.filter((c) => c.faction === 'colony' && !c.dead);

  let target: Pawn | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - pawn.x, c.y - pawn.y);
    if (d < bestDist) {
      bestDist = d;
      target = c;
    }
  }
  if (!target) return;

  if (bestDist <= w.range) {
    pawn.path = [];
    if (pawn.attackCooldown <= 0) {
      fireWeapon(state, pawn, target);
    }
    return;
  }

  if (pawn.path.length === 0) {
    pawn.path = findPath(state, pawn.x, pawn.y, target.x, target.y, {
      adjacentOk: true,
      faction: pawn.faction,
    });
    if (pawn.path.length === 0) {
      const dx = Math.sign(target.x - pawn.x);
      const dy = Math.sign(target.y - pawn.y);
      const blockTile = state.tiles[Math.floor(pawn.y) + dy]?.[Math.floor(pawn.x) + dx];
      if (blockTile?.structure) {
        if (pawn.attackCooldown <= 0) {
          pawn.attackCooldown = 1.0;
          blockTile.structure.hp -= 16;
          spawnParticles(state, blockTile.x + 0.5, blockTile.y + 0.5, '#d97706', 4, 1.5);
          sound.play('chop');
          if (blockTile.structure.hp <= 0) {
            blockTile.structure = null;
          }
        }
        return;
      }
      const stepX = pawn.x + (dx || 0) * dt * 2.2;
      const stepY = pawn.y + (dy || 0) * dt * 2.2;
      const nextTile = state.tiles[Math.floor(stepY)]?.[Math.floor(stepX)];
      if (nextTile && isTileWalkable(nextTile, pawn.faction)) {
        pawn.x = stepX;
        pawn.y = stepY;
      }
      return;
    }
  }

  movePawnAlongPath(state, pawn, dt);
}

export function stepSimulation(state: GameState, rawDt: number) {
  if (state.speed === 0 || state.gameOver || state.victory) return;
  const dt = Math.min(0.1, rawDt) * (state.speed === 3 ? 3.2 : state.speed === 2 ? 1.9 : 1.0);

  state.gameTime += dt;

  // Animate streaking orbital drop pods on Crashlanding!
  if (state.crashPods && state.crashPods.length > 0) {
    let anyActive = false;
    for (const pod of state.crashPods) {
      if (pod.landed) continue;
      pod.progress = Math.min(1, pod.progress + rawDt * 0.95);
      const cx = pod.startX + (pod.x - pod.startX) * pod.progress;
      const cy = pod.startY + (pod.y - pod.startY) * pod.progress;
      if (Math.random() < 0.7) {
        spawnParticles(state, cx, cy, '#f97316', 1, 1.4);
      }
      if (pod.progress >= 1) {
        pod.landed = true;
        sound.play('droppod');
        state.screenShake = Math.min(8, state.screenShake + 4.5);
        spawnParticles(state, pod.x, pod.y, '#94a3b8', 14, 3.2);
        spawnParticles(state, pod.x, pod.y, '#f97316', 10, 2.6);
        state.decals.push({
          x: pod.x,
          y: pod.y,
          radius: 13,
          color: 'rgba(15, 23, 42, 0.45)',
          life: 40,
          maxLife: 40,
        });
      } else {
        anyActive = true;
      }
    }
    if (!anyActive) {
      state.crashPods = [];
    }
  }
  const totalDays = state.gameTime / SECONDS_PER_DAY;
  const newDay = Math.floor(totalDays) + 1;
  if (newDay > state.day) {
    state.day = newDay;
    // Respawn a deer if wildlife population is low
    const deerCount = state.pawns.filter((p) => p.faction === 'wildlife' && !p.dead).length;
    if (deerCount < 4) {
      const spot = findNearestWalkable(state, 4 + Math.random() * (state.width - 8), 4, 'wildlife');
      state.pawns.push(createDeer(spot.x, spot.y));
    }
  }
  state.hour = (7.5 + (totalDays % 1) * 24) % 24;

  if (state.weather.type !== 'clear' && state.gameTime >= state.weather.endsAt) {
    state.weather.type = 'clear';
  }

  if (state.trader.available && state.gameTime >= state.trader.leavesAt) {
    state.trader.available = false;
  }
  if (state.activeQuest && state.gameTime >= state.activeQuest.expiresAt) {
    state.activeQuest = null;
  }

  // Ship Launch Endgame Sequence
  if (state.shipLaunch.active) {
    if (!hasBuiltStructure(state, 'ship_reactor')) {
      state.shipLaunch.active = false;
      state.shipLaunch.progress = 0;
      addAlert(state, 'Ship Reactor Destroyed!', 'Rebuild the Ship Reactor to attempt launch again.', 'danger');
    } else {
      state.shipLaunch.progress = Math.min(100, state.shipLaunch.progress + dt * 1.85);
      if (state.gameTime >= state.shipLaunch.nextWaveAt && state.shipLaunch.wavesSpawned < 3) {
        state.shipLaunch.wavesSpawned += 1;
        state.shipLaunch.nextWaveAt = state.gameTime + 18;
        triggerStorytellerEvent(state, 'raid');
      }
      if (state.shipLaunch.progress >= 100) {
        state.victory = true;
        sound.play('victory');
        return;
      }
    }
  }

  // Storyteller scheduler scaled by difficulty
  if (state.gameTime >= state.nextEventAt) {
    triggerStorytellerEvent(state);
    const diffMult =
      state.difficulty === 'chill' ? 1.45 : state.difficulty === 'merciless' ? 0.65 : 1.0;
    state.nextEventAt = state.gameTime + (65 + Math.random() * 45) * diffMult;
  }

  // Grow crops, emit embers & update turrets
  const isDaylight = state.hour >= 6 && state.hour <= 20;
  const rainMult = state.weather.type === 'rain' ? 1.4 : 1.0;
  const hostiles = state.pawns.filter(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
  );
  const powerState = getColonyPower(state);
  const turretRange = state.research.unlocked.precision_turrets ? 12.5 : 9.5;
  const turretDmg = Math.round(
    (state.research.unlocked.precision_turrets ? 20 : 14) * (powerState.powered ? 1.35 : 1.0)
  );

  let burningCount = 0;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.natural === 'crop_rice' && tile.cropGrowth < 1 && isDaylight) {
        const soilMult = tile.terrain === 'rich_soil' ? 1.45 : 1.0;
        tile.cropGrowth = Math.min(1, tile.cropGrowth + dt * 0.011 * soilMult * rainMult);
      } else if (tile.natural === 'berry_bush' && tile.cropGrowth < 1) {
        tile.cropGrowth = Math.min(1, tile.cropGrowth + dt * 0.004 * rainMult);
      }

      // Active Fire simulation (burns wood & trees, stone walls are 100% fireproof!)
      if (tile.fire && tile.fire > 0) {
        burningCount++;
        if (state.weather.type === 'rain' || tile.terrain === 'water') {
          tile.fire = Math.max(0, tile.fire - dt * 0.55);
        } else {
          tile.fire = Math.max(0, tile.fire - dt * 0.035);
          if (Math.random() < dt * 2.5) {
            spawnParticles(state, x + 0.5, y + 0.4, '#f97316', 1, 1.2);
          }
          if (tile.structure && tile.structure.type !== 'stone_wall') {
            tile.structure.hp -= dt * 7;
            if (tile.structure.hp <= 0) tile.structure = null;
          }
          if (tile.natural === 'tree' || tile.natural === 'crop_rice') {
            tile.naturalHp -= dt * 14;
            if (tile.naturalHp <= 0) tile.natural = 'none';
          }
          // Spread to adjacent flammable wood/tree tiles
          if (Math.random() < dt * 0.08) {
            const dirs = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ];
            const [dx, dy] = dirs[Math.floor(Math.random() * 4)];
            const nt = state.tiles[y + dy]?.[x + dx];
            if (
              nt &&
              !nt.fire &&
              nt.terrain !== 'water' &&
              nt.terrain !== 'stone_floor' &&
              nt.structure?.type !== 'stone_wall' &&
              (nt.natural === 'tree' ||
                nt.structure?.type === 'wood_wall' ||
                nt.structure?.type === 'door' ||
                nt.structure?.type === 'bed' ||
                nt.terrain === 'wood_floor')
            ) {
              nt.fire = 0.6;
            }
          }
        }
      }

      if (
        (tile.structure?.type === 'campfire' || tile.structure?.type === 'torch') &&
        Math.random() < dt * 1.1
      ) {
        state.particles.push({
          x: x + 0.5 + (Math.random() - 0.5) * 0.2,
          y: y + 0.35,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -0.9 - Math.random() * 0.6,
          life: 0.65,
          maxLife: 0.65,
          size: 1.8 + Math.random() * 1.4,
          color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
        });
      }

      if (tile.structure?.type === 'turret') {
        tile.structure.cooldown = Math.max(0, (tile.structure.cooldown ?? 0) - dt);
        if (tile.structure.cooldown <= 0 && hostiles.length > 0) {
          let nearest: Pawn | null = null;
          let bestD = turretRange;
          for (const h of hostiles) {
            const d = Math.hypot(h.x - (x + 0.5), h.y - (y + 0.5));
            if (d < bestD) {
              bestD = d;
              nearest = h;
            }
          }
          if (nearest) {
            tile.structure.cooldown = 0.62;
            sound.play('shoot');
            const angle = Math.atan2(nearest.y - (y + 0.5), nearest.x - (x + 0.5));
            spawnParticles(state, x + 0.5, y + 0.5, '#38bdf8', 3, 1.8);
            state.projectiles.push({
              id: uid('tproj'),
              x: x + 0.5,
              y: y + 0.5,
              vx: Math.cos(angle) * 28,
              vy: Math.sin(angle) * 28,
              targetX: nearest.x,
              targetY: nearest.y,
              damage: turretDmg,
              sourceFaction: 'colony',
              color: '#38bdf8',
              life: 0.7,
            });
          }
        }
      } else if (tile.structure?.type === 'mortar') {
        tile.structure.cooldown = Math.max(0, (tile.structure.cooldown ?? 0) - dt);
        if (tile.structure.cooldown <= 0 && hostiles.length > 0) {
          let targetHostile: Pawn | null = null;
          let bestD = 26;
          for (const h of hostiles) {
            const d = Math.hypot(h.x - (x + 0.5), h.y - (y + 0.5));
            if (d >= 5 && d < bestD) {
              bestD = d;
              targetHostile = h;
            }
          }
          if (targetHostile) {
            tile.structure.cooldown = 4.8;
            sound.play('droppod');
            const aimX = targetHostile.x + (Math.random() - 0.5) * 1.4;
            const aimY = targetHostile.y + (Math.random() - 0.5) * 1.4;
            const dist = Math.hypot(aimX - (x + 0.5), aimY - (y + 0.5));
            const angle = Math.atan2(aimY - (y + 0.5), aimX - (x + 0.5));
            const spd = 12;
            spawnParticles(state, x + 0.5, y + 0.5, '#f97316', 6, 2.2);
            state.projectiles.push({
              id: uid('mproj'),
              x: x + 0.5,
              y: y + 0.5,
              vx: Math.cos(angle) * spd,
              vy: Math.sin(angle) * spd,
              targetX: aimX,
              targetY: aimY,
              damage: 45,
              sourceFaction: 'colony',
              color: '#fb923c',
              life: Math.max(0.25, dist / spd),
              explosiveRadius: 2.2,
            });
          }
        }
      }
    }
  }

  // RimWorld authentic Auto-Rain fire suppression when wildfires grow large
  if (burningCount >= 7 && state.weather.type !== 'rain') {
    state.weather = { type: 'rain', endsAt: state.gameTime + 45 };
    addAlert(
      state,
      'Wildfire Rain!',
      'Heavy rainclouds rolled in to douse the spreading wildfire!',
      'info'
    );
  }

  // Update Pawns
  for (const pawn of state.pawns) {
    if (pawn.dead) continue;
    pawn.attackCooldown = Math.max(0, pawn.attackCooldown - dt);

    // Global Anti-Stuck Rescue: if any pawn is standing inside a solid wall/rock (e.g. from loaded save or wall edge), immediately free them!
    const ptx = Math.max(0, Math.min(state.width - 1, Math.floor(pawn.x)));
    const pty = Math.max(0, Math.min(state.height - 1, Math.floor(pawn.y)));
    const standingTile = state.tiles[pty]?.[ptx];
    if (standingTile && !isTileWalkable(standingTile, pawn.faction)) {
      const exit = findBestExitTile(state, ptx, pty, pawn.faction);
      pawn.x = exit.x;
      pawn.y = exit.y;
      pawn.path = [];
    }

    if (pawn.bleeding > 0) {
      pawn.hp -= pawn.bleeding * dt;
      if (Math.random() < dt * 1.4) {
        spawnParticles(state, pawn.x, pawn.y, '#b91c1c', 1, 0.5);
      }
      if (pawn.hp <= 0) {
        applyDamageToPawn(state, pawn, 1, false);
        continue;
      }
    }

    if (pawn.faction === 'colony') {
      const foodRate = pawn.trait === 'Iron Stomach' ? 0.32 : 0.44;
      pawn.food = Math.max(0, pawn.food - dt * foodRate);
      if (pawn.job.type !== 'sleep') {
        pawn.rest = Math.max(0, pawn.rest - dt * 0.36);
      }

      if (pawn.food <= 0) {
        pawn.hp -= dt * 0.8;
        addThought(pawn, 'starving', 'Starving!', -16, 15, state.gameTime);
      } else if (pawn.food < 25) {
        addThought(pawn, 'hungry', 'Hungry', -6, 15, state.gameTime);
      }

      pawn.thoughts = pawn.thoughts.filter((t) => t.expiresAt > state.gameTime);
      let moodTarget = 55;
      if (pawn.trait === 'Optimist') moodTarget += 10;
      if (countBuiltStructure(state, 'shelf') > 0) moodTarget += 3;
      const ambientTemp = getAmbientTemperature(state);
      if (ambientTemp <= 5) {
        const nearWarmth = findNearestTile(
          state,
          pawn.x,
          pawn.y,
          (t) =>
            (t.structure?.type === 'campfire' || t.structure?.type === 'torch') &&
            Math.hypot(t.x + 0.5 - pawn.x, t.y + 0.5 - pawn.y) <= 6.5
        );
        moodTarget += nearWarmth ? 4 : -5;
      } else if (ambientTemp >= 36) {
        const curT = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
        const indoors = curT && (curT.terrain === 'wood_floor' || curT.terrain === 'stone_floor');
        moodTarget += indoors ? 2 : -4;
      }
      if (pawn.rest < 20) moodTarget -= 8;
      if (hostiles.length > 0) moodTarget -= 4;
      for (const t of pawn.thoughts) moodTarget += t.moodDelta;
      pawn.targetMood = Math.max(5, Math.min(100, moodTarget));
      pawn.mood += (pawn.targetMood - pawn.mood) * Math.min(1, dt * 0.12);

      if (
        !pawn.downed &&
        !pawn.drafted &&
        pawn.mood < 22 &&
        pawn.mentalBreakUntil < state.gameTime &&
        Math.random() < dt * 0.04
      ) {
        pawn.mentalBreakUntil = state.gameTime + 18;
        addThought(pawn, 'catharsis', 'Catharsis', 18, 180, state.gameTime + 18);
        addAlert(
          state,
          `Mental Break: ${pawn.name}`,
          `${pawn.name} is wandering in a daze due to low mood!`,
          'warn',
          pawn.x,
          pawn.y
        );
      }

      if (pawn.downed) continue;

      if (pawn.drafted) {
        updateDraftedColonist(state, pawn, dt);
      } else {
        updateColonistJob(state, pawn, dt);
        // Occasional friendly social chat with a nearby colonist!
        if (Math.random() < dt * 0.035) {
          const buddy = state.pawns.find(
            (other) =>
              other.id !== pawn.id &&
              other.faction === 'colony' &&
              !other.dead &&
              !other.downed &&
              !other.drafted &&
              Math.hypot(other.x - pawn.x, other.y - pawn.y) <= 2.5
          );
          if (buddy && !pawn.thoughts.some((t) => t.id === 'social_chat')) {
            addThought(pawn, 'social_chat', 'Friendly chat', 4, 110, state.gameTime);
            addThought(buddy, 'social_chat', 'Friendly chat', 4, 110, state.gameTime);
            addFloatingText(state, (pawn.x + buddy.x) / 2, pawn.y - 0.65, '💬 +4 Chat', '#38bdf8');
          }
        }
      }
    } else if (pawn.faction === 'pet') {
      updatePetAI(state, pawn, dt);
    } else if (pawn.faction === 'wildlife') {
      updateWildlifeAI(state, pawn, dt);
    } else if (pawn.faction === 'visitor' || pawn.faction === 'trader') {
      // Friendly travelers & caravan guards defend themselves against nearby raiders!
      const nearbyHostile = state.pawns.find(
        (h) =>
          (h.faction === 'raider' || h.faction === 'animal') &&
          !h.dead &&
          !h.downed &&
          Math.hypot(h.x - pawn.x, h.y - pawn.y) <= Math.min(7.5, WEAPONS[pawn.weapon].range)
      );
      if (nearbyHostile) {
        if (pawn.attackCooldown <= 0) fireWeapon(state, pawn, nearbyHostile);
        pawn.job = { type: 'attack', label: 'Defending caravan!' };
      } else {
        const leaving = pawn.leavesAt !== undefined && state.gameTime >= pawn.leavesAt;
        if (leaving) {
          pawn.job = { type: 'move', label: 'Leaving map' };
          if (pawn.x <= 2.5 || pawn.x >= state.width - 2.5 || pawn.y <= 2.5 || pawn.y >= state.height - 2.5) {
            pawn.dead = true; // Cleanly departed the map
          } else if (pawn.path.length === 0) {
            const exitX = pawn.x < state.width / 2 ? 1 : state.width - 2;
            const exitY = Math.max(2, Math.min(state.height - 3, Math.floor(pawn.y)));
            pawn.path = findPath(state, pawn.x, pawn.y, exitX, exitY, { faction: pawn.faction });
          }
          movePawnAlongPath(state, pawn, dt * 0.85);
        } else {
          const arrived = movePawnAlongPath(state, pawn, dt * 0.72);
          if (arrived && (!pawn.idleWaitUntil || state.gameTime >= pawn.idleWaitUntil)) {
            const center = getColonyCenter(state);
            const dest = findNearestWalkable(
              state,
              center.x + (Math.random() - 0.5) * 9,
              center.y + (Math.random() - 0.5) * 7,
              pawn.faction
            );
            pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y, { faction: pawn.faction });
            pawn.idleWaitUntil = state.gameTime + 3 + Math.random() * 3;
          }
        }
      }
    } else if (!pawn.downed) {
      updateHostileAI(state, pawn, dt);
    }
  }

  // Decay screenShake and ground decals
  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt * 16);
  }
  if (state.decals) {
    for (let i = state.decals.length - 1; i >= 0; i--) {
      state.decals[i].life -= dt;
      if (state.decals[i].life <= 0) state.decals.splice(i, 1);
    }
  }

  // Update Projectiles
  const detonateMortar = (px: number, py: number, radius: number, damage: number) => {
    sound.play('droppod');
    state.screenShake = Math.min(8, state.screenShake + 5.5);
    spawnParticles(state, px, py, '#f97316', 18, 4.2);
    spawnParticles(state, px, py, '#fde047', 12, 3.0);
    state.decals.push({
      x: px,
      y: py,
      radius: 16,
      color: 'rgba(15, 23, 42, 0.55)',
      life: 32,
      maxLife: 32,
    });
    if (state.decals.length > 45) state.decals.shift();
    for (const target of state.pawns) {
      if (target.dead || target.faction === 'colony' || target.faction === 'pet') continue;
      if (Math.hypot(target.x - px, target.y - py) <= radius) {
        applyDamageToPawn(state, target, damage, true);
      }
    }
  };

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    if (p.explosiveRadius) {
      if (p.life <= 0) {
        detonateMortar(p.x, p.y, p.explosiveRadius, p.damage);
        state.projectiles.splice(i, 1);
      }
      continue;
    }

    const tile = state.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
    if (
      tile &&
      (tile.natural === 'rock' ||
        tile.natural === 'steel_ore' ||
        tile.structure?.type === 'wood_wall' ||
        tile.structure?.type === 'stone_wall')
    ) {
      spawnParticles(state, p.x, p.y, '#cbd5e1', 4, 1.6);
      state.projectiles.splice(i, 1);
      continue;
    }

    let hit = false;
    for (const target of state.pawns) {
      if (target.dead) continue;
      if (p.sourceFaction === 'colony' && target.faction === 'colony') continue;
      if (p.sourceFaction !== 'colony' && target.faction !== 'colony') continue;
      if (Math.hypot(target.x - p.x, target.y - p.y) < 0.55) {
        if (p.damage > 0) {
          applyDamageToPawn(state, target, p.damage, true);
        } else {
          addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
        }
        hit = true;
        break;
      }
    }

    if (hit || p.life <= 0) {
      state.projectiles.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }

  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= dt * 0.9;
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }

  if (state.pawns.length > 48) {
    state.pawns = state.pawns.filter((p) => p.faction === 'colony' || !p.dead);
  }

  const aliveColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  if (aliveColonists.length === 0) {
    state.gameOver = true;
  }
}

export function equipColonistWeapon(state: GameState, pawnId: string, weapon: WeaponType) {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony');
  if (!pawn) return;
  pawn.weapon = weapon;
  sound.play('click');
}

export function selectResearchTech(state: GameState, techId: TechId) {
  if (state.research.unlocked[techId]) return;
  state.research.activeTech = techId;
  sound.play('click');
}
