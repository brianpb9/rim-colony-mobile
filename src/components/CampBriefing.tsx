import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, MapPin, Search, X } from 'lucide-react';
import type { GameState } from '../game/types';
import { briefingFor, filterBriefing, sections, type Section } from '../game/world/briefing';

const lenses=['now','people','watch'] as const;
type Lens=typeof lenses[number];
const names={now:'Now',people:'Crew',watch:'Watch'};
const button='min-h-11 min-w-11 rounded-xl px-2 font-bold text-[13px] flex gap-1.5 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffcf82] ';
const steel=button+'rim-btn-steel aria-disabled:opacity-45';
const hint='leading-relaxed text-xs text-[#BCCECF]';

export function CampBriefing({s,open,focus}:{s:GameState;open:(section:Section)=>void;focus:(x:number,y:number)=>void}) {
  const [lens,setLens]=useState<Lens>('now');
  const [selected,select]=useState('');
  const [search,change]=useState('');
  const [finding,find]=useState(false);
  const searchButton=useRef<HTMLButtonElement>(null);
  const nextButton=useRef<HTMLButtonElement>(null);
  const guide=useId();
  const data=briefingFor(s);
  const rows=filterBriefing(data[lens],search);
  const index=Math.max(0,rows.findIndex(row=>row.id===selected));
  const item=rows[index];
  const urgent=item?.label==='Urgent';
  const position=item?(index+1)+' of '+rows.length:'No results';
  const empty=search.trim()?'No matches. Try another name or topic.':lens==='watch'?
    'No Watch entries yet. When the crew records decisions, the latest twelve will appear here.':
    lens==='people'?'No living residents on the roster.':'No active issues in this briefing. Check Crew to see what everyone is doing.';
  const announcement=item?[names[lens],position,item.label,item.title,item.detail,item.note]
    .filter(Boolean).join('. ').replace(/([.?!])\. /g,'$1 '):empty;
  function closeSearch() {
    find(false);change('');select('');
    searchButton.current?.focus();
  }
  function move(to:number) {
    if (rows[to]) select(rows[to].id);
  }
  function keyboard(e:KeyboardEvent<HTMLElement>) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.nativeEvent.isComposing) return;
    if (e.key==='Escape' && finding) {
      e.preventDefault();e.stopPropagation();closeSearch();return;
    }
    if (e.target instanceof HTMLInputElement) return;
    const to=e.key==='ArrowLeft'||e.key==='ArrowUp'?index-1:e.key==='ArrowRight'||e.key==='ArrowDown'?index+1:
      e.key==='Home'?0:e.key==='End'?rows.length-1:undefined;
    if (to===undefined) return;
    e.preventDefault();e.stopPropagation();
    // Action buttons can disappear on the next card. Keep keyboard focus
    // inside the briefing if the user changes cards from an action.
    if (rows[to] && e.target instanceof HTMLElement && e.target.closest('article'))
      nextButton.current?.focus({preventScroll:true});
    move(to);
  }
  function locate() {
    // Resolve again at activation. Never center on a saved coordinate after a
    // departure or on a superseded project just because an old card had focus.
    const point=briefingFor(s)[lens].find(r=>r.id===item.id)?.point;
    if (point) focus(point.x,point.y);
  }
  return <section aria-label="Camp briefing" data-testid="camp-briefing" onKeyDown={keyboard} className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          <h3 className="rim-display font-bold text-xl text-[#F5EAD6]">Camp briefing</h3>
          {data.urgent>0 && <strong className="text-xs rounded-md bg-[#FF9773]/15 px-2 py-1 text-[#FFA98D]">{data.urgent} urgent</strong>}
        </div>
        <p className={hint}>{data.summary}</p>
      </div>
      <button type="button" aria-expanded={finding} ref={searchButton}
        className={steel+' shrink-0'} aria-label={finding?'Close search':'Search briefing'}
        onClick={()=>finding?closeSearch():find(true)}>{finding?<X size={18}/>:<Search size={18}/>}</button>
    </div>
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Briefing views">
      {lenses.map(l=><button type="button" key={l} className={lens===l?button+'rim-btn-brass':steel}
        aria-pressed={lens===l} onClick={()=>{setLens(l);select('');change('');}}>
        {names[l]} {data[l].length}
      </button>)}
    </div>
    {finding && <input type="search" autoFocus autoComplete="off" aria-label={'Search '+names[lens]} placeholder="Name, event or topic"
      value={search} className="rounded-xl px-3 w-full min-h-11 text-base bg-[#0F191C] border border-[#688589]"
      onChange={e=>{change(e.target.value);select('');}}/>}
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>
    {!item ? <p className="bg-[#131E22] p-3.5 rounded-xl border border-white/10">{empty}</p> :
      <div className="bg-[#111B1F] rounded-2xl border border-white/10 overflow-hidden">
        <div className="flex items-center justify-between gap-1 bg-[#203137] p-1.5">
          <button type="button" className={steel} aria-label="Previous item" aria-describedby={guide}
            aria-disabled={index===0} onClick={()=>move(index-1)}><ArrowLeft size={18}/></button>
          <span className="text-sm font-bold rf-nums" data-testid="brief-position">{position}</span>
          <button type="button" ref={nextButton} className={steel} aria-label="Next item" aria-describedby={guide}
            aria-disabled={index===rows.length-1} onClick={()=>move(index+1)}><ArrowRight size={18}/></button>
        </div>
        <article className="p-3.5 space-y-2" data-testid="brief-item">
          <div className="flex items-center flex-wrap justify-between gap-1">
            <strong className={'font-bold text-xs uppercase tracking-wide '+(urgent?'text-[#FFA989]':'text-[#99DCE3]')}>{item.label}</strong>
            {item.point && <span className={hint}>Tile {Math.floor(item.point.x)}, {Math.floor(item.point.y)}</span>}
          </div>
          <h4 className="font-bold text-base leading-snug text-[#FFE0AC]">{item.title}</h4>
          <p>{item.detail}</p>
          {item.note && <p className="text-[13px] leading-relaxed text-[#BAD0D2]">{item.note}</p>}
          {(item.section!=null || item.point) && <div className="flex flex-wrap items-center gap-2 pt-1">
            {item.section!=null && <button type="button" className={button+'rim-btn-brass flex-auto'}
              onClick={()=>open(item.section!)}>Open {sections[item.section]}<ChevronRight size={15}/></button>}
            {item.point && <button type="button" className={steel+' flex-auto'} onClick={locate}>
              <MapPin size={15} className="shrink-0"/>{item.point.label}
            </button>}
          </div>}
        </article>
      </div>}
    <p className={hint} id={guide}>Use the arrows to browse. Home and End jump to the first and last items.</p>
  </section>;
}
