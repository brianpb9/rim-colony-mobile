import { stepSimulation, criticalBloodLoss, useFieldMedkit } from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { recordRescueBond } from '../src/game/social/social';
import { saveGame, loadSaveSlot } from '../src/game/storage';
import { callRexToPawn, placePortableLamp, customizeFirstLightCamp, triggerLampBlink, actOnRiverLead, chooseFirstLightPath, settleRiverLight, stepFirstLight } from '../src/game/story/firstLight';
import type { GameState } from '../src/game/types';

export function runRiverTests() {
  let assertions = 0;
  let branches = 0;
  function check(ok: unknown, message: string): asserts ok {
    if (!ok) throw Error(message);
    assertions++;
  }
  function reload(s: GameState) {
    check(saveGame(s).ok, 'Save failed');
    const read = loadSaveSlot(s.colonyId!);
    check(read && read.firstLight, 'Lost lantern story on load');
    return read;
  }
  const orig = Math.random;
  let seed = 147;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    for (const biome of ['temperate', 'desert', 'tundra'] as const) {
      const base = createInitialGameState('Before the bend', biome, 'classic', 'crashlanded', undefined, undefined, true);
      base.firstLight!.campLabel = 'Rumah Rex';
      check(!actOnRiverLead(base, 'lookout'), 'No pre-claim before signal');
      base.firstLight!.stage = 'stranger_choice';
      for (const path of ['camp_beacon', 'send_scout', 'mark_tomorrow'] as const) {
        const s = structuredClone(base);
        chooseFirstLightPath(s, path);
        if (path === 'send_scout') {
          s.gameTime = s.firstLight!.scoutReturnsAt!;
          stepFirstLight(s, 0.1);
        }
        check(s.firstLight?.stage === 'aftermath_open', 'No aftermath');
        for (const method of ['lookout', 'marked', 'deferred'] as const) {
          globalThis.localStorage.clear();
          const game = structuredClone(s);
          const rest = () => game.pawns.reduce((a, p) => a + p.rest, 0);
          const before = rest();
          check(actOnRiverLead(game, method), 'Search failed: ' + path + method);
          check(!actOnRiverLead(game, method), 'Double action');
          check(Math.abs(before - rest() - (method === 'lookout' ? 12 : 0)) < 0.01, 'Wrong rest charge');
          const g = reload(game);
          const watch = g.firstLight!.riverWatch!;
          check(watch.method === method && watch.phase === 'waiting', 'Search state lost');
          g.gameTime = watch.replyAt - 0.1;
          stepFirstLight(g, 0.1);
          check(!settleRiverLight(g, 'welcomed'), 'Early claim');
          g.gameTime = watch.replyAt + 0.1;
          stepFirstLight(g, 0.1);
          check(g.firstLight!.riverWatch?.phase === 'answered', 'Missing reply');
          const source = reload(g);
          for (const ending of ['trail','welcomed'] as const) {
            globalThis.localStorage.clear();
            const run = structuredClone(source);
            run.colonyId += '-' + ending;
            const alive = () => run.pawns.filter(p => p.faction === 'colony' && !p.dead);
            const oldCount = alive().length;
            run.resources.meal = 1;
            check(!settleRiverLight(run, 'welcomed') && run.resources.meal === 1, 'Failed payment mutated resources');
            run.resources.meal = 4;
            const hidden = () => run.worldNodes!.filter(n => !n.discovered && !n.resolved && n.kind !== 'echo_city').length;
            const unseen = hidden();
            check(settleRiverLight(run, ending), 'Could not resolve ' + biome + path + method + ending);
            const stays = ending === 'welcomed';
            check(!settleRiverLight(run, stays ? 'trail' : 'welcomed'), 'Double claim');
            check(run.resources.meal === (stays ? 2 : 4), 'Invalid meal charge');
            check(alive().length === oldCount + Number(stays), 'Wrong population');
            check(hidden() === unseen - Number(!stays && unseen > 0), 'Wrong discovery');
            if (stays) {
              const medic = alive().find(p => p.id === run.firstLight!.riverWatch!.friendId);
              check(medic && medic.skills.medical === 9 && medic.weapon === 'fists' && medic.lifeStats?.joinedDay === run.day, 'Bad recruit');
              const host = alive().find(p => p.id === run.firstLight!.riverWatch!.witnessId)!;
              check(run.firstLight!.riverWatch!.welcome === 'pending' &&
                !medic.memories?.some(m => m.otherId === host.id), 'Remote bond before arrival');
              // A scout or a new wayfarer may still be at the edge in this
              // clock-only test. The continuous suite exercises the actual walk.
              const spot = alive().find(p => p.id !== medic.id && p.id !== host.id &&
                Math.hypot(p.x - run.width / 2, p.y - run.height / 2) <= 8)!;
              medic.x = host.x = spot.x;
              medic.y = host.y = spot.y;
              stepFirstLight(run, 0.1);
              check(medic.memories?.some(m => m.otherId === host.id), 'Missing bond after arrival');
            }
            check(alive().some(p => p.memories?.some(m => m.kind === 'river_light' && m.summary.includes('Rumah Rex'))), 'No personal place memory');
            const final = reload(run);
            check(final.firstLight!.riverWatch?.phase === ending && !settleRiverLight(final, ending), 'Claim replay on reload');
            branches++;
          }
        }
      }
    }
    const old = createInitialGameState('Old', 'temperate','classic','crashlanded', undefined, undefined, true);
    old.firstLight!.stage = 'aftermath_open';
    old.firstLight!.riverLeadAction = 'lookout';
    const p = old.pawns.find(p => p.faction === 'colony')!;
    const rest = p.rest;
    stepFirstLight(old, 0.1);
    check(old.firstLight!.riverWatch?.phase === 'waiting' && p.rest === rest, 'Old watcher charged again');
    old.pawns.forEach(p => { if (p.faction === 'colony') p.awayOnExpeditionId = 'external'; });
    old.gameTime += 90;
    stepFirstLight(old, 0.1);
    check(old.firstLight!.riverWatch!.phase === 'waiting', 'A ghost saw the reply');
    p.awayOnExpeditionId = null;
    stepFirstLight(old, 0.1);
    const pos = old.firstLight!.riverLeadPos!;
    old.tiles[pos.y][pos.x].natural = 'rock';
    old.resources.meal = 5;
    check(!settleRiverLight(old, 'welcomed') && old.resources.meal === 5, 'Blocked entry charged meals');
    check(settleRiverLight(old, 'trail'), 'No fallback for blocked bank');
    return { assertions, detail: `${branches} branches including save/load, 3 biomes, repeat taps, no ghost replies` };
  } finally {
    Math.random = orig;
  }
}

export function runRescueTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }
  const s = createInitialGameState('Last watch');
  const [t, d] = s.pawns.filter(p => p.faction === 'colony');
  s.pawns = [t,d];
  recordRescueBond(s,d,t);
  recordRescueBond(s,d,t);
  check(!d.memories?.some(m => m.summary.includes('Today I carried')), 'False history from a repeated rescue');
  recordRescueBond(s,t,d);
  check(t.memories?.some(m=>m.summary.includes('Today I carried') && m.otherId === d.id), 'Reciprocal rescue not remembered');
  check(d.memories?.some(m=>m.kind === 'saved_life' && m.otherId === t.id), 'Patient memory missing');
  s.pawns = [t];
  t.hp = 2;
  t.bleeding = 1;
  t.job = { type: 'sleep', label: 'Sleeping on ground' };
  t.carrying = null;
  t.downed = false;
  t.drafted = false;
  t.mentalBreakUntil = 0;
  s.speed = 1;
  s.resources.medicine = 3;
  check(criticalBloodLoss(t), 'Critical bleed not detected');
  stepSimulation(s,0.1);
  stepSimulation(s,0.1);
  check(t.job.label.startsWith('Holding pressure'), 'Slept through bleeding');
  check(Math.abs(t.hp - 1.86) < 0.01 && s.resources.medicine === 3, 'Pressure must slow loss without free healing or automatic spend');
  s.speed = 0;
  s.pauseReason = 'raid';
  check(!useFieldMedkit(s,t.id), 'No bypass of raid pause');
  s.pauseReason = 'manual';
  check(useFieldMedkit(s,t.id) && s.speed === 0 && s.resources.medicine === 2, 'Emergency medkit blocked or auto-resumed');
  check(!criticalBloodLoss(t) && !useFieldMedkit(s,t.id), 'Double medkit');
  return { assertions, detail: 'Two-sided rescue, pressure, pause and no auto-spend' };
}

export function runContinuousTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw Error(message);
    assertions++;
  }
  const orig = Math.random;
  let seed = 147;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    let n = 0;
    for (const biome of ['temperate','desert','tundra'] as const) {
      for (const speed of [1,3] as const) {
        globalThis.localStorage.clear();
        let s: GameState = createInitialGameState('Pondok Bram', biome, 'classic','crashlanded',undefined,undefined,true);
        // Isolate travel from unrelated random events while running the full tick loop.
        s.nextEventAt = 99999;
        s.speed = speed;
        const advance = (until: () => boolean, maxSeconds: number) => {
          const start = s.gameTime;
          for (let i = 0; !until() && i < maxSeconds * 12 && s.gameTime - start < maxSeconds; i++) {
            stepSimulation(s, 0.1);
          }
        };
        const crew = s.pawns.filter(p => p.faction === 'colony');
        check(callRexToPawn(s, crew[1].id), 'Greeting failed');
        const spot = s.firstLight!.suggestedSpots![0];
        check(placePortableLamp(s, spot.x, spot.y), 'Invalid suggested lamp spot');
        customizeFirstLightCamp(s,'Pondok Bram','#65B5CE');
        advance(() => s.firstLight!.stage === 'signal_reply', 40);
        check(triggerLampBlink(s,3), 'Missing light');
        advance(() => s.firstLight!.stage === 'stranger_choice', 35);
        chooseFirstLightPath(s,'send_scout',crew[1].id);
        advance(() => s.firstLight!.stage === 'aftermath_open', 35);
        check(actOnRiverLead(s,'marked'), 'River stage not reached');
        advance(() => s.firstLight!.riverWatch?.phase === 'answered', 50);
        check(settleRiverLight(s,'welcomed'), 'Recruit failed on ' + biome + speed + ' at ' + s.gameTime);
        const medicId = s.firstLight!.riverWatch!.friendId;
        const scoutId = s.firstLight!.scoutPawnId;
        check(saveGame(s).ok, 'Reload point');
        s = loadSaveSlot(s.colonyId!)!;
        s.speed = speed;
        s.pauseReason = null;
        const medic = s.pawns.find(p => p.id === medicId)!;
        const scout = s.pawns.find(p => p.id === scoutId)!;
        const startX = medic.x, startY = medic.y;
        advance(() => false, 65);
        check(medic.job.type !== 'move' && scout.job.type !== 'move', 'Stuck move job after reload');
        check(Math.hypot(startX - medic.x, startY - medic.y) > 2, 'No movement after reload');
        check(s.firstLight!.riverWatch!.phase === 'welcomed' && !scout.awayOnExpeditionId, 'Roster mismatch');
        check(s.firstLight!.riverWatch!.welcome === 'met', 'No in-person greeting after walking ' + biome + speed +
          JSON.stringify([s.hour, medic.x, medic.y, medic.job, scout.x, scout.y, scout.job, s.firstLight!.lampX, s.firstLight!.lampY]));
        n++;
      }
    }
    return { assertions, detail: `${n} full simulation runs from greeting through post-reload movement, random director events delayed` };
  } finally { Math.random = orig; }
}

export const runAllTests = runContinuousTests;
