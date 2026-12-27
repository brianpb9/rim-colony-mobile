import { surveyLandscape } from '../src/game/landscape';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { canColonyReach, findPath, isTileWalkable } from '../src/game/pathfinding';
import { decodeTiles, encodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Tile } from '../src/game/types';

const geometry=(tiles:Tile[][])=>JSON.stringify(encodeTiles(tiles));
function reload(s:GameState) {
  const payload=JSON.parse(exportCurrentProgress(s));
  return migrateGameState({...payload,tiles:decodeTiles(payload.encodedTiles)});
}

export function runLandscapeTests() {
  let assertions=0;
  const check=(ok:unknown,label:string)=>{
    if(!ok)throw Error('Landing · '+label);
    assertions++;
  };
  const random=Math.random;
  let rng=92801;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  try {
    const crew=generateStartingCrew('crashlanded',true);
    const shapes=new Set<string>();
    const named=new Set<string>();
    for(const biome of ['temperate','desert','tundra'] as const) {
      const centres=new Set<string>(),forms=new Set<string>();
      for(const seed of [0,1,2,3,4,5,6,999999]) {
        const label=biome+' '+seed;
        const before=rng;
        const site=surveyLandscape(biome,seed);
        const {cx,cy,w,h,stock,tiles,name,ruins,deer}=site;
        check(rng===before,'survey consumed game randomness '+label);
        check(w===72&&h===50&&tiles.length===h&&tiles.every((row,y)=>row.length===w&&
          row.every((t,x)=>t.x===x&&t.y===y)),'72×50 grid coordinates '+label);
        const flat=tiles.flat();
        const land=biome==='temperate'?'grass':biome==='desert'?'sand':'snow';
        check(flat.some(t=>t.terrain===land)&&flat.some(t=>t.terrain==='water')&&
          flat.every(t=>t.terrain!=='water'||(!t.structure&&t.natural==='none')),'watershed '+label);
        check(flat.filter(t=>t.zone==='grow'&&t.terrain==='rich_soil').length===12&&
          flat.filter(t=>t.zone==='stockpile').length===12&&stock.length===12&&
          stock.every(q=>tiles[q.y][q.x].zone==='stockpile'),'plots '+label);
        check(ruins.length===2&&deer.length===5&&ruins.every(q=>Math.hypot(q.x-cx,q.y-cy)>=12)&&
          deer.every(q=>Math.hypot(q.x-cx,q.y-cy)>=9),'separate caches and wildlife '+label);
        const water=flat.map(t=>t.terrain==='water'?'1':'0').join('');
        check(!shapes.has(water),'duplicate shoreline '+label);
        shapes.add(water);
        forms.add(name);named.add(name);centres.add(cx+','+cy);

        // A site preview must not mutate or depend on crew, names or other random draws.
        const landAt=()=>createInitialGameState('Waypoint',biome,'chill','crashlanded',crew,[],
          false,false,true,false,seed);
        const s=landAt();
        check(s.width===w&&s.height===h&&s.mapSeed===seed&&s.landing?.landform===name&&
          s.landing?.x===cx&&s.landing?.y===cy&&s.tiles[cy][cx].structure?.type==='campfire',
          'preview differs from touchdown '+label);
        check(!tiles[cy][cx].structure,'preview mutated during touchdown '+label);
        const first=geometry(s.tiles);
        tiles[cy][cx].structure=s.tiles[cy][cx].structure;
        check(geometry(tiles)===first,'terrain changed between preview and launch '+label);
        const replay=landAt();
        check(geometry(replay.tiles)===first&&JSON.stringify(s.landing)===JSON.stringify(replay.landing),
          'landing seed not reproducible '+label);
        const reachable=(q:{x:number;y:number})=>{
          const t=s.tiles[Math.floor(q.y)]?.[Math.floor(q.x)];
          return t&&t.terrain!=='water'&&isTileWalkable(t)&&canColonyReach(s,cx+.5,cy+.5,q.x,q.y);
        };
        check(s.pawns.every(reachable)&&flat.filter(t=>t.zone!=='none').every(reachable),
          'blocked spawn or plot '+label);
        check(s.pawns.filter(p=>p.faction==='colony').every(p=>Math.hypot(p.x-cx-.5,p.y-cy-.5)<4)&&
          deer.every(q=>s.pawns.some(p=>p.faction==='wildlife'&&p.x===q.x+.5&&p.y===q.y+.5)),
          'pawns did not follow the selected landing '+label);
        check(s.groundItems.length===9 && s.groundItems.every(q=>{
          const last=findPath(s,cx+.5,cy+.5,q.x,q.y,{faction:'colony'}).at(-1);
          return reachable(q)&&last?.x===q.x&&last.y===q.y;
        }),'cargo or cache inaccessible '+label);
        check(ruins.every(q=>s.groundItems.some(item=>item.x===q.x+.5&&item.y===q.y+.5))&&
          s.groundItems.slice(0,4).every(q=>s.tiles[Math.floor(q.y)][Math.floor(q.x)].zone==='stockpile'),
          'cache moved or opening cargo off stockpile '+label);

        const restored=reload(s);
        check(restored.mapSeed===seed&&restored.width===72&&restored.height===50&&
          JSON.stringify(restored.landing)===JSON.stringify(s.landing)&&geometry(restored.tiles)===first,
          'compact reload changed layout '+label);
        if(seed===0 && biome==='temperate') {
          // An existing 54×36 player settlement has no new landing metadata.
          // A cropped fixture keeps an actual edited tile at the old boundary.
          const legacy=structuredClone(s);
          delete legacy.landing;
          legacy.width=54;legacy.height=36;
          legacy.tiles=legacy.tiles.slice(0,36).map(row=>row.slice(0,54));
          legacy.tiles[35][53].terrain='wood_floor';
          legacy.groundItems=legacy.groundItems.filter(q=>q.x<54&&q.y<36);
          legacy.pawns=legacy.pawns.filter(q=>q.x<54&&q.y<36);
          const old=reload(legacy);
          check(old.width===54&&old.height===36&&old.tiles[35][53].terrain==='wood_floor'&&
            geometry(old.tiles)===geometry(legacy.tiles),'legacy map resized or regenerated');
        }
      }
      check(forms.size===4&&centres.size>=5,'insufficient site variation in '+biome);
    }
    check(named.size===12&&shapes.size===24,'biomes share a fixed water mask or label');
    return {assertions,detail:'Three 72×50 biomes, seeded previews and replay, reachable cargo and plots, old and new map saves'};
  } finally { Math.random=random; }
}
