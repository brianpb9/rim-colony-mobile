import { useState } from 'react';
import { BookOpen, ChevronDown, Coins, Crown, GraduationCap, MessageCircleWarning, ScrollText, Users } from 'lucide-react';
import { SECONDS_PER_DAY } from '../game/constants';
import { professionOf, professions, skillKeys, skillNames } from '../game/crew';
import type { GameState, Pawn, SkillKey } from '../game/types';
import { residents } from '../game/world/leadership';
import { payCases, settlePay } from '../game/world/lastPay';
import { adult, APPEAL_COST, intermediaries, aspirationProgress, BED_COST, civicAction, civicBlock, evidence, graduateBed, hearing, HEARING_COST, household,
  contestedHeir, keeperOf, ranks, SCHOOL_COST, standing, testimony, type CivicAction } from '../game/world/legacyPolitics';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';

const panel='rim-panel rounded-2xl border border-white/10 p-3.5 space-y-2.5';
const title='rim-display flex items-center gap-2 text-[16px] font-bold text-[#FFCA80]';
const tag='bg-[#65B5CE]/15 text-[#A1DCEB] px-2 py-1 rounded-md text-xs font-bold';
const hint='text-[#B3C7C8] text-xs leading-relaxed';
const select='appearance-none h-11 min-h-11 bg-[#11191C] border border-white/15 pl-3 pr-9 w-full min-w-0 max-w-full rounded-xl text-base text-[#F1EDE2]';
const arrow=<ChevronDown aria-hidden="true" size={16} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"/>;
const flex='flex flex-wrap items-center gap-2';
const signed=(n:number)=>n>0?'+'+n:String(n);
const task:Record<SkillKey,string>={
  construction:'finish a structure', mining:'mine a tile', growing:'bring in a harvest',
  cooking:'cook a meal', intellectual:'earn a research point', medical:'treat a patient',
  shooting:'return from an expedition', melee:'stop a raider',
};

function LastPay({s,save}:{s:GameState;save:()=>void}) {
  const [notice,setNotice]=useState('');
  const cases=payCases(s);
  if (!cases.length && !notice) return null;
  function settle(item:typeof cases[number],choice:'return'|'forgive') {
    const current=payCases(s).find(entry=>entry.id===item.id);
    if (current?.state!=='reported' || current.recoverable!==item.recoverable || !settlePay(s,item.id,choice)) {
      setNotice('This case changed. Check the latest report before deciding.');
      return;
    }
    setNotice(choice==='return' ? item.recoverable+' silver returned.' : 'Case closed.');
    save();
  }
  return <section className={panel} data-testid="last-pay">
    <h3 className={title}><Coins size={18} aria-hidden="true"/> Last pay</h3>
    <p role="status" className="text-sm text-[#A1DCEB] empty:hidden">{notice}</p>
    {cases.map(item=><article key={item.id} aria-label={item.title} className="space-y-1.5 border-t border-white/10 pt-2.5">
      <div className={flex}>
        <h4 className="font-bold text-[#F5EFE5]">{item.title}</h4>
        <span className={tag}>{item.amount} silver</span>
      </div>
      <p>{item.text}</p>
      {item.state==='reported' && <>
        <p className={hint}>{item.recoverable>0?'Return unspent wages for +5 trust or waive the claim for +10. Colony funds stay untouched.':'No silver remains. Closing the case forgives the debt and restores 10 trust.'}</p>
        <div className={flex}>
          {item.recoverable>0 && <button type="button" className="rim-btn-brass min-h-11 flex-auto rounded-xl px-3 py-2 text-[13px] font-bold"
            onClick={()=>settle(item,'return')}>Return {item.recoverable} silver</button>}
          <button type="button" className="rim-btn-steel min-h-11 flex-auto rounded-xl px-3 py-2 text-[13px] font-bold"
            onClick={()=>settle(item,'forgive')}>{item.recoverable>0?'Forgive':'Close case'}</button>
        </div>
      </>}
    </article>)}
  </section>;
}

export function LegacyPolitics({s,save}:{s:GameState;save:()=>void}) {
  const [delegate,setDelegate]=useState('');
  const [focus,setFocus]=useState('');
  const [course,setCourse]=useState<SkillKey>();
  const [message,setMessage]=useState('');
  const c=household(s);
  const crew=residents(s);
  const current=keeperOf(c);
  const get=(id?:string|null)=>crew.find(p=>p.id===id);
  const name=(id?:string)=>get(id)?.name ?? s.pawns.find(p=>p.id===id)?.name ??
    s.memorials?.find(m=>m.id===id)?.name ?? 'Former resident';
  const keeper=get(current?.id), heir=get(c.heir?.id);
  const hours=(deadline:number)=>Math.max(0,Math.ceil((deadline-s.gameTime)*24/SECONDS_PER_DAY));
  const h=hearing(s,c);
  const offer=c.heir?.endorsement;
  const letters=c.letters??[];
  const auto=c.nominations==='keeper';
  const choices=h && !h.q.appeal?intermediaries(s,c,h):[];
  const pick=choices.find(x=>x.p.id===delegate) ?? choices[0];
  const member=get(focus) ?? heir ?? crew.find(p=>p!==keeper && adult(s,p)) ?? keeper ?? crew[0];
  const ward=c.ward;
  const bed=graduateBed(s,c);
  if (!member) return <><LastPay s={s} save={save}/><p>No residents left at camp.</p></>;
  const m=c.people.find(a=>a.id===member.id)!;
  const role=professions.find(x=>x.skill===m.skill)?.job;
  const progress=aspirationProgress(member,m);
  const lesson=course ?? m.skill;
  const child=c.children.find(f=>f.id===member.id);
  const journal=c.journals.find(j=>j.to===member.id);
  const leader=get(s.mayorId) ?? keeper;
  const loyalty=leader && leader!==member ? standing(s,c,member,leader) : undefined;
  const sponsor=keeper?.id ?? '';
  function act(action:CivicAction,label:string,brass=false) {
    const block=civicBlock(s,c,action);
    return <div className="flex-1 min-w-[min(100%,140px)]">
      <button type="button" disabled={!!block} className={'w-full min-h-11 px-2 py-2 text-[13px] rounded-xl font-bold disabled:opacity-50 '+
        (brass?'rim-btn-brass':'rim-btn-steel')} onClick={()=>{
          if(!civicAction(s,action)){setMessage('Conditions changed. Review the household again.');return;}
          setMessage(s.civicLife?.history[0]?.text ?? 'Household updated.');
          save();
        }}>{label}</button>
      {block && <p className={hint+' mt-1'}>{block}</p>}
    </div>;
  }
  function portrait(p:Pawn|undefined,label:string){
    return <div className="flex min-w-0 gap-2 items-center">
      {p && <div className="shrink-0"><CharacterPortraitSVG pawn={p} size={38}/></div>}
      <div className="min-w-0">
        <div className="text-[11px] text-[#AEC0C1] uppercase font-bold tracking-wider">{label}</div>
        <div className="font-bold text-[#F5EFE5]">{p?.name ?? 'Open'}</div>
      </div>
    </div>;
  }
  return <div className="space-y-3" data-testid="household">
    {h && <section className={panel+' border-[#F49766]/60'} data-testid="household-challenge">
      <h3 className={title}><MessageCircleWarning size={18}/>{h.q.state==='split'?'A broken alliance':'A challenge'}</h3>
      <p className="font-semibold">{h.a.name} against {h.t.name} · {h.q.office==='house'?'Keeper':'Mayor'}</p>
      <p>{h.q.cause}</p>
      {h.ally && h.account && <div data-testid="household-testimony" className="bg-[#20333A] border-l-2 border-[#65B5CE] rounded-r-xl p-2.5 space-y-1.5">
        <p className="text-[#A1DCEB] text-xs font-bold">
          {h.account.check==='refuted'?'Refuted':h.account.check==='confirmed'?'Confirmed':
            h.account.hops?'Hearsay':'First-hand'} · {h.account.credibility}% credibility · {signed(h.report)} support
        </p>
        <p>{name(h.account.via??h.a.id)} to {h.ally.name} · “{testimony(h.a,h.t,h.account.claim)}”</p>
        {h.counter && <p className={hint}>{name(h.counter.via)} repeated the story. {h.counter.check==='refuted'?
          h.ally.name+' challenged the false version. Trust −6.':'Their accounts matched.'}</p>}
        {h.account.check==='refuted' && <p className={hint}>{h.a.name} denied this. Only a hearing was requested.</p>}
        {h.q.state==='canvassing' && h.account.hops>0 && !h.account.check && <>
          {act({type:'verify',serial:h.q.id},'Check with '+h.a.name)}
          <p className={hint}>They can compare accounts when they meet before the hearing.</p>
        </>}
        {h.q.state==='canvassing' && h.account.check==='requested' &&
          <p className={hint}>Waiting for {h.ally.name} to meet {h.a.name} on a break. The hearing will go ahead either way.</p>}
      </div>}
      {h.q.state==='canvassing'?<>
        <p>{h.ally ? h.ally.name+(h.score>=0?' leans toward ':' is resisting ')+h.a.name+'.' : 'No other adult is available to back this challenge.'}</p>
        {h.ally && <div className="rounded-xl p-2.5 bg-[#11191C] space-y-1">
          <strong className="text-[#FFCA80]">Support {signed(h.score)}</strong>
          <p className={hint}>Trust {signed(h.trust)} · Rank {signed(h.service)} · Persuasion {signed(h.voice)} · Missed pledge {signed(h.broken)} · Testimony {signed(h.report)}{h.appeal!==0?' · Go-between '+signed(h.appeal):''}{h.letter?' · Family letter '+signed(h.letter):''}{h.stake?' · Keeping the succession '+signed(h.stake):''}</p>
          {!h.account && <p className={hint}>{h.ally.name} has not heard the account yet.</p>}
          <p className={hint}>At zero or higher, {h.ally.name} will switch sides. A split costs trust and opens a recall.</p>
        </div>}
        {h.ally && (h.q.appeal ?
          <p role="status" className={hint}>{name(h.q.appeal.mediator)} · {h.q.appeal.impact==null ?
            (hours(h.q.appeal.readyAt)?'Preparing for '+hours(h.q.appeal.readyAt)+'h. ':'')+'Waiting to meet '+h.ally.name+' on a break. No refund for an early hearing.' :
            h.appeal>0?'Pressure backfired. Trust −5.':'Spoke for '+h.t.name+'.'}</p> :
          !pick ? <p className={hint}>A fourth available adult can act as a go-between.</p> :
          <details className="rounded-xl bg-[#20333A] px-3">
            <summary className="cursor-pointer font-bold py-3 text-[#A1DCEB]">Ask a go-between</summary>
            <div className="space-y-2 pb-3">
              <p className={hint}>Ask someone to defend {h.t.name}. After 3h they must meet {h.ally.name} on a break before the hearing. One attempt. No refunds.</p>
              <div className="relative"><select aria-label="Go-between" className={select} value={pick.p.id} onChange={e=>setDelegate(e.target.value)}>
                {choices.map(x=><option key={x.p.id} value={x.p.id}>{x.p.name}</option>)}
              </select>{arrow}</div>
              <p className={hint}>Trust {signed(pick.trust)} · Rank +{pick.standing} · Bias −{pick.bias}</p>
              <p>Forecast · {signed(pick.impact)} support for {h.a.name}</p>
              <p className={hint}>If bias outweighs trust and rank when they meet, support rises by 5 and trust falls by 5.</p>
              {act({type:'appeal',serial:h.q.id,mediator:pick.p.id},'Ask '+pick.p.name+' · '+APPEAL_COST+' Silver')}
            </div>
          </details>)}
        <p className={hint}>Hearing in {hours(h.q.due)}h. Mediation restores trust and prevents a split.</p>
      </>:<p>{h.ally?.name} backed {h.a.name}. {h.q.office==='house'?
        'A recall hands the house to the challenger and voids the current succession.' :
        'A new ballot can replace the mayor.'} You have {hours(h.q.due)}h to act.</p>}
      {contestedHeir(c) && <p className="text-[#FFCA80]">{heir?.name} plans to give up the succession to {h.a.name} when the vote closes.
        Keep the current heir by reserving nominations below.</p>}
      <div className="flex flex-wrap gap-2">
        {h.q.state==='canvassing'?act({type:'hear',serial:h.q.id},'Hear both sides now'):
          act({type:'recall',serial:h.q.id},h.q.office==='house'?'Replace keeper':'Call a new election')}
        {act({type:'mediate',serial:h.q.id},'Mediate · '+HEARING_COST+' Silver',true)}
      </div>
    </section>}
    <LastPay s={s} save={save}/>
    <section className={panel}>
      <h3 className={title}><Crown size={17}/> House succession</h3>
      <div className="grid grid-cols-2 gap-2 p-2 bg-[#11191C] rounded-xl">
        {portrait(keeper,'Keeper')}{portrait(heir,'Heir')}
      </div>
      <p className={hint}>The keeper passes on knowledge. Residents elect their mayor separately.</p>
      {offer && <div className="space-y-1 border-l-2 border-[#65B5CE] pl-2.5">
        <p>{heir?.name} won the nomination through {offer.reason}.</p>
        {offer.rival && get(offer.rival.id) && <p className={hint}>{name(offer.rival.id)} was passed over and may challenge after more work in {skillNames[offer.rival.skill]}.</p>}
      </div>}
      {keeper && <>
        <p className={hint}>{auto?'The keeper weighs work, trust and family ties when choosing an heir. Your nominations always stand.':
          'Only you may name an heir. Let the keeper choose if a vacancy opens.'}</p>
        {act({type:'nominations',keeper:keeper.id,mode:auto?'player':'keeper'},auto?
          (offer?'Keep heir & reserve nominations':'Reserve nominations'):'Let keeper fill vacancies')}
      </>}
      {c.heir && <div className="space-y-2">
        <p className="text-[#A1DCEB]">{c.heir.recorded ? skillNames[c.heir.skill]+' notes sealed at level '+c.heir.recorded+'.' :
          'To leave notes, '+current?.name+' must '+task[c.heir.skill]+'.'}</p>
        <p className={hint}>The heir succeeds on retirement or death. A first task with the notes earns one level, up to the keeper’s level or 12.</p>
        {act({type:'pass',keeper:sponsor,id:c.heir.id},'Retire and pass to '+c.heir.name)}
      </div>}
      {c.pledge && <p className="text-[#FFCA80]">{name(c.pledge.member)} needs another rank in {hours(c.pledge.due)}h to keep the public pledge.</p>}
      {c.history[0] && <p className={hint+' border-t border-white/10 pt-2'}>Day {c.history[0].day} · {c.history[0].text}</p>}
      <span className="sr-only" aria-live="polite">{message}</span>
    </section>
    {letters.length>0 && <section className={panel} data-testid="family-letters">
      <h3 className={title}><ScrollText size={17}/> Family letters</h3>
      {letters.map(l=><div key={l.key} className="space-y-1.5 border-t border-white/10 pt-2">
        <p className={hint}>Day {l.day} · {l.author} · {l.reconciled?'Settled':l.reader?'Read by '+name(l.reader):'Sealed'}</p>
        {l.reader?<p>“{l.account}”</p>:!l.reconciled && <p className={hint}>A child can hear this in private. A successor can read it after inheriting the house.</p>}
        {l.reader && !l.reconciled && l.skill && <p className={hint}>{name(l.reader)} lost 8 trust in {l.name} and weighs their claim 8 points lower.
          They can reconcile by both doing new work in {skillNames[l.skill]} and meeting.</p>}
      </div>)}
    </section>}
    <section className={panel}>
      <h3 className={title}><Users size={18}/> Personal ambitions</h3>
      <div className="relative"><select aria-label="Household member" className={select} value={member.id}
        onChange={e=>{setFocus(e.target.value);setCourse(undefined);}}>
        {crew.map(p=><option key={p.id} value={p.id}>{p.name}{p===keeper?' · Keeper':p===heir?' · Heir':''}
          {p.awayOnExpeditionId?' · Away':''}</option>)}
      </select>{arrow}</div>
      <div className={flex}>
        <CharacterPortraitSVG pawn={member} size={44}/>
        <div className="min-w-0 flex-1">
          <span className="font-bold text-[#F1EDE2]">{member.name}</span>
          {member.age!=null && <span className="text-[#B3C7C8]"> · {member.age}</span>}
          <div>{member.origin?.ambition || professionOf(member).ambition}</div>
        </div>
      </div>
      <div className={flex}>
        <span className={tag}>{ranks[m.rank]} · {skillNames[m.skill]}</span>
        {child && <span className={tag}>Generation {child.generation} · {child.parentName}’s family</span>}
        {member.isMayor && <span className={tag}>Mayor</span>}
      </div>
      <p>{progress.done} / {progress.target} {progress.label}{m.rank<3?' toward '+ranks[m.rank+1]:''}</p>
      <div className="rounded-full h-1.5 overflow-hidden bg-[#0C1316]">
        <div className="h-full rounded-full bg-[#85CC9A]" style={{width:Math.min(100,100*progress.done/progress.target)+'%'}}/>
      </div>
      {role && m.rank<3 && (!member.roles[role] || member.priorities?.[role]===0) &&
        <p className="text-[#FFCA80]">This role is off. Open Skills &amp; Work to enable it.</p>}
      {journal && <p className="text-[#A1DCEB]">To use {journal.from}’s journal, {task[journal.skill]}. One skill gain per day.</p>}
      {loyalty && <p className={hint}>Loyalty to {leader?.name} · {loyalty.value}/100. Trust {signed(loyalty.trust)} · Mood {Math.round(member.mood)}
        {loyalty.pledge?' · Pledge '+loyalty.pledge:''}{loyalty.poor?' · Hardship':''}{loyalty.strain>=15?' · Dissent':''}{loyalty.resentment?' · Family rift −8':''}</p>}
      {keeper && member!==keeper && !h && <>
        {!c.pledge && <p className={hint}>A public pledge gives {member.name} two days to earn the next rank. Success builds trust. Failure can trigger a challenge. Work orders stay unchanged.</p>}
        {c.heir && member!==heir && <p className="text-[#FFCA80]">Replacing {c.heir.name} costs 10 trust, discards their notes and risks a challenge.</p>}
        <div className="flex flex-wrap gap-2">
          {member!==heir && act({type:'name',keeper:sponsor,id:member.id},heir?'Replace heir':'Name as heir',true)}
          {!c.pledge && m.rank<3 && act({type:'pledge',keeper:sponsor,id:member.id},'Pledge support')}
        </div>
      </>}
    </section>
    <section className={panel}>
      <div className={flex}>
        <h3 className={title}><GraduationCap size={19}/> Relay school</h3>
        <span className={tag+' ml-auto'}>{Math.floor(s.resources.silver)} Silver</span>
      </div>
      {ward ? <>
        <p><strong>{ward.name}</strong> · {name(ward.parent)}’s adopted ward · {skillNames[ward.skill]}</p>
        <div className="grid grid-cols-3 gap-1.5">{[1,2,3].map(n=><div key={n}
          className={'rounded-lg text-center text-xs py-2 font-bold '+(n<=ward.terms?'bg-[#71BD88]/20 text-[#9BDFAC]':'bg-[#11191C]')}>
          Term {n}{n<=ward.terms?' ✓':''}</div>)}</div>
        <p className={hint}>Graduate level {6+ward.lessons} · {ward.lessons} field lessons. {ward.terms<3?
          'Next term in '+hours(ward.next)+'h. A guardian at camp with 40+ mood can add a level through new work · '+evidence[ward.skill][1]+'.':
          'Ready at 18. A spare sheltered bed and one meal per person are required.'}</p>
        {bed && <>
          <p className={hint}>Space in the shared dorm · Tile {bed.x}, {bed.y}</p>
          {act({type:'bed',serial:ward.serial,x:bed.x,y:bed.y},'Order bed · '+BED_COST+' wood')}
        </>}
        {ward.terms===3 && act({type:'welcome',serial:ward.serial},'Welcome '+ward.name+' home',true)}
      </>:<>
        <p>{member.name} can adopt a ward at a frontier school. Tuition covers all three one-day terms. The graduate can join at 18 with a spare sheltered bed and meals.</p>
        <p className={hint}>Graduates start at level 6. To add a level each term, {member.name} must {task[lesson]} and be at home with 40+ mood.</p>
        <div className="relative"><select aria-label="Relay school course" value={lesson} onChange={e=>setCourse(e.target.value as SkillKey)} className={select}>
          {skillKeys.map(skill=><option key={skill} value={skill}>{skillNames[skill]} · Guardian level {member.skills[skill]}</option>)}
        </select>{arrow}</div>
        {act({type:'school',id:member.id,skill:lesson},'Adopt and enrol · '+SCHOOL_COST+' Silver',true)}
      </>}
    </section>
    <details className={panel}>
      <summary className="cursor-pointer min-h-11 flex items-center gap-2 text-[#FFCA80] font-bold"><BookOpen size={17}/> Family register · {c.children.length} graduates</summary>
      {c.children.map(f=><div key={f.id}>Gen {f.generation} · {f.parentName} → {f.name} · Day {f.day}</div>)}
      {c.keepers.map((k,i)=><div key={i}>{k.name} · {k.reason ?? 'Serving keeper'}</div>)}
      <h4 className={flex+' text-[#FFCA80] font-bold pt-2 border-t border-white/10'}><ScrollText size={16}/> Household history</h4>
      {c.history.map((r,i)=><p className={hint} key={i}>Day {r.day} · {r.text}</p>)}
    </details>
  </div>;
}
