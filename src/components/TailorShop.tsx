import {useState} from 'react';
import {Scissors} from 'lucide-react';
import type {GameState} from '../game/types';
import {
  changeLayer, changeWorkGear, clothStock, coatType, fiberShort, kitPatterns, layers,
  lockLayer, orderBlock, patterns, pendingSewing, requestLayer, sewingSpots, stationIssue, type Pattern,
} from '../game/character/wardrobe';
import {CharacterPortraitSVG} from './CharacterPortraitSVG';
import './WardrobePanel.css';

const catalog:[string,Pattern[]][]=[
  ['Outer layers',['coat','parka','wrap','mend']],
  ['Work gear',Object.keys(kitPatterns) as Pattern[]],
  ['Material',['weave']],
];

export function TailorShop({s,save,initial='coat'}:{s:GameState;save:()=>void;initial?:Pattern}) {
  const crew=s.pawns.filter(p=>p.faction==='colony' && !p.dead);
  const [recipient,select]=useState(crew[0]?.id);
  const [pattern,pick]=useState<Pattern>(initial);
  const [notice,say]=useState('');
  const p=crew.find(q=>q.id===recipient)??crew[0];
  const w=clothStock(s), orders=pendingSewing(s);
  const loom=sewingSpots(s,'weave').length, table=sewingSpots(s,'parka').length;
  const item=patterns[pattern];
  const issue=stationIssue(s,pattern), missing=fiberShort(s,pattern);
  const block=p ? orderBlock(s,p,pattern):'No residents at camp.';
  const time=pattern==='weave'?item.work:
    item.work*(table?.75:1)+Math.max(0,item.cloth-w.cloth)*(loom?1.25:2.5);
  const change=(ok:boolean,message:string)=>{
    say(ok?message:'This selection is no longer available. Check the order and the resident.');
    if(ok) save();
  };
  return <section className="rf-cloth rf-wardrobe rf-tailor" aria-label="Tailoring">
    <div className="rf-cloth-head"><Scissors size={19}/><strong>{w.fiber} fiber · {w.cloth} cloth</strong></div>
    <p>Harvest rice for 1 fiber or cotton for 4. Weavers turn 2 fiber into 1 cloth.</p>
    <div className="rf-tailor-stations">
      <span data-active={!!loom}>{loom?'Loom · 2× weaving':'Hand weaving'}</span>
      <span data-active={!!table}>{table?'Sewing time −25%':'Basic sewing'}</span>
    </div>
    {p && <>
      <div className="rf-layer">
        <CharacterPortraitSVG pawn={p} fullBody size={66} animate={false}/>
        <div>
          <label>Recipient<select value={p.id} onChange={e=>{select(e.target.value);say('');}}>
            {crew.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}
          </select></label>
          <p>{p.worn?layers[coatType(p.worn)].name:'Base clothes'} · {p.workGear?kitPatterns[p.workGear.kind].name:'No work gear'}</p>
        </div>
      </div>
      <label>Pattern<select value={pattern} onChange={e=>{pick(e.target.value as Pattern);say('');}}>
        {catalog.map(([title,ids])=><optgroup key={title} label={title}>
          {ids.map(id=><option key={id} value={id}>{patterns[id].name} · {id==='weave'?'2 fiber':patterns[id].cloth+' cloth'}</option>)}
        </optgroup>)}
      </select></label>
      <p><strong>{item.benefit}</strong> · {Math.round(time*10)/10}s base work</p>
      {block?<p>{block}</p>:<>
        {issue && <p>{issue} The order will wait.</p>}
        {!!missing && <p>Waiting for {missing} more fiber.</p>}
      </>}
      <button className="rf-tailor-submit" type="button" disabled={!!block}
        onClick={()=>change(requestLayer(s,p,pattern),item.name+' queued for '+p.name+'.')}>
        <Scissors size={16}/>Queue {item.name} for {p.name}
      </button>
    </>}
    {notice && <p role="status">{notice}</p>}
    <h4>Order queue · {orders.length}</h4>
    <p>One order per resident. Builders, growers and haulers take the first ready job when safe. Wearers mend their own layers.</p>
    {orders.map(q=>{
      const kind=q.sewingRequest!, worker=s.pawns.find(a=>!a.dead && a.job.type==='tailor' && a.job.tailoring?.person===q.id);
      const shortage=fiberShort(s,kind);
      return <div key={q.id} className="rf-kit">
        <strong>{patterns[kind].name} · {q.name}</strong>
        {worker ? <>
          <p>{worker.name} · {worker.path.length?'Walking to station':worker.job.label}</p>
          <progress aria-label={worker.job.label} value={worker.job.progress??0} max={worker.job.progressMax??1}/>
        </>:<p>{stationIssue(s,kind) || (shortage?'Need '+shortage+' more fiber.':'Waiting for a free worker and a safe route.')}</p>}
        <button type="button" aria-label={'Cancel '+patterns[kind].name+' for '+q.name} onClick={()=>
          change(q.sewingRequest===kind && requestLayer(s,q),'Order cancelled. Woven cloth stays in storage.')}>Cancel order</button>
      </div>;
    })}
    {p && <>
      <h4>Storage · {w.shelf.length+(w.tools?.length??0)} ready</h4>
      <p>Helpers leave finished items here. Equip one layer and one work item per resident. Changing layers cancels that resident’s layer order and locks the outfit.</p>
      <div className="rf-cloth-actions">
        {p.worn && <button type="button" onClick={()=>change(changeLayer(s,p),'Layer stored.')}>Store layer</button>}
        {p.layerLocked && <button type="button" onClick={()=>{lockLayer(s,p,false);change(true,'Automatic layering allowed.');}}>Unlock outfit</button>}
        {p.workGear && <button type="button" disabled={p.gearLocked} onClick={()=>change(changeWorkGear(s,p),'Work item stored.')}>Store gear</button>}
      </div>
      {p.gearLocked && <p>Unlock work gear in Life &amp; gear to swap items.</p>}
      {w.shelf.map(c=><div key={c.id} className="rf-naming">
        <p>{layers[coatType(c)].name} · {Math.ceil(c.condition)}%<br/>{c.condition?layers[coatType(c)].benefit:'Needs repair'}</p>
        <button type="button" onClick={()=>change(changeLayer(s,p,c.id),p.name+' put on a new layer.')}>{p.worn?'Swap':'Wear'}</button>
      </div>)}
      {w.tools?.map(c=><div key={c.id} className="rf-naming">
        <p>{kitPatterns[c.kind].name}<br/>{kitPatterns[c.kind].benefit}</p>
        <button type="button" disabled={p.gearLocked} aria-label={'Equip '+kitPatterns[c.kind].name+' on '+p.name}
          onClick={()=>change(changeWorkGear(s,p,c.id),p.name+' equipped '+kitPatterns[c.kind].name+'.')}>{p.workGear?'Swap':'Equip'}</button>
      </div>)}
    </>}
  </section>;
}
