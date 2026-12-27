import { answerDefense, stepDefense } from '../src/game/ai/defense';
import { activeMedic } from '../src/game/ai/rescue';
import { TREE_WOOD } from '../src/game/constants';
import { markGridDirty } from '../src/game/colonyIndex';
import { veraRaidParty, spottingBonus, commandDraftedMove, setAllDrafted, stepSimulation, toggleDraft } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { isTileWalkable } from '../src/game/pathfinding';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

function watch() {
  const s = createInitialGameState('Night watch','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.speed = 1;
  s.resources.medicine = 4;
  s.nextEventAt = 9999;
  s.simulation = {rng: 30741, sequence: 0, remainder: 0};
  s.autonomy!.policy.mode = 'delegate';
  s.pawns = s.pawns.filter(p => p.faction === 'colony');
  for (const row of s.tiles) for (const t of row) {
    Object.assign(t,{terrain:'grass', natural:'none', fire:0, structure:null, blueprint:null});
  }
  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {x:18.5, y:15.5+i, hp:100, maxHp:100, path:[], drafted:false, bleeding:0,
      rest:96, food:95, job:{type:'idle', label:'Idle'}, carrying:null, mentalBreakUntil:0});
    p.roles.doctor = true;
    if (p.priorities) p.priorities.doctor = 1;
    p.skills.medical = [5,6,10][i];
  }
  const hostile: Pawn = {
    ...createColonist(27.5, 15.5, 4, 'pistol', new Set()),
    faction:'raider', name:'Fang', id:'watch-hostile', job:{type:'attack',label:'Raiding'},
  };
  s.pawns.push(hostile);
  for (let y = 13; y < 20; y++) s.tiles[y][17].structure = {type:'sandbag', hp:80, maxHp:80};
  markGridDirty(s);
  return s;
}

export function runDefenseTests() {
  let assertions = 0;
  const check = (condition: unknown, detail: string) => {
    if (!condition) throw new Error(detail);
    assertions++;
  };
  const original = Math.random;
  let seed = 337015;
  Math.random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296);
  const report: string[] = [];
  try {
    {
      check(veraRaidParty(7,3,0,0)===4&&veraRaidParty(7,1,0,0)===1,'rebuild after losses without removing the attack');
      check(veraRaidParty(7,3,1,0)===6&&veraRaidParty(7,3,1,3)===7,'actual defense changes the threat budget');
      check(veraRaidParty(2,12,2,7)===2,'a weak raid cannot grow from the cap');
      const s=watch(),[caller,shooter,,target]=s.pawns;
      shooter.weapon='pistol';caller.weapon='pistol';
      check(!spottingBonus(s,shooter,target),'no information before a first shot');
      target.fireCall={from:caller.id,time:s.gameTime,x:target.x,y:target.y};
      s.relationships={};
      check(spottingBonus(s,shooter,target)===.085&&!spottingBonus(s,caller,target),'second shooter only');
      s.relationships[shooter.id]={[caller.id]:{opinion:60,status:'friend',lastInteractAt:0,sharedEvents:5}};
      check(spottingBonus(s,shooter,target)===.13,'trust increases the correction');
      s.relationships[shooter.id][caller.id].status='rival';
      check(!spottingBonus(s,shooter,target),'a rival will not follow the call');
      s.relationships={};
      caller.downed=true;
      check(!spottingBonus(s,shooter,target),'lost witness');
      caller.downed=false;
      target.y+=3;
      check(!spottingBonus(s,shooter,target),'target left its marked position');
      target.y-=3;
      s.tiles[15][23].structure={type:'wood_wall',hp:60,maxHp:60};
      check(!spottingBonus(s,shooter,target),'occluded target');
      s.tiles[15][23].structure=null;
      s.gameTime+=1.7;
      check(!spottingBonus(s,shooter,target),'stale call');
    }

    const snapshot = watch();
    for (const mode of ['manual','ask','delegate'] as const) {
      let reference = '';
      for (const speed of [1,3] as const) for (const hz of [30,60]) {
        const s = structuredClone(snapshot);
        s.speed = speed;
        s.autonomy!.policy.mode = mode;
        const before = s.resources.medicine;
        const frames = Math.round(16 * hz / (speed === 3 ? 3.2 : 1));
        let enrolled = 0, response = Infinity, spent = 0;
        for (let frame = 0; frame < frames && !s.gameOver; frame++) {
          stepSimulation(s,1/hz);
          if (!s.defense) continue;
          enrolled = Math.max(enrolled,s.defense.controlled.length);
          if (enrolled) response = Math.min(response, s.defense.started);
          spent = s.defense.spent;
        }
        const roster = s.pawns.filter(p => p.faction === 'colony');
        const dead = roster.filter(p => p.dead).length;
        const stats = JSON.stringify([roster.map(p=>[p.hp,p.dead,p.downed]),s.resources.medicine,spent]);
        if (!reference) {
          reference = stats;
          report.push(mode + ' · ' + enrolled + ' guards, ' + dead + ' lost, ' +
            (before-s.resources.medicine) + ' medicine');
        }
        check(reference === stats, mode + ' snapshot diverged at ' + speed + '× ' + hz + ' Hz');
        check(mode === 'delegate' ? enrolled === 3 && response <= .034 : !enrolled,
          mode + ' order authority or time to first response');
        check(spent <= 2 && s.resources.medicine >= 1, 'Emergency aid exceeded its authorization');
      }
    }
    {
      const s = watch();
      s.autonomy!.policy.mode = 'ask';
      stepDefense(s);
      check(s.defense?.order === 'ask' && !s.pawns.some(p => p.drafted), 'Ask Me preempted consent');
      s.gameTime = s.defense!.until + .1;
      stepDefense(s);
      answerDefense(s, true);
      check(s.defense?.order === 'manual' && !s.pawns.some(p => p.drafted), 'Expired order accepted or repeated');
      const yes = watch();
      yes.autonomy!.policy.mode = 'ask';
      stepDefense(yes);
      answerDefense(yes,true);
      check(yes.defense?.controlled.length === 3 && yes.resources.medicine === 4, 'Approval paid up front');
      answerDefense(yes,false);
      yes.gameTime += 2;
      stepDefense(yes);
      check(!yes.pawns.some(p => p.drafted), 'Manual takeover was undone');
    }
    {
      const s = watch();
      setAllDrafted(s,true);
      const patient = s.pawns[0];
      Object.assign(patient,{hp:27,bleeding:1});
      stepDefense(s);
      check(s.pawns.slice(0,3).every(p => p.drafted) && !s.defense, 'All drafted crew commandeered');
      setAllDrafted(s,false);
      stepDefense(s);
      check(!s.pawns.some(p => p.drafted), 'Override at the start of a raid did not stick');
      const mixed = watch();
      const [held, moved, worker, attacker] = mixed.pawns;
      toggleDraft(mixed,held.id);
      stepDefense(mixed);
      commandDraftedMove(mixed,[moved.id],12,12);
      const route = JSON.stringify(moved.path);
      attacker.fleeing = true;
      stepDefense(mixed);
      check(held.drafted && moved.drafted && JSON.stringify(moved.path) === route, 'Player override lost on retreat');
      check(!mixed.defense && !worker.drafted && worker.job.type === 'idle' && !worker.path.length,
        'Emergency orders kept a worker from returning to routine jobs');
    }
    {
      const s = watch();
      const [a,b,c] = s.pawns;
      s.tiles[16][17].fire = 1;
      stepDefense(s);
      check(a.path[0]?.x === 17.5 && a.path[0]?.y === 15.5 && c.path.length > 0,
        'Reachable sandbags did not produce real movement orders');
      check(!b.path.some(p => p.y === 16.5 && p.x === 17.5), 'Directed a defender into fire');
      s.tiles[15][17].natural = 'rock';
      markGridDirty(s);
      s.gameTime += .4;
      stepDefense(s);
      check(!a.path.some(p => p.y === 15.5 && p.x === 17.5), 'Cover route ignored a new obstruction');
    }
    {
      const s = watch();
      const [worker,,,attacker] = s.pawns;
      s.groundItems = [];
      for (const p of s.pawns) {
        for (const role of Object.keys(p.roles) as Array<keyof Pawn['roles']>) p.roles[role] = false;
      }
      worker.roles.grower = true;
      if (worker.priorities) worker.priorities.grower = 1;
      worker.job = {type:'chop',label:'Chopping Wood',targetX:19,targetY:15};
      const tile = s.tiles[15][19];
      Object.assign(tile,{natural:'tree',naturalHp:30,designation:'chop'});
      markGridDirty(s);
      const stock = s.resources.wood;
      stepDefense(s);
      check(worker.drafted && tile.designation === 'chop', 'Lost interrupted harvest authorization');
      attacker.dead = true;
      stepSimulation(s,1/30);
      check(!worker.drafted && worker.job.type === 'chop' && worker.job.targetX === 19 && worker.job.targetY === 15,
        'No return to the authorized tree after the attack');
      for (let i = 0; i < 80; i++) stepSimulation(s,1/30);
      check(tile.natural === 'none' && s.resources.wood === stock + TREE_WOOD, 'Interrupted task not paid exactly once');
    }
    {
      const s = watch();
      const [patient,backup,first,h] = s.pawns;
      h.x=40.5;
      Object.assign(patient,{hp:14,downed:true,bleeding:1});
      stepDefense(s);
      check(activeMedic(s,patient)?.id === first.id, 'Did not free available medic to rescue');
      Object.assign(first,{hp:1,downed:true});
      s.gameTime += .4;
      stepDefense(s);
      check(activeMedic(s,patient)?.id === backup.id, 'No replacement when primary rescuer fell');
    }
    {
      const s = watch();
      const [patient,,,h] = s.pawns;
      h.x = 40.5;
      Object.assign(patient,{hp:14,downed:true,bleeding:1});
      for (let y = 14; y <= 16; y++) for (let x = 17; x <= 19; x++) {
        if (x!==18 || y!==15) s.tiles[y][x].natural = 'rock';
      }
      s.pawns[1].y = 19.5;
      s.pawns[2].y = 20.5;
      markGridDirty(s);
      s.resources.medicine = 1;
      stepDefense(s);
      s.gameTime += 1;
      stepDefense(s);
      check(!activeMedic(s,patient) && patient.bleeding === 1 && s.resources.medicine === 1,
        'Sealed approach promised aid or spent last medicine');
      check(s.defense?.result === 'No spare medicine','Blocked aid has no explanation');
    }
    {
      const s = watch();
      const [patient,,,h] = s.pawns;
      h.x = 20.5;
      Object.assign(patient,{hp:37,bleeding:.75});
      s.resources.medicine = 3;
      stepDefense(s);
      for (const p of s.pawns) {
        check(p.path.every(({x,y}) => {
          const t=s.tiles[Math.floor(y)][Math.floor(x)];
          return !t.fire && isTileWalkable(t);
        }), 'Cover order passed through a wall or fire');
      }
      s.gameTime += 1;
      stepDefense(s);
      check(s.resources.medicine === 2 && patient.hp === 55 && !patient.bleeding,
        'Field kit must cost real medicine and restore exactly 18 HP');
      try {
        check(saveGame(s).ok, 'Could not save emergency response');
        const resumed=loadSaveSlot(s.colonyId!)!;
        check(resumed.defense?.spent === 1 && resumed.defense.limit === 2, 'Lost authorization in save');
        resumed.speed=1;
        resumed.gameTime += 1;
        stepDefense(resumed);
        check(resumed.resources.medicine === 2, 'Reload charged twice for stabilization');
        resumed.pawns[3].dead=true;
        stepDefense(resumed);
        check(!resumed.defense && !resumed.pawns.some(p=>p.drafted), 'Reload stranded emergency guards');
      } finally {
        deleteSaveSlot(s.colonyId!);
      }
    }
    return {assertions,detail:'1×/3× at 30/60 Hz · ' + report.join(' / ')};
  } finally {
    Math.random=original;
  }
}
