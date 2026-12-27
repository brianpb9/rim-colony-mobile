import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew, suggestedMealCrew } from '../src/game/mapGen';
import { canColonyReach } from '../src/game/pathfinding';
import { electMayor, leadership, reviewMandate } from '../src/game/world/leadership';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { hasArrived } from '../src/game/character/journey';
import { getRelation } from '../src/game/social/social';
import { runWithClock, simulationRandom } from '../src/game/simulation';
import type { GameState } from '../src/game/types';

export function runContinuityTests(){
  let assertions=0;
  const check=(condition:unknown,message:string)=>{ if(!condition) throw Error(message); assertions++; };
  for(let i=0;i<60;i++){
    const crew=suggestedMealCrew();
    crew[0].name='Sari '+i;
    for(const mode of ['regular','last','light']){
      const s=createInitialGameState('Legacy','temperate','classic','crashlanded',structuredClone(crew),
        [],mode==='light',mode==='light',false,mode==='last');
      const [a,b]=s.pawns;
      const ab=getRelation(s,a.id,b.id),ba=getRelation(s,b.id,a.id);
      check(ab.opinion===8 && ba.opinion===6,mode+' mentor missing or doubled');
      check(ba.status!=='lover'&&ab.status!=='spouse'&&b.memories?.some(m=>m.otherId===a.id&&m.summary.includes(a.name)),
        'Lost named student or created a romance');
      if(mode==='light' && s.firstLight) {
        s.firstLight.riverWatch={phase:'welcomed',friendId:b.id,welcome:'pending'} as NonNullable<typeof s.firstLight.riverWatch>;
        s.crashPods=[];
        check(!hasArrived(s,b),'River recruit arrived before welcome');
        s.firstLight.riverWatch.welcome='met';
        check(hasArrived(s,b),'Welcome not shown on meeting');
      }
    }
  }
  const base=createInitialGameState('First Roof','temperate','chill','crashlanded',generateStartingCrew(),[],false,false,true);
  base.autonomy!.policy.mode='delegate';
  const sample=(s:GameState)=>JSON.stringify([s.simulation!.rng,s.simulation!.sequence,s.resources,s.day,s.hour,
    s.pawns.map(p=>[p.id,p.hp,p.x,p.y,p.job.type,p.rest,p.food]),s.autonomy!.projects.map(p=>[p.goal,p.status])]);
  let same='';
  for(const speed of [1,3] as const) for(const hz of [30,60]){
    const s=structuredClone(base);
    s.speed=speed;
    for(let i=0;i<32*hz/(speed===3?3.2:1);i++){
      if(hz===60) Math.random(); // unrelated visual draws cannot change the simulation
      stepSimulation(s,1/hz);
    }
    if(!same) same=sample(s);
    check(same===sample(s),'Fixed-step outcomes differ at '+speed+'× '+hz+'Hz');
  }
  const clock=base.simulation!;
  clock.remainder=.01;
  check(saveGame(base).ok,'Failed to save clock');
  const restored=loadSaveSlot(base.colonyId!)!;
  check(restored?.simulation?.remainder===clock.remainder,'Fractional tick lost');
  check(runWithClock(restored.simulation!,simulationRandom)===runWithClock(clock,simulationRandom),'RNG lost on reload');
  deleteSaveSlot(base.colonyId!);
  const open=structuredClone(base);
  for(const row of open.tiles) for(const t of row) {t.natural='none'; t.structure=null;}
  const closed=structuredClone(open);
  for(const row of closed.tiles) row[5].natural='rock';
  for(const s of [closed,open,closed]) check(canColonyReach(s,2,3,8,3)===(s===open),'Region cache leaked across colonies');

  const town=structuredClone(base);
  town.pawns=[...generateStartingCrew(),generateStartingCrew()[0]];
  for(const i of [0,1]){
    const world=structuredClone(town);
    const veteran=world.pawns[i];
    veteran.lifeStats!.mealsCooked=12;
    const mayor=electMayor(world,world.pawns);
    const m=leadership(world).last?.mandate;
    check(mayor?.id===veteran.id && m?.runnerUp && m.backers.length,'Public work lost in election');
    const supporter=m!.backers[0];
    const before=getRelation(world,supporter,veteran.id).opinion;
    if(!i) veteran.lifeStats!.mealsCooked++;
    world.day=m!.due;
    check(reviewMandate(world)&&!reviewMandate(world),'Pledge missing or replayed');
    check(getRelation(world,supporter,veteran.id).opinion===before+(i?-3:4),'Pledge impact incorrect');
  }
  return {assertions,detail:'60 paired crews across 3 starts, arrival, election outcomes, per-map routes and fixed-step snapshot replay.'};
}
