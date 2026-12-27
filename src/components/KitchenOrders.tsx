import { pantryReport } from '../game/world/pantryCare';
import { ChefHat, ChevronDown, Minus, Pause, Play, Plus } from 'lucide-react';
import { getColonyIndex } from '../game/colonyIndex';
import { getColonyPower } from '../game/engine';
import {
  comfortNeed, dishes, ingredients, kitchenPlan, mealTarget, pantry, recipes, setKitchenOrder,
  type Dish, type KitchenOrder, type Menu,
} from '../game/recipes';
import type { GameState } from '../game/types';
import './KitchenOrders.css';

function recipeCost(dish:Dish) {
  const r=recipes[dish];
  return dish==='standard'?'2 raw food':ingredients.filter(ing=>r.use[ing]).map(ing=>r.use[ing]+' '+ing).join(' + ');
}
function effect(dish:Dish) {
  const r=recipes[dish];
  return ['+'+(6+r.mood)+' mood','+'+(74+r.fullness)+' food',r.comfort?'+'+r.comfort+' comfort':'']
    .filter(Boolean).join(' · ');
}

export function KitchenOrders({state:s,onChange,expanded=false}:{state:GameState; onChange:()=>void;expanded?:boolean}) {
  const report=pantryReport(s);
  const k=s.kitchen;
  const order=k?.order;
  const goods=pantry(s), plan=kitchenPlan(s);
  const menu=order?.menu??'standard';
  const kitchens=getColonyIndex(s).structureTiles;
  const working=(kitchens.campfire??[]).some(t=>!t.fire && t.designation!=='deconstruct') ||
    ((kitchens.stove??[]).some(t=>!t.fire && t.designation!=='deconstruct') && getColonyPower(s).powered);
  const cooks=s.pawns.filter(p=>p.faction==='colony' && !p.dead && !p.awayOnExpeditionId);
  const busy=cooks.filter(p=>!p.downed && p.job.type==='cook');
  const short=order?.paused?'Cooking is paused.':!working?'Needs a safe fire or a powered stove.':
    !cooks.some(p=>!p.downed && p.roles.cook && p.priorities?.cook!==0)?
      'No cook on duty. Check Work Priorities.':plan.why;
  const prepared=s.campLife?.meals??[];
  const priority=cooks.filter(p=>comfortNeed(s,p));
  const porridge=recipes.porridge;
  const relief=porridge.care!;
  const update=(patch:Partial<KitchenOrder>)=>{
    if(setKitchenOrder(s,{menu,target:order?.target??Math.min(100,mealTarget(s)),paused:order?.paused??false,...patch})) onChange();
  };
  const select=(value:Menu)=>{if(order?.menu!==value) update({menu:value});};
  const target=plan.target;

  return <details open={expanded||undefined} className="kitchen-orders" onToggle={e=>{
    const el=e.currentTarget;
    if (el.open && !expanded) el.scrollIntoView({block:'nearest'});
  }}>
    <summary><ChefHat aria-hidden/><strong>Kitchen orders</strong>
      <span>{order?.paused?'Paused':s.resources.meal+' / '+target}</span>
      <ChevronDown aria-hidden/></summary>
    <div className="ko-body">
      <div className="ko-stock" aria-label="Kitchen inventory">
        <span>Meals <b>{s.resources.meal}</b></span><span>Raw food <b>{s.resources.raw_food}</b></span>
        {ingredients.filter(i=>goods[i]>0||i==='meat'||i==='rice'||i==='berries').map(i=><span key={i}>{i.charAt(0).toUpperCase()+i.slice(1)} <b>{goods[i]}</b></span>)}
      </div>
      <div className="p-2 rounded-lg bg-black/20 space-y-1" aria-label="Food storage">
        <strong className="text-[#a8daca]">{report.label} · {Math.round(report.temp)}°C outside</strong>
        <p>{report.tracked} fresh-cooked · {report.soon} use soon · {report.spoiled} spoiled in total</p>
        {!!report.tracked&&<p>{Number.isFinite(report.hours)?'First expiry in about '+report.hours+'h at this temperature.':'Spoilage paused.'}</p>}
        {!!report.dirty&&<p className="text-[#f8bd77]">{report.dirty} servings from a dirty kitchen. Eat them fresh to avoid illness.</p>}
        {report.last&&<p>{report.last}</p>}
        <p>A powered cooler draws 110 W. Heat shortens shelf life. Supplies without a cook date keep their original shelf life.</p>
      </div>
      <p>Ingredients are part of raw food. Plant food crops or hunt wildlife for special dishes. Auto menu rotates recipes as ingredients arrive.</p>
      <div role="group" aria-label="Recipe" className="ko-menu">
        <button type="button" aria-pressed={menu==='auto'} onClick={()=>select('auto')}>
          <strong>Auto menu</strong>
          <span>Keep two meals ready, then rotate specials. Ember porridge is by request only.</span>
        </button>
        {dishes.map(id=>{
          const ready=prepared.filter(m=>m.dish===id).length;
          return <button type="button" key={id} className={id==='porridge'?'ko-care':undefined} aria-pressed={id===menu} onClick={()=>select(id)}>
            <strong>{recipes[id].name}{ready>0 && id!=='standard' && <em>{ready} ready</em>}</strong>
            <span>{recipeCost(id)}</span>
            <span>{effect(id)}</span>
            {id==='porridge' && <>
              <span>One bowl uses as much food as two everyday meals.</span>
              <span>First choice for wounded or grieving diners. They get +{6+porridge.mood+relief.mood} mood and +{porridge.comfort+relief.comfort} comfort in total. No healing.</span>
              <em>{priority.length?'Priority now · '+priority.map(p=>p.name).join(', '):'No priority diners right now.'}</em>
            </>}
          </button>;
        })}
      </div>
      <div className="ko-target" role="group" aria-label="Meal stock target">
        <strong>Keep in stock</strong>
        <button type="button" disabled={target<=1} aria-label="Lower meal target"
          onClick={()=>update({target:Math.min(100,target-1)})}><Minus/></button>
        <b>{target}</b>
        <button type="button" disabled={target>=100} aria-label="Raise meal target"
          onClick={()=>update({target:target+1})}><Plus/></button>
      </div>
      <div className="ko-actions">
        <button type="button" onClick={()=>update({paused:!order?.paused})}>
          {order?.paused?<><Play/>Resume cooking</>:<><Pause/>Pause cooking</>}
        </button>
        {order && <button type="button" onClick={()=>{setKitchenOrder(s,null);onChange();}}>Reset</button>}
      </div>
      <div className="ko-info" role="status">
        {s.campLife?.arc?.stage==='cooking' && <p>The promised supper will be finished first.</p>}
        {busy.slice(0,3).map(p=><p key={p.id}>{p.name} · {p.job.label}</p>)}
        {short ? <p>{short}</p> : order && plan.dish ? <p>Next dish · {recipes[plan.dish].name}</p> :
          <p>House routine · Target follows crew size.</p>}
        {k?.latest && <p>Day {k.latest.day} · {k.latest.name} cooked {recipes[k.latest.dish].name.toLowerCase()}.</p>}
        {k?.served && <p>Day {k.served.day} · {k.served.name} ate {recipes[k.served.dish].name.toLowerCase()}{k.served.care==='grief'?' while grieving':k.served.care==='injury'?' while wounded':''}.</p>}
      </div>
      {menu==='porridge' && <p>Priority is checked when eating. A wound or critical injury, health below 80%, or active grief qualifies. If only porridge is left, anyone can eat it.</p>}
      <p>Orders apply to all campfires and stoves. Changes stop unfinished batches. A specific recipe waits for its ingredients. Mood lasts 110s.</p>
    </div>
  </details>;
}
