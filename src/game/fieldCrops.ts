import type { GameState, TerrainType, Tile } from './types';

// Append only. Slot zero is the implicit rice plan and the crop in every
// pre-variety save. The field's future seed and the roots in the ground are
// deliberately separate, including when a field is cleared or repainted.
export const cropKeys=['rice','beans','potato','maize','cotton','yarrow','berries','flax','wheat','barley','tomato','aloe','squash','sweetpotato'] as const;
export type Crop=typeof cropKeys[number];
type Variety={
  name:string; rate:number; yield:number; product:'food'|'fiber'|'medicine';
  color:string; description:string; straw?:number;
};
export const crops:Record<Crop,Variety>={
  rice:{name:'Rice',straw:1,rate:.011,yield:6,product:'food',color:'#f6da79',description:'Rice bowls and porridge. Each harvest also gives 1 fiber.'},
  beans:{name:'Beans',rate:.019,yield:3,product:'food',color:'#a6e585',description:'Quick food for everyday meals. Needs frequent replanting.'},
  potato:{name:'Potatoes',rate:.013,yield:5,product:'food',color:'#e6a86d',description:'Everyday food. Also grows in sand, at a slower pace.'},
  maize:{name:'Maize',rate:.007,yield:10,product:'food',color:'#ffae33',description:'A long growing season for a large haul of everyday food.'},
  cotton:{name:'Cotton',rate:.009,yield:4,product:'fiber',color:'#f1f6ff',description:'Weave fiber into cloth for coats and work gear.'},
  yarrow:{name:'Yarrow',rate:.0055,yield:1,product:'medicine',color:'#efa4da',description:'A slow medicinal crop. Harvests go directly into medicine stores.'},
  berries:{name:'Berries',rate:.010,yield:4,product:'food',color:'#f68383',description:'For griddlecakes, porridge and cordial. Replant after harvest.'},
  flax:{name:'Flax',rate:.016,yield:2,product:'fiber',color:'#95bcff',description:'Fast fiber. One tile supplies one bolt of cloth after weaving.'},
  wheat:{name:'Wheat',rate:.0075,yield:7,straw:2,product:'food',color:'#f4bd6c',description:'A slow grain for everyday meals. Also gives 2 fiber per tile.'},
  barley:{name:'Barley',rate:.014,yield:4,straw:1,product:'food',color:'#e7eb94',description:'A short grain crop. Also gives 1 fiber per tile.'},
  tomato:{name:'Tomatoes',rate:.028,yield:2,product:'food',color:'#fb6745',description:'The quickest way to fill a cooking pot. High labor per meal.'},
  aloe:{name:'Aloe',rate:.004,yield:1,product:'medicine',color:'#7be4cc',description:'Slow medicine on soil. Thrives on sand at double speed.'},
  squash:{name:'Squash',rate:.0058,yield:13,product:'food',color:'#ff954d',description:'The largest harvest. Plant early while the pantry is full.'},
  sweetpotato:{name:'Sweet potato',rate:.009,yield:7,product:'food',color:'#ed8da3',description:'A substantial food crop that keeps its full growth rate on sand.'},
};
export const isCrop=(v:unknown):v is Crop=>typeof v==='string' && Object.hasOwn(crops,v);
export const cropOf=(t:Tile):Crop=>isCrop(t.crop)?t.crop:'rice';
export const cropPlan=(t:Tile):Crop=>isCrop(t.cropPlan)?t.cropPlan:'rice';
export const foodPlot=(t:Tile)=>crops[cropPlan(t)].product==='food';
export const ediblePlant=(t:Tile)=>t.natural==='berry_bush' ||
  (t.natural==='crop_rice' && crops[cropOf(t)].product==='food');
export const fieldSoil=(terrain:TerrainType,crop:Crop='rice')=>terrain!=='water' &&
  terrain!=='wood_floor' && terrain!=='stone_floor' && (terrain!=='sand'||crop==='potato'||crop==='sweetpotato'||crop==='aloe');

export function cropYield(s:GameState,crop:Crop) {
  return crops[crop].yield+Number(!!s.research.unlocked.horticulture && (crops[crop].product==='food' || crop==='yarrow'));
}
export function foodYield(s:GameState,t:Tile) {
  return t.natural==='berry_bush'?5+Number(!!s.research.unlocked.horticulture):
    ediblePlant(t)?cropYield(s,cropOf(t)):0;
}
export function irrigationBoost(s:GameState,t:Tile,irrigators?:Tile[]){
  if(irrigators)for(const source of irrigators){
    if(source.structure?.type==='irrigator' && source.structure.hp>0 && !source.fire &&
      source.designation!=='deconstruct' && (t.x-source.x)**2+(t.y-source.y)**2<=25)return 1.35;
  }
  return s.research.unlocked.irrigation?1.15:1;
}
export function soilFactor(t:Tile,crop:Crop) {
  if(t.terrain==='rich_soil')return 1.45;
  if(t.terrain!=='sand')return 1;
  return crop==='potato' ? .78 : crop==='aloe' ? 2 : 1;
}
export function fieldGrowth(tile:Tile,seconds:number,boost=1){
  const crop=cropOf(tile);
  return seconds*crops[crop].rate*soilFactor(tile,crop)*boost;
}

// One optional compact integer contains both enum indices. Never interpret
// a future seed as a mature plant. Legacy rice tiles still use slot 5.
export function packField(t:Tile) {
  return (t.zone==='grow'?cropKeys.indexOf(cropPlan(t)):0)+
    (t.natural==='crop_rice'?16*cropKeys.indexOf(cropOf(t)):0);
}
export function restoreField(t:Tile,data:unknown) {
  const code=typeof data==='number'&&Number.isInteger(data)&&data>=0&&data<256?data:0;
  const plan=cropKeys[code%16], standing=cropKeys[Math.floor(code/16)];
  if(t.zone==='grow' && plan && plan!=='rice')t.cropPlan=plan;
  if(t.natural==='crop_rice' && standing && standing!=='rice')t.crop=standing;
}
