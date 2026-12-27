import { MAP_HEIGHT, MAP_WIDTH } from './constants';
import type { BiomeType, Tile } from './types';

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13),1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x0 + 1, y0, seed);
  const c = hash2D(x0, y0 + 1, seed);
  const d = hash2D(x0 + 1, y0 + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

const names = {
  temperate: ['Willow bends','Twin waters','Lake district','Marsh delta'],
  desert: ['Sunken oasis','Dry wash','Salt flats','Crescent mesas'],
  tundra: ['Ice fjord','Glacier lakes','Broken strait','Snowmelt valley'],
};
export const randomSite=()=>Math.floor(Math.random()*1_000_000);
type Point={x:number;y:number};

// Pure, seed-local geometry. Looking at any number of landing sites cannot
// allocate pawn IDs, roll the storyteller, or consume the simulation clock.
export function surveyLandscape(biome:BiomeType,seed:number) {
  const desert=biome==='desert',cold=biome==='tundra';
  const salt=seed+(desert?238469:cold?615361:0);
  const roll=(n:number)=>hash2D(73,n,salt+503);
  const w=MAP_WIDTH,h=MAP_HEIGHT;
  const cx=w/2+Math.floor(roll(1)*19)-9,cy=h/2+Math.floor(roll(2)*13)-6;
  const kind=Math.floor(roll(3)*4);
  const angle=roll(4)*Math.PI*2;
  const sin=Math.sin(angle),cos=Math.cos(angle);
  const phase=roll(5)*Math.PI*2, distance=12+roll(6)*6;
  const poolCount=desert?[1,2,3,2][kind]:cold?[1,6,2,3][kind]:[1,2,5,3][kind];
  const pools=Array.from({length:poolCount},(_,n)=>{
    const a=angle+n*2.4+roll(17+n)*.9;
    const r=n===0?13:13+roll(29+n)*10;
    return {x:Math.min(w-4,Math.max(3,cx+Math.cos(a)*r)),y:Math.min(h-4,Math.max(3,cy+Math.sin(a)*r)),
      rx:(desert?3:5)+roll(36+n)*4,ry:(desert?2:3)+roll(45+n)*3};
  });
  const tiles:Tile[][]=[];
  for(let y=0;y<h;y++){
    const row:Tile[]=[];
    for(let x=0;x<w;x++){
      const dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy);
      const u=dx*cos+dy*sin, v=dy*cos-dx*sin;
      const warp=smoothNoise(x,y,6.3,salt+17)-.5;
      const scatter=smoothNoise(x,y,2.9,salt+81);
      const moist=smoothNoise(x,y,8.5,salt+41);
      // Coordinates rotate with the watershed. The stream has a variable
      // cross-section and a meandering centre, independent of map edges.
      const flow=distance+Math.sin(v*.16+phase)*3+warp*3+Math.sin(v*.42+phase)*1.25;
      const width=(cold?3:1.55)+moist*1.6;
      let bank=Infinity;
      if(!desert && (cold?kind!==1:kind!==2)){
        bank=Math.abs(u-flow)-width-(cold&&kind===0?Math.max(0,v*.19):0);
        if(kind===1||kind===3)bank=Math.min(bank,Math.abs(u+(kind===1?flow:Math.min(11,v*.65)-flow))-.9-scatter);
      }
      for(const pool of pools){
        const shore=(Math.hypot((x-pool.x)/pool.rx,(y-pool.y)/pool.ry)-1)*4+warp*2.8+scatter*.5;
        bank=Math.min(bank,shore);
      }
      // Leave the landing and scattered opening cargo dry. A soft, changing
      // shoreline follows the clearing rather than carving a square in a river.
      bank=Math.max(bank,8.4+warp*1.5-d);
      const wash=Math.abs(u-flow)<2+moist*2;
      let terrain:Tile['terrain']=desert?'sand':cold?'snow':'grass';
      let natural:Tile['natural']='none';
      if(bank<0)terrain='water';
      else if(bank<1.35)terrain=desert?(bank<.65?'grass':'rich_soil'):cold?'dirt':'sand';
      else if(desert){
        if((kind===1&&wash)||moist+warp*.25>.78)terrain='dirt';
      } else if(cold){
        if(moist>.73)terrain='grass';
        else if(moist<.18)terrain='dirt';
      } else if(moist+warp*.25>.69)terrain='rich_soil';
      else if(moist<.28)terrain='dirt';
      const elevation=smoothNoise(x,y,7.8,salt)*.64+scatter*.36;
      const ridge=Math.cos(u*.40+phase+Math.sin(v*.18)*1.25+warp*2);
      const edge=Math.min(x,y,w-x-1,h-y-1)<3;
      const r=hash2D(x,y,salt+211);
      if(d>8.4 && bank>1 && elevation+ridge*(desert?.135:cold?.105:.065)+(edge?.06:0)>(desert?.69:.71)){
        natural=smoothNoise(x,y,2.8,salt+93)>(desert?.56:.63)?'steel_ore':'rock';
        terrain='dirt';
      } else if(bank>=0 && d>5.95+warp && (desert||terrain!=='sand')){
        const canopy=smoothNoise(x,y,5.2,salt+247);
        const trees=desert?(bank<3?.32:.012+canopy**3*.10):cold?.02+canopy**3*.46:.035+canopy**2*.39;
        if(r<trees)natural='tree';
        else if(r>1-(desert&&bank>3?.014:.036))natural='berry_bush';
      }
      row.push({x,y,terrain,natural,naturalHp:natural==='none'?0:natural==='berry_bush'?60:100,
        cropGrowth:natural==='berry_bush'?.85+.15*hash2D(x,y,salt+907):0,
        zone:'none',designation:'none',blueprint:null,structure:null});
    }
    tiles.push(row);
  }

  // Two irregular plots of twelve cells each. Keep a lane for the crew and
  // leave the north face open for the door of the first shelter.
  const stock:Point[]=[];
  const side=roll(8)<.5?-1:1;
  for(const zone of ['grow','stockpile'] as const){
    const sign=zone==='grow'?side:-side;
    const bend=roll(sign+12)<.5?-1:1;
    const shift=Math.floor(roll(61+sign)*3)-1;
    const rowSizes=roll(64+sign)<.5?[3,4,3,2]:[2,3,4,3];
    rowSizes.forEach((len,i)=>{
      for(let j=0;j<len;j++){
        const x=cx+sign*(2+j+Number(len<4&&bend*(i-1)>0)), y=cy+i-1+shift;
        const t=tiles[y][x];
        t.zone=zone;t.natural='none';t.cropGrowth=0;t.naturalHp=0;
        if(zone==='grow')t.terrain='rich_soil';
        else stock.push({x,y});
      }
    });
  }
  // Keep the same two salvage caches. Offset, orientation and breaches vary.
  // Select a dry site with room for an entrance and a route back to camp.
  const ruins:Point[]=[];
  const walkable=(t:Tile)=>!t.structure&&t.natural!=='rock'&&t.natural!=='steel_ore';
  const connected=()=>{
    const start=tiles[cy][cx],seen=new Set<Tile>([start]);
    for(const t of seen){
      for(const n of [tiles[t.y-1]?.[t.x],tiles[t.y+1]?.[t.x],tiles[t.y][t.x-1],tiles[t.y][t.x+1]])
        if(n&&walkable(n))seen.add(n);
    }
    return seen;
  };
  for(let i=0;i<2;i++){
    const seen=connected();
    const theta=angle+i*2.72+roll(88+i)*1.7;
    const radius=11+roll(90+i)*8;
    const ax=cx+radius*Math.cos(theta),ay=cy+radius*Math.sin(theta);
    const wide=roll(92+i)>.5;
    const rx=wide?3:2,ry=wide?2:3;
    let pick:Tile|undefined,best=Infinity;
    for(const t of seen){
      if(t.x<5||t.y<5||t.x>=w-5||t.y>=h-5||Math.hypot(t.x-cx,t.y-cy)<12||
         ruins.some(p=>Math.hypot(p.x-t.x,p.y-t.y)<10))continue;
      const score=(t.x-ax)**2+(t.y-ay)**2;
      if(score>=best)continue;
      let dry=true;
      for(let y=t.y-ry;y<=t.y+ry&&dry;y++)for(let x=t.x-rx;x<=t.x+rx;x++)
        if(tiles[y][x].terrain==='water'){dry=false;break}
      if(dry){pick=t;best=score}
    }
    if(!pick)continue;
    const {x,y}=pick;
    ruins.push({x,y});
    const walls:Tile[]=[];
    for(let j=-ry;j<=ry;j++)for(let k=-rx;k<=rx;k++){
      const t=tiles[y+j][x+k];
      const edge=Math.abs(k)===rx||Math.abs(j)===ry;
      if(edge && hash2D(t.x,t.y,salt+487)<.21)continue;
      t.natural='none';t.naturalHp=0;t.cropGrowth=0;t.terrain='stone_floor';
      if(edge && k!==0 && j!==0 && hash2D(t.x,t.y,salt+505)>.23){
        t.structure={type:'stone_wall',hp:240,maxHp:240};
        walls.push(t);
      }
    }
    const after=connected();
    if(ruins.some(r=>!after.has(tiles[r.y][r.x])||!after.has(tiles[r.y][r.x-1])))
      for(const t of walls)t.structure=null;
  }
  const seen=connected();
  const deer:Point[]=[];
  for(let i=0;i<5;i++){
    const a=angle+i*2.4+roll(98+i);
    const r=10+roll(110+i)*11;
    const ax=cx+r*Math.cos(a),ay=cy+r*Math.sin(a);
    let score=Infinity, pick:Tile|undefined;
    for(const t of seen){
      const cost=(t.x-ax)**2+(t.y-ay)**2;
      if(cost>=score||t.natural!=='none'||t.terrain==='water'||t.terrain==='stone_floor'||
         t.x<2||t.x>=w-2||t.y<2||t.y>=h-2||Math.hypot(t.x-cx,t.y-cy)<9||
         deer.some(p=>Math.hypot(p.x-t.x,p.y-t.y)<4))continue;
      score=cost;pick=t;
    }
    if(pick)deer.push({x:pick.x,y:pick.y});
  }
  return {w,h,cx,cy,tiles,stock,ruins,deer,name:names[biome][kind]};
}
