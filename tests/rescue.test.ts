import { activeMedic, assessRescue, releaseMedic, rescueWatch } from '../src/game/ai/rescue';
import { focusProject, planAction, planFacts, requestPlan, setPolicy, stepProjects } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  commandDraftedAutoCover, commandDraftedMove, commandRescuePawn,
  getCriticalTriageStatus, getShelterStatus, setAllDrafted, stepSimulation, useFieldMedkit,
} from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

function fixture(speed: 1 | 3 | 5) {
  const s = createInitialGameState('Hill Watch', 'temperate', 'classic', 'crashlanded',
    undefined, [], false, false, true);
  s.pawns = s.pawns.filter(p => p.faction === 'colony').slice(0, 3);
  s.speed = speed;
  s.nextEventAt = 9000;
  s.resources.medicine = 1;
  for (const row of s.tiles) for (const t of row) {
    t.natural = 'none';
    t.terrain = 'grass';
    t.fire = 0;
    t.structure = null;
    t.blueprint = null;
  }
  markGridDirty(s);
  s.pawns.forEach((p, i) => {
    Object.assign(p, { x: 15.5 + i*4, y: 15.5, hp: 100, maxHp: 100, dead: false, downed: false,
      food: 90, rest: 90, bleeding: 0, mentalBreakUntil: 0, carrying: null, drafted: false });
    p.job = {type:'idle', label:'Ready'};
    p.path = [];
    p.skills.medical = [2, 10, 6][i];
    p.roles.doctor = true;
  });
  setAllDrafted(s, true);
  commandDraftedAutoCover(s);
  const [patient, medic, backup] = s.pawns;
  patient.hp = 0.02;
  patient.bleeding = 1;
  return {s, patient, medic, backup};
}

function advance(s: GameState, seconds: number) {
  const end = s.gameTime + seconds;
  while (s.gameTime < end && s.speed && !s.gameOver && !s.victory) stepSimulation(s, .04);
}

export function runRescueTestsLiving() {
  let assertions = 0;
  function check(ok: unknown, msg: string) {
    if (!ok) throw new Error(msg);
    assertions++;
  }
  const random = Math.random;
  let seed = 34421;
  Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const reports: string[] = [];
  try {
    for (const speed of [1, 3, 5] as const) {
      {
        const {s, patient, medic, backup} = fixture(speed);
        rescueWatch(s).pauseAtSpeed = true;
        stepSimulation(s, .1);
        check(patient.downed || s.speed === 0, 'Real damage did not trigger an emergency');
        check((s.speed === 0) === (speed >= 3), 'Only 3× or 5× should stop');
        if(speed >= 3)check(s.lastActiveSpeed===speed,'Preserve speed across emergency pause');
        if (!patient.downed) { s.speed = speed; stepSimulation(s,.1); }
        const triage = getCriticalTriageStatus(s)!;
        check(triage.phase === 'Waiting' && triage.release && triage.noSafeRescuerReason?.includes('drafted'),
          'No false promise while all are drafted');
        check(!s.alerts.some(a => a.detail.includes('will rescue')) && medic.drafted && backup.drafted,
          'No doctor promise or unrequested release');
        s.speed = speed;
        stepSimulation(s,.04);
        check(s.speed === speed, 'Repeated pause for the same incident');
        check(!commandRescuePawn(s,patient.id,false) && medic.drafted, 'Stale Rescue action released a drafted pawn');
        check(commandRescuePawn(s,patient.id) && !medic.drafted && backup.drafted, 'Release only one medic');
        check(getCriticalTriageStatus(s)?.phase === 'Assigned' && !commandRescuePawn(s,patient.id), 'One assignment');
        const before = s.gameTime;
        const phases = new Set<string>();
        s.tiles[15][10].structure = {type:'bed', hp:90, maxHp:90};
        markGridDirty(s);
        let saved = false;
        let restored: GameState = s;
        for (let i = 0; i < 350 && !phases.has('Stable'); i++) {
          stepSimulation(restored,.04);
          const info = getCriticalTriageStatus(restored);
          if (info) phases.add(info.phase);
          if (!saved && info?.phase === 'Evacuating') {
            check(patient.x > 11 && patient.x < 19, 'Teleport to bed before evacuation');
            check(saveGame(restored).ok, 'Could not save evacuation');
            restored = loadSaveSlot(s.colonyId!)!;
            saved = true;
          }
        }
        check(['On the way','Treating','Evacuating','Stable'].every(v => phases.has(v)), 'Missing phase: ' + [...phases]);
        check(saved && restored.pawns[0].x === 10.5 && !restored.pawns[0].downed, 'Evacuation did not reach bed after reload');
        check(restored.resources.medicine === 0 && restored.pawns[1].lifeStats?.patientsTended === 1, 'Last medicine spent once');
        reports.push(speed + '× ' + (restored.gameTime-before).toFixed(1) + ' sim s to bed');
        deleteSaveSlot(s.colonyId!);
      }
      {
        const {s, patient, medic} = fixture(speed);
        stepSimulation(s,.1);
        for (let y=14; y<=16; y++) for (let x=14; x<=16; x++) {
          if (x!==15 || y!==15) s.tiles[y][x].natural='rock';
        }
        markGridDirty(s);
        check(!commandRescuePawn(s,patient.id) && medic.drafted &&
          getCriticalTriageStatus(s)?.noSafeRescuerReason?.includes('No safe route'), 'Impossible route accepted');
        s.tiles[15][16].natural='none';
        markGridDirty(s);
        check(releaseMedic(s)?.id === medic.id, 'Reserve suggestion ignored medical skill');
        stepSimulation(s,.04);
        check(activeMedic(s,patient)?.id === medic.id, 'No dispatch through reopened route');
        s.tiles[15][16].natural='rock';
        markGridDirty(s);
        stepSimulation(s,.04);
        check(!activeMedic(s,patient) && s.resources.medicine === 1, 'Walked through a newly sealed exit');
      }
      {
        const {s, patient, medic, backup} = fixture(speed);
        stepSimulation(s,.1);
        const hostile: Pawn = {...structuredClone(backup), id:'hostile', faction:'raider',
          x:15.5, y:13.5, weapon:'pistol', drafted:false, attackCooldown:20};
        s.pawns.push(hostile);
        check(!commandRescuePawn(s,patient.id) && assessRescue(s,patient).reason.includes('exposed'),
          'Ignored hostile at patient');
        setAllDrafted(s,false);
        stepSimulation(s,.04);
        check(!activeMedic(s,patient), 'Utility dispatched under fire');
        hostile.dead = true;
        stepSimulation(s,.04);
        check(activeMedic(s,patient)?.id === medic.id, 'No safe dispatch after threat cleared');
        medic.downed=true; medic.hp=10; medic.bleeding=0;
        stepSimulation(s,.04);
        check(activeMedic(s,patient)?.id === backup.id,'Backup did not take over in the same tick');
        advance(s,7);
        check(!patient.dead && !patient.downed && patient.bleeding===0 && s.resources.medicine===0,
          'Backup did not stabilize the patient');
      }
      {
        const {s,patient,medic,backup} = fixture(speed);
        commandDraftedMove(s,[backup.id],24,17);
        stepSimulation(s,.1);
        patient.hp=.5;
        check(!commandRescuePawn(s,patient.id) && assessRescue(s,patient).reason.includes('Too late'),
          'No time check');
        check(backup.drafted && backup.job.label === 'Line Formation','Manual movement overridden');
        patient.hp=6;
        s.resources.medicine=3;
        check(commandRescuePawn(s,patient.id) && useFieldMedkit(s,patient.id), 'Field kit race setup failed');
        advance(s,6);
        check(s.resources.medicine===2 && !patient.downed && medic.lifeStats?.patientsTended===1,
          'Kit and rescue double charged or left a downed patient');
        check(backup.drafted, 'Rescue overrode a second manual order');
      }
    }
    {
      const {s} = fixture(1);
      setAllDrafted(s,false);
      for (const p of s.pawns) {
        p.bleeding=0; p.hp=100; p.x=26.5+s.pawns.indexOf(p); p.y=18.5;
      }
      s.biome='tundra'; s.gameTime=5;
      for (const row of s.tiles) for (const t of row) t.zone='none';
      for (let y=14;y<=17;y++) for (let x=21;x<=25;x++) {
        if (y===14 || y===17 || x===21 || x===25) s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
      }
      for (const x of [22,23]) s.tiles[15][x].structure={type:'bed',hp:90,maxHp:90};
      s.tiles[17][23].structure!.type='door';
      s.tiles[18][27].structure={type:'campfire',hp:90,maxHp:90};
      s.tiles[15][24].terrain='wood_floor';
      markGridDirty(s);
      check(getShelterStatus(s).shelteredBeds===2, 'Sheltered beds must be reachable');
      s.tiles[17][23].structure!.type='wood_wall';
      markGridDirty(s);
      check(getShelterStatus(s).shelteredBeds===0, 'Beds behind an unbroken wall are unusable');
      s.tiles[17][23].structure!.type='door';
      markGridDirty(s);
      setPolicy(s,{mode:'ask',overrides:{desk:'delegate'}});
      requestPlan(s,'desk');
      const before=s.resources.wood;
      stepProjects(s);
      const bed=focusProject(s)!;
      check(bed.goal==='dorm' && bed.housing==='bed' && bed.total===1 && bed.cost.wood===18,
        'Cold camp prioritized desk or unnecessary walls over one indoor bed');
      check(!s.autonomy?.projects.some(p => p.paid) && s.resources.wood===before,
        'Desk delegate spent the shelter reserve');
      s.pawns.forEach(p => p.schedule='standard');
      check(planFacts(s,bed).shiftNote?.includes('3 sleep schedules overlap'), 'Peak sleep demand missing');
      s.pawns[1].schedule='night_owl';
      check(planFacts(s,bed).shiftNote?.includes('spare'), 'Shifts fit, but extra bed shown as urgent');
      s.pawns[1].rest=25;
      check(!planFacts(s,bed).shiftNote?.includes('spare'), 'Exhausted worker called well rested');
      s.pawns[1].rest=90;
      s.pawns[1].schedule='standard';
      planAction(s,bed.id,bed.version,'approve');
      check(bed.paid && s.resources.wood===before-18, 'Single-bed quote and purchase disagree');
      const owner=s.pawns.find(p => p.id===bed.ownerId)!;
      owner.awayOnExpeditionId='outside';
      advance(s,.7);
      check(bed.ownerId!==owner.id && !bed.crew?.includes(owner.id), 'Project never reassigned');
      const substitute=s.pawns.find(p => p.id===bed.ownerId)!;
      substitute.dead=true;
      owner.awayOnExpeditionId=undefined;
      s.autonomy!.nextCheck=0;
      stepProjects(s);
      check(bed.ownerId!==substitute.id, 'Dead worker still leads active job');
      substitute.dead=false;
      check(saveGame(s).ok, 'Extra bed save failed');
      const restored=loadSaveSlot(s.colonyId!)!;
      const order=restored.autonomy!.projects.find(p => p.id===bed.id)!;
      check(order.housing==='bed' && order.total===1 && order.paid, 'Reload expanded a one-bed approval');
      setPolicy(restored,{overrides:{desk:'manual'}});
      restored.biome='temperate';
      advance(restored,22);
      check(getShelterStatus(restored).shelteredBeds===3 && restored.resources.wood===before-18,
        'Extra bed never finished or charged twice');
      deleteSaveSlot(s.colonyId!);
    }
    {
      const hot = createInitialGameState('Heat watch','temperate','chill','crashlanded',
        undefined,[],false,false,true);
      hot.speed=1;
      hot.nextEventAt=9000;
      advance(hot,2);
      const dorm=focusProject(hot)!;
      planAction(hot,dorm.id,dorm.version,'approve');
      const authorization=dorm.permissionId;
      const before=hot.resources.wood;
      hot.biome='desert';
      hot.weather={type:'heatwave',endsAt:hot.gameTime+120};
      hot.hour=12;
      advance(hot,1);
      check(dorm.blocked?.includes('heat') && !dorm.paid && !dorm.marked.length &&
        hot.resources.wood===before, 'Heat wave did not suspend work');
      hot.biome='temperate';
      hot.weather={type:'clear',endsAt:hot.gameTime+120};
      advance(hot,25);
      check(dorm.paid && !dorm.blocked && dorm.permissionId===authorization &&
        hot.resources.wood===before+22-dorm.cost.wood,'Heat recovery repeated payment or lost the approved tree');
    }
    return {assertions, detail: reports.join(' · ') + ' · drafts, blocked paths, relief, last medicine, reload'};
  } finally {
    Math.random = random;
  }
}
