import { housingShape } from '../game/ai/projectSites';
import { projectLabel } from '../game/ai/planTypes';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Captions, ClipboardList, Focus, History, Pause, Play, Radio, ScanEye } from 'lucide-react';
import { handsFreeActive, handsFreeAvailable } from '../game/ai/living';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { WatchPanels, type Panel } from './WatchPanels';
import { WatchDirector, visibleScenes, crewHere, present, eventClock, watchActivity, watchObservation, watchTopic, type Scene } from './watchDirector';
import './WatchBar.css';
import type { GameState, Pawn } from '../game/types';
import type { Point, Project } from '../game/ai/planTypes';
import { focusProject } from '../game/ai/projects';
import { isAtCamp, getPawnJourney } from '../game/character/journey';
import { planTarget, type PlanTarget } from './planTarget';


// A project owner isn't necessarily the person doing this task. Only highlight
// actual workers with a matching job target, including player-designated trees.
export function isProjectJob(pawn: Pawn, plan: Project): boolean {
  if (pawn.dead || pawn.downed || !isAtCamp(pawn) || pawn.drafted) return false;
  const { type, targetX: x, targetY: y } = pawn.job;
  if (type === 'chop' && plan.status === 'gathering') {
    return plan.trees.some(t => t.x === x && t.y === y);
  }
  const site = plan.site;
  if (!site || x == null || y == null) return false;
  if (plan.goal==='table' && type==='eat') return site.x===x && site.y===y;
  if (plan.goal === 'desk' && type === 'research') return site.x === x && site.y === y;
  if (type !== 'build' || plan.status !== 'building') return false;
  if (plan.goal !== 'dorm') return site.x === x && site.y === y;
  return plan.goal === 'dorm' && housingShape(plan.housing).cells.some(c => site.x + c.dx === x && site.y + c.dy === y);
}

function recentSiteNews(state: GameState, plan: Project) {
  return state.alerts.find(a => a.severity === 'good' && a.projectId === plan.id &&
    state.gameTime - a.createdAt < 7);
}

// Don't cut away from construction or the first night to frame a new
// suggestion. The plans sheet can still open the next pending proposal.
export function watchProject(state: GameState) {
  const projects = state.autonomy?.projects;
  const next = focusProject(state);
  return projects?.find(p => p.status === 'building' || p.status === 'gathering')
    ?? projects?.find(p => (p.status === 'operational' || p.status === 'used') && recentSiteNews(state,p))
    ?? (next && !['used','operational','cancelled'].includes(next.status) ? next : undefined);
}

export { watchActivity } from './watchDirector';

export function watchSubject(state: GameState, follow: string | null, plan?: Project): Pawn | Point | undefined {
  if (!follow || follow === 'director') return undefined;
  if (follow.startsWith('place:')) {
    const [x,y] = follow.slice(6).split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) return {x,y};
    return;
  }
  if (follow !== 'project') {
    return state.pawns.find(p => p.id === follow && !p.dead && isAtCamp(p));
  }
  if (!plan) return undefined;
  // Stay with the cutter until the tree falls. Once walls go up, keep a
  // steady overview of the room instead of jumping between builders.
  if (plan.status === 'gathering') {
    const cutter = state.pawns.find(p => isProjectJob(p, plan));
    if (cutter) return cutter;
    const tree = plan.trees.find(t => state.tiles[t.y]?.[t.x]?.natural === 'tree');
    if (tree) return { x: tree.x + 0.5, y: tree.y + 0.5 };
  }
  if (plan.site) return {
    x: plan.site.x + (plan.goal === 'dorm' ? housingShape(plan.housing).width / 2 : 0.5),
    y: plan.site.y + (plan.goal === 'dorm' ? housingShape(plan.housing).height / 2 : 0.5),
  };
  return state.pawns.find(p => p.id === plan.ownerId && !p.dead && isAtCamp(p));
}

// Bind the message and its destination together, even while following a
// particular worker. The newly proposed desk must never take over dorm news.
function watchMessage(state: GameState, follow: string | null, plan?: Project) {
  const danger = state.alerts.find(a => a.severity === 'danger' && state.gameTime - a.createdAt < 7);
  if (danger) return { text: danger.title, urgent: true };
  if (state.pauseReason === 'background') return { text: 'Paused while away · Tap play to continue' };
  const favor = state.alerts.find(a=>a.actorId && !a.projectId && a.severity==='good' && state.gameTime-a.createdAt<7);
  const project = plan && planTarget(state, plan, 'watch');
  if (plan && project?.result) {
    const news = recentSiteNews(state, plan);
    const text = plan.status === 'used' && news ? news.title : project.summary;
    return { text, target: project };
  }
  const news = state.alerts.find(a => a.projectId && a.severity === 'good' && state.gameTime - a.createdAt < 7);
  if (news?.projectId && !state.autonomy?.projects.some(p => p.id === news.projectId)) {
    const target: PlanTarget = {projectId: news.projectId, actorId: news.actorId, result: true,
      summary: news.title, source: 'watch'};
    return { text: news.title, target };
  }
  if (favor) return {text:favor.detail};
  if (plan?.blocked) return { text: plan.blocked, target: project };
  if (plan && (plan.status === 'building' || plan.status === 'gathering')) {
    const workers = state.pawns.filter(p => isProjectJob(p, plan));
    const worker = workers.find(p => p.id === follow) ?? workers[0];
    const action = plan.status === 'building' ? `${projectLabel(plan, true)} · ${plan.completed}/${plan.total} built`
      : worker ? watchActivity(worker) : 'Waiting for timber';
    return { text: worker ? `${worker.name} · ${action}` : action, target: project };
  }
  if (follow && follow !== 'project') {
    const pawn = state.pawns.find(p => p.id === follow);
    if (!pawn || pawn.dead) return { text: pawn ? `${pawn.name} has fallen` : 'No longer in camp' };
    if (!isAtCamp(pawn)) return { text: getPawnJourney(state, pawn)?.summary ?? 'Away from camp' };
    return { text: `${pawn.name} · ${watchActivity(pawn)}` };
  }
  if (plan) {
    const proposer = state.pawns.find(p => p.id === plan.proposerId);
    return { text: plan.status === 'paused' ? `${projectLabel(plan, true)} · On hold`
      : `${proposer?.name ?? 'Crew'} suggests ${plan.goal === 'wood' ? 'gathering timber' : (plan.housing === 'bed' ? 'an ' : 'a ') + projectLabel(plan, true).toLowerCase()}`, target: project };
  }
  return { text: 'View colony plans' };
}

interface WatchBarProps {
  state: GameState;
  follow: string | null;
  onFollow: (id: string | null) => void;
  onExit: () => void;
  onStories?: () => void;
  onSpeed: (speed: 0 | 1 | 2 | 3 | 5) => void;
  onPlans: (target?: PlanTarget) => void;
  onBeginHandsFree: (keepAwake:boolean, tribute:boolean) => void;
  onTakeOver: (scope:'task'|'colony',projectId?:string) => void;
}

const silentCaptions = new WeakSet<GameState>();

function useScene(state: GameState) {
  const [scene,setScene] = useState<Scene>({group:''});
  useLayoutEffect(()=>{
    const director = new WatchDirector(state);
    let last = performance.now();
    function sample() {
      const now = performance.now();
      const elapsed = Math.min(.5,(now-last)/1000);
      last = now;
      if (document.hidden || !state.speed && visibleScenes.has(state)) return;
      const frame = director.tick(state,elapsed,watchProject(state));
      if (visibleScenes.get(state) !== frame) {
        visibleScenes.set(state,frame);
        setScene(frame);
      }
    }
    sample();
    const loop = window.setInterval(sample,165);
    return () => {
      clearInterval(loop);
      visibleScenes.delete(state);
    };
  },[state]);
  return scene;
}

export function WatchBar({ state, follow, onFollow, onExit, onStories, onSpeed, onPlans, onTakeOver, onBeginHandsFree }: WatchBarProps) {
  const plan = watchProject(state);
  const scene = useScene(state);
  const [captions,setCaptions] = useState(()=>!silentCaptions.has(state));
  const [panel,setPanel] = useState<Panel>();
  const resume = useRef<GameState['speed']>(0);
  const active = handsFreeActive(state);
  const crew = state.pawns.filter(crewHere);
  const projectView = follow === 'project';
  const pinned = follow?.startsWith('place:');
  const paused = state.speed === 0;
  // This is a display preference only. Releasing a lock never starts the
  // clock, renews authority or changes the device's sleep settings.
  const [wakeUnavailable,setWakeUnavailable]=useState(false);
  const keepAwake=active && !paused && !!state.living?.keepAwake;
  useEffect(()=>{
    if (!keepAwake || document.hidden || !navigator.wakeLock) return;
    let live=true;
    let lock:WakeLockSentinel|undefined;
    const lost=()=>{if(live && !document.hidden)setWakeUnavailable(true)};
    navigator.wakeLock.request('screen').then(token=>{
      if(!live || document.hidden) { void token.release().catch(()=>{}); return; }
      lock=token;
      setWakeUnavailable(token.released);
      token.addEventListener('release',lost);
    }).catch(lost);
    const stop=()=>{
      if (!live) return;
      live=false;
      lock?.removeEventListener('release',lost);
      if(lock && !lock.released)void lock.release().catch(()=>{});
    };
    const hide=()=>{if(document.hidden)stop()};
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      stop();
    };
  },[keepAwake,state]);
  const background = paused && state.pauseReason === 'background';
  const hour = Math.floor(state.hour);
  const minute = Math.floor((state.hour - hour) * 60);
  const followed = crew.find(p => p.id === follow);
  const worker = plan && crew.find(p => isProjectJob(p,plan));
  const moderator = present(state,scene.focus);
  const actor = followed ?? (projectView && plan ? worker ?? present(state,plan.proposerId) : moderator);
  const event = (active||scene.event?.id.startsWith('news-')) && !projectView && !pinned && (!followed || scene.event?.actor===follow) && !background ?
    scene.event : undefined;
  const actionable = state.autonomy?.projects.filter(p=>['proposed','blocked','gathering','building'].includes(p.status));
  const task = actionable?.find(p=>p.id===event?.plan) ??
    actionable?.find(p=>actor && isProjectJob(actor,p)) ?? actionable?.[0];
  const unavailable = follow && !followed && !projectView && !pinned && follow !== 'director';
  const current = watchMessage(state,followed?.id ?? (projectView ? 'project' : null),plan);
  // Manual Follow still delivers the completion receipt for the project
  // that brought the player here, without hiding live worker activity.
  const routine = active && !projectView || (!plan || !!followed) && !current.target?.result;
  const tracked = ['research','eat'];
  const changing = actor && (tracked.includes(actor.job.type) || tracked.includes(scene.observation?.job ?? ''));
  const observation = !followed && !projectView && active && !changing ? scene.observation : undefined;
  const activity = actor?.downed ? 'Downed' : observation?.label || actor && watchObservation(state,actor);
  const line = event?.text || (background ? 'Paused while away. Tap play to resume.' :
    !active && current.urgent ? current.text :
    routine && activity ? activity : current.text);
  const target = !event && !routine && !background ? current.target : undefined;
  const heading = actor?.name ?? 'Colony';
  const subject = actor?.id ?? '';
  const prompt: Panel = {kind:'why',actor,event};
  const read = {target,prompt,story:event?.id.startsWith('news-')};
  const pressed = useRef<typeof read|null>(null);

  // Only release a pause that this sheet acquired. Hiding the tab transfers
  // that responsibility to the player, even with a permission prompt open.
  const openPanel = (next: Panel) => {
    if (!panel && state.speed) {
      resume.current = state.speed;
      onSpeed(0);
    }
    setPanel(next);
  };
  const close = () => {
    setPanel(undefined);
    if (resume.current && state.speed===0 && state.pauseReason==='manual' && !document.hidden &&
        !state.gameOver && !state.victory) onSpeed(resume.current);
    resume.current = 0;
  };
  useEffect(()=>{
    const hidden = () => {if (document.hidden) resume.current = 0;};
    document.addEventListener('visibilitychange',hidden);
    return ()=>document.removeEventListener('visibilitychange',hidden);
  },[]);
  useLayoutEffect(()=>{
    if (!follow?.startsWith('inspect:')) return;
    const pawn = present(state,follow.slice(8));
    onFollow(pawn?.id ?? null);
    if (pawn) openPanel({kind:'why',actor:pawn,event:event?.actor===pawn.id ? event : undefined});
  },[follow]);
  const openMessage = () => {
    const message = pressed.current ?? read;
    pressed.current = null;
    if(message.story&&onStories)onStories();
    else if (message.target) onPlans(message.target);
    else openPanel(message.prompt.actor ? message.prompt : {kind:'transcript'});
  };
  const activate = (requested:boolean, tribute:boolean) => {
    close();
    if (handsFreeAvailable(state)) onBeginHandsFree(requested,tribute);
  };
  const take = (scope:'task'|'colony',id?:string) => {
    resume.current = 0;
    setPanel(undefined);
    onTakeOver(scope,id);
  };
  const resumeLabel = pinned || !follow || unavailable;
  const followLabel = follow === 'director' ? 'Camera' : followed?.name ?? (projectView ? 'Project' : 'Free');
  const clock = String(hour%24).padStart(2,'0')+':'+String(minute).padStart(2,'0');
  const limit = state.resources.meal < 1 && state.resources.raw_food < 1;
  return <section aria-label="Watch mode" data-testid="watch-mode"
    data-event-id={captions && !panel ? event?.id ?? '' : ''} data-focus={subject} data-camera={follow || 'fixed'}
    data-mandate={active ? 'hands-free' : state.autonomy?.policy.mode ?? 'manual'}
    className="rp-watch rw-watch">
    <div className="rw-bar rw-nav">
      <button onClick={onExit} aria-label="Exit Watch" title="Exit Watch"><ArrowLeft size={20}/></button>
      <div className="rw-clock"><span>Day {state.day}</span><b>{clock}</b></div>
      {handsFreeAvailable(state) && <button aria-label="Hands-free" title="Hands-free" aria-pressed={active}
        className="rw-mandate" data-testid="watch-mandate" onClick={()=>openPanel({kind:'mandate'})}>
        <span>Hands-<wbr/>free</span>{active && <small><Radio size={13}/> On</small>}
      </button>}
      <button onClick={()=>onSpeed(paused ? state.lastActiveSpeed ?? 1 : 0)}
        aria-label={paused ? 'Play simulation' : 'Pause simulation'}
        title={'Day '+state.day+' · '+clock}
        className={'rw-pause '+(paused ? 'rim-btn-brass' : 'rim-btn-steel')}>
        <span>{paused ? <Play size={17} fill="currentColor"/> : <Pause size={17} fill="currentColor"/>}
          <span className="rw-compact-time">D{state.day}</span></span>
        <b className="rw-compact-time">{clock}</b>
      </button>
      {([1,2,3,5] as const).map(speed=><button key={speed} aria-pressed={state.speed===speed}
        onClick={()=>onSpeed(speed)} aria-label={'Set speed '+speed+'x'}>{speed}×</button>)}
    </div>
    {(limit || scene.threat) && <div className="rw-risk" role="status">{scene.threat ? 'Threat at camp' : 'No food in stock'}</div>}
    <div className="rw-lower">
      {resumeLabel && <button className="rw-bar rw-resume" onClick={()=>onFollow('director')}>
        <ScanEye size={17}/> Resume camera
      </button>}
      <div className="rw-bar rw-feed">
        {(captions || background) && <div className="rw-speaking">
          <button className="rw-face" onClick={()=>openPanel(actor ? prompt : {kind:'transcript'})}
            aria-label={actor ? 'About '+actor.name : 'View transcript'}>
            {actor ? <CharacterPortraitSVG pawn={actor} size={46} animate={false}/> : <History size={20}/>}
          </button>
          <button data-plan-source="watch" className="rw-words" onClick={openMessage}
            onPointerDown={()=>{pressed.current=read;}}
            onPointerCancel={()=>{pressed.current=null;}}
            onKeyDown={()=>{pressed.current=null;}}
            aria-label={(target?.result ? 'Project result' : target ? 'Colony plans' : heading) + ' · ' + line}>
            <span className="rw-byline"><strong>{heading}</strong>
              {event && <small>{watchTopic(event)}{read.story?' ›':''}
                {' · '}{eventClock(state,event).slice(-5)}</small>}
              {observation && !event && !background && <small>{eventClock(state,observation).slice(-5)}</small>}
              {background && <small>Paused</small>}
            </span>
            <span className="rw-line" data-testid="watch-caption" key={event?.id}>{line}</span>
          </button>
        </div>}
        <div className="rw-tools">
          <label className="rw-follow">
            <Focus size={16}/><span aria-hidden>{followLabel}</span>
            <select aria-label="Follow" value={follow ?? ''} onChange={e=>onFollow(e.target.value || null)}>
              <option value="director">Automatic camera</option>
              <option value="">Fixed camera</option>
              <option value="project">Project</option>
              {pinned && <option value={follow!}>Location</option>}
              {unavailable && <option value={follow!} disabled>Away</option>}
              {crew.map(p=><option key={p.id} value={p.id}>Follow {p.name}</option>)}
            </select>
          </label>
          <button onClick={()=>openPanel({kind:'transcript'})} aria-label="Transcript" title="Transcript and captions">
            {captions ? <History size={18}/> : <Captions size={18}/>}
          </button>
          <button onClick={()=>openPanel(actor ? prompt : {kind:'transcript'})}>Why?</button>
          <button onClick={()=>onPlans()} aria-label="Plans" title="Plans" className="rw-plans">
            <ClipboardList size={20}/><span>Plans</span>
          </button>
          {active && <button onClick={()=>openPanel({kind:'takeover'})} className="rw-take">Take over</button>}
        </div>
      </div>
    </div>
    {panel && <WatchPanels wakeUnavailable={wakeUnavailable} state={state} panel={panel} project={task} captions={captions}
      toggleCaptions={()=>{
        if (captions) silentCaptions.add(state); else silentCaptions.delete(state);
        setCaptions(!captions);
      }}
      onClose={close} onPanel={setPanel} onActivate={activate} onTakeOver={take}
      onLocate={id=>{close();onFollow(id);}}/>}
  </section>;
}
