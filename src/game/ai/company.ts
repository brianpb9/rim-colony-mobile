import { availableForAssignment } from '../character/journey';
import { hasLineOfSight } from '../engine';
import type { GameState, Pawn } from '../types';
import { handsFreeActive, emitLiving } from './living';

const near=(s:GameState,p:Pawn,b:Pawn,d:number)=>Math.hypot(p.x-b.x,p.y-b.y)<=d &&
  hasLineOfSight(s,p.x,p.y,b.x,b.y);

export function petBreak(s:GameState,p:Pawn,pet:Pawn) {
  if (!handsFreeActive(s) || pet.downed || pet.dead || p.drafted || p.carrying || p.food<36 || p.rest<32 ||
    p.bleeding || !availableForAssignment(s,p) || pet.job.type==='move' ||
    s.firstLight?.stage==='rex_wrench' || !near(s,p,pet,3.5) ||
    (pet.play?.day===s.day) || s.pawns.some(q=>!q.dead && (q.job.type==='play_pet' ||
      q.downed && q.faction==='colony' || ((q.faction==='animal'||q.faction==='raider')&&!q.downed&&!q.fleeing)))) return;
  const busy=s.pawns.find(q=>p!==q && availableForAssignment(s,q) && !q.drafted &&
    (q.carrying || q.job.type==='cook' || q.job.type==='build') && near(s,q,pet,2.4) && near(s,p,q,3.5));
  return {busy,preferred:pet.play?.friend===p.id};
}
export function startGame(s:GameState,p:Pawn,pet:Pawn,opportunity:ReturnType<typeof petBreak>) {
  if(!opportunity) return;
  const {busy,preferred}=opportunity;
  const plan='play-'+pet.id+'-'+s.day;
  const spot={x:pet.x,y:pet.y};
  const fact=emitLiving(s,{actor:busy?.id??p.id,other:busy?p.id:undefined,kind:'fact',plan,...spot,
    knownBy:busy?[busy.id,p.id]:[p.id],text:busy?pet.name+', my hands are full.':pet.name+' is nearby.'});
  p.job.play=emitLiving(s,{kind:'decision',actor:p.id,plan,...spot,other:busy?.id,
    text:busy?'I’ll distract '+pet.name+'. You keep working.':preferred?pet.name+' has me trained. One more round?':
      'Got a minute for a game, '+pet.name+'?',causes:[fact],choice:'play',
    why:busy?busy.name+' is busy. I have a moment.':preferred?'We played together before.':'I could use a break.',
    alternative:'Rest by myself.',next:'Return to my shift.'});
  pet.play={...pet.play,day:s.day};
}
export function finishGame(s:GameState,p:Pawn,pet:Pawn,joy:number) {
  if (!p.job.play || !handsFreeActive(s) || !pet.play || joy===p.joy) return;
  pet.play.friend=p.id;
  emitLiving(s,{kind:'effect',actor:p.id,plan:'play-'+pet.id+'-'+pet.play.day,
    decision:p.job.play,action:'care',target:p.id+'-joy',before:String(joy),after:String(p.joy),
    x:pet.x,y:pet.y,text:p.joy!-joy<1?'A short game with '+pet.name+'.':'Played with '+pet.name+'. Joy +'+Math.round(p.joy!-joy)+'.'});
}
export function friendBonus(s:GameState,p:Pawn,other:Pawn) {
  if (!handsFreeActive(s))return 0;
  const debt=s.workshop?.favors[p.id];
  const m=s.campLife?.favors?.table;
  const meal=m?.actor===other.id && m.recipients.includes(p.id);
  return (debt?.teacher===other.id ? 1.5 : 0)+(meal ? 2 : 0)+
    (p.origin?.mentorId===other.id ? 1 : 0);
}
