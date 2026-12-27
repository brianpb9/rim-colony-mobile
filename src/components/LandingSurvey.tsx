import { useLayoutEffect, useMemo, useRef } from 'react';
import { Dices } from 'lucide-react';
import { randomSite, surveyLandscape } from '../game/landscape';
import type { BiomeType, TerrainType } from '../game/types';

const colors:Record<TerrainType,string>={
  grass:'#82a557',rich_soil:'#678153',sand:'#edba72',snow:'#dbeaed',
  dirt:'#996849',water:'#297d94',wood_floor:'#bd834a',stone_floor:'#939292',
};
export function LandingSurvey({biome,seed,change}:{biome:BiomeType;seed:number;change:(n:number)=>void}){
  const ref=useRef<HTMLCanvasElement>(null);
  const site=useMemo(()=>surveyLandscape(biome,seed),[biome,seed]);
  useLayoutEffect(()=>{
    const ctx=ref.current?.getContext('2d');
    if(!ctx)return;
    const size=5;
    for(const row of site.tiles)for(const tile of row){
      const x=tile.x*size,y=tile.y*size;
      const {natural,terrain}=tile;
      ctx.fillStyle=natural==='rock'?(biome==='desert'?'#b76541':'#62606a'):
        natural==='steel_ore'?'#486077':tile.structure?'#4e4c54':colors[terrain];
      ctx.fillRect(x,y,size,size);
      if(natural==='tree'){
        ctx.fillStyle=biome==='desert'?'#687840':'#255842';
        ctx.fillRect(x,y-1,5,6);
      }
      if(terrain==='water'&&site.tiles[tile.y-1]?.[tile.x].terrain!=='water'){
        ctx.fillStyle='#93dacc';ctx.fillRect(x,y,5,2);
      }
    }
    const x=(site.cx+.5)*size,y=(site.cy+.5)*size;
    ctx.strokeStyle='#182225';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#fff4db';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#ffba45';ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#342a22';ctx.stroke();
  },[site,biome]);
  return <section className="cw-survey" aria-label="Landing preview">
    <canvas ref={ref} width={site.w*5} height={site.h*5} aria-label={site.name+' · Gold ring marks camp'} role="img"/>
    <div>
      <strong aria-live="polite">{site.name}</strong>
      <small>{site.w} × {site.h} · #{String(seed).padStart(6,'0')}</small>
      <button type="button" onClick={()=>{const n=randomSite();change(n===seed?(seed+1)%1000000:n)}}><Dices size={17} aria-hidden/> Reroll map</button>
    </div>
  </section>;
}
