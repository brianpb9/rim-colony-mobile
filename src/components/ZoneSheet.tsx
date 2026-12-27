import { useLayoutEffect, useRef } from 'react';
import { Eraser, Layers, MoveDiagonal, Pause, Play, Sprout, Trash2, Undo2, Warehouse, X } from 'lucide-react';
import { STRUCTURES } from '../game/constants';
import { applyToolBatch } from '../game/engine';
import type { GameState } from '../game/types';
import {
  applyZones, changeZone, reviewedCells, undoZone, zoneTargets, type Cell,
  type ZoneAction, type ZoneFilter, type ZoneReview, type ZoneTool,
} from '../game/zones';
import './ZoneSheet.css';

const tiles=(n:number)=>n+' tile'+(n===1?'':'s');
const label=(kind:'grow'|'stockpile')=>kind==='grow'?'Grow Zone':'Stockpile';

type Props = {
  state:GameState;
  review:ZoneReview;
  change:(next:ZoneReview|null)=>void;
  inspect:(point:Cell)=>void;
  complete:(message:string, tool?:ZoneTool)=>void;
};

export function ZoneSheet({state,review,change,inspect,complete}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  // A synthesized touch click can land on a brand-new dialog after the
  // canvas pointerup. Only accept presses started inside this sheet.
  const pressed=useRef(false);
  const {mode,points,filter='both',resize}=review;
  const clearTool:ZoneTool={category:'zones',zone:'clear',resize};
  const zones=zoneTargets(state,points,clearTool);
  const structures=reviewedCells(state,{mode:'structures',points}).cells;
  const count=reviewedCells(state,review).cells.length;
  const grow=zones.filter(t=>t.zone==='grow').length;
  const stock=zones.length-grow;
  const start=points[0];
  const seed=state.tiles[start.y]?.[start.x];
  const kind=seed?.zone==='grow'?'grow':'stockpile';
  const paused=Boolean(seed?.zonePolicy);
  const area=mode==='inspect'||mode==='resize';
  const rice=area && kind==='grow' && reviewedCells(state,review).cells.some(p=>
    state.tiles[p.y][p.x].natural==='crop_rice');
  const title=area ? label(kind) : mode==='structures'?'Deconstruct structures':
    mode==='choose'?'Choose a layer':'Clear Zone';
  const close=()=>change(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.scrollTop=0;
    el.querySelector('h2')?.focus({preventScroll:true});
  },[mode]);
  function update(action:ZoneAction) {
    const n=changeZone(state,start,action);
    complete((action==='activate'?'Activated ':action==='lastHarvest'?'Final harvest on ':'Paused ')+tiles(n)+'.');
  }
  function resizeTool(trim:boolean) {
    complete(trim?'Drag over this zone to trim it.':'Drag from this zone into empty tiles.',
      {category:'zones',zone:trim?'clear':kind,resize:{x:start.x,y:start.y,kind}});
  }
  function clear() {
    const n=applyZones(state,points,clearTool,filter);
    complete('Cleared '+tiles(n)+'. Structures and crops kept.');
  }
  const filterOptions:[ZoneFilter,string][]=[['both','Both'],['grow','Grow'],['stockpile','Stockpile']];
  return <dialog className="zone-sheet" ref={dialog} aria-labelledby="zone-heading"
    onPointerDownCapture={()=>{pressed.current=true;}}
    onPointerCancel={()=>{pressed.current=false;}}
    onClickCapture={e=>{
      if (e.detail>0 && !pressed.current) {e.preventDefault();e.stopPropagation();}
      pressed.current=false;
    }}
    onClick={e=>{if(e.target===e.currentTarget) close();}}
    onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}
    onCancel={e=>{e.preventDefault();close();}}>
    <section>
      <header>
        {area ? kind==='grow'?<Sprout/>:<Warehouse/> : mode==='structures'?<Trash2/>:<Layers/>}
        <h2 id="zone-heading" tabIndex={-1}>{title}</h2>
        <button type="button" aria-label="Close zone controls" onClick={close}><X/></button>
      </header>
      {mode==='inspect' && <>
        <p><strong>{tiles(count)} · {paused ? 'Paused' : 'Active'}</strong>
          {seed?.zonePolicy==='lastHarvest' && rice && ' · Harvest remaining rice once'}</p>
        <p>{kind==='grow' ? 'Pause to stop sowing. Rice keeps growing.' :
          'Pause to stop deliveries. Stored supplies stay available.'}</p>
        <div className="zone-row">
          <button type="button" onClick={()=>update(paused?'activate':'pause')}>
            {paused?<Play/>:<Pause/>}{paused?'Activate':'Pause'}
          </button>
          <button type="button" onClick={()=>change({...review,mode:'resize'})}><MoveDiagonal/>Resize</button>
        </div>
        {rice && seed.zonePolicy!=='lastHarvest' && <button type="button" onClick={()=>update('lastHarvest')}>
          <Sprout/>{paused?'Harvest remaining rice':'Pause after final harvest'}
        </button>}
        {seed?.structure && <button type="button" onClick={()=>inspect(start)}>
          Inspect {STRUCTURES[seed.structure.type].shortName}
        </button>}
        <button type="button" className="zone-clear" onClick={()=>change({mode:'clear',points:reviewedCells(state,review).cells})}>
          <Eraser/>Clear Zone
        </button>
      </>}
      {mode==='resize' && <>
        <p>Adjust only the highlighted {tiles(count)}. New tiles follow the same settings.</p>
        <div className="zone-row">
          <button type="button" onClick={()=>resizeTool(false)}>Expand</button>
          <button type="button" onClick={()=>resizeTool(true)}>Trim</button>
        </div>
      </>}
      {mode==='choose' && <>
        <p>Zones and buildings overlap. Which layer do you want to change?</p>
        <button type="button" className="zone-clear" onClick={()=>change({...review,mode:'clear'})}>
          <Layers/>Zones only · {tiles(zones.length)}
        </button>
        {structures.length>0 && <button type="button" onClick={()=>change({...review,mode:'structures'})}>
          <Trash2/>Structures only · {tiles(structures.length)}
        </button>}
      </>}
      {mode==='clear' && <>
        {grow>0 && stock>0 && <div className="zone-row" role="group" aria-label="Zone filter">
          {filterOptions.map(([id,text])=><button type="button" key={id} aria-pressed={filter===id}
            onClick={()=>change({...review,filter:id})}>{text}</button>)}
        </div>}
        <p><strong>{[filter!=='stockpile'&&grow>0&&grow+' grow',filter!=='grow'&&stock>0&&stock+' stockpile']
          .filter(Boolean).join(' · ')}</strong> · Only the highlighted zones will be removed.</p>
        <p>Keep buildings, floors, supplies and plants. The crew will leave the zoning to you.</p>
        <button type="button" disabled={!count} className="zone-clear" onClick={clear}><Eraser/>Clear {tiles(count)}</button>
      </>}
      {mode==='structures' && <>
        <p>Mark the orange structures for removal. Zones, floors and crops stay in place.</p>
        <button type="button" className="zone-danger" disabled={!count} onClick={()=>{
          const {placed}=applyToolBatch(state,structures,{category:'orders',action:'deconstruct',confirmedStructure:true});
          complete('Marked '+placed+' for deconstruction.');
        }}><Trash2/>Deconstruct {count} {count===1?'structure':'structures'}</button>
      </>}
      {mode!=='inspect' && <button type="button" className="zone-cancel" onClick={close}>Cancel</button>}
    </section>
  </dialog>;
}

export function ZoneUndo({state,complete}:Pick<Props,'state'|'complete'>) {
  return <button type="button" disabled={!state.zoneUndo?.length} onClick={()=>{
    const n=undoZone(state);
    complete('Restored the zone settings on '+tiles(n)+'.');
  }}><Undo2 aria-hidden/>Undo Zone</button>;
}
