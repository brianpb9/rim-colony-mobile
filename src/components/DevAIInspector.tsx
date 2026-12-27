import { useState } from 'react';
import { direction } from '../game/ai/direction';
import { projectLabel } from '../game/ai/planTypes';
import { projectOnHold } from '../game/ai/projectWork';
import { getRolePriority } from '../game/ai/utility';
import { getPawnJourney, isAtCamp } from '../game/character/journey';
import { restJobLabel } from '../game/character/rest';
import { getColonyIndex } from '../game/colonyIndex';
import { ROLE_LABELS } from '../game/constants';
import { readyToHarvest } from '../game/harvest';
import type { GameState, Pawn, RoleType, Tile } from '../game/types';

type Props = {state: GameState; pawn: Pawn};

// Read the saved shortlist. Running the utility picker here would claim work,
// change the RNG and overwrite the decision we want to inspect.
export function InspectorBody({state:s, pawn:p}: Props) {
  const idx = getColonyIndex(s);
  const aim = direction(s,p);
  const journey = getPawnJourney(s,p);
  const job = p.job;
  const {targetX:x,targetY:y,targetId:id} = job;
  const tile = x!=null && y!=null ? s.tiles[y]?.[x] : undefined;
  const target = s.pawns.find(q=>q.id===id) ?? s.groundItems.find(g=>g.id===id);
  const names = (key:string)=>s.pawns.find(q=>q.id===key)?.name ?? key;
  const reservations = s.pawns.filter(q=>q.faction==='colony' && isAtCamp(q) && !q.dead && q.job.type!=='idle');
  const onTile = (q:Pawn,t:Tile)=>q.job.targetX===t.x && q.job.targetY===t.y;
  const owners = reservations.filter(q=>(tile && onTile(q,tile)) || (id && q.job.targetId===id));
  const duties = s.autonomy?.projects.filter(a=>!['used','cancelled'].includes(a.status) &&
    (a.ownerId===p.id || a.crew?.includes(p.id) || a.id===tile?.blueprint?.projectId)) ?? [];
  const skills = (Object.keys(ROLE_LABELS) as RoleType[]).map(key=>
    ROLE_LABELS[key].short+' '+(getRolePriority(p,key)||'off'));
  const d = idx.designations;
  const queue: [string,Tile[]][] = [
    ['Build',idx.blueprints],['Repair',idx.damagedStructures],['Deconstruct',d.deconstruct],
    ['Mine',d.mine],['Chop',d.chop],['Harvest',[...new Set([...d.harvest.filter(readyToHarvest),
      ...idx.harvestTiles.filter(t=>t.natural==='crop_rice' && readyToHarvest(t))])]],
    ['Fire',idx.fireTiles],['Clean',idx.filthTiles],
  ];
  const orders = queue.filter(([,tiles])=>tiles.length).map(([name,tiles])=>{
    const free = tiles.filter(t=>!projectOnHold(s,t) && !reservations.some(q=>onTile(q,t))).length;
    return name+' '+free+'/'+tiles.length;
  });
  const age = (sim:number)=>Math.max(0,s.gameTime-sim).toFixed(1)+'s ago';
  const wait = (sim:number)=>Math.max(0,sim-s.gameTime).toFixed(1)+'s';
  const trace = p.lastDecisionTrace?.slice(0,3) ?? [];
  const result = s.living?.events.slice().reverse().find(e=>e.actor===p.id && e.kind==='effect');
  const winner = trace.find(c=>c.chosen);
  const needs = {Food:p.food,Rest:p.rest,Mood:p.mood,Joy:p.joy,Social:p.social,Comfort:p.comfort};
  const status = journey?.summary ?? (p.downed?'Downed':restJobLabel(p));
  return <div className="space-y-3 pb-3 [overflow-wrap:anywhere]">
    <section className="space-y-1">
      <strong className="text-[#88daca]">Now · {s.gameTime.toFixed(1)}s</strong>
      <p>{status}{p.drafted?' · drafted':''}{!journey && p.path.length>0?' · '+p.path.length+' waypoints':''}</p>
      <p>HP {Math.round(p.hp)}/{p.maxHp} · {Object.entries(needs).filter(([,v])=>v!=null)
        .map(([k,v])=>k+' '+Math.round(v!)).join(' · ')}</p>
      <p>Goal · {aim.goal.ambition} · {aim.blocked ?? aim.next}
        {aim.wait && p.aim && ' · defer timer '+wait(p.aim.until)}</p>
      {!journey && !p.downed && <>
        <p>Job target · {target ? ('name' in target?target.name:target.type) : id}
          {x!=null && y!=null?' ('+x+', '+y+')':!id?'None recorded':''}
          {job.progress!=null && job.progressMax!=null && ' · '+job.progress.toFixed(1)+' / '+job.progressMax}</p>
        <p>Matching job claims · {owners.map(q=>q.name+' ('+q.job.type+')').join(', ')||'None'}
          {tile?.structure?.claimedBy && ' · Structure claim · '+names(tile.structure.claimedBy)}</p>
        {p.carrying && <p>Carrying · {p.carrying.amount} {p.carrying.type}</p>}
        {job.triageReason && <p>{job.triageReason}</p>}
        {job.type==='idle' && !p.drafted && <p>Idle timer · {wait(p.idleWaitUntil??0)} remaining.
          Movement or urgent orders can change the next check.</p>}
      </>}
    </section>
    <section className="space-y-1">
      <strong className="text-[#88daca]">Camp work · current</strong>
      <p>Priorities · {skills.join(' · ')}</p>
      <p>Unclaimed / total tiles · {orders.join(' · ')||'No listed tile orders'}</p>
      <p className="text-[#aec0c1]">Excludes held plans from open counts. Routes and individual eligibility unchecked.</p>
      {duties.map(a=><p key={a.id}>{projectLabel(a)} · {a.status} · owner {names(a.ownerId)}
        {a.blocked && ' · '+a.blocked}
        {['blocked','proposed'].includes(a.status) && a.retryAt>s.gameTime && ' · review timer '+wait(a.retryAt)}</p>)}
    </section>
    <section className="border-t border-white/10 pt-2 space-y-1.5">
      <strong className="text-[#eabb70]">Previous utility check · recorded shortlist</strong>
      {p.lastAiEval!=null && p.lastAiEval>0 && <p>Last AI check · {age(p.lastAiEval)}</p>}
      {!trace.length && <p>No saved candidates.</p>}
      {trace.map((c,i)=><div key={i}>
        <b>{c.score} · {c.label} · {c.chosen?'Selected':
          winner && c.score>winner.score?'Could not start':winner && c.score<winner.score?'Lower score':'Not selected'}</b>
        <p>{c.reason}</p>
      </div>)}
      {!winner && p.lastWorkReason && <p>Last work note · {p.lastWorkReason}</p>}
      <p className="text-[#aec0c1]">Scores are rounded. Only recorded reasons are shown.</p>
    </section>
    <section>
      <strong className="text-[#eabb70]">Last logged outcome</strong>
      <p>{result?age(result.sim)+' · '+result.text:'No outcome in the retained activity log.'}</p>
      {result?.before && result.after && <p>{result.before} → {result.after}</p>}
    </section>
  </div>;
}

export default function DevAIInspector(props:Props) {
  const [open,setOpen] = useState(false);
  if (props.pawn.dead || props.pawn.faction!=='colony') return null;
  return <details className="rounded-xl bg-[#162327] border border-[#416467] px-3 text-xs leading-5 text-[#e4e9e6]"
    onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-bold text-[#88daca]">DEV · AI inspector · {props.pawn.name}</summary>
    {open && <InspectorBody {...props} />}
  </details>;
}
