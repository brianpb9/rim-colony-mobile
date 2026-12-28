import { campAnchor, getColonyIndex } from '../colonyIndex';
import { cropPlan, crops, fieldGrowth, foodYield, irrigationBoost } from '../fieldCrops';
import { canColonyReach } from '../pathfinding';
import { mealHeld } from '../story/campLife';
import { SECONDS_PER_DAY } from '../constants';
import { isAtCamp } from '../character/journey';
import { getColonyPower } from '../engine';
import { BULK_COOK_BATCH, BULK_COOK_RAW_COST, mealTarget } from '../recipes';
import type { GameState } from '../types';
import { handsFreeActive } from './living';

export type FarmPlotGoal = 'food' | 'fiber' | 'medicine';

export interface KitchenScalingOutlook {
  mouths: number;
  foodTiles: number;
  targetFoodTiles: number;
  fiberTiles: number;
  medTiles: number;
  stoves: number;
  targetStoves: number;
  mealTarget: number;
  bulkCookReady: boolean;
}

/**
 * Dynamic stove scaling by camp population:
 * 1 stove for 1-5 colonists, 2 stoves for 6-10, 3 stoves for 11+.
 */
export function targetStoveCount(mouths: number): number {
  if (mouths >= 11) return 3;
  if (mouths >= 6) return 2;
  return 1;
}

// A stored policy, copied save or old completed proposal cannot start another
// round. The crew needs an active session and permission for this category.
export function fieldMandate(s:GameState) {
  const a=s.autonomy;
  return handsFreeActive(s) && !!a && !a.withdrawn?.farm &&
    (a.policy.overrides.farm??'delegate')==='delegate' &&
    s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p)).length>=3;
}

// Working capacity and likely food this coming day are separate. Count only
// reachable, active food beds toward capacity and only rooted edible plants
// toward the forecast. No rain bonus or unearned servings enter the ledger.
export function fieldOutlook(s:GameState) {
  const i=getColonyIndex(s), base=campAnchor(s,i.structureTiles.campfire,i.stockpileTiles);
  const mouths=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p)).length;
  const need=mouths*2+(s.pantry?.extra??0);
  const stock=Math.max(0,s.resources.meal-mealHeld(s))+Math.floor(s.resources.raw_food/2);
  let beds=0, fiberTiles=0, medTiles=0, harvest=0;
  for(const t of i.growTiles) {
    if(t.structure||t.blueprint||t.fire||(t.designation!=='none'&&t.designation!=='harvest')||
        (t.natural!=='crop_rice'&&t.natural!=='none')||!canColonyReach(s,base.x,base.y,t.x,t.y))continue;
    const prod=crops[cropPlan(t)].product;
    if(prod==='food')beds++;
    else if(prod==='fiber')fiberTiles++;
    else if(prod==='medicine')medTiles++;
    if(t.natural==='crop_rice' && t.cropGrowth+fieldGrowth(t,SECONDS_PER_DAY*14/24,
      irrigationBoost(s,t,i.structureTiles.irrigator))>=1)harvest+=foodYield(s,t);
  }
  const soon=Math.floor(harvest/2);
  // Day 1 spring keeps initial 3-4 food tiles per resident while camp shelter and
  // hearth come online. From Day 2 onward (or when autumn/winter approaches), scale
  // smoothly up to 6 food tiles per resident (7 if winter approaching or thin reserves).
  const winterApproaching=s.season==='autumn' || s.season==='winter';
  const risk=stock+soon<need*2 || (s.season==='autumn' && stock<need*3);
  const scaledPhase=s.day>=2 || winterApproaching;
  const perMouth=scaledPhase ? (risk || winterApproaching ? 7 : 6) : (risk ? 4 : 3);
  const target=mouths*perMouth;

  // Once the colony has >= 12 food tiles and is past landing day, allow capped
  // 2x2 fiber (cotton/flax) and herbal medicine (yarrow/aloe) beds (~1 bed each per 4 colonists).
  const specialtyBedsPerKind=scaledPhase && beds>=12 && mouths>=4 ? Math.floor(mouths/4) : 0;
  const targetFiberTiles=specialtyBedsPerKind*4;
  const targetMedTiles=specialtyBedsPerKind*4;

  const foodDeficit=beds<target;
  const fiberDeficit=fiberTiles<targetFiberTiles;
  const medDeficit=medTiles<targetMedTiles;
  let nextPlotGoal:FarmPlotGoal|null=null;
  if (foodDeficit && (risk || beds<Math.max(12,mouths*3))) nextPlotGoal='food';
  else if (fiberDeficit && (!medDeficit || fiberTiles<=medTiles)) nextPlotGoal='fiber';
  else if (medDeficit) nextPlotGoal='medicine';
  else if (foodDeficit) nextPlotGoal='food';

  const reason=mouths+' people · '+beds+'/'+target+' food tiles'+
    (targetFiberTiles>0 || targetMedTiles>0 ? ` (${fiberTiles}/${targetFiberTiles} fiber, ${medTiles}/${targetMedTiles} med)` : '')+
    '. '+stock+' servings in stock (incl. ingredients), ~'+soon+' from crops in a day.';
  const status=!nextPlotGoal ? 'Enough land for now.' :
    s.season==='winter' ? 'Wait for spring before planting.' :
    nextPlotGoal==='fiber' ? 'Add a 2 × 2 fiber bed (cotton/flax) for tailoring.' :
    nextPlotGoal==='medicine' ? 'Add a 2 × 2 herbal medicine bed (yarrow/aloe) for the clinic.' :
    risk ? `Thin reserves. Aim for ${perMouth} food tiles each.` : `Aim for ${perMouth} food tiles each.`;
  return {
    mouths,beds,target,stock,soon,risk,reason,status,
    fiberTiles,medTiles,targetFiberTiles,targetMedTiles,nextPlotGoal,
  };
}

/**
 * Pure snapshot of dynamic farm + kitchen scaling capacity for HUD, tests, and Autopilot.
 */
export function computeKitchenScalingOutlook(s: GameState): KitchenScalingOutlook {
  const outlook = fieldOutlook(s);
  const idx = getColonyIndex(s);
  const stoves = idx.structureCounts.stove ?? 0;
  const targetStoves = targetStoveCount(outlook.mouths);
  const order = s.kitchen?.order;
  const effectiveMealTarget = order?.target ?? mealTarget(s);
  const orderBlocksBulk = Boolean(
    order && (order.paused || (order.menu !== 'auto' && order.menu !== 'standard'))
  );
  const bulkCookReady =
    stoves > 0 &&
    getColonyPower(s).powered &&
    !orderBlocksBulk &&
    Math.floor(s.resources.raw_food) >= BULK_COOK_RAW_COST &&
    effectiveMealTarget - s.resources.meal >= BULK_COOK_BATCH;

  return {
    mouths: outlook.mouths,
    foodTiles: outlook.beds,
    targetFoodTiles: outlook.target,
    fiberTiles: outlook.fiberTiles,
    medTiles: outlook.medTiles,
    stoves,
    targetStoves,
    mealTarget: effectiveMealTarget,
    bulkCookReady,
  };
}
