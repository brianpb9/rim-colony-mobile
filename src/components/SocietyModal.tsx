import { newsOf } from '../game/world/campNews';
import { CampStories } from './CampStories';
import { CampBriefing } from './CampBriefing';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BedDouble, Crown, HeartPulse, Scale, HandCoins, Landmark } from 'lucide-react';
import type { GameState } from '../game/types';
import { FrontierEconomy } from './FrontierEconomy';
import { LegacyPolitics } from './LegacyPolitics';
import { Beliefs } from './Beliefs';
import { Infirmary } from './Infirmary';
import {
  CivicDynastyTab,
  FrontierInnSection,
  buildFrontierInnViewModel,
  welcomeInnTravellerAction,
  askGuestRoadIntelAction,
  recruitInnGuestAction,
  type FrontierInnViewModel,
} from './CivicDynastyTab';

export {
  buildFrontierInnViewModel,
  welcomeInnTravellerAction,
  askGuestRoadIntelAction,
  recruitInnGuestAction,
  type FrontierInnViewModel,
};

const sections = [
  ['Households', Crown, LegacyPolitics],
  ['Economy', HandCoins, FrontierEconomy],
  ['Beliefs', Scale, Beliefs],
  ['Infirmary', HeartPulse, Infirmary],
  ['Dynasty', Landmark, CivicDynastyTab],
] as const;

type SocietySection = 0 | 1 | 2 | 3 | 4 | 'briefing' | 'stories' | 'inn';

export function SocietyModal({s,save,close,focus,stories}:{stories?:boolean;s:GameState;save:()=>void;close:()=>void;focus:(x:number,y:number)=>void}){
  const [section,select] = useState<SocietySection>(stories?'stories':0);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(()=>{back.current?.focus({preventScroll:true})},[]);
  const nav=useRef<HTMLElement>(null);
  const Panel=typeof section==='number'?sections[section]?.[2]:undefined;
  const innVm = buildFrontierInnViewModel(s);
  function open(index:0|1|2|3){
    select(index);
    nav.current?.querySelectorAll('button')[index]?.focus({preventScroll:true});
  }
  return <div role="dialog" aria-modal="true" aria-label="Society" onClick={e=>{if(e.target===e.currentTarget)close()}}
    className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/85 backdrop-blur-sm flex items-center justify-center">
    <section className="w-full max-w-2xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
      <header className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 px-3 py-2 bg-[#11191C] shrink-0 border-b border-white/10">
        <div className="flex items-center justify-between gap-2 sm:contents">
          <button ref={back} type="button" aria-label="Back to colony" onClick={close}
            className="shrink-0 whitespace-nowrap min-h-11 px-3 rounded-xl rim-btn-steel flex gap-1 items-center font-bold text-sm">
            <ArrowLeft size={18}/> Back
          </button>
          <div className="flex items-center gap-1.5 sm:order-3 sm:ml-auto shrink-0">
            <button type="button" className={'shrink-0 whitespace-nowrap rounded-xl min-h-11 px-2.5 text-xs font-bold flex items-center gap-1 '+(section==='inn'?'rim-btn-brass':'rim-btn-steel')} aria-pressed={section==='inn'} onClick={()=>select(section==='inn'?0:'inn')}>
              <BedDouble size={14} aria-hidden="true"/>Inn{innVm.stayingCount>0?` (${innVm.stayingCount})`:''}
            </button>
            <button type="button" className={'shrink-0 whitespace-nowrap rounded-xl min-h-11 px-2.5 text-xs font-bold '+(section==='briefing'?'rim-btn-brass':'rim-btn-steel')} aria-pressed={section==='briefing'} onClick={()=>select(section==='briefing'?0:'briefing')}>Briefing</button>
          </div>
        </div>
        <div className="min-w-0 flex flex-row-reverse items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0 sm:flex-1 sm:order-2 px-0.5 sm:px-0">
          <div className="shrink-0 whitespace-nowrap text-[#E8AD55] uppercase tracking-wider text-[11px] font-bold rf-nums">Society · Day {s.day}</div>
          <h2 className="min-w-0 truncate rim-display text-base sm:text-lg font-bold leading-tight">{s.colonyName}</h2>
        </div>
      </header>
      <nav ref={nav} aria-label="Society sections" className="rf-world-tabs grid grid-cols-2 sm:grid-cols-5 gap-1.5 px-2 py-1.5 bg-[#162024] shrink-0">
        {sections.map(([name,Icon],i)=><button key={name} type="button" aria-pressed={section===i} onClick={()=>select(i as 0|1|2|3|4)}
          className={'min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1 '+(section===i?'rim-btn-brass':'rim-btn-steel text-[#c2d1d1]')}>
          <Icon size={15}/>{name}</button>)}
      </nav>
      <div key={String(section)} data-testid="society-body" className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4 text-sm text-[#dae4e5] leading-relaxed [overflow-wrap:anywhere]">
        {section!=='stories'&&(newsOf(s)?.entries?.length??0)>0&&<button type="button" onClick={()=>select('stories')}
          className="w-full rim-btn-steel text-sm font-semibold flex items-center justify-between px-3 min-h-11 rounded-xl mb-3 gap-2">
          <span>Camp stories</span><span className="text-xs text-[#f4c477] truncate">{newsOf(s)?.entries?.[0]?.title} ›</span>
        </button>}
        {section==='stories'?<CampStories s={s} save={save} open={open}/>:section==='briefing'?<CampBriefing s={s} open={open} focus={focus}/>:section==='inn'?<FrontierInnSection s={s} save={save}/>:Panel?<Panel s={s} save={save}/>:null}
      </div>
    </section>
  </div>
}
