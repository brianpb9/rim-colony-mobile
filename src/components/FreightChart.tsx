import type {GameState} from '../game/types';
import {routeName,type FrontierLedger} from '../game/world/economy';

const ports=[[150,30],[38,133],[262,133]];
const colors=['#8ccf9c','#88cde0','#e8af73'];
const letters='ABC';
export function FreightChart({s,e}:{s:GameState;e:FrontierLedger}){
  if(e.depots.length<2)return null;
  const loads=e.freight??[];
  const index=(id:string)=>e.depots.findIndex(t=>t.id===id);
  const now=(s.day-1)*24+s.hour;
  return <div className="rounded-lg overflow-hidden border border-[#34474d] bg-[#0f171a]">
    <div className="flex justify-between px-3 pt-2 font-bold text-[#ecc384]">
      <span>Freight network</span><span className="rf-nums">{loads.length} en route</span>
    </div>
    <svg viewBox="0 0 300 166" aria-label="Intersettlement routes" role="img" className="w-full max-h-[210px]">
      <defs>
        <pattern id="freight-grid" width="19" height="19" patternUnits="userSpaceOnUse">
          <path d="M0 4V0H4" stroke="#456975" strokeWidth=".65" fill="none"/>
        </pattern>
      </defs>
      <rect x="0" y="8" width="300" height="151" fill="url(#freight-grid)" opacity=".8"/>
      <g fill="none" stroke="#4d695d" strokeWidth="1" opacity=".42">
        <path d="M-2 89Q62 95 64 46T108 6 M0 81Q53 88 56 46T92 6 M-2 69Q46 83 47 41T74 6"/>
        <path d="M190 4Q192 40 237 44T306 101M200 4Q209 37 241 36T305 77 M211 4Q218 29 243 28T305 56"/>
      </g>
      {e.roads.map(r=>{
        const a=ports[index(r.a)],b=ports[index(r.b)];
        if(!a||!b)return null;
        const closed=r.closedUntil>s.day;
        return <g key={r.a+r.b}>
          <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#223940" strokeWidth={8}/>
          <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={closed?'#d07970':r.trust>=4?'#7dcd94':'#b2cacb'}
            strokeWidth={1.8} strokeDasharray={closed?'3 5':r.trust>=4?'0':'8 4'}/>
        </g>
      })}
      {loads.map(f=>{
        const a=ports[index(f.from)],b=ports[index(f.to)];
        if(!a||!b)return null;
        const dx=b[0]-a[0],dy=b[1]-a[1],t=.15+.7*Math.min(1,Math.max(0,(now-f.departed)/(f.arrival-f.departed)));
        return <g key={f.from+f.to} transform={'translate('+(a[0]+dx*t)+' '+(a[1]+dy*t)+') rotate('+(Math.atan2(dy,dx)*180/Math.PI)+')'}>
          <path d="M-7 2H2L9 7L2 12H-7L-4 7Z" fill={colors[index(f.from)]} stroke="#0c1517" strokeWidth="1.5"/>
        </g>
      })}
      {e.depots.map((d,i)=><g key={d.id} transform={'translate('+ports[i].join(' ')+')'}>
        <circle r={16} fill="#172529" stroke={colors[i]} strokeWidth="2"/>
        <text fill={colors[i]} textAnchor="middle" y="5" fontSize={14} fontWeight="bold">{letters[i]}</text>
      </g>)}
      <text x="150" y="103" textAnchor="middle" fill="#d5e0de" fontSize={14} fontWeight="bold">
        {String(Math.floor(s.hour)).padStart(2,'0')+':'+String(Math.floor((s.hour%1)*60)).padStart(2,'0')}
      </text>
    </svg>
    <div className="px-3 pb-2 space-y-1 text-xs">
      {e.depots.map((d,i)=><p key={d.id}><b style={{color:colors[i]}}>{letters[i]} · </b>{routeName(s,d.id)}</p>)}
      <div className="mt-2 border-t border-white/10"/>
      {loads.length?loads.map(f=><p key={f.from+f.to} className="flex flex-wrap justify-between gap-1 pt-1">
        <b>{letters[index(f.from)]} → {letters[index(f.to)]} · {f.amount} {f.material}</b>
        <span className="text-[#c1d4d5]">{f.delay?'Weather +'+f.delay+'h · ':''}{Math.max(1,Math.ceil(f.arrival-now))}h left</span>
      </p>):<p className="pt-1 text-[#b1c3c6]">No loads in transit. Dispatch at midnight.</p>}
    </div>
  </div>
}
