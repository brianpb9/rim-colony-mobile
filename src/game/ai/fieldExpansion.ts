import { campAnchor, getColonyIndex } from '../colonyIndex';
import { fieldGrowth, foodPlot, foodYield, irrigationBoost } from '../fieldCrops';
import { canColonyReach } from '../pathfinding';
import { mealHeld } from '../story/campLife';
import { SECONDS_PER_DAY } from '../constants';
import { isAtCamp } from '../character/journey';
import type { GameState } from '../types';
import { handsFreeActive } from './living';

// A stored policy, copied save or old completed proposal cannot start another
// round. The crew needs an active session and permission for this category.
export function fieldMandate(s:GameState) {
  const a=s.autonomy;
  return handsFreeActive(s) && !!a && !a.withdrawn?.farm &&
    (a.policy.overrides.farm??'delegate')==='delegate' &&
    s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p)).length>=4;
}

// Working capacity and likely food this coming day are separate. Count only
// reachable, active food beds toward capacity and only rooted edible plants
// toward the forecast. No rain bonus or unearned servings enter the ledger.
export function fieldOutlook(s:GameState) {
  const i=getColonyIndex(s), base=campAnchor(s,i.structureTiles.campfire,i.stockpileTiles);
  const mouths=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p)).length;
  const need=mouths*2+(s.pantry?.extra??0);
  const stock=Math.max(0,s.resources.meal-mealHeld(s))+Math.floor(s.resources.raw_food/2);
  let beds=0, harvest=0;
  for(const t of i.growTiles) {
    if(t.structure||t.blueprint||t.fire||(t.designation!=='none'&&t.designation!=='harvest')||
        (t.natural!=='crop_rice'&&t.natural!=='none')||!canColonyReach(s,base.x,base.y,t.x,t.y))continue;
    if(foodPlot(t))beds++;
    if(t.natural==='crop_rice' && t.cropGrowth+fieldGrowth(t,SECONDS_PER_DAY*14/24,
      irrigationBoost(s,t,i.structureTiles.irrigator))>=1)harvest+=foodYield(s,t);
  }
  const soon=Math.floor(harvest/2);
  // Three food tiles per resident, with a fourth in a thin season. A full
  // pantry can postpone that spare plot. Work only in complete four-tile beds.
  const risk=stock+soon<need*2 || (s.season==='autumn' && stock<need*3);
  const target=mouths*(risk?4:3);
  const reason=mouths+' people · '+beds+'/'+target+' food tiles. '+stock+' servings in stock (incl. ingredients), ~'+soon+' from crops in a day.';
  const status=beds>=target?'Enough land for now.':s.season==='winter'?'Wait for spring before planting.':
    risk?'Thin reserves. Aim for four food tiles each.':'Aim for three food tiles each.';
  return {mouths,beds,target,stock,soon,risk,reason,status};
}
