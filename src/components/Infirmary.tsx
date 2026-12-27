import {foodCase} from '../game/world/pantryCare';
import { useState } from 'react';
import { BedSingle, HeartPulse } from 'lucide-react';
import { recovering } from '../game/ai/rescue';
import { getColonyIndex } from '../game/colonyIndex';
import { canApplyAidNow, useFieldMedkit } from '../game/engine';
import type { GameState } from '../game/types';
import { canAskForBed, infirmaryView, limbName, requestMedicalRest, woundTriage } from '../game/world/infirmary';

const card='rounded-xl bg-[#101b1f] border border-[#36494f] p-3 space-y-2';
const hint='text-xs leading-relaxed text-[#b9cccf]';
const row='flex flex-wrap items-center justify-between gap-2';
const button='min-h-11 px-3 py-2 rounded-xl text-xs font-bold flex-auto disabled:opacity-45 ';
const stages=['Well','Recovering','Needs care','Infection','Downed','Bleeding','Critical'];

export function Infirmary({s,save}:{s:GameState;save:()=>void}) {
  const [message,setMessage]=useState('');
  const patients=woundTriage(s);
  const diners=s.pawns.filter(p=>!p.dead&&p.faction==='colony'&&!p.awayOnExpeditionId&&foodCase(s,p));
  const {notes}=infirmaryView(s);
  const beds=(getColonyIndex(s).structureTiles.med_bed??[]).filter(t=>!t.fire && t.designation!=='deconstruct' && (t.structure?.hp??0)>0);
  const away=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&p.awayOnExpeditionId).length;
  return <div className="space-y-3">
    <div className={row}>
      <h3 className="rim-display text-xl font-bold">Triage · {patients.length}</h3>
      <span className="text-[#f5c779] font-semibold">{s.resources.medicine} medicine · {beds.length} med beds</span>
    </div>
    {!!away && <p className={hint}>{away} away. Wound checks resume on return.</p>}
    {diners.map(pawn=>{
      const i=foodCase(s,pawn);
      return i?<p key={pawn.id} className="text-[#fcc275]">{pawn.name} · {i.phase} after a meal · {i.left}h left. Rest prevents fatigue.</p>:null;
    })}
    {!patients.length && !diners.length && <div className={card}>
      <p className="text-[#98dfb8] font-semibold">No patients at camp</p>
      <p>Keep a clear route to a medical bed. Wounded residents need to reach it before it helps.</p>
    </div>}
    {message && <p className="text-xs text-[#f5c779]" role="status">{message}</p>}
    {patients.map(({p,risk,wounds,bed,rest,dirty})=>{
      const reason=!(s.resources.medicine>=1)?'Out of medicine.':
        recovering(s,p)?'Already stabilized.':
        p.hp>=p.maxHp && !p.bleeding && !p.downed && !p.illness?'No field aid needed.':
        !canApplyAidNow(s,p)?'Field aid unavailable during this pause or decision.':'';
      return <section key={p.id} className={card}>
        <div className={row}>
          <h4 className="font-bold text-base text-[#f7e6bd]">{p.name}</h4>
          <span className={risk>=4?'text-red-300 font-bold':'text-[#f5c779]'}>{stages[risk]}</span>
        </div>
        <div className={row+' '+hint}>
          <span>{Math.ceil(p.hp)} / {p.maxHp} HP{p.bleeding>0?' · Losing '+p.bleeding.toFixed(2)+' HP/s':''}</span>
          <span>{bed?'In medical bed':rest?'Resting':'Awake'}{dirty?' · Dirty floor':''}</span>
        </div>
        {p.illness && <p>{p.illness.name} · Immunity {Math.round(p.illness.immunity*100)}%</p>}
        {wounds.map(({slot,part,w,open})=><div className="rounded-lg p-2 bg-[#1b2c32]" key={slot}>
          <p className="capitalize font-semibold">{limbName(slot)} · {part.status}</p>
          <p className={hint}>{part.treated?'Treated'+(part.treatedBy?' by '+part.treatedBy:''):open?'Open wound':'Closed wound'}
            {part.scarred?' · Scar':''}</p>
          {w?.settled?<p className={hint}>{w.settled==='scar'?'Infection cleared with scarring.':'Infection cleared.'}</p>:
            part.infected?<div className="space-y-1 mt-1">
              {([['Infection',w?.severity??20,'bg-[#c47355]'],['Immunity',w?.immunity??0,'bg-[#65bea2]']] as const).map(([label,pct,color])=>
                <div key={label}>
                  <p className="text-xs">{label} {pct}%</p>
                  <div className="mt-1 h-1.5 w-full rounded bg-black/40 overflow-hidden"><div className={color+' h-full'} style={{width:pct+'%'}}/></div>
                </div>)}
            </div>:open?<p className={hint}>Exposure {w?.exposure??0} / 60</p>:null}
        </div>)}
        <div className={row}>
          <button type="button" className={button+'rim-btn-brass'} disabled={!!reason} onClick={()=>{
            if(useFieldMedkit(s,p.id)) {setMessage(p.name+' stabilized. Spent 1 medicine.');save();}
            else setMessage('Field aid unavailable. Medicine kept.');
          }}><HeartPulse size={15} className="inline mr-1"/>Use 1 medicine</button>
          <button type="button" className={button+'rim-btn-steel'} disabled={!beds.length||!canAskForBed(s,p)} onClick={()=>{
            if(requestMedicalRest(s,p.id)) {setMessage('Medical bed reserved for '+p.name+'.');save();}
            else setMessage('No available medical bed within reach.');
          }}><BedSingle size={15} className="inline mr-1"/>Request bed</button>
        </div>
        {reason && <p className={hint}>{reason}</p>}
        {!bed && !canAskForBed(s,p) && <p className={hint}>Only idle, mobile residents without active bleeding can take a bed on request.</p>}
      </section>;
    })}
    <section className={card}>
      <h4 className="font-bold text-[#f7e6bd]">Wound watch</h4>
      <p className={hint}>Serious open arm or leg wounds collect exposure hourly. Dirty floors speed it up. At 60, infection begins. Field aid stops bleeding and treats wounds. It costs 1 medicine.</p>
      <p className={hint}>Treatment and rest help immunity, especially in a medical bed. Infection costs 3 mood and drains rest while awake. If infection reaches 100 before immunity, a scar remains and soreness costs 6 mood for 12 hours.</p>
    </section>
    {!!notes.length && <section className={card}>
      <h4 className="font-bold text-[#f7e6bd]">Care notes</h4>
      {notes.map((text,i)=><p key={i} className={hint}>{text}</p>)}
    </section>}
  </div>;
}
