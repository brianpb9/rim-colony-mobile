import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { stepSimulation, resolveRaidNegotiation } from '../src/game/engine';
import { createColonist, createInitialGameState } from '../src/game/mapGen';
import { addPawnMemory } from '../src/game/social/social';
import { migrateGameState } from '../src/game/storage';
import type { Pawn } from '../src/game/types';

function battles(pawn: Pawn) {
  return (pawn.memories ?? []).filter((m) => m.kind === 'raid_survived');
}

export function runBattleMemoryTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw new Error(message);
    assertions++;
  }
  const random = Math.random;
  let seed = 451;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    const state = createInitialGameState('QC Elite', 'temperate', 'classic', 'rich_explorer');
    const dax = state.pawns.find((p) => p.faction === 'colony')!;
    check(!dax.memories?.some((m) => m.kind === 'feast'), 'Landing must not create a feast');
    state.pawns = [dax];
    Object.assign(dax, { name: 'Dax', x: 12.5, y: 18.5, drafted: true, attackCooldown: 100 });
    state.nextEventAt = 99999;
    state.gameTime = SECONDS_PER_DAY * 3;
    state.day = 4;
    state.speed = 1;
    for (let x = 1; x < 25; x++) {
      Object.assign(state.tiles[18][x], {
        terrain: 'grass', structure: null, blueprint: null, natural: 'none', fire: 0,
      });
    }
    markGridDirty(state);
    const spawn = (name: string, x: number) => {
      const raider: Pawn = {
        ...createColonist(x, 18.5, 1, 'fists', new Set()),
        name, faction: 'raider', attackCooldown: 100, hasArmor: false,
      };
      state.pawns.push(raider);
      return raider;
    };
    // Run the real projectile, damage, morale and death code. Only fix the
    // combat roll to choose the dead or downed branch without random failures.
    const hit = (target: Pawn, roll = 0.8, sourceId = dax.id) => {
      state.projectiles.push({
        id: 'shot_' + target.id, x: target.x - 0.6, prevX: target.x - 0.6,
        y: target.y, prevY: target.y, vx: 24, vy: 0, life: 1,
        targetX: target.x, targetY: target.y, sourceFaction: 'colony',
        sourceId, color: '#fff', damage: 180,
      });
      const seeded = Math.random;
      Math.random = () => roll;
      try { stepSimulation(state, 0.04); } finally { Math.random = seeded; }
    };
    const cinder = spawn('Cinder', 18.5);
    const ash = spawn('Ash', 22.5);
    hit(cinder);
    check(cinder.dead && !battles(dax).length && state.raidsDefeated === 0, 'No premature win');
    hit(ash);
    check(ash.dead && dax.lifeStats?.raidersDowned === 2, 'Two credited takedowns');
    const [memory] = battles(dax);
    check(state.raidsDefeated === 1 && battles(dax).length === 1, 'One memory per encounter');
    check(memory.day === 4 && memory.summary.includes('Dax brought down Ash'), 'Real defender and final target');
    check(memory.summary.includes('38 RP') && state.research.progress.armory === 38, 'Actual salvage amount');
    check(memory.moodDelta === dax.thoughts.find((t) => t.id === 'raid_won')?.moodDelta, 'Real mood effect');
    check(state.eventHistory?.some((event) => event.title === 'Threat Defeated!' && event.day === memory.day),
      'Chronicle agrees with personal timeline');
    for (let i = 0; i < 5; i++) stepSimulation(state, 0.08);
    check(battles(dax).length === 1, 'No duplicate on subsequent ticks');

    const away = createColonist(13.5, 18.5, 2, 'fists', new Set());
    away.awayOnExpeditionId = 'scouting';
    state.pawns.push(away);
    const prisoner = spawn('Lucky', 18.5);
    hit(prisoner, 0.2);
    check(prisoner.downed && state.raidsDefeated === 2, 'Last downed raider also resolves encounter');
    hit(prisoner);
    check(prisoner.dead && state.raidsDefeated === 2 && dax.lifeStats?.raidersDowned === 3, 'No duplicate on prisoner death');
    check(!battles(away).length, 'Absent pawn does not remember local battle');
    hit(spawn('Spike', 18.5), 0.8, 'turret');
    check(!battles(dax)[0].summary.includes('brought down') && !battles(dax)[0].summary.includes('RP'),
      'No personal credit for a turret or repeated salvage bonus');

    const leave = (label: string) => {
      const raider = spawn('Runner', 1.5);
      raider.fleeing = true;
      raider.job = { type: 'move', label };
      stepSimulation(state, 0.04);
    };
    leave('Fleeing!');
    check(battles(dax).length === 4 && battles(dax)[0].summary.includes('fled'), 'Actual flight is recorded');
    leave('Leaving with tribute');
    check(state.raidsDefeated === 4 && battles(dax).length === 4, 'Tribute is not a victory');

    const retreating = spawn('Truce', 20.5);
    state.pendingRaidNegotiation = {
      id: 'truce', leaderName: 'Truce', factionId: 'bloodclaw_pirates', factionName: 'Raiders',
      demandSilver: 60, raiderCount: 1, tacticHint: '',
    };
    state.resources.silver = 200;
    check(resolveRaidNegotiation(state, true) && state.resources.silver === 140, 'Paid 60 silver');
    state.speed = 1;
    hit(retreating);
    check(!retreating.dead && !retreating.downed && state.raidsDefeated === 4 &&
      battles(dax).length === 4, 'A projectile cannot award victory after tribute');
    state.gameTime += 3 * SECONDS_PER_DAY;
    state.day += 3;
    for (let i = 0; i < 24; i++) {
      addPawnMemory(state, dax, { kind: 'chat', moodDelta: 0, summary: 'Conversation ' + i });
    }
    check(dax.memories?.length === 16 && battles(dax).includes(memory) && memory.expiresAt > state.gameTime,
      'Pivotal memories outlast chat churn while staying bounded');
    addPawnMemory(state, dax, { kind: 'feast', moodDelta: 5, summary: 'Landed on Drift-7 as a Caravan Scout.' });
    addPawnMemory(state, dax, { kind: 'feast', moodDelta: 5, summary: 'Celebrated a real meal.' });
    const restored = migrateGameState(JSON.parse(JSON.stringify(state)));
    const loaded = restored.pawns.find((p) => p.id === dax.id)!;
    check(battles(loaded).some((m) => m.id === memory.id && m.summary === memory.summary), 'Survives load');
    check(loaded.memories?.filter((m) => m.kind === 'feast').length === 1 &&
      loaded.memories.some((m) => m.kind === 'recruited' && m.summary.startsWith('Landed')),
      'Migrate only mislabeled arrivals, preserving genuine feasts');
    return { assertions, detail: memory.summary };
  } finally {
    Math.random = random;
  }
}

export const runAllTests = runBattleMemoryTests;
