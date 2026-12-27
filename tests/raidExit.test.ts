import { markGridDirty } from '../src/game/colonyIndex';
import { addAlert, computeActiveAlerts, stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState } from '../src/game/mapGen';
import { isTileWalkable } from '../src/game/pathfinding';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';
import { launchExpedition, stepExpeditions } from '../src/game/world/livingWorld';

type Enemy = 'raider' | 'animal';
type Camp = 'empty' | 'ridge' | 'downed' | 'walled';
const enemyId = 'last-hostile';
const hostile = (s: GameState) => s.pawns.find(p => p.id === enemyId);
const raidAlert = (s: GameState) => computeActiveAlerts(s).some(a => a.id === 'live_raid');

function camp(speed: 1 | 3, faction: Enemy, situation: Camp) {
  const s = createInitialGameState('Raid Watch', 'temperate', 'classic', 'crashlanded');
  s.speed = speed;
  s.nextEventAt = 9999;
  s.pawns = s.pawns.filter(p => p.faction === 'colony').slice(0, 3);
  s.pawns.push(createColonist(23.5, 16.5, 4, 'fists', new Set()));
  for (const row of s.tiles) for (const t of row) {
    Object.assign(t, { natural: 'none', terrain: 'grass', fire: 0, structure: null, blueprint: null });
  }
  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, { x: 20.5 + i, y: 16.5, rest: 90, hp: 100, maxHp: 100, bleeding: 0,
      food: 90, weapon: 'fists', path: [], job: {type:'idle', label:'Idle'} });
  }
  const [a, b, c, d] = s.pawns;
  const site = s.worldNodes!.find(n => n.kind === 'signal')!;
  site.discovered = true;
  if (!launchExpedition(s, site.id, [a.id, b.id], addAlert)) throw Error('Expedition setup failed');
  s.activeExpeditions![0].arrivesAt = s.gameTime;
  stepExpeditions(s, addAlert);
  c.hp = 0;
  c.dead = true;
  if (situation === 'empty' || situation === 'ridge') {
    // The nearer west edge is unreachable. The other three edges are open.
    if (situation === 'ridge') for (const row of s.tiles) row[9].natural = 'rock';
    d.hp = 0;
    d.dead = true;
  } else if (situation === 'downed') {
    d.hp = 1;
    d.downed = true;
  } else {
    // A standing defender is a valid target even behind a locked perimeter.
    d.drafted = true;
    d.attackCooldown = 999;
    for (let y = 15; y <= 17; y++) for (let x = 22; x <= 24; x++) {
      if (x !== 23 || y !== 16) {
        s.tiles[y][x].structure = {type: x === 22 && y === 16 ? 'door' : 'wood_wall', hp: 50, maxHp: 50};
      }
    }
  }
  const h: Pawn = {
    ...createColonist(18.5, 16.5, 5, 'fists', new Set()),
    id: enemyId, name: 'Rask', faction, raiderRole: 'looter', job: {type:'attack', label:'Raiding'},
  };
  s.pawns.push(h);
  s.groundItems = [{id:'raid-loot', x:h.x, y:h.y, type:'steel', amount:14}];
  markGridDirty(s);
  return s;
}

export function runRaidExitTests() {
  let assertions = 0;
  const check = (value: unknown, why: string) => {
    if (!value) throw Error(why);
    assertions++;
  };
  const reload = (s: GameState) => {
    check(saveGame(s).ok, 'Could not save raid');
    const loaded = loadSaveSlot(s.colonyId!)!;
    check(loaded && !loaded.recoveredFromBackup, 'Primary raid save unreadable');
    loaded.speed = s.speed;
    return loaded;
  };
  const oldRandom = Math.random;
  let seed = 67128;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const elapsed: number[] = [];
  try {
    for (const faction of ['raider', 'animal'] as const) for (const speed of [1, 3] as const) {
      for (const situation of ['empty', 'ridge', 'downed'] as const) {
        let s = camp(speed, faction, situation);
        try {
          const label = situation + ' · ' + faction + ' · ' + speed + '×';
          const exp = s.activeExpeditions![0];
          const {x: startX, y: startY} = hostile(s)!;
          check(exp.status === 'dilemma' && exp.choices?.length && exp.pawnIds.length === 2,
            label + ' did not reach a real expedition decision');
          check(raidAlert(s), label + ' missing initial live threat');
          const start = s.gameTime;
          const steel = s.resources.steel;
          const silver = s.resources.silver;
          let x = startX, y = startY, moved = false, reloaded = false, crossedWall = false, jumped = false;
          while (s.gameTime - start < 40 && s.speed && !s.gameOver) {
            stepSimulation(s, 0.04);
            const p = hostile(s);
            if (!p || p.dead) break;
            jumped ||= Math.hypot(p.x - x, p.y - y) > 1;
            moved ||= Math.hypot(p.x - startX, p.y - startY) > 1;
            x = p.x;
            y = p.y;
            crossedWall ||= !isTileWalkable(s.tiles[Math.floor(y)][Math.floor(x)], faction);
            if (!reloaded && s.gameTime - start > 1) {
              if (situation !== 'downed') check(computeActiveAlerts(s).some(a => a.title.startsWith('Withdrawing')),
                label + ' HUD did not explain the departure');
              s = reload(s);
              reloaded = true;
            }
          }
          check(reloaded && moved && !jumped && !crossedWall, label + ' stayed by loot or skipped the walk out');
          check(!hostile(s) || hostile(s)!.dead, label + ' still blocks camp after 40 seconds');
          check(Math.min(x, y, s.width - x, s.height - y) < 3, label + ' disappeared in the middle of camp');
          elapsed.push(s.gameTime - start);
          check(!s.gameOver && !raidAlert(s) && !s.pendingRaidNegotiation, label + ' left combat HUD active');
          check(!s.stats.raidersDefeated && !s.raidsDefeated, label + ' counted an undefended exit as victory');
          check(s.resources.steel <= steel && s.resources.silver <= silver, label + ' created a kill reward');
          check(s.activeExpeditions?.[0]?.id === exp.id && s.activeExpeditions[0].status === 'dilemma' &&
            s.activeExpeditions[0].choices?.length === exp.choices?.length, label + ' resolved a world decision');
          for (const id of exp.pawnIds) {
            const traveler = s.pawns.find(p => p.id === id)!;
            check(traveler?.awayOnExpeditionId === exp.id && !traveler.dead && traveler.hp === 100 &&
              !traveler.memories?.some(m => m.kind === 'raid_survived'), label + ' targeted or credited an absent pawn');
          }
          s = reload(s);
          for (let i = 0; i < 20; i++) stepSimulation(s, 0.04);
          check(!raidAlert(s) && !s.raidsDefeated, label + ' replayed the raid on reload');
        } finally {
          deleteSaveSlot(s.colonyId!);
        }
      }
      const defended = camp(speed, faction, 'walled');
      const guard = defended.pawns[3];
      for (let i = 0; i < 160 && guard.hp === guard.maxHp; i++) stepSimulation(defended, 0.04);
      check(!defended.tiles[16][22].structure && guard.hp < guard.maxHp && raidAlert(defended),
        faction + ' ' + speed + '× abandoned a standing defender instead of breaching');
    }
    for (const faction of ['visitor', 'trader'] as const) {
      const s = camp(3, 'raider', 'ridge');
      const guest = hostile(s)!;
      guest.faction = faction;
      guest.leavesAt = 0;
      for (let i=0; i<200 && !guest.dead; i++) stepSimulation(s,.04);
      check(guest.dead && Math.min(guest.x,guest.y,s.width-guest.x,s.height-guest.y)<3,
        faction+' repeatedly requested an unreachable western exit');
    }
    return { assertions, detail: 'Dilemma with 2 away · ' + elapsed.length +
      ' exits in ≤' + Math.max(...elapsed).toFixed(1) + ' sim s · 1×/3×, both factions, reload, blocked edge, door breach' };
  } finally {
    Math.random = oldRandom;
  }
}
