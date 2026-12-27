import { createInitialGameState } from '../src/game/mapGen';
import { loadSaveSlot, saveGame } from '../src/game/storage';
import { addPawnMemory, getRelation } from '../src/game/social/social';
import { buildRankedArcPresets, extractRealStoryMoments } from '../src/game/story/chronicle';
import {
  actOnRiverLead, chooseFirstLightPath, maybeRecordRiverMedicTreatmentMemory, riverWitness, settleRiverLight, stepFirstLight,
} from '../src/game/story/firstLight';
import { buildCoalescedTimelineMemories, coalesceSkillEntries } from '../src/game/story/profileTimeline';
import type { GameState, PawnMemory } from '../src/game/types';

export function runChronicleTests() {
  let assertions = 0;
  function check(ok: unknown, message: string): asserts ok {
    if (!ok) throw Error(message);
    assertions++;
  }
  const state = createInitialGameState('QC Cahaya', 'temperate', 'classic', 'crashlanded', undefined, undefined, true);
  state.firstLight!.stage = 'stranger_choice';
  state.hour = 16;
  chooseFirstLightPath(state, 'send_scout');
  const scout = state.pawns.find((p) => p.id === state.firstLight!.scoutPawnId)!;
  state.gameTime = state.firstLight!.scoutReturnsAt!;
  state.hour = 18.25;
  stepFirstLight(state, 0.1);
  const memory = scout.memories!.find((m) => m.kind === 'expedition');
  check(memory?.hour === 18.25, 'Memory does not record the real return time');
  const home = state.eventHistory!.find((e) => e.title.endsWith('Returned With a Shortcut!'))!;
  check(home && home.id === memory.eventId, 'Return and memory need a shared event ID');
  function checkHomecoming() {
    const moments = extractRealStoryMoments(state);
    const matches = moments.filter((m) => /shortcut/i.test(m.detail));
    check(matches.length === 1, 'A single trip produced multiple homecomings');
    const departure = moments.findIndex((m) => m.title.endsWith('Scouting the Trail'));
    check(departure >= 0 && departure < moments.indexOf(matches[0]), 'Return came before departure');
    check(matches[0].actorIds.includes(scout.id) && matches[0].actorNames.includes(memory!.otherName!), 'Lost scout or companion');
    for (const arc of buildRankedArcPresets(moments)) {
      const positions = arc.map((id) => moments.findIndex((m) => m.id === id));
      check(positions.every((pos, i) => i === 0 || pos > positions[i - 1]), 'Reordered arc');
    }
  }
  checkHomecoming();
  delete memory.eventId;
  delete memory.hour;
  checkHomecoming();
  check(!memory.eventId && memory.hour === undefined, 'Reading a legacy save must not rewrite it');

  state.eventHistory = [
    { ...home, id: 'later', hour: 16, title: 'Storm', severity: 'danger' },
    { ...home, id: 'earlier', hour: 16, title: 'Wind', severity: 'info' },
  ];
  state.pawns = [scout];
  scout.memories = [];
  state.hour = 15.25;
  addPawnMemory(state, scout, { kind: 'feast', moodDelta: 3, summary: 'Birthday dinner' });
  state.hour = 19;
  addPawnMemory(state, scout, { kind: 'feast', moodDelta: 3, summary: 'Birthday dinner' });
  const moments = extractRealStoryMoments(state);
  check(moments.map((m) => m.hour).join() === '15.25,16,16,19', 'Wrong memory hours or distinct events merged');
  check(moments[1].eventId === 'earlier' && moments[2].eventId === 'later', 'Severity reversed same-tick events');
  check(state.eventHistory[0].id === 'later' && scout.memories[0]?.hour === 19, 'Sorting changed stored logs');
  const first = 'Lina mentored me in Growing (Lv.10).';
  const last = 'Lina mentored me in Growing (Lv.11).';
  const expected = 'Mentored by Lina: Growing +2 levels (Lv 9 → Lv 11)';
  check(coalesceSkillEntries([last, first])[0] === expected, 'Incorrect skill range');
  check(coalesceSkillEntries([first, last])[0] === expected, 'Incorrect ascending skill range');
  check(!coalesceSkillEntries([first, first])[0].includes('+2'), 'Duplicate milestones inflated level gains');
  check(!coalesceSkillEntries([last, first.replace('10', '8')])[0].includes('→'), 'Filled a gap in mentoring');
  const landing: PawnMemory = { ...memory, kind: 'recruited', summary: 'Landed on Drift-7 as a Caravan Scout.' };
  state.eventHistory = [{ ...home, id: 'touchdown', hour: 7.5, title: 'First Light on Drift-7', detail: 'The drop-pods cooled.' }];
  scout.memories = [landing];
  const arrivals = extractRealStoryMoments(state);
  check(arrivals.length === 1 && arrivals[0].actorIds.includes(scout.id), 'Landing was repeated or lost its actor');
  const timeline = buildCoalescedTimelineMemories([
    { ...memory, kind: 'mentored', summary: last },
    { ...memory, kind: 'mentored', summary: first },
    { ...memory, kind: 'feast', summary: 'Birthday dinner' },
    { ...memory, kind: 'recruited', summary: 'Answered our beacon and joined camp' },
    landing, { ...landing, kind: 'feast' },
  ]);
  check(timeline.length === 3 && timeline[0].summary === expected, 'Arrival duplication or incorrect mentoring');
  check(timeline[1].memory.kind === 'feast' && timeline[2].memory.kind === 'recruited', 'Lost genuine memories');
  function reload(game: GameState) {
    check(saveGame(game).ok, 'Unable to save river visit');
    const next = loadSaveSlot(game.colonyId!);
    check(next?.firstLight?.riverWatch, 'Missing visitor on reload');
    return next;
  }

  const game = createInitialGameState('QC welcome', 'temperate', 'classic', 'crashlanded', undefined, undefined, true);
  game.firstLight!.stage = 'aftermath_open';
  game.resources.meal = 4;
  const crew = game.pawns.filter(p => p.faction === 'colony');
  const greeter = crew[0];
  check(actOnRiverLead(game, 'marked'), 'Could not mark the river');
  const watch = game.firstLight!.riverWatch!;
  game.gameTime = watch.replyAt + 1;
  for (const p of crew) p.job = { type: 'sleep', label: 'Sleeping on ground' };
  stepFirstLight(game, 0.1);
  check(!riverWitness(game) && watch.phase === 'waiting', 'Sleeping colonist saw the reply');
  greeter.job = { type: 'idle', label: 'Awake' };
  stepFirstLight(game, 0.1);
  check(watch.witnessId === greeter.id, 'Wrong person answered after waking');
  greeter.job = { type: 'sleep', label: 'Sleeping on ground' };
  check(!settleRiverLight(game, 'welcomed') && game.resources.meal === 4, 'Sleeping host spent food');
  greeter.job = { type: 'idle', label: 'Awake' };
  const alerts = game.alerts.length;
  check(settleRiverLight(game, 'welcomed') && game.firstLight!.riverLeadSummary?.includes('set aside'), 'Missing deposit');
  check(watch.welcome === 'pending' && game.alerts.length === alerts, 'Remote greeting or popup');
  const visit = reload(game);
  const host = visit.pawns.find(p => p.id === greeter.id)!;
  const medic = visit.pawns.find(p => p.id === watch.friendId)!;
  const rex = visit.pawns.find(p => p.faction === 'pet')!;
  const invitation = visit.firstLight!.riverWatch!;
  check(invitation.welcome === 'pending' && visit.resources.meal === 2, 'Lost pending welcome or incorrect food charge');
  check(!maybeRecordRiverMedicTreatmentMemory(visit, medic, host), 'Welcomer reward before greeting');
  const tick = () => stepFirstLight(visit, 0.1);
  const pending = () => invitation.welcome === 'pending' && getRelation(visit, host.id, medic.id).opinion === 0;
  host.x = medic.x = 1.5;
  host.y = medic.y = 1.5;
  tick();
  check(pending(), 'The riverbank is not the camp');
  for (const p of [host, medic, rex]) {
    p.x = greeter.x;
    p.y = greeter.y;
    p.job = { type: 'idle', label: 'Idle' };
  }
  for (const role of [host, medic]) {
    role.awayOnExpeditionId = 'away';
    tick();
    check(pending(), 'Greeted a traveler at stale coordinates');
    role.awayOnExpeditionId = null;
    role.job = { type: 'sleep', label: 'Sleeping on ground' };
    tick();
    check(pending(), 'Greeted a sleeper');
    role.job = { type: 'idle', label: 'Idle' };
    role.drafted = true;
    tick();
    check(pending(), 'Greeted while drafted');
    role.drafted = false;
    role.downed = true;
    tick();
    check(pending(), 'Greeted a downed person');
    role.downed = false;
    const missed = structuredClone(visit);
    missed.pawns.find(p => p.id === role.id)!.dead = true;
    stepFirstLight(missed, 0.1);
    check(missed.firstLight!.riverWatch!.welcome === 'missed' &&
      getRelation(missed, host.id, medic.id).opinion === 0 && missed.resources.meal === 2, 'Death created a ghost greeting');
  }
  const legacy = structuredClone(visit);
  delete legacy.firstLight!.riverWatch!.welcome;
  stepFirstLight(legacy, 0.1);
  check(getRelation(legacy, host.id, medic.id).opinion === 0, 'Paid an old save twice');
  visit.pawns.push({ ...medic, id: 'danger', faction: 'raider' });
  tick();
  check(pending(), 'Greeted during a fight');
  visit.pawns.pop();
  const previousAlerts = visit.alerts.length;
  tick();
  const greeting = host.memories!.find(m => m.kind === 'river_light' && m.otherId === medic.id);
  check(greeting?.eventId && medic.memories?.some(m => m.eventId === greeting.eventId && m.otherId === host.id),
    'The two participants did not share a real event');
  check(rex.speechBubble?.icon === '🐾' && greeting.summary.includes(rex.name), 'Nearby dog missing from welcome');
  check(visit.alerts.length === previousAlerts && visit.resources.meal === 2, 'Greeting charged twice or created a popup');
  check(extractRealStoryMoments(visit).filter(m => m.eventId === greeting.eventId).length === 1, 'Duplicated welcome in Story Card');
  const done = reload(visit);
  stepFirstLight(done, 0.1);
  stepFirstLight(done, 0.1);
  check(done.firstLight!.riverWatch!.welcome === 'met' && getRelation(done, host.id, medic.id).opinion === 25 &&
    getRelation(done, medic.id, host.id).opinion === 25 && done.resources.meal === 2, 'Welcome reward replay after load');
  return { assertions, detail: 'First Light order, mentoring, safe in-person welcome, legacy and reload' };
}

export const runAllTests = runChronicleTests;
