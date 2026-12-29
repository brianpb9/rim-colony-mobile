import {useState} from 'react';
import { Swords, Shield, Undo2, Hammer, Hand, ChevronDown, ChevronUp } from 'lucide-react';
import { commandAllAttack,commandDraftedRetreat,commandDraftedAutoCover,setAllDrafted } from '../game/engine';
import { combatReady, hostile } from '../game/ai/attack';
import { decisionBlocks } from '../game/ai/handsFree';
import type { GameState } from '../game/types';
import { DefenseStatus } from './DefenseCard';
import { RescueControls } from './RescueBanner';

type Props={state:GameState;refresh:()=>void;toast:(t:string,ok?:boolean)=>void;reserve:boolean;
  narrow:boolean;isLandscape?:boolean;select:(ids:string[])=>void;resume:(speed:1|2|3|5)=>void};
export function CombatOrders({state:s,refresh,toast,reserve,narrow,isLandscape=false,select,resume}:Props){
  const [more,toggle]=useState(false);
  const threats=s.pawns.filter(hostile);
  const crew=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&!p.downed&&!p.awayOnExpeditionId);
  const ready=crew.filter(p=>combatReady(s,p));
  const team=crew.filter(p=>p.drafted);
  const advancing=team.filter(p=>p.assault);
  const blocked=advancing.filter(p=>p.job.label.startsWith('No safe route'));
  const fighting=advancing.filter(p=>p.job.label.startsWith('Attacking '));
  const run=(text:string)=>{
    if(!s.speed && (s.pauseReason==='raid'||s.pauseReason==='event') && !decisionBlocks(s)) resume(s.lastActiveSpeed??1);
    if(!s.speed) toast('Orders set · Tap Play to begin');
    else if(!team.length && !threats.length)toast(text);
    toggle(false);refresh();
  };
  const hold=()=>{
    setAllDrafted(s,true,true);
    return crew.filter(p=>p.drafted);
  };
  return <section data-testid="tactical-raid-bar" data-landscape={isLandscape?'true':undefined} aria-label="Combat orders" className={'rf-fight pointer-events-auto rim-panel'+(narrow?' rf-fight-side':'')+(isLandscape?' rf-fight-landscape':'')}>
    <div className="rf-fight-main">
      <button type="button" className="rim-btn-danger" data-testid="all-attack" disabled={!threats.length||!ready.length} onClick={()=>{
        const n=commandAllAttack(s);
        run(n+' advancing · Tap a hostile to focus fire');
        select([]);
      }}><Swords size={17}/>All Attack</button>
      <button type="button" className="rim-btn-brass" onClick={()=>{
        hold();const n=commandDraftedAutoCover(s);select([]);
        run(n?n+' moving to cover':'No reachable cover · Holding position');
      }}><Shield size={17}/>Take Cover</button>
      <button type="button" className="rim-btn-steel" onClick={()=>{
        if(!team.length)hold();
        const n=commandDraftedRetreat(s);select([]);
        run(n?n+' falling back':'No one free to retreat');
      }}><Undo2 size={17}/>Retreat</button>
      <button type="button" className="rim-btn-steel" onClick={()=>{
        if(team.length){setAllDrafted(s,false,true);select([]);run('Released · Crew will resume work when safe')}
        else {const held=hold();select(held.map(p=>p.id));run('Holding here · Tap an enemy or destination')}
      }}>{team.length?<Hammer size={17}/>:<Hand size={17}/>}{team.length?'Back to Work':'Hold Here'}</button>
      <button type="button" className="rim-btn-steel" data-testid="combat-orders-more-btn" aria-label="More combat orders" aria-expanded={more}
        onClick={()=>{if(!more)select([]);toggle(!more)}}>{more?<ChevronDown size={17}/>:<ChevronUp size={17}/>}</button>
    </div>
    <div className="rf-fight-line" role="status">
      {advancing.length ? advancing.length+' attacking · '+fighting.length+' in range'+(blocked.length?' · '+blocked.length+' blocked':'') :
        !threats.length?'Area clear · Back to Work releases the crew':
        !ready.length?'No fighters available · Check health and rescue duty':
        team.some(p=>p.job.label==='Taking cover!')?'Moving to cover · Fire when in range':
        team.some(p=>p.job.label==='Falling back!')?'Retreating · Holding at the fallback point':
        team.length?team.length+' on guard · All Attack moves into range':ready.length+' ready · All Attack moves in and fights'}
    </div>
    {more&&<div className="rf-fight-extra" data-testid="combat-orders-extra">
      <p>All Attack sends fit fighters. Medics on duty stay with patients. Hold Here fires only at enemies in sight. Tap an enemy to focus fire. Nearby shooters share aim for 1.6s. Friends give a stronger correction. Rivals ignore it.</p>
      <div className="flex gap-1 flex-wrap">
        <button type="button" className="rim-btn-steel" onClick={()=>{const held=hold();select(held.map(p=>p.id));run('Tap an enemy to focus fire or a tile to move')}}>Hold Here</button>
        <DefenseStatus state={s} refresh={refresh}/>
        <RescueControls state={s} refresh={refresh} toast={toast} showReserve={reserve}/>
      </div>
    </div>}
  </section>
}
