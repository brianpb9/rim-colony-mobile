import { useState } from 'react';
import { BookOpen, ChevronRight, HandCoins, Flame } from 'lucide-react';
import type {GameState} from '../game/types';
import { SECONDS_PER_DAY } from '../game/constants';
import { newsOf, newsTopics, type NewsCategory } from '../game/world/campNews';
import { pactBook, pendingDebt, strikeDebt } from '../game/world/protection';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';

const pages={house:0,inheritance:0,ring:1,market:1,belief:2} as const;
const pageLabels=['Households','Economy','Beliefs'];
const colors={market:'#91d4b2',house:'#f5c373',inheritance:'#cfb3ed',ring:'#ffab93',belief:'#8ed6e5'};
const panel='rounded-2xl border border-[#415459] bg-[#1c2b30] p-3 space-y-2';
export function CampStories({s,open,save}:{s:GameState;open:(page:0|1|2)=>void;save:()=>void}){
  const [topic,setTopic]=useState<NewsCategory|'all'>('all');
  const [message,setMessage]=useState('');
  const items=newsOf(s)?.entries??[];
  const view=items.filter(n=>topic==='all'||topic===n.category);
  const book=pactBook(s),debt=pendingDebt(s),oath=book?.vigil;
  const pawn=(id?:string)=>s.pawns.find(p=>p.id===id);
  const name=(id?:string)=>pawn(id)?.name??'A former resident';
  const hours=(t:number)=>Math.ceil(Math.max(0,t-s.gameTime)*24/SECONDS_PER_DAY);
  return <div className="space-y-3" data-testid="camp-stories">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <h3 className="flex gap-2 items-center font-bold text-base text-[#f8cb86]"><BookOpen size={17}/> Camp stories</h3>
      <select value={topic} aria-label="Filter camp stories" onChange={e=>setTopic(e.target.value as NewsCategory|'all')}
        className="min-h-11 min-w-0 max-w-full bg-[#19262B] rounded-xl px-2 border border-[#496269]">
        <option value="all">All stories</option>
        {Object.entries(newsTopics).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <p className="text-xs text-[#b7cbcd]">You see private dealings here. Residents learn about them through encounters.</p>
    {debt&&<section className={panel+' border-[#c88b68]'}>
      <h4 className="flex items-center gap-2 font-bold text-[#ffbe99]"><HandCoins size={17}/> {debt.fee?'A dangerous loan':'A private loan'}</h4>
      <p><b>{name(debt.worker)}</b> owes {name(debt.lender)} {debt.sum} silver{debt.fee?' plus a 1 silver fee':''}. {s.gameTime<debt.due?'Due in '+hours(debt.due)+'h.':'Overdue.'}</p>
      {debt.runner&&<p>{name(debt.runner)} was offered the fee to collect.</p>}
      <p className="text-xs text-[#d2dddf]">{debt.warned?'Pressure slows optional work by 10%. ':''}A rescue or treatment can settle this when they meet. Cancelling leaves the money with {name(debt.worker)} and costs 5 trust with {name(debt.lender)}.</p>
      <button className="rim-btn-brass text-[13px] font-bold px-4 rounded-xl min-h-11" onClick={()=>{
        const id=debt.id;
        if(!strikeDebt(s,id)){setMessage('Terms changed. Check the latest entry.');return;}
        setMessage('Debt cancelled. No colony funds used.');save();
      }}>Cancel private debt</button>
    </section>}
    {message&&<p role="status" className="text-[#96daca]">{message}</p>}
    {oath&&<section className={panel}>
      <h4 className="flex items-center gap-2 font-bold text-[#f4c276]"><Flame size={17}/> In memory of {name(oath.lost)}</h4>
      <p>{name(oath.speaker)}{oath.member&&!oath.scar?' and '+name(oath.member):''} swore off smuggling jobs and debt collection. {hours(oath.began+3*SECONDS_PER_DAY)}h left.</p>
      {oath.scar&&<p>{name(oath.member)} refused. A grudge is growing.</p>}
      <button className="rim-btn-steel text-[13px] font-bold px-4 rounded-xl min-h-11" onClick={()=>open(2)}>Review vigil</button>
    </section>}
    {!view.length&&<p className={panel}>{items.length?'No recent entries in this category.':'No stories yet. Work draws merchants. Shared hardships can bring people together or turn them against each other.'}</p>}
    {view.map(n=>{
      const p=pawn(n.actor),q=pawn(n.other);
      const time=Math.floor(n.hour*60);
      return <article key={n.id} className={panel} data-news={n.id}>
        <div className="flex items-center gap-2">
          {p&&<div className="shrink-0"><CharacterPortraitSVG pawn={p} size={40}/></div>}
          <div className="min-w-0">
            <div className="text-[11px] uppercase font-bold tracking-wider" style={{color:colors[n.category]}}>
              Day {n.day} · {String(Math.floor(time/60)).padStart(2,'0')}:{String(time%60).padStart(2,'0')} · {newsTopics[n.category]}
            </div>
            <h4 className="font-bold text-[#fff4de]">{n.title}</h4>
          </div>
        </div>
        <p>{n.text}</p>
        <div className="flex gap-1 items-center justify-between flex-wrap">
          <span className="text-[#b8cdce] text-xs">{p?.name}{q&&p!==q?' · '+q.name:''}</span>
          <button onClick={()=>open(pages[n.category])} className="min-h-11 px-1 text-[13px] font-bold inline-flex items-center text-[#f7c783]">
            {pageLabels[pages[n.category]]}<ChevronRight size={16}/>
          </button>
        </div>
      </article>
    })}
  </div>;
}
