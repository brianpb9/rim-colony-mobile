import type { GameState, Pawn, TechId } from '../types';
import { TECH_TREE } from '../constants';
import { emitLiving, handsFreeActive } from './living';
import { availableForAssignment } from '../character/journey';
import { hasLineOfSight } from '../engine';

const purpose:Record<TechId,string> = {
  weaving:'sew specialist gear', horticulture:'grow more food', irrigation:'water our fields',
  milling:'stretch grain supplies', metallurgy:'forge hardened picks', herbalism:'prepare remedies',
  electricity:'power the camp', medicine_craft:'treat wounds faster', stonecutting:'get more from each vein',
  armory:'make armor',precision_turrets:'build automated defenses',starship:'design a ship reactor'
};

// Uses the existing fallback slot. Player-selected tech (including a partially
// researched item) and its progress are never replaced by an AI priority.
export function chooseStudy(s:GameState,p:Pawn) {
  const lab=s.research;
  if (lab.activeTech && !lab.unlocked[lab.activeTech]) return;
  const choices=TECH_TREE.filter(t=>!lab.unlocked[t.id] && t.requires?.every(r=>lab.unlocked[r])!==false);
  const normal=choices[0];
  if(!normal)return;
  if(!handsFreeActive(s)) {lab.activeTech=normal.id;return}
  const nearbyDoctor=s.pawns.find(q=>q!==p&&availableForAssignment(s,q)&&q.roles.doctor&&q.priorities?.doctor!==0&&
    !q.drafted&&!q.mentalBreakType&&q.job.type!=='sleep'&&q.hp<q.maxHp*.8&&Math.hypot(q.x-p.x,q.y-p.y)<3.6&&
    hasLineOfSight(s,q.x,q.y,p.x,p.y));
  const residents=s.pawns.filter(q=>availableForAssignment(s,q)).length;
  const supply=s.resources.medicine;
  const shortage=supply < residents+2;
  const medicine=choices.find(t=>t.id==='medicine_craft');
  // A local account can move body armor ahead of the next discretionary
  // study. Urgent care and explicit selections always take precedence.
  const incident=s.living?.readiness?.report;
  const witness=incident && s.gameTime-incident.time<=720 && s.pawns.find(q=>
    q.id===incident.witness&&availableForAssignment(s,q)&&q.job.type!=='sleep'&&
    !q.drafted&&!q.mentalBreakType&&Math.hypot(q.x-p.x,q.y-p.y)<4&&hasLineOfSight(s,q.x,q.y,p.x,p.y));
  const armory=choices.find(t=>t.id==='armory');
  const chosen=medicine && (shortage || nearbyDoctor) ? medicine :
    witness && armory && s.resources.steel>=45 ? armory : normal;
  const reprioritized=chosen!==normal&&chosen===armory&&!!witness;
  const changed=reprioritized?witness!==p:chosen!==normal && !!nearbyDoctor && !shortage;
  const reporter=reprioritized?witness!:changed?nearbyDoctor!:p;
  const plan='research-'+chosen.id;
  const team=changed?[p.id,reporter.id]:[p.id];
  const why=reprioritized?'I saw someone hit. We have steel for armor.':changed?'I’m hurt. Can we study field care first?':
    chosen===medicine && shortage ? supply+' medicine left for '+residents+' at camp.' :
      'We can '+purpose[chosen.id]+' with more research.';
  const common={plan,knownBy:team,x:p.x,y:p.y};
  const fact=emitLiving(s,{...common,kind:'fact',actor:reporter.id,other:changed?p.id:undefined,text:why});
  lab.activeTech=chosen.id;
  lab.study={tech:chosen.id,decision:emitLiving(s,{...common,kind:'decision',actor:p.id,
    choice:chosen.id,causes:[fact],why,other:changed?reporter.id:undefined,
    alternative:choices.find(t=>t.id!==chosen.id)?.name??'Postpone research.',
    text:reprioritized?'Armor first. Mining can wait.':changed?'Field care first. The other work can wait.':'Next I’ll study '+chosen.name+'.',
    next:'Finish the study to '+purpose[chosen.id]+'.',
    debate:changed ? {speakers:team,reporter:reporter.id,before:normal.id,evidence:fact,exchange:why,
      revision:normal.name+' deferred for '+chosen.name} : undefined})};
}
export function finishStudy(s:GameState,p:Pawn,tech:TechId) {
  const study=s.research.study;
  delete s.research.study;
  if (!study || study.tech!==tech || !s.research.unlocked[tech])return;
  emitLiving(s,{kind:'effect',action:'learn',plan:'research-'+tech,actor:p.id,decision:study.decision,
    before:'locked',after:'unlocked',target:tech,x:p.x,y:p.y,
    text:tech==='medicine_craft'?'Field care unlocked. We gained 4 medicine.':'Now we can '+purpose[tech]+'.'});
}
