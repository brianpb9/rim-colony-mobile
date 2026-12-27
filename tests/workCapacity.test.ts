import { createHealthyBodyParts, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getPawnImpairment } from '../src/game/engine';
import { workCapacity } from '../src/game/character/workCapacity';

export function runWorkCapacityTests(){
  let assertions=0;
  function check(value:unknown,why:string) {
    if(!value)throw new Error('Work capacity: '+why);
    assertions++;
  }
  const s=createInitialGameState('First Roof','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  const [p,peer]=s.pawns.filter(q=>q.faction==='colony');
  Object.assign(p,{food:90,rest:90,mood:80,hp:p.maxHp,job:{type:'idle',label:'Idle'}});
  const view=()=>workCapacity(s,p);
  check(view().status==='Between jobs','do not invent a blocker for a healthy idle worker');
  p.bodyParts=createHealthyBodyParts(p.maxHp);
  const arm=p.bodyParts.left_arm;
  arm.hp=arm.maxHp*.28;
  arm.status='wounded';
  const before=JSON.stringify(p);
  const effect=getPawnImpairment(p);
  check(view().part==='left_arm' && view().link==='health' && Math.round(effect.workMult*100)===82 &&
    effect.moveMult===1 && Math.round(effect.accuracyMult*100)===89,'arm injury affects work and aim');
  check(JSON.stringify(p)===before,'inspecting a patient must not treat them');
  p.bleeding=2;
  check(view().status==='Bleeding'&&view().link==='quick','active bleeding outranks limb advice');
  p.downed=true;
  check(view().status==='Downed'&&view().link==='quick','rescue is reachable');
  p.bleeding=0;p.downed=false;
  p.bodyParts=createHealthyBodyParts(p.maxHp);p.bodyParts.right_leg.hp*=.4;
  check(view().part==='right_leg'&&getPawnImpairment(p).workMult===1&&getPawnImpairment(p).moveMult<1,
    'a leg injury slows travel, not hand work');
  p.bodyParts=createHealthyBodyParts(p.maxHp);p.bodyParts.head.hp*=.5;
  check(view().part==='head'&&getPawnImpairment(p).workMult===1&&getPawnImpairment(p).accuracyMult<1,
    'head injury affects aim');
  p.bodyParts=undefined;p.hp=p.maxHp*.5;
  check(view().status==='Wounded'&&getPawnImpairment(p).workMult===.85,'legacy aggregate health');
  p.hp=p.maxHp;p.drafted=true;
  check(view().status==='On guard'&&view().link==='quick','drafting takes precedence');
  p.drafted=false;p.rest=18;p.mourning={otherId:peer.id,until:s.gameTime+2};
  check(view().link==='social'&&view().reason.includes(peer.name),'actual loss connects work and rest');
  s.gameTime+=3;
  check(view().status==='Exhausted'&&view().link==='skills','expired mourning no longer explains fatigue');
  p.rest=90;p.mood=18;
  p.thoughts=[{id:'old',label:'Old',moodDelta:-30,expiresAt:0},{id:'recent',label:'Hungry',moodDelta:-6,expiresAt:s.gameTime+8}];
  check(view().reason.includes('Hungry')&&!view().reason.includes('Old')&&view().link==='mind','active mood cause only');
  p.mentalBreakUntil=s.gameTime+7;
  check(view().status==='In distress'&&view().reason.includes('7'),'remaining break time');
  p.mentalBreakUntil=0;p.mood=80;p.job={type:'socialize',targetId:peer.id,label:'Socializing'};
  check(view().link==='social'&&view().reason.includes(peer.name),'named conversation comes from a real job');
  p.awayOnExpeditionId='first_light_scout';
  check(view().status==='Away'&&view().link!=='quick','away resident cannot be treated in camp');
  return {assertions,detail:'Health effects, grief, current thoughts, emergency action and work status'};
}
