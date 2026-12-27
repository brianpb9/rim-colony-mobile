import { chooseUtilityJob } from '../src/game/ai/utility';
import { resolveExpression } from '../src/game/character/expressions';
import { isResting, planRest, restJobLabel } from '../src/game/character/rest';
import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { renderGame } from '../src/game/renderer';
import { stepSimulation, toggleDraft } from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Tile } from '../src/game/types';

function place(t: Tile, type: 'bed' | 'med_bed' | 'wood_wall') {
  t.structure = { type, hp: 90, maxHp: 90 };
}

function setup() {
  const s = createInitialGameState('Rest test');
  s.nextEventAt = 99999;
  s.speed = 1;
  const [p, other] = s.pawns.filter(p => p.faction === 'colony');
  s.pawns = [p];
  for (const row of s.tiles) for (const tile of row) {
    tile.structure = null;
    tile.blueprint = null;
    tile.fire = 0;
    tile.natural = 'none';
    tile.terrain = 'grass';
  }
  Object.assign(p, { x: 5.5, y: 10.5, hp: 70, maxHp: 100, food: 100, rest: 10,
    joy: 80, social: 80, bleeding: 0, drafted: false, downed: false, mentalBreakUntil: 0 });
  place(s.tiles[10][15], 'bed');
  markGridDirty(s);
  return { s, p, other };
}

// Observe the actual drawing calls for one pawn in a deterministic frame.
// Reduced motion keeps the Z visible even when the animated mote would fade out.
function renderRestFrame(s: GameState) {
  const p = s.pawns[0];
  const camera = { x: p.x * TILE_SIZE, y: p.y * TILE_SIZE, zoom: 1 };
  const seen = { body: false, lying: false, z: false };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText: (text: string) => ({ width: text.length * 6 }),
    translate(x: number, y: number) { if (x === camera.x && y === camera.y) seen.body = true; },
    rotate(angle: number) { if (angle === -Math.PI / 2) seen.lying = true; },
    fillText(text: string) { if (text === 'Z' || text === 'z') seen.z = true; },
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  const frame = { ...s, hudPrefs: { ...s.hudPrefs, reducedMotion: true } };
  renderGame(ctx, 860, 640, frame, camera, [p.id], { category: 'select' }, null);
  return seen;
}

export function runRestTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }
  function checkRender(s: GameState, asleep: boolean) {
    const frame = renderRestFrame(s);
    check(frame.body && frame.lying === asleep && frame.z === asleep,
      `Expected asleep=${asleep} in renderer, got ${JSON.stringify(frame)}`);
  }
  function walk(s: GameState) {
    const p = s.pawns[0];
    let premature = false;
    for (let i = 0; i < 100 && !isResting(p); i++) {
      const { hp, rest } = p;
      stepSimulation(s, 0.1);
      if (!isResting(p)) {
        premature ||= p.hp > hp || p.rest > rest || resolveExpression(p) === 'sleeping' ||
          restJobLabel(p) !== 'Walking to bed';
      }
    }
    check(!premature, 'Mid-route sleep, label or recovery');
    check(isResting(p) && p.x === 15.5 && p.y === 10.5 && !p.path.length, 'Did not reach bed center');
    check(p.hp > 70 && resolveExpression(p) === 'sleeping', 'Recovery or portrait missing on arrival');
    const { hp, rest } = p;
    stepSimulation(s, 0.1);
    check(p.hp > hp && p.rest > rest, 'No HP/energy gain in bed');
  }

  for (const speed of [1, 2, 3] as const) {
    const { s, p } = setup();
    s.speed = speed;
    toggleDraft(s, p.id);
    toggleDraft(s, p.id);
    check(chooseUtilityJob(s, p, 20, false) && p.job.type === 'sleep', 'No sleep intent after undraft');
    check(!isResting(p) && p.job.label === 'Walking to bed', 'Premature sleep label');
    stepSimulation(s, 0.1);
    check(p.x > 5.5 && p.rest < 10 && p.hp === 70, 'Walking should use energy without healing');
    checkRender(s, false);
    walk(s);
    checkRender(s, true);
    check(restJobLabel(p) === 'Sleeping in Bed', 'Wrong sleeping label');
    toggleDraft(s, p.id);
    check(!isResting(p) && resolveExpression(p) !== 'sleeping', 'Draft left sleeping face');
    checkRender(s, false);
  }
  {
    const { s, p } = setup();
    planRest(s, p, false);
    stepSimulation(s, 0.1);
    p.job.label = 'Sleeping in Bed'; // Legacy saves used this before arrival.
    const saved = saveGame(s);
    check(saved.ok, 'Could not save walking pawn');
    const reloaded = loadSaveSlot(saved.colonyId)!;
    deleteSaveSlot(saved.colonyId);
    const walker = reloaded.pawns[0];
    check(!walker.path.length && !isResting(walker), 'Empty saved route interpreted as arrival');
    check(restJobLabel(walker) === 'Walking to bed', 'Stale save label leaked');
    checkRender(reloaded, false);
    reloaded.speed = 1;
    stepSimulation(reloaded, 0.1);
    check(walker.path.length && walker.x > p.x && walker.hp === p.hp, 'Failed to rebuild dropped path');
    walk(reloaded);
  }
  {
    const { s, p } = setup();
    p.x = 15.1;
    planRest(s, p, false);
    check(!isResting(p) && p.path.length === 1, 'Stood on edge of bed without centering');
    walk(s);
    p.rest = 95.99;
    stepSimulation(s, 0.1);
    check(!isResting(p) && p.job.type === 'idle', 'Did not wake naturally');
  }
  {
    const { s, p } = setup();
    planRest(s, p, false);
    place(s.tiles[10][6], 'wood_wall');
    markGridDirty(s);
    stepSimulation(s, 0.1);
    check(!p.path.some(v => v.x === 6.5 && v.y === 10.5), 'Walked through new wall');
    walk(s);
  }
  {
    const { s, p, other } = setup();
    place(s.tiles[10][17], 'med_bed');
    markGridDirty(s);
    planRest(s, p, true);
    check(p.job.targetX === 17 && !isResting(p), 'Medical bed priority or travel failed');
    s.pawns.push(other);
    planRest(s, other, true);
    check(other.job.targetX === 15, 'Two pawns reserved same bed');
    s.pawns = [p];
    s.tiles[10][17].structure = null;
    markGridDirty(s);
    stepSimulation(s, 0.1);
    check(p.job.targetX === 15 && !isResting(p) && p.hp === 70, 'Removed bed did not trigger reroute');
    walk(s);
    for (const change of [{ downed: true }, { dead: true }, { drafted: true }, { awayOnExpeditionId: 'away' }]) {
      const interrupted = { ...p, ...change };
      check(!isResting(interrupted) && resolveExpression(interrupted) !== 'sleeping', 'Stale sleep pose');
    }
  }
  {
    const { s, p } = setup();
    place(s.tiles[10][15], 'med_bed');
    markGridDirty(s);
    planRest(s, p, true);
    walk(s);
    check(restJobLabel(p) === 'Resting in Med Bed', 'Medical title on arrival');
    const hp = p.hp;
    stepSimulation(s, 0.1);
    check(p.hp >= hp + 0.319, 'Medical bonus missing');
    s.tiles[10][15].structure = null;
    place(s.tiles[10][20], 'bed');
    markGridDirty(s);
    const before = p.hp;
    stepSimulation(s, 0.1);
    check(!isResting(p) && p.job.targetX === 20 && before === p.hp, 'Got healing from destroyed bed');
    checkRender(s, false);
  }
  {
    const { s, p, other } = setup();
    p.downed = true;
    p.hp = 14;
    p.path = [{ x: 4.5, y: 10.5 }];
    other.x = 6.5;
    other.y = 10.5;
    other.job = { type: 'rescue', label: 'Rescue', targetId: p.id, progress: 3.59 };
    s.pawns.push(other);
    stepSimulation(s, 0.1);
    check(!p.downed && !isResting(p) && p.x === 5.5 && other.job.rescuePhase === 'evacuating',
      'A legacy rescue must not jump to bed');
    for (let i = 0; i < 100 && !isResting(p); i++) {
      const x = p.x;
      stepSimulation(s, 0.1);
      check(Math.abs(p.x - x) < 0.5, 'Patient moved without a physical escort');
    }
    check(!p.downed && isResting(p) && p.x === 15.5 && p.y === 10.5, 'Rescue failed to place patient');
    check(!p.path.length && restJobLabel(p) === 'Recovering in bed', 'Rescued patient kept stale path');
  }
  {
    const { s, p } = setup();
    for (let y = 9; y <= 11; y++) for (let x = 14; x <= 16; x++) {
      if (x !== 15 || y !== 10) place(s.tiles[y][x], 'wood_wall');
    }
    markGridDirty(s);
    planRest(s, p, false);
    check(isResting(p) && p.job.targetX === undefined && !p.path.length, 'Unreachable bed claimed');
    check(restJobLabel(p) === 'Sleeping on ground', 'Ground title');
    checkRender(s, true);
    stepSimulation(s, 0.1);
    check(Math.abs(p.rest - 10.9) < 0.001 && Math.abs(p.hp - 70.065) < 0.001, 'Ground got bed bonus');
  }
  return { assertions, detail: 'Pose and Z in renderer, bed travel at all speeds, reload, rerouting, interruption, reservations and ground rest' };
}

export const runAllTests = runRestTests;
