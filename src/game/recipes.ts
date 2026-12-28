import { serveSoon } from './world/pantryCare';
import {
  evaluateKitchenCleanliness,
  planStaleIngredientRescue,
  recommendNutritiousDish,
  recordServedNutritionQuiet,
  type KitchenCleanlinessEval,
  type StaleIngredientRescuePlan,
} from './production/nutrition';
import type { GameState, Pawn, Tile } from './types';

export type Ingredient = 'rice' | 'berries' | 'meat' | 'beans' | 'potato' | 'maize' | 'wheat' | 'barley' | 'tomato' | 'squash' | 'sweetpotato';
export type Dish = 'standard' | 'riceBowl' | 'berryCakes' | 'stew' | 'porridge' | 'soup' | 'baked' | 'cakes' | 'flatbread' | 'broth' | 'roast' | 'mash' | 'chili' | 'skewer' | 'venison' | 'feast';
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
  care?:{mood:number;comfort:number};
};
export const recipes:Record<Dish,Recipe> = {
  soup:{name:'Bean pot',raw:2,use:{'beans': 2},work:3.2,mood:2,fullness:7,comfort:2},
  baked:{name:'Ash-baked potato',raw:2,use:{'potato': 2},work:3.2,mood:1,fullness:8,comfort:1},
  cakes:{name:'Maize cakes',raw:2,use:{'maize': 2},work:3.2,mood:3,fullness:2,comfort:0},
  flatbread:{name:'Skillet flatbread',raw:2,use:{'wheat': 2},work:3.2,mood:2,fullness:5,comfort:1},
  broth:{name:'Barley broth',raw:2,use:{'barley': 2},work:3.2,mood:1,fullness:4,comfort:4},
  roast:{name:'Roast squash',raw:2,use:{'squash': 2},work:3.2,mood:2,fullness:5,comfort:3},
  mash:{name:'Honeyroot mash',raw:2,use:{'sweetpotato': 2},work:3.2,mood:3,fullness:6,comfort:1},
  chili:{name:'Red valley chili',raw:3,use:{'tomato': 1, 'beans': 1, 'meat': 1},work:3.9,mood:5,fullness:13,comfort:3},
  skewer:{name:'Fireside skewers',raw:3,use:{'meat': 2, 'tomato': 1},work:3.9,mood:4,fullness:10,comfort:1},
  venison:{name:'Peppered roast',raw:2,use:{'meat': 2},work:3.2,mood:1,fullness:10,comfort:0},
  feast:{name:'Harvest feast',raw:4,use:{'wheat': 1, 'meat': 1, 'squash': 1, 'tomato': 1},work:4.6,mood:7,fullness:15,comfort:5},
  standard:{name:'Everyday meal',raw:2,use:{},work:2.8,mood:0,fullness:0,comfort:0},
  riceBowl:{name:'Hearth rice bowl',raw:2,use:{rice:2},work:3.1,mood:2,fullness:0,comfort:4},
  berryCakes:{name:'Berry griddlecakes',raw:3,use:{rice:1,berries:2},work:3.5,mood:4,fullness:0,comfort:0},
  stew:{name:'Hunter’s stew',raw:3,use:{rice:1,meat:2},work:3.8,mood:2,fullness:12,comfort:0},
  porridge:{name:'Ember porridge',raw:4,use:{rice:2,berries:2},work:4.1,mood:1,fullness:0,comfort:3,
    care:{mood:6,comfort:8}},
};
export const dishes:Dish[] = ['standard','riceBowl','berryCakes','stew','porridge','soup','baked','cakes','flatbread','broth','roast','mash','chili','skewer','venison','feast'];
export const ingredients:Ingredient[]=['rice','berries','meat','beans','potato','maize','wheat','barley','tomato','squash','sweetpotato'];
export type KitchenOrder = { menu:Menu; target:number; paused:boolean };
export type Kitchen = {
  version:1;
  goods:Pantry;
  raw:number;
  meals:number;
  order?:KitchenOrder;
  latest?:{name:string;dish:Dish;day:number};
  served?:{name:string;dish:Dish;day:number;care?:'grief'|'injury'};
};
const stock=(n:number)=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
const validDish=(v:unknown):v is Dish=>dishes.includes(v as Dish);
const empty=():Pantry=>({rice:0,berries:0,meat:0,beans:0,potato:0,maize:0,wheat:0,barley:0,tomato:0,squash:0,sweetpotato:0});
const total=(p:Pantry)=>ingredients.reduce((n,key)=>n+p[key],0);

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

export const BULK_COOK_BATCH = 4;
export const BULK_COOK_RAW_COST = 8; // strictly 4 * 2 raw_food -> 4 meals, ZERO free food
export const BULK_COOK_WORK_MULT = 2.2;

export function isBulkCookJob(p: Pawn): boolean {
  return p.job.type === 'cook' && p.job.batch === BULK_COOK_BATCH && !p.job.dish;
}

export function activeCookReservations(s: GameState, excludePawnId?: string): { reservedRaw: number; incomingMeals: number } {
  let reservedRaw = 0;
  let incomingMeals = 0;
  for (const p of s.pawns) {
    if (p.id === excludePawnId) continue;
    if (p.job.type !== 'cook' || p.faction !== 'colony' || p.dead || p.downed || p.awayOnExpeditionId) continue;
    if (isBulkCookJob(p)) {
      reservedRaw += BULK_COOK_RAW_COST;
      incomingMeals += BULK_COOK_BATCH;
    } else {
      const recipe = validDish(p.job.dish) ? recipes[p.job.dish] : recipes.standard;
      reservedRaw += recipe.raw;
      incomingMeals += 1;
    }
  }
  return { reservedRaw, incomingMeals };
}

export function mealTarget(s:GameState) {
  const colonists=s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length;
  // Preserve 3-colonist manual-mode buffer (colonists*5 / colonists*10) while scaling
  // growing colonies (4+ colonists) and Autopilot colonies smoothly up to 6..12 meals/colonist.
  const scaled=colonists>=4 || Boolean(s.autopilot?.enabled);
  if (!scaled) {
    const base=Math.max(8,colonists*5);
    if (s.resources.raw_food>=36 && s.day>=3) {
      return Math.max(base,Math.min(45,colonists*10));
    }
    return base;
  }
  const base=Math.max(10,colonists*6);
  if (s.resources.raw_food>=28 && s.day>=2) {
    return Math.max(base,Math.min(72,colonists*12));
  }
  return base;
}

export function canBulkCookAtStove(s: GameState, kitchenTile: Tile | undefined, pawn?: Pawn): boolean {
  if (kitchenTile?.structure?.type !== 'stove') return false;
  if (pawn && storyCook(s, pawn)) return false;
  const order = s.kitchen?.order;
  if (order) {
    if (order.paused) return false;
    // Any explicit single-dish kitchen order overrides bulk cooking.
    if (order.menu !== 'auto' && order.menu !== 'standard') return false;
  }
  const target = order?.target ?? mealTarget(s);
  const { reservedRaw, incomingMeals } = activeCookReservations(s, pawn?.id);
  const availableRaw = Math.floor(s.resources.raw_food) - reservedRaw;
  const remainingNeed = target - (s.resources.meal + incomingMeals);
  return availableRaw >= BULK_COOK_RAW_COST && remainingNeed >= BULK_COOK_BATCH;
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
  if (k.served && (k.served.dish!=='porridge' || !['grief','injury'].includes(k.served.care??''))) delete k.served.care;
  settleKitchen(s);
}

function fits(dish:Dish,raw:number,goods:Pantry) {
  const recipe=recipes[dish];
  return raw>=recipe.raw && ingredients.every(id=>goods[id]>=(recipe.use[id]??0));
}

export function autoSurplusDish(s:GameState):Dish|undefined {
  if (s.kitchen?.order || s.kitchen?.version!==1) return undefined;
  const target=mealTarget(s);
  if (s.resources.raw_food<36 || s.resources.meal<4 || s.resources.meal>=target) return undefined;
  const goods=pantry(s);
  let raw=stock(s.resources.raw_food);
  let waiting=0;
  for (const p of s.pawns) {
    if (p.job.type!=='cook'||p.faction!=='colony'||p.dead||p.downed||p.awayOnExpeditionId) continue;
    if (isBulkCookJob(p)) {
      raw=Math.max(0,raw-BULK_COOK_RAW_COST);
      take(goods,Math.max(0,total(goods)-raw));
      waiting+=BULK_COOK_BATCH;
      continue;
    }
    const recipe=validDish(p.job.dish)?recipes[p.job.dish]:recipes.standard;
    if (p.job.dish && p.job.dish!=='standard') {
      for (const type of ingredients) goods[type]=Math.max(0,goods[type]-(recipe.use[type]??0));
    }
    raw=Math.max(0,raw-recipe.raw);
    take(goods,Math.max(0,total(goods)-raw));
    waiting++;
  }
  if (s.resources.meal+waiting>=target) return undefined;
  const heartyMenu:Dish[]=['feast','chili','stew','skewer','berryCakes','flatbread','riceBowl','soup','baked','cakes','broth','roast','mash','venison'];
  const last=s.kitchen.latest?.dish;
  const start=last ? (heartyMenu.indexOf(last)+1)%heartyMenu.length : 0;
  return heartyMenu.slice(start).concat(heartyMenu.slice(0,start)).find(id=>fits(id,raw,goods));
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
    if (isBulkCookJob(p)) {
      raw=Math.max(0,raw-BULK_COOK_RAW_COST);
      take(goods,Math.max(0,total(goods)-raw));
      waiting+=BULK_COOK_BATCH;
      continue;
    }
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
    const menu:Dish[]=['riceBowl','berryCakes','stew','soup','baked','cakes','flatbread','broth','roast','mash','chili','skewer','venison','feast'];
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

// Track tick progress for Bulk Cook x4 jobs so engine.ts's fixed recipes.standard.work
// threshold requires ~2.2x real cooking labor without negative progress or modifying engine.ts.
const bulkCookLastProgress = new WeakMap<object, number>();

function isBulkCookStillValid(s: GameState, p: Pawn): boolean {
  if (storyCook(s, p)) return false;
  const order = s.kitchen?.order;
  if (order && (order.paused || (order.menu !== 'auto' && order.menu !== 'standard'))) return false;
  const target = order?.target ?? mealTarget(s);
  return s.resources.raw_food >= BULK_COOK_RAW_COST && s.resources.meal < target;
}

export function recipeStillValid(s:GameState,p:Pawn) {
  if (isBulkCookJob(p)) {
    if (!isBulkCookStillValid(s, p)) return false;
    const cur = p.job.progress ?? 0;
    const prev = bulkCookLastProgress.get(p.job);
    if (prev !== undefined && cur < recipes.standard.work) {
      const inc = cur - prev;
      if (inc > 0 && inc < 0.8) {
        const scaled = prev + inc / BULK_COOK_WORK_MULT;
        p.job.progress = scaled;
        bulkCookLastProgress.set(p.job, scaled);
        return true;
      }
    }
    bulkCookLastProgress.set(p.job, cur);
    return true;
  }
  if (!s.kitchen?.order || storyCook(s,p)) {
    if (!p.job.dish) return s.resources.raw_food>=2;
    return !storyCook(s,p) && validDish(p.job.dish) && !recipes[p.job.dish].care &&
      s.resources.meal<mealTarget(s) && fits(p.job.dish,s.resources.raw_food,pantry(s));
  }
  const {menu,target,paused}=s.kitchen.order;
  const dish=p.job.dish;
  return !paused && validDish(dish) && (menu===dish || (menu==='auto' && !recipes[dish].care)) &&
    s.resources.meal<target && fits(dish,s.resources.raw_food,pantry(s));
}

/** Single transaction at a working fire/stove, after labor and revalidation. */
export function finishRecipe(s:GameState,p:Pawn) {
  if (p.job.type!=='cook') return false;
  if (isBulkCookJob(p)) {
    if (!isBulkCookStillValid(s, p)) return false;
    if ((p.job.progress ?? 0) < recipes.standard.work) return false;
    if (s.resources.raw_food < BULK_COOK_RAW_COST) return false;
    settleKitchen(s);
    s.resources.raw_food -= BULK_COOK_RAW_COST;
    s.resources.meal += BULK_COOK_BATCH;
    // engine.ts credits +1 mealsCooked right after finishRecipe; add the remaining 3 here.
    s.stats.mealsCooked += BULK_COOK_BATCH - 1;
    if (p.lifeStats) p.lifeStats.mealsCooked += BULK_COOK_BATCH - 1;
    const k = s.kitchen;
    if (k) {
      take(k.goods, Math.max(0, total(k.goods) - stock(s.resources.raw_food)));
      k.raw = stock(s.resources.raw_food);
      k.meals = stock(s.resources.meal);
    }
    return true;
  }
  if (!recipeStillValid(s,p)) return false;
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

// Check the diner at the time of eating. Earlier distress, the cook's
// condition, and a finished order alone grant no relief.
export function comfortNeed(s:GameState,p:Pawn) {
  if (p.faction!=='colony' || p.dead || p.downed || p.awayOnExpeditionId) return;
  if ((p.mourning?.until??0)>s.gameTime ||
      p.memories?.some(m=>(m.kind==='grief' || m.kind==='witnessed_death') &&
        m.moodDelta<0 && m.expiresAt>s.gameTime) ||
      p.thoughts.some(t=>t.id==='colonist_died' && t.moodDelta<0 && t.expiresAt>s.gameTime)) return 'grief';
  if (p.hp<p.maxHp*.8 || Object.values(p.bodyParts??{}).some(part=>
      part.status==='wounded' || part.status==='critical')) return 'injury';
}

type Serving = NonNullable<GameState['campLife']>['meals'][number];

// Called after one meal has been debited. Preserve anonymous supplies and
// Last Meal reservations. Never leave a hungry diner without a serving.
export function servingIndex(s:GameState,eater:Pawn,meals:Serving[],available:(m:Serving)=>boolean) {
  const perishables=serveSoon(s,eater,meals,available);
  if(perishables!==undefined)return perishables;
  const anonymous=s.resources.meal>=meals.length;
  if (s.kitchen && meals.some(m=>m.dish==='porridge')) {
    const needsCare=!!comfortNeed(s,eater);
    if (anonymous && !needsCare) return -1;
    const first=meals.findIndex(m=>available(m) && (m.dish==='porridge')===needsCare);
    if (first>=0) return first;
  }
  return anonymous ? -1 : meals.findIndex(available);
}

// Only the selected receipt can improve the existing, non-stacking meal thought.
export function servedDish(s:GameState,p:Pawn,dish?:Dish) {
  if (!s.kitchen) return;
  const meals=stock(s.resources.meal);
  const debited=s.kitchen.meals===meals+1;
  s.kitchen.meals=meals;
  if (!debited || !validDish(dish) || dish==='standard') return;
  const recipe=recipes[dish];
  const care=recipe.care && comfortNeed(s,p);
  s.kitchen.served={name:p.name,dish,day:s.day,...(care?{care}:{})};
  const served=care && recipe.care ? {...recipe,
    name:recipe.name+(care==='grief'?' while grieving':' while wounded'),
    mood:recipe.mood+recipe.care.mood,comfort:recipe.comfort+recipe.care.comfort} : recipe;
  if (served.comfort) p.comfort=Math.min(100,(p.comfort??70)+served.comfort);
  recordServedNutritionQuiet(s,p,dish);
  return served;
}

/**
 * Evaluate kitchen cleanliness & food-poisoning threshold around a cooking station.
 */
export function kitchenCleanlinessRisk(s: GameState, kitchenTile?: Tile): KitchenCleanlinessEval {
  return evaluateKitchenCleanliness(s, kitchenTile);
}

/**
 * Recommend the next nutritious or stale-rescue dish for Autopilot/UI kitchen planning.
 */
export function recommendAutoKitchenDish(s: GameState): {
  dish: Dish | null;
  staleRescue: StaleIngredientRescuePlan;
  reason: string;
} {
  const staleRescue = planStaleIngredientRescue(s);
  if (staleRescue.needed && staleRescue.recommendedDish) {
    return {
      dish: staleRescue.recommendedDish,
      staleRescue,
      reason: staleRescue.reason,
    };
  }
  const rec = recommendNutritiousDish(s, { allowSubstitution: true });
  return {
    dish: rec.dish,
    staleRescue,
    reason: rec.reason,
  };
}
