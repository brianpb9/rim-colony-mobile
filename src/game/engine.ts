import {
  RAIDER_NAMES,
  SECONDS_PER_DAY,
  STRUCTURES,
  WEAPONS,
} from './constants';
import { createColonist, uid } from './mapGen';
import { findNearestWalkable, findPath, getTileMoveCost, isTileWalkable } from './pathfinding';
import { sound } from './sound';
import {
  ActiveTool,
  GameAlert,
  GameState,
  Pawn,
  ResourceType,
  StructureType,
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
  if (severity === 'danger') sound.play('alert');
  else if (severity === 'good') sound.play('good');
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
    life: 1.15,
    maxLife: 1.15,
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
    // Auto-clear tree/bush if building on top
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

  const offsets = [
    { dx: 0, dy: 0 },
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
    { dx: 1, dy: 1 },
    { dx: -1, dy: 1 },
  ];

  draftedPawns.forEach((p, idx) => {
    const off = offsets[idx % offsets.length];
    const dest = findNearestWalkable(state, tx + off.dx, ty + off.dy, 'colony');
    p.draftTargetX = dest.x;
    p.draftTargetY = dest.y;
    p.draftAttackId = undefined;
    p.path = findPath(state, p.x, p.y, dest.x, dest.y, { faction: 'colony' });
    p.job = { type: 'move', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Moving' };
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
  const speedMult = attacker.trait === 'Trigger-Happy' ? 0.75 : 1;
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

  // Ranged projectile
  sound.play('shoot');
  const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
  const cover = computeCoverBonus(state, target, attacker.x, attacker.y);
  const skillBonus = (attacker.skills.shooting - 5) * 0.025;
  const hitChance = Math.min(0.94, Math.max(0.18, w.accuracy + skillBonus - cover * 0.55 - dist * 0.015));

  const willHit = Math.random() <= hitChance;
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
    damage: willHit ? w.damage : 0,
    sourceFaction: attacker.faction,
    color: w.color,
    life: Math.min(1.4, (dist + 2) / w.projectileSpeed),
  });
}

function applyDamageToPawn(state: GameState, target: Pawn, damage: number, causeBleed: boolean) {
  if (target.dead) return;
  target.hp -= damage;
  spawnParticles(state, target.x, target.y, '#ef4444', 7, 2.4);
  addFloatingText(state, target.x, target.y - 0.5, `-${damage}`, '#f87171');

  if (causeBleed || damage >= 14) {
    target.bleeding = Math.min(2.2, target.bleeding + 0.35);
  }

  if (target.faction === 'colony') {
    addThought(target, 'pain', 'In pain', -10, 90, state.gameTime);
  }

  if (target.hp <= 0) {
    if (target.faction === 'colony' && !target.downed && target.hp > -30) {
      // RimWorld downed state! Can be rescued & tended!
      target.hp = 12;
      target.downed = true;
      target.drafted = false;
      target.path = [];
      target.job = { type: 'idle', label: 'Downed! Needs rescue' };
      addAlert(
        state,
        `${target.name} is Downed!`,
        'Another colonist with Doctor role can rescue & tend them.',
        'danger',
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
      } else {
        state.stats.raidersDefeated += 1;
        // Drop loot!
        const lootType: ResourceType =
          target.faction === 'animal'
            ? 'raw_food'
            : Math.random() < 0.4
              ? 'steel'
              : Math.random() < 0.7
                ? 'medicine'
                : 'meal';
        const amount = lootType === 'steel' ? 12 : lootType === 'raw_food' ? 8 : 2;
        state.groundItems.push({
          id: uid('loot'),
          type: lootType,
          amount,
          x: target.x,
          y: target.y,
        });
        addFloatingText(state, target.x, target.y - 0.7, `+${amount} ${lootType}`, '#4ade80');

        // Check if raid fully defeated
        const remainingHostiles = state.pawns.filter((p) => p.faction !== 'colony' && !p.dead);
        if (remainingHostiles.length === 0) {
          state.raidsDefeated += 1;
          addAlert(
            state,
            'Threat Defeated!',
            'All hostiles have been eliminated. Haul their dropped loot!',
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

export function triggerStorytellerEvent(
  state: GameState,
  forced?: 'raid' | 'cargo' | 'wanderer' | 'manhunter' | 'rain'
) {
  const roll = Math.random();
  let kind = forced;
  if (!kind) {
    if (state.day === 1) {
      kind = 'cargo';
    } else if (roll < 0.45) {
      kind = 'raid';
    } else if (roll < 0.65) {
      kind = 'cargo';
    } else if (roll < 0.8 && state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length < 7) {
      kind = 'wanderer';
    } else if (roll < 0.92) {
      kind = 'manhunter';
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
    const count = Math.min(6, Math.max(1, Math.floor(1 + state.day * 0.55)));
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
        skills: { shooting: 5, melee: 5, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false },
        weapon,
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
    addAlert(
      state,
      `Pirate Raid! (${count})`,
      'Hostile raiders spotted! Tap Draft to position colonists behind cover.',
      'danger',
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
        skills: { shooting: 1, melee: 7, construction: 1, mining: 1, growing: 1, cooking: 1, medical: 1 },
        roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false },
        weapon: 'club',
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
    addAlert(
      state,
      `Manhunter Pack! (${count})`,
      'Maddened wolves are charging your colony!',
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
      { type: 'steel', amount: 35 },
      { type: 'meal', amount: 8 },
      { type: 'medicine', amount: 5 },
      { type: 'wood', amount: 45 },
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
  } else if (kind === 'wanderer') {
    const pos = edgeSpawn();
    const spot = findNearestWalkable(state, pos.x, pos.y);
    const used = new Set(state.pawns.map((p) => p.name));
    const weapons: WeaponType[] = ['pistol', 'bow', 'smg', 'knife'];
    const col = createColonist(
      spot.x,
      spot.y,
      state.pawns.length,
      weapons[Math.floor(Math.random() * weapons.length)],
      used
    );
    state.pawns.push(col);
    addAlert(
      state,
      `Wanderer Joined: ${col.name}`,
      `${col.name} (${col.trait}) has joined your colony!`,
      'good',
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
  }
}

function movePawnAlongPath(state: GameState, pawn: Pawn, dt: number): boolean {
  if (pawn.path.length === 0) return true;
  const next = pawn.path[0];
  const dx = next.x - pawn.x;
  const dy = next.y - pawn.y;
  const dist = Math.hypot(dx, dy);

  const curTile = state.tiles[Math.floor(pawn.y)]?.[Math.floor(pawn.x)];
  const terrainSpeed = curTile ? 1 / getTileMoveCost(curTile) : 1;
  const traitMult = pawn.trait === 'Fast Walker' ? 1.22 : 1;
  const animalMult = pawn.faction === 'animal' ? 1.28 : 1;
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

function assignColonistJob(state: GameState, pawn: Pawn) {
  // 1. Eat if hungry
  if (pawn.food < 34 && (state.resources.meal > 0 || state.resources.raw_food > 0)) {
    const fire = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) => t.structure?.type === 'campfire' || t.structure?.type === 'stove'
    );
    const tx = fire ? fire.x : Math.floor(pawn.x);
    const ty = fire ? fire.y : Math.floor(pawn.y);
    pawn.path = findPath(state, pawn.x, pawn.y, tx, ty, { adjacentOk: true });
    pawn.job = { type: 'eat', targetX: tx, targetY: ty, progress: 0, label: 'Eating meal' };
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
      pawn.job = { type: 'rescue', targetId: downed.id, progress: 0, label: `Tending ${downed.name}` };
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
      pawn.job = { type: 'tend', targetId: injured.id, progress: 0, label: `Healing ${injured.name}` };
      return;
    }
  }

  // 4. Builder: Construct blueprints or deconstruct
  if (pawn.roles.builder) {
    const bpTile = findNearestTile(state, pawn.x, pawn.y, (t) => t.blueprint !== null);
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
    const deconTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) => t.designation === 'deconstruct' && t.structure !== null
    );
    if (deconTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, deconTile.x, deconTile.y, { adjacentOk: true });
      pawn.job = {
        type: 'deconstruct',
        targetX: deconTile.x,
        targetY: deconTile.y,
        progress: 0,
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
        label: cooker.structure?.type === 'stove' ? 'Cooking fine meal' : 'Cooking meal',
      };
      return;
    }
  }

  // 6. Miner / Orders: Mine rock/steel, Chop trees
  if (pawn.roles.miner) {
    const mineTile = findNearestTile(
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
    const chopTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) => t.designation === 'chop' && t.natural === 'tree'
    );
    if (chopTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, chopTile.x, chopTile.y, { adjacentOk: true });
      pawn.job = { type: 'chop', targetX: chopTile.x, targetY: chopTile.y, label: 'Chopping wood' };
      return;
    }
  }

  // 7. Grower: Harvest designated berries/crops, harvest mature crops, or sow Grow Zones
  if (pawn.roles.grower) {
    const harvestTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) =>
        (t.designation === 'harvest' && (t.natural === 'berry_bush' || t.natural === 'crop_rice')) ||
        (t.zone === 'grow' && t.natural === 'crop_rice' && t.cropGrowth >= 0.99)
    );
    if (harvestTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, harvestTile.x, harvestTile.y, { adjacentOk: true });
      pawn.job = { type: 'harvest', targetX: harvestTile.x, targetY: harvestTile.y, progress: 0, label: 'Harvesting' };
      return;
    }

    const sowTile = findNearestTile(
      state,
      pawn.x,
      pawn.y,
      (t) => t.zone === 'grow' && t.natural === 'none' && !t.structure && !t.blueprint
    );
    if (sowTile) {
      pawn.path = findPath(state, pawn.x, pawn.y, sowTile.x, sowTile.y);
      pawn.job = { type: 'sow', targetX: sowTile.x, targetY: sowTile.y, progress: 0, label: 'Planting rice' };
      return;
    }
  }

  // 8. Hauler: Pick up loose ground items outside stockpile
  if (pawn.roles.hauler && state.groundItems.length > 0) {
    const loose = state.groundItems.find((item) => {
      const t = state.tiles[Math.floor(item.y)]?.[Math.floor(item.x)];
      return t && t.zone !== 'stockpile';
    });
    if (loose) {
      pawn.path = findPath(state, pawn.x, pawn.y, loose.x, loose.y);
      pawn.job = { type: 'haul', targetId: loose.id, label: `Hauling ${loose.type.replace('_', ' ')}` };
      return;
    }
  }

  // 9. Idle wander around colony
  const center = getColonyCenter(state);
  const wx = Math.floor(center.x + (Math.random() - 0.5) * 7);
  const wy = Math.floor(center.y + (Math.random() - 0.5) * 7);
  const dest = findNearestWalkable(state, wx, wy);
  pawn.path = findPath(state, pawn.x, pawn.y, dest.x, dest.y);
  pawn.job = { type: 'idle', targetX: Math.floor(dest.x), targetY: Math.floor(dest.y), label: 'Wandering' };
}

function updateColonistJob(state: GameState, pawn: Pawn, dt: number) {
  const workMult = pawn.trait === 'Industrious' ? 1.3 : 1.0;

  // Mental break wander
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

  // Self-defense when undrafted and hostile is very close
  if (!pawn.drafted) {
    const nearbyHostile = state.pawns.find(
      (h) =>
        h.faction !== 'colony' &&
        !h.dead &&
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

  // Carrying item to stockpile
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
    const arrived = movePawnAlongPath(state, pawn, dt * 0.7);
    if (arrived) {
      assignColonistJob(state, pawn);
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
        pawn.food = Math.min(100, pawn.food + 72);
        addThought(pawn, 'ate_meal', 'Ate warm meal', 6, 110, state.gameTime);
        addFloatingText(state, pawn.x, pawn.y - 0.5, 'Yum! +Meal', '#4ade80');
      } else if (state.resources.raw_food > 0) {
        state.resources.raw_food -= 1;
        pawn.food = Math.min(100, pawn.food + 45);
        addThought(pawn, 'ate_raw', 'Ate raw food', -4, 80, state.gameTime);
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
    pawn.rest = Math.min(100, pawn.rest + (inBed ? 17 : 10) * dt);
    if (pawn.hp < pawn.maxHp) {
      pawn.hp = Math.min(pawn.maxHp, pawn.hp + (isMedBed ? 6 : inBed ? 3 : 1.2) * dt);
    }
    if (inBed) {
      addThought(pawn, 'slept_bed', 'Slept in bed', 5, 130, state.gameTime);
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
    job.progress = (job.progress ?? 0) + dt * (1 + pawn.skills.medical * 0.08);
    if (job.progress >= 2.2) {
      const hasMed = state.resources.medicine > 0;
      if (hasMed) state.resources.medicine -= 1;
      patient.bleeding = 0;
      patient.hp = Math.min(patient.maxHp, patient.hp + (hasMed ? 38 : 18));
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

  // Tile-targeted jobs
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

  if (job.type === 'build') {
    if (!tile.blueprint) {
      pawn.job = { type: 'idle', label: 'Idle' };
      return;
    }
    const rate = (1 + pawn.skills.construction * 0.09) * workMult;
    tile.blueprint.progress += dt * rate;
    if (Math.random() < dt * 3) spawnParticles(state, tx + 0.5, ty + 0.5, '#fbbf24', 2, 1.4);
    if (tile.blueprint.progress >= tile.blueprint.workRequired) {
      const st = tile.blueprint.structure;
      const def = STRUCTURES[st];
      if (st === 'wood_floor' || st === 'stone_floor') {
        tile.terrain = st;
      } else {
        tile.structure = { type: st, hp: def.maxHp, maxHp: def.maxHp, cooldown: 0 };
      }
      tile.blueprint = null;
      state.stats.structuresBuilt += 1;
      sound.play('build');
      addFloatingText(state, tx + 0.5, ty + 0.3, `Built ${def.shortName}`, '#fde047');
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
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, '#a16207', 2, 1.5);
      sound.play('chop');
    }
    if (tile.naturalHp <= 0) {
      tile.natural = 'none';
      tile.designation = 'none';
      const yieldAmt = 22;
      state.resources.wood += yieldAmt;
      addFloatingText(state, tx + 0.5, ty + 0.4, `+${yieldAmt} Wood`, '#d97706');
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
    if (Math.random() < dt * 3.5) {
      spawnParticles(state, tx + 0.5, ty + 0.5, tile.natural === 'steel_ore' ? '#93c5fd' : '#94a3b8', 2, 1.8);
      sound.play('mine');
    }
    if (tile.naturalHp <= 0) {
      const isSteel = tile.natural === 'steel_ore';
      tile.natural = 'none';
      tile.designation = 'none';
      if (isSteel) {
        state.resources.steel += 26;
        addFloatingText(state, tx + 0.5, ty + 0.4, '+26 Steel', '#7dd3fc');
      } else {
        state.resources.stone += 18;
        addFloatingText(state, tx + 0.5, ty + 0.4, '+18 Stone', '#cbd5e1');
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

  // Acquire target
  const w = WEAPONS[pawn.weapon];
  let target: Pawn | undefined;
  if (pawn.draftAttackId) {
    target = state.pawns.find((p) => p.id === pawn.draftAttackId && !p.dead);
    if (!target) pawn.draftAttackId = undefined;
  }
  if (!target) {
    let bestDist = w.range;
    for (const h of state.pawns) {
      if (h.faction === 'colony' || h.dead) continue;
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
      // Chase explicit attack target
      pawn.path = findPath(state, pawn.x, pawn.y, target.x, target.y, { adjacentOk: true });
      movePawnAlongPath(state, pawn, dt);
    }
  } else {
    pawn.job = { type: 'idle', label: pawn.inCover ? 'Drafted (In Cover)' : 'Drafted (Hold)' };
  }
}

function updateHostileAI(state: GameState, pawn: Pawn, dt: number) {
  const w = WEAPONS[pawn.weapon];

  // Find nearest living colonist
  let target: Pawn | null = null;
  let bestDist = Infinity;
  for (const c of state.pawns) {
    if (c.faction !== 'colony' || c.dead) continue;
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

  // Move toward target
  if (pawn.path.length === 0) {
    pawn.path = findPath(state, pawn.x, pawn.y, target.x, target.y, {
      adjacentOk: true,
      faction: pawn.faction,
    });
    // If completely walled off, bash nearest adjacent door/wall toward target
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
      // Step directly toward target if pathfinder hit limit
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
  if (state.speed === 0 || state.gameOver) return;
  const dt = Math.min(0.1, rawDt) * (state.speed === 3 ? 3.2 : state.speed === 2 ? 1.9 : 1.0);

  state.gameTime += dt;
  const totalDays = state.gameTime / SECONDS_PER_DAY;
  const newDay = Math.floor(totalDays) + 1;
  if (newDay > state.day) {
    state.day = newDay;
  }
  state.hour = (7.5 + (totalDays % 1) * 24) % 24;

  // Weather expiration
  if (state.weather.type !== 'clear' && state.gameTime >= state.weather.endsAt) {
    state.weather.type = 'clear';
  }

  // Storyteller scheduler
  if (state.gameTime >= state.nextEventAt) {
    triggerStorytellerEvent(state);
    state.nextEventAt = state.gameTime + 68 + Math.random() * 48;
  }

  // Grow crops & update turrets
  const isDaylight = state.hour >= 6 && state.hour <= 20;
  const rainMult = state.weather.type === 'rain' ? 1.4 : 1.0;
  const hostiles = state.pawns.filter((p) => p.faction !== 'colony' && !p.dead);

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.natural === 'crop_rice' && tile.cropGrowth < 1 && isDaylight) {
        const soilMult = tile.terrain === 'rich_soil' ? 1.45 : 1.0;
        tile.cropGrowth = Math.min(1, tile.cropGrowth + dt * 0.011 * soilMult * rainMult);
      } else if (tile.natural === 'berry_bush' && tile.cropGrowth < 1) {
        tile.cropGrowth = Math.min(1, tile.cropGrowth + dt * 0.004 * rainMult);
      }

      if (tile.structure?.type === 'turret') {
        tile.structure.cooldown = Math.max(0, (tile.structure.cooldown ?? 0) - dt);
        if (tile.structure.cooldown <= 0 && hostiles.length > 0) {
          let nearest: Pawn | null = null;
          let bestD = 9.5;
          for (const h of hostiles) {
            const d = Math.hypot(h.x - (x + 0.5), h.y - (y + 0.5));
            if (d < bestD) {
              bestD = d;
              nearest = h;
            }
          }
          if (nearest) {
            tile.structure.cooldown = 0.65;
            sound.play('shoot');
            const angle = Math.atan2(nearest.y - (y + 0.5), nearest.x - (x + 0.5));
            spawnParticles(state, x + 0.5, y + 0.5, '#38bdf8', 3, 1.8);
            state.projectiles.push({
              id: uid('tproj'),
              x: x + 0.5,
              y: y + 0.5,
              vx: Math.cos(angle) * 26,
              vy: Math.sin(angle) * 26,
              targetX: nearest.x,
              targetY: nearest.y,
              damage: 14,
              sourceFaction: 'colony',
              color: '#38bdf8',
              life: 0.65,
            });
          }
        }
      }
    }
  }

  // Update Pawns
  for (const pawn of state.pawns) {
    if (pawn.dead) continue;

    pawn.attackCooldown = Math.max(0, pawn.attackCooldown - dt);

    // Bleeding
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
      // Needs decay
      const foodRate = pawn.trait === 'Iron Stomach' ? 0.32 : 0.44;
      pawn.food = Math.max(0, pawn.food - dt * foodRate);
      if (pawn.job.type !== 'sleep') {
        pawn.rest = Math.max(0, pawn.rest - dt * 0.36);
      }

      // Starvation damage
      if (pawn.food <= 0) {
        pawn.hp -= dt * 0.8;
        addThought(pawn, 'starving', 'Starving!', -16, 15, state.gameTime);
      } else if (pawn.food < 25) {
        addThought(pawn, 'hungry', 'Hungry', -6, 15, state.gameTime);
      }

      // Expire old thoughts & recompute mood
      pawn.thoughts = pawn.thoughts.filter((t) => t.expiresAt > state.gameTime);
      let moodTarget = 55;
      if (pawn.trait === 'Optimist') moodTarget += 10;
      if (pawn.rest < 20) moodTarget -= 8;
      if (hostiles.length > 0) moodTarget -= 4;
      for (const t of pawn.thoughts) moodTarget += t.moodDelta;
      pawn.targetMood = Math.max(5, Math.min(100, moodTarget));
      pawn.mood += (pawn.targetMood - pawn.mood) * Math.min(1, dt * 0.12);

      // Mental break check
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
      }
    } else {
      updateHostileAI(state, pawn, dt);
    }
  }

  // Update Projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    // Wall collision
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

    // Pawn hit check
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

  // Update Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }

  // Update Floating Texts
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= dt * 0.9;
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }

  // Clean up dead raiders after a while (keep array small)
  if (state.pawns.length > 40) {
    state.pawns = state.pawns.filter((p) => p.faction === 'colony' || !p.dead);
  }

  // Check Game Over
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
