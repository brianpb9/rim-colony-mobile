import { useState } from 'react';
import { Check, LockKeyhole, LockKeyholeOpen, Shirt, Scissors } from 'lucide-react';
import type { GameState, Pawn } from '../game/types';
import { availableForAssignment } from '../game/character/journey';
import { getAmbientTemperature } from '../game/engine';
import { HAIR_COLORS, SKIN_TONES } from '../game/constants';
import type { StyleChoices } from '../game/character/appearance';
import {
  changeLayer, clothStock, lockLayer, renameResident, requestLayer, sewingSpots, warmth,
  changeWorkGear, isKit, kitPatterns, type KitKind, coatType, layers, patterns, orderBlock, stationIssue, sunProtection, fiberShort,
} from '../game/character/wardrobe';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import './WardrobePanel.css';

type Palette = readonly (readonly [string,string])[];
export const coatColors:Palette=[
  ['#4e6245','Forest'],['#46586b','Slate'],['#7a4c2b','Leather'],
  ['#984023','Russet'],['#d9d2c4','Linen'],['#5a4d69','Plum'],
];
const trousers:Palette=[['#454e55','Charcoal'],['#415c75','Indigo'],['#866346','Clay'],['#596347','Moss']];
const hair:Palette=HAIR_COLORS.map((color,i)=>[color,['Ink','Umber','Chestnut','Ginger','Auburn','Silver'][i]]);
const skin:Palette=SKIN_TONES.map((color,i)=>[color,['Linen','Sand','Ochre','Bronze','Walnut'][i]]);
const labels=(words:string)=>words.split(' ').map(x=>[x,x.replaceAll('_',' ').replace(/^./,ch=>ch.toUpperCase())] as const);
const options:[keyof StyleChoices,string,Palette][]=[
  ['face','Face',labels('oval square round angular heart')],
  ['skin','Skin tone',skin],
  ['hair','Hair',labels('braid ponytail tousled short_crop bun curly mohawk bald bob swept shaggy undercut')],
  ['hairColor','Hair color',hair],
  ['top','Shirt',labels('scout_tunic timber_vest work_apron medic_coat engineer_jacket frontier_duster parka')],
  ['pants','Trousers',trousers],
  ['hat','Hat',[['none','No hat'],['cap','Cloth cap'],['field','Field hat']]],
  ['accessory','Accessory',labels('none glasses bandana leather_strap earring medic_brassard')],
];
const styles:{name:string;coatTint:string;look:StyleChoices}[]=[
  {name:'Trail',coatTint:'#4e6245',look:{hat:'field',top:'scout_tunic',pants:'#866346',accessory:'bandana'}},
  {name:'Workshop',coatTint:'#46586b',look:{hat:'cap',top:'work_apron',pants:'#454e55',accessory:'leather_strap'}},
  {name:'Hearth',coatTint:'#984023',look:{hat:'none',top:'timber_vest',pants:'#596347',accessory:'none'}},
];
export function CrewStyles({crew,onStyle}:{crew:Pawn[];onStyle:(crew:Pawn[])=>void}) {
  return <details className="rf-cloth entry-surface">
    <summary>Colony style</summary>
    <p>Dress the unlocked founders together. Fine-tune each look in Life &amp; gear.</p>
    <div className="rf-cloth-actions">
      {styles.map(style=><button key={style.name} type="button" disabled={!crew.length} onClick={()=>onStyle(
        crew.map(p=>({...p,look:{...p.look,...style.look},coatTint:style.coatTint})))}>
        <span className="rf-thread" style={{background:style.coatTint}}/>{style.name}
      </button>)}
    </div>
  </details>;
}

export function StyleEditor({pawn:p,change,includeCoat=false}:{pawn:Pawn;change:(p:Pawn)=>void;includeCoat?:boolean}) {
  const [base,showBase]=useState(false);
  const sample=base?{...p,worn:undefined}:p;
  const select=(label:string,value:string|undefined,items:Palette,update:(v:string|undefined)=>void)=>
    <label key={label}>{label}
      <select aria-label={label} value={value??''} onChange={e=>update(e.target.value||undefined)}>
        <option value="">Original</option>
        {items.map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>;
  return <div className="rf-cloth rf-style">
    <div className="rf-cloth-preview">
      <CharacterPortraitSVG pawn={sample} fullBody size={91} animate={false}/>
      <div>
        <CharacterPortraitSVG pawn={sample} size={68} animate={false}/>
        <strong>{sample.name}</strong>
        {p.worn && <button type="button" onClick={()=>showBase(!base)}>{base?'Show coat':'Preview base'}</button>}
      </div>
    </div>
    <p>Base clothes and accessories are cosmetic. Only a sewn coat adds warmth.</p>
    <div className="rf-cloth-grid">
      {includeCoat && select('Coat',p.coatTint,coatColors,coatTint=>change({...p,coatTint}))}
      {options.map(([key,label,list])=>select(label,p.look?.[key],list,value=>
        change({...p,look:{...p.look,[key]:value}})))}
    </div>
  </div>;
}

export function WardrobePanel({state:s,pawn:p,onMutate}:{state:GameState;pawn:Pawn;onMutate:()=>void}) {
  const [name,setName]=useState(p.name);
  const [error,setError]=useState('');
  const [info,setInfo]=useState('');
  const w=clothStock(s);
  const unavailable=!availableForAssignment(s,p) || p.drafted || !!p.bleeding || p.mentalBreakUntil>s.gameTime;
  const sewing=s.pawns.find(q=>q.job.type==='tailor' && q.job.tailoring?.person===p.id && !q.dead);
  const repair=!!p.worn;
  const short=fiberShort(s,p.sewingRequest??(repair?'mend':'coat'));
  const update=(ok:boolean,text:string)=>{
    setInfo(ok?text:'This order is no longer available.');
    if(ok) onMutate();
  };
  const change=(next:Pawn)=>{
    p.look=next.look;
    p.coatTint=next.coatTint;
    setInfo('');
    onMutate();
  };
  const air=getAmbientTemperature(s);
  const kit=p.workGear?.kind;
  const activePattern=isKit(p.sewingRequest)?p.sewingRequest:undefined;
  const others=s.pawns.filter(q=>!q.dead && q!==p && q.faction==='colony' && q.workGear);
  const onCrew=s.pawns.filter(q=>!q.dead && q.faction==='colony' && q.worn);
  const nameFor=(id:string)=>s.pawns.find(q=>q.id===id)?.name??'a former settler';
  return <section className="rf-cloth rf-wardrobe">
    <div className="rf-cloth-head">
      <Shirt size={18}/><strong>Appearance &amp; clothing</strong>
    </div>
    <div className="rf-layer">
      <CharacterPortraitSVG pawn={p} fullBody size={68} animate={false}/>
      <div>
        <strong>{p.worn?layers[coatType(p.worn)].name+' · '+Math.ceil(p.worn.condition)+'%':'Base clothes'}</strong>
        <p>Warmth +{warmth(p)}°C · {air}°C outside</p>
        <p>{sunProtection(p)?layers.wrap.benefit:warmth(p)>0 && air+warmth(p)>=36?'Too warm outside.':p.worn?.condition===0?'Worn out. Mend for protection.':'One protective layer and one work item.'}</p>
        {p.worn && <p>Sewn by {nameFor(p.worn.maker)}</p>}
        <button type="button" aria-pressed={!!p.layerLocked} onClick={()=>{
          lockLayer(s,p,!p.layerLocked);
          update(true,p.layerLocked?'Outfit locked. Automatic changes are off.':'Automatic changes allowed during Autopilot.');
        }}>
          {p.layerLocked?<LockKeyhole size={16}/>:<LockKeyholeOpen size={16}/>}
          {p.layerLocked?'Locked · Unlock':'Auto wear · Lock'}
        </button>
      </div>
    </div>
    <details>
      <summary>Edit name &amp; appearance</summary>
      <div className="rf-naming">
        <label>Name<input aria-label="Resident name" maxLength={22} value={name} autoComplete="off" onChange={e=>{setName(e.target.value);setError('');}}/></label>
        <button type="button" disabled={name===p.name} onClick={()=>{
          if(renameResident(s,p,name)){setName(p.name);setError('');onMutate();}
          else setError('Enter a different, unused name.');
        }}><Check size={15}/>Rename</button>
      </div>
      {error && <p role="alert">{error}</p>}
      <StyleEditor key={p.id} pawn={p} change={change} includeCoat/>
      <div className="rf-cloth-actions">
        <button type="button" onClick={()=>{
          p.savedLook={look:{...p.look},coatTint:p.coatTint};
          update(true,'Saved this base look for '+p.name+'.');
        }}>Save look</button>
        <button type="button" disabled={!p.savedLook} onClick={()=>p.savedLook && change({...p,...p.savedLook})}>Restore look</button>
      </div>
    </details>
    <details>
      <summary>Work gear · {kit?kitPatterns[kit].name:(w.tools?.length??0)+' in storage'}</summary>
      <p><strong>{kit?kitPatterns[kit].name:'No work gear'}</strong> · {kit?kitPatterns[kit].benefit:'Normal work speed'}</p>
      <p>One work item per resident. Sewing uses the same cloth as coats. Finished items go to storage for you to equip.</p>
      {kit && <div className="rf-cloth-actions">
        <button type="button" aria-pressed={!!p.gearLocked} onClick={()=>{
          p.gearLocked=!p.gearLocked;
          update(true,p.gearLocked?'Work gear locked.':'Work gear unlocked.');
        }}>
          {p.gearLocked?<LockKeyhole size={15}/>:<LockKeyholeOpen size={15}/>}
          {p.gearLocked?'Unlock gear':'Lock gear'}
        </button>
        <button type="button" disabled={unavailable || p.gearLocked} onClick={()=>
          update(changeWorkGear(s,p),'Returned to storage.')}>Store gear</button>
      </div>}
      <p><b>{w.fiber} fiber · {w.cloth} cloth</b> in camp</p>
      <p>Rice yields 1 fiber, cotton yields 4. Two fiber make one cloth. Research Pattern cutting and build a sewing table for specialist gear.</p>
      {!sewingSpots(s).length && <p>Build a sewing table, dining table or campfire first.</p>}
      {unavailable && <p>Wait for a healthy, undrafted resident at camp.</p>}
      {(Object.keys(kitPatterns) as KitKind[]).map(kind=>{
        const item=kitPatterns[kind];
        const missing=fiberShort(s,kind);
        const stored=w.tools?.find(c=>c.kind===kind);
        const number=w.tools?.filter(c=>c.kind===kind).length??0;
        return <section className="rf-kit" key={kind}>
          <strong>{item.name}</strong>
          <p>{item.benefit} · {item.cloth} cloth</p>
          <p>{number} stored{stored?' · Sewn by '+nameFor(stored.maker):''}
            {missing>0?' · Need '+missing+' more fiber to sew':''}</p>
          {stationIssue(s,kind) && <p>{stationIssue(s,kind)}</p>}
          {activePattern===kind && <p role="status">{sewing?sewing.name+' · '+sewing.job.label:'Order queued'}</p>}
          <div className="rf-cloth-actions">
            {activePattern===kind?
              <button type="button" onClick={()=>update(requestLayer(s,p),'Order cancelled. Finished cloth stays in storage.')}>
                Cancel order
              </button> :
              <button type="button" disabled={!!orderBlock(s,p,kind) || !!sewing}
                onClick={()=>update(requestLayer(s,p,kind),item.name+' queued.')}>
                <Scissors size={15}/>{kind==='belt'?'Sew belt':kind==='mitts'?'Sew mitts':'Sew '+item.name.toLowerCase()}
              </button>}
            {stored && <button type="button" disabled={unavailable || p.gearLocked}
              aria-label={'Equip '+item.name} onClick={()=>update(changeWorkGear(s,p,stored.id),item.name+' equipped.')}>
              {kit?'Swap':'Equip'}
            </button>}
          </div>
        </section>;
      })}
      {others.map(q=><p key={q.id}>{q.name} · {kitPatterns[q.workGear!.kind].name}</p>)}
    </details>
    <details>
      <summary>Tailoring &amp; storage · {w.shelf.length} spare</summary>
      <p><b>{w.fiber} fiber · {w.cloth} cloth</b> in camp</p>
      <p>Rice yields 1 fiber, cotton yields 4. Two fiber make one cloth. A loom doubles weaving speed. A sewing table cuts stitch time by 25%.</p>
      <p>Patch coat · +7°C · 2 cloth. Mend · 1 cloth.</p>
      <p>Builders, growers and haulers sew when safe. A helper leaves the finished coat in storage. Mend your own coat when worn.</p>
      {sewing && <p role="status">{sewing.name} · {sewing.job.label} · {Math.floor((sewing.job.progress??0)/(sewing.job.progressMax??1)*100)}%</p>}
      {unavailable ? <p>Wait for a healthy, undrafted resident at camp.</p> :
        !sewingSpots(s).length ? <p>Build a sewing table, dining table or campfire to sew.</p> :
        short>0 && (!repair || p.worn!.condition<99) ? <p>Need {short} more fiber. A queued order waits for the harvest.</p>:null}
      <div className="rf-cloth-actions">
        {activePattern ? <p>{kitPatterns[activePattern].name} ordered. Manage it under Work gear.</p> : p.sewingRequest ? <button type="button" onClick={()=>update(requestLayer(s,p),'Order cancelled. Finished cloth stays in storage.')}>
          Cancel {p.sewingRequest==='mend'?'repair':p.sewingRequest==='coat'?'coat':patterns[p.sewingRequest].name} order
        </button> : <button type="button" disabled={unavailable || !!sewing || !!p.worn && p.worn.condition>=99}
          onClick={()=>update(requestLayer(s,p,repair?'mend':'coat'),repair?'Repair queued.':'Patch coat queued.')}>
          <Scissors size={15}/>{repair?'Mend coat':'Sew coat'}
        </button>}
        {p.worn && <button type="button" disabled={unavailable} onClick={()=>update(changeLayer(s,p),'Layer stored. Outfit locked.')}>Take off</button>}
      </div>
      {!repair && !p.sewingRequest && !sewing && <>
        <p>Quilted parka · +13°C · 4 cloth. Sun wrap · heat protection · 2 cloth.</p>
        {stationIssue(s,'parka') && <p>{stationIssue(s,'parka')}</p>}
        <div className="rf-cloth-actions">
          {(['parka','wrap'] as const).map(kind=><button type="button" key={kind} disabled={!!orderBlock(s,p,kind)}
            onClick={()=>update(requestLayer(s,p,kind),layers[kind].name+' queued.')}>{layers[kind].name}</button>)}
        </div>
      </>}
      {w.shelf.map(item=><div key={item.id} className="rf-naming">
        <p><span className="rf-thread" style={{background:item.tint}}/>{layers[coatType(item)].name} · {Math.ceil(item.condition)}% · {item.condition>0?layers[coatType(item)].benefit:"Worn out"}<br/>Made for {nameFor(item.madeFor)}</p>
        <button type="button" disabled={unavailable} onClick={()=>update(changeLayer(s,p,item.id),'Layer equipped. Outfit locked.')}>
          {p.worn?'Swap':'Wear'}
        </button>
      </div>)}
      {!!onCrew.length && <p>Worn by {onCrew.map(q=>q.name+' ('+Math.ceil(q.worn!.condition)+'%)').join(', ')}</p>}
    </details>
    {info && <p role="status">{info}</p>}
  </section>;
}
