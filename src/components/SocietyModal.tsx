import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Crown, HeartPulse, Scale, HandCoins } from 'lucide-react';
import type { GameState } from '../game/types';
import { FrontierEconomy } from './FrontierEconomy';
import { LegacyPolitics } from './LegacyPolitics';
import { Beliefs } from './Beliefs';
import { Infirmary } from './Infirmary';

const sections = [
  ['Households', Crown, LegacyPolitics],
  ['Economy', HandCoins, FrontierEconomy],
  ['Beliefs', Scale, Beliefs],
  ['Infirmary', HeartPulse, Infirmary],
] as const;

export function SocietyModal({s,save,close}:{s:GameState;save:()=>void;close:()=>void}){
  const [section,select] = useState(0);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(()=>{back.current?.focus({preventScroll:true})},[]);
  const Panel=sections[section][2];
  return <div role="dialog" aria-modal="true" aria-label="Society" onClick={e=>{if(e.target===e.currentTarget)close()}}
    className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/85 backdrop-blur-sm flex items-center justify-center">
    <section className="w-full max-w-2xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
      <header className="flex items-center gap-3 px-3 py-1.5 bg-[#11191C] shrink-0">
        <button ref={back} type="button" aria-label="Back to colony" onClick={close}
          className="shrink-0 min-h-11 px-3 rounded-xl rim-btn-steel flex gap-1 items-center font-bold text-sm">
          <ArrowLeft size={18}/> Back
        </button>
        <div className="min-w-0">
          <div className="text-[#E8AD55] uppercase tracking-widest text-[11px] font-bold">Society · Day {s.day}</div>
          <h2 className="truncate rim-display text-lg font-bold leading-tight">{s.colonyName}</h2>
        </div>
      </header>
      <nav aria-label="Society sections" className="rf-world-tabs grid grid-cols-2 sm:grid-cols-4 gap-1.5 px-2 py-1.5 bg-[#162024] shrink-0">
        {sections.map(([name,Icon],i)=><button key={name} type="button" aria-pressed={section===i} onClick={()=>select(i)}
          className={'min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1 '+(section===i?'rim-btn-brass':'rim-btn-steel text-[#c2d1d1]')}>
          <Icon size={15}/>{name}</button>)}
      </nav>
      <div key={section} data-testid="society-body" className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4 text-sm text-[#dae4e5] leading-relaxed [overflow-wrap:anywhere]">
        <Panel s={s} save={save}/>
      </div>
    </section>
  </div>
}
