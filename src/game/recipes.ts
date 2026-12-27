import type { GameState, Pawn } from './types';

export type Ingredient = 'rice' | 'berries' | 'meat';
export type Dish = 'standard' | 'riceBowl' | 'berryCakes' | 'stew';
export type Menu = Dish | 'auto';
type Pantry = Record<Ingredient,number>;
type Recipe = {
  name:string;
  raw:number;
  use:Partial<Pantry>;
  work:number;
  mood:number;
  fullness:number;
  comfort:number;
};
export const recipes:Record<Dish,Recipe> = {
  standard:{name:'Everyday meal',raw:2,use:{},work:2.8,mood:0,fullness:0,comfort:0},
  riceBowl:{name:'Hearth rice bowl',raw:2,use:{rice:2},work:3.1,mood:2,fullness:0,comfort:4},
  berryCakes:{name:'Berry griddlecakes',raw:3,use:{rice:1,berries:2},work:3.5,mood:4,fullness:0,comfort:0},
  stew:{name:'Hunter’s stew',raw:3,use:{rice:1,meat:2},work:3.8,mood:2,fullness:12,comfort:0},
};
export const dishes = Object.keys(recipes) as Dish[];
export const ingredients:Ingredient[]=['rice','berries','meat'];
export type KitchenOrder = { menu:Menu; target:number; paused:boolean };
export type Kitchen = {
  version:1;
  goods:Pantry;
  raw:number;
  meals:number;
  order?:KitchenOrder;
  latest?:{name:string;dish:Dish;day:number};
  served?:{name:string;dish:Dish;day:number};
};
const stock=(n:number)=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
const validDish=(v:unknown):v is Dish=>dishes.includes(v as Dish);
const empty=():Pantry=>({rice:0,berries:0,meat:0});
const total=(p:Pantry)=>p.rice+p.berries+p.meat;

function take(goods:Pantry,n:number) {
  for (const type of ingredients) {
    const used=Math.min(goods[type],n);
    goods[type]-=used;
    n-=used;
    if (!n) break;
  }
}

/** Counts are labels on the existing raw_food inventory. Anonymous cargo,
 * gifts and starting supplies can make everyday meals only. */
export function pantry(s:GameState) {
  const k=s.kitchen;
  const goods=empty();
  if (k?.version===1) {
    const raw=stock(s.resources.raw_food);
    for (const type of ingredients) goods[type]=stock(k.goods?.[type]);
    take(goods,Math.max(0,total(goods)-raw,stock(k.raw)-raw));
  }
  return goods;
}

function kitchen(s:GameState) {
  return s.kitchen??={version:1,goods:empty(),raw:stock(s.resources.raw_food),meals:stock(s.resources.meal)};
}

// Unclassified withdrawals retire ingredient labels and prepared specials
// conservatively. Restocking the ledger cannot revive their bonuses.
export function settleKitchen(s:GameState,rawSpent=0,mealsSpent=0) {
  const k=s.kitchen;
  if (!k) return;
  const raw=stock(s.resources.raw_food),meals=stock(s.resources.meal);
  const delta=stock(k.raw)-raw;
  k.goods=pantry(s);
  take(k.goods,Math.max(0,Math.ceil(rawSpent)-Math.max(0,delta)));
  let lost=Math.max(0,stock(k.meals)-meals,Math.ceil(mealsSpent));
  if (lost && s.campLife?.meals) {
    const {meals:receipts,arc}=s.campLife;
    const held=arc && (arc.stage==='decide' || arc.stage==='deliver')
      ? receipts.find(m=>m.cook===arc.cook && m.when>=(arc.asked??0)):undefined;
    while (lost>0) {
      const i=receipts.findIndex(m=>m.dish && (m!==held || !meals));
      if (i<0) break;
      receipts.splice(i,1);
      lost--;
    }
  }
  k.raw=raw;
  k.meals=meals;
}

export function gatherIngredient(s:GameState,type:Ingredient,amount:number) {
  if (!Number.isSafeInteger(amount)||amount<=0) return;
  const k=kitchen(s);
  settleKitchen(s);
  s.resources.raw_food+=amount;
  k.goods[type]+=amount;
  k.raw=stock(s.resources.raw_food);
}

export function mealTarget(s:GameState) {
  return Math.max(8,s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length*5);
}

export function storyCook(s:GameState,p:Pawn) {
  return s.campLife?.arc?.stage==='cooking' && s.campLife.arc.cook===p.id;
}

export function setKitchenOrder(s:GameState,order:KitchenOrder|null) {
  if (order && (!(order.menu==='auto'||validDish(order.menu)) || !Number.isSafeInteger(order.target) ||
      order.target<1 || order.target>100 || typeof order.paused!=='boolean')) return false;
  if (!order && !s.kitchen?.order) return false;
  const k=kitchen(s);
  if (order) k.order={...order};
  else delete k.order;
  // No ingredient is debited until the final work tick. Leave the special
  // Last Meal scenario's promised serving and any medical job alone.
  for (const p of s.pawns) if (p.job.type==='cook' && !storyCook(s,p)) {
    p.job={type:'idle',label:'Kitchen orders changed'};
    p.path=[];
  }
  return true;
}

export function restoreKitchen(s:GameState) {
  const k=s.kitchen;
  if (!k) return;
  if (k.version!==1 || !k.goods) {delete s.kitchen;return;}
  const order=k.order;
  if (order && (!(order.menu==='auto'||validDish(order.menu)) || !Number.isSafeInteger(order.target) ||
    order.target<1 || order.target>100 || typeof order.paused!=='boolean')) delete k.order;
  for(const key of ['latest','served'] as const) {
    const entry=k[key];
    if (entry && (!validDish(entry.dish)||typeof entry.name!=='string'||!Number.isFinite(entry.day))) delete k[key];
  }
  settleKitchen(s);
}

function fits(dish:Dish,raw:number,goods:Pantry) {
  const recipe=recipes[dish];
  return raw>=recipe.raw && ingredients.every(id=>goods[id]>=(recipe.use[id]??0));
}

export function kitchenPlan(s:GameState) {
  const order=s.kitchen?.order;
  const goods=pantry(s);
  let raw=stock(s.resources.raw_food);
  let waiting=0;
  // Each live assignment reserves capacity at one kitchen and one portion
  // of this same inventory. Interrupted jobs release claims automatically.
  for (const p of s.pawns) {
    if (p.job.type!=='cook'||p.faction!=='colony'||p.dead||p.downed||p.awayOnExpeditionId) continue;
    const recipe=validDish(p.job.dish)?recipes[p.job.dish]:recipes.standard;
    if (p.job.dish && p.job.dish!=='standard') {
      for (const type of ingredients) goods[type]=Math.max(0,goods[type]-(recipe.use[type]??0));
    }
    raw=Math.max(0,raw-recipe.raw);
    take(goods,Math.max(0,total(goods)-raw));
    waiting++;
  }
  let dish:Dish|undefined;
  const target=order?.target??mealTarget(s);
  let why='';
  if (order?.paused) why='Cooking is paused.';
  else if (s.resources.meal>=target) why='Target reached. Cooking resumes when a meal is used.';
  else if (s.resources.meal+waiting>=target) why='The last serving is underway.';
  else if (order?.menu==='auto') {
    // Make scarce food stretch first. Once there is a buffer, rotate through
    // dishes the crew actually has ingredients for.
    const menu:Dish[]=['riceBowl','berryCakes','stew'];
    const start=menu.indexOf(s.kitchen?.latest?.dish??'standard')+1;
    if (s.resources.meal>=2) dish=menu.slice(start).concat(menu.slice(0,start)).find(id=>fits(id,raw,goods));
    if (!dish && raw>=2) dish='standard';
    if (!dish) why='Need '+(2-raw)+' more raw food.';
  } else {
    const id=order?.menu??'standard';
    if (fits(id,raw,goods)) dish=id;
    else {
      const missing=ingredients.filter(type=>(recipes[id].use[type]??0)>goods[type])
        .map(type=>((recipes[id].use[type]??0)-goods[type])+' '+type);
      why='Need '+(missing.length ? missing.join(' and ') : 2-raw+' more raw food')+'.';
    }
  }
  return {dish,why,waiting,target};
}

export function recipeStillValid(s:GameState,p:Pawn) {
  if (!s.kitchen?.order || storyCook(s,p)) return !p.job.dish && s.resources.raw_food>=2;
  const {menu,target,paused}=s.kitchen.order;
  const dish=p.job.dish;
  return !paused && validDish(dish) && (menu==='auto'||menu===dish) &&
    s.resources.meal<target && fits(dish,s.resources.raw_food,pantry(s));
}

/** Single transaction at a working fire/stove, after labor and revalidation. */
export function finishRecipe(s:GameState,p:Pawn) {
  if (p.job.type!=='cook' || !recipeStillValid(s,p)) return false;
  const id=p.job.dish??'standard',recipe=recipes[id];
  if ((p.job.progress??0)<recipe.work) return false;
  settleKitchen(s);
  s.resources.raw_food-=recipe.raw;
  s.resources.meal+=1;
  const k=s.kitchen;
  if (k) {
    if (id!=='standard') {
      for (const type of ingredients) k.goods[type]-=recipe.use[type]??0;
    } else take(k.goods,Math.max(0,total(k.goods)-stock(s.resources.raw_food)));
    k.raw=stock(s.resources.raw_food);
    k.meals=stock(s.resources.meal);
    if (p.job.dish) k.latest={name:p.name,dish:id,day:s.day};
  }
  return true;
}

// Called after a particular receipt was eaten. The ordinary warm-meal
// thought is enhanced once, never stacked with an extra permanent buff.
export function servedDish(s:GameState,p:Pawn,dish?:Dish) {
  if (s.kitchen) s.kitchen.meals=stock(s.resources.meal);
  if (!s.kitchen || !validDish(dish) || dish==='standard') return;
  s.kitchen.served={name:p.name,dish,day:s.day};
  if (recipes[dish].comfort) p.comfort=Math.min(100,(p.comfort??70)+recipes[dish].comfort);
  return recipes[dish];
}
