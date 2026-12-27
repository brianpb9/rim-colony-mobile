import { WatchDirector, composeShot, eventClock, watchCost, watchObservation, watchTopic } from '../src/components/watchDirector';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { emitLiving, startHandsFree } from '../src/game/ai/living';
import { TILE_SIZE } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';

export function runWatchDirectorTests() {
  let assertions = 0;
  function check(ok: unknown, msg: string): asserts ok {
    if (!ok) throw new Error(msg);
    assertions++;
  }
  const make = () => createInitialGameState('Watch room','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  const originalRandom = Math.random;
  try {
    let seed = 91701;
    Math.random = () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296);
    const s = make();
    const [a,b] = s.pawns.filter(p=>p.faction==='colony');
    const camera = new WatchDirector(s);
    const policy = JSON.stringify(s.autonomy!.policy);
    const still = camera.tick(s,0);
    check(!still.event && !s.living && s.speed===1,'Watch activated authority or invented a decision');
    check(camera.tick(s,8).focus===still.focus,'Cut away from a quiet shot too soon');
    check(camera.tick(s,3).focus!==still.focus,'Camera stuck on one inactive resident');
    check(startHandsFree(s),'Could not start fixture mandate');
    s.speed = 3;
    // Presentation-only fixtures. Source events are injected here to cover
    // closely spaced simultaneous observations without depending on RNG.
    const basis = {actor:a.id,other:b.id,plan:'practice',x:a.x,y:a.y};
    const first = emitLiving(s,{...basis,kind:'fact',text:'Can we work on planting?'});
    const reply = emitLiving(s,{...basis,actor:b.id,other:a.id,kind:'fact',text:'Could we try first aid?'});
    const decision = emitLiving(s,{...basis,kind:'decision',text:'First aid it is.',causes:[first,reply],
      debate:{exchange:first,evidence:reply,revision:'new',reporter:b.id,before:'planting',speakers:[a.id,b.id]}});
    check(camera.tick(s,.1).event?.id===first,'Missed the initial speaker');
    s.gameTime += 6;
    const effect = emitLiving(s,{...basis,kind:'effect',action:'train',decision,text:'Finished the lesson.'});
    check(camera.tick(s,2).event?.id===first,'3× stole reading time');
    const report = camera.tick(s,1.1);
    check(report.event?.id===reply && report.focus===b.id && report.companion===a.id,'Wrong reporter or witness');
    check(camera.tick(s,3.1).event?.id===decision,'Skipped the change of mind');
    const result = camera.tick(s,3.1);
    check(result.event?.id===effect && result.site,'Missed the outcome');
    const before = JSON.stringify(s);
    for (const [width,height] of [[320,568],[390,844],[844,390],[568,320]]) {
      const shot = composeShot(s,result,width,height,TILE_SIZE);
      check(shot && shot.zoom>=.55 && shot.zoom<=1.04,'Unusable lens');
      const x = width/2 + (result.site.x-shot.x)*shot.zoom*TILE_SIZE;
      const y = height/2 + (result.site.y-shot.y)*shot.zoom*TILE_SIZE;
      check(x>15 && x<width-15 && y>58 && y<height-99,'Proof site behind a fixed bar');
    }
    check(!camera.tick(s,3.1).event && JSON.stringify(s)===before,'Presentation changed simulation state');
    const lateScenes = new WatchDirector(s);
    emitLiving(s,{...basis,kind:'decision',plan:'practice-1',text:'Can we train?'});
    emitLiving(s,{...basis,kind:'decision',plan:'gathering-1',text:'A game at our table?'});
    emitLiving(s,{...basis,kind:'decision',plan:'recovery-1',text:'I’ll sit with you.'});
    const care = lateScenes.tick(s,.1);
    check(care.event && watchTopic(care.event)==='Aftercare' && care.companion===b.id,
      'A routine lesson displaced a visit to a casualty');
    const game = lateScenes.tick(s,4);
    check(game.event && watchTopic(game.event)==='Table game','Lost the gathering while tending a friend');
    const returned = new WatchDirector(s);
    check(!returned.tick(s,1).event,'Replayed stale conversation after returning');
    emitLiving(s,{...basis,kind:'fact',text:'A fresh report.'});
    check(returned.tick(s,.1).focus===a.id,'Missed fresh report');
    a.awayOnExpeditionId = 'test';
    check(!camera.tick(s,.1).event,'Absent speaker still talking');
    const hostile = {...b, faction:'raider' as const, id:'visible-raider'};
    s.pawns.push(hostile);
    const alarm = emitLiving(s,{...basis,actor:b.id,kind:'fact',plan:'guard-1',text:'Incoming raider.'});
    const interrupted = camera.tick(s,.1);
    check(interrupted.threat===hostile.id && interrupted.event?.id===alarm,'Danger did not interrupt');
    check(policy===JSON.stringify(s.autonomy!.policy),'Camera rewrote preferences');
    s.hour = 1;
    s.gameTime = 90;
    s.day = 2;
    check(eventClock(s,{sim:80})==='Day 1 · 23:00','Incorrect previous-day transcript time');

    // Two identical live sessions receive the exact same inputs. Only one
    // has a director running. Compare the whole world, including RNG state.
    const context = make();
    const [worker, other] = context.pawns.filter(p=>p.faction==='colony');
    worker.path=[];
    worker.job={type:'research',label:'Researching'};
    context.research.activeTech='electricity';
    context.research.progress.electricity=0;
    check(watchObservation(context,worker)==='Studying · Solar & Batteries 0%','Hid the active study');
    context.research.unlocked.electricity=true;
    check(watchObservation(context,worker)==='Researching','Announced a stale study');
    // The engine works at distance <= 1.55. A legitimate unfinished
    // waypoint can survive the entire study once the researcher is in reach.
    const desk=context.tiles[18][18];
    context.research.unlocked.electricity=false;
    context.research.progress.electricity=60;
    worker.job={type:'research',label:'Researching',targetX:18,targetY:18,progress:60};
    desk.structure={type:'research_bench',hp:100,maxHp:100};
    worker.x=20.04;
    worker.y=18.5;
    worker.path=[{x:19.5,y:18.5}];
    check(watchObservation(context,worker).startsWith('Studying · Solar & Batteries'),'Leftover waypoint obscured real research');
    worker.x=20.06;
    check(watchObservation(context,worker).startsWith('To the desk'),'Travelling researcher shown as working');
    worker.path=[];
    check(watchObservation(context,worker).startsWith('Research paused'),'Missing path reported as work');
    worker.x=19.5;
    context.research.unlocked.electricity=true;
    check(watchObservation(context,worker)==='Research complete','Finished study still labelled in progress');
    desk.structure=null;
    check(watchObservation(context,worker).includes('Desk unavailable'),'Destroyed desk still usable on HUD');
    desk.structure={type:'table',hp:70,maxHp:70};
    worker.path=[{x:19.5,y:18.5}];
    worker.job={type:'eat',label:'Eating at table',targetX:18,targetY:18};
    check(watchObservation(context,worker)==='Walking to the table','Meal announced before arrival');
    worker.path=[];
    check(watchObservation(context,worker)==='Eating at table','Present diner still shown in transit');
    desk.structure=null;
    check(watchObservation(context,worker)==='Eating','Missing table still reported in use');
    worker.job={type:'socialize',label:'Talking',targetId:other.id};
    worker.x=other.x;
    worker.y=other.y;
    context.workshop={last:{},next:0,results:{},favors:{[worker.id]:{teacher:other.id,effect:'past'}}};
    check(watchObservation(context,worker).includes('Lesson still owed'),'Missing first-hand promise');
    worker.job.care='care-1';
    worker.job.label='Keeping watch';
    check(watchObservation(context,worker)==='Keeping watch','A past lesson hid an active commitment');
    delete worker.job.care;
    other.dead=true;
    check(!watchObservation(context,worker).includes('owed'),'Prompted a lesson with someone who died');
    worker.job={type:'idle',label:'Idle'};
    worker.hp=35;
    check(watchObservation(context,worker).includes('35/'),'No sign of a wounded worker');
    const social=new WatchDirector(context);
    startHandsFree(context);
    const who={actor:worker.id,x:worker.x,y:worker.y};
    emitLiving(context,{...who,kind:'decision',plan:'practice-1',text:'Practicing together.'});
    emitLiving(context,{...who,kind:'decision',plan:'play-1',text:'Play with Rex.'});
    const shift=emitLiving(context,{...who,kind:'decision',plan:'favor-1',text:'I can cover the watch.'});
    const reportId=emitLiving(context,{...who,kind:'fact',plan:'kin-1',text:'My family called.'});
    const changeId=emitLiving(context,{...who,kind:'decision',plan:'kin-1',text:'Check the map.',causes:[reportId]});
    const reportFrame=social.tick(context,.1);
    check(reportFrame.event?.id===reportId && watchTopic(reportFrame.event)==='Family','Family news missed beneath routine jobs');
    check(social.tick(context,3.2).event?.id===changeId,'Missed family decision');
    const swap=social.tick(context,3.2);
    check(swap.event?.id===shift && watchCost(context,swap.event)?.includes('shift'),'Costly shift missed beneath leisure');
    check(context.living?.events.every(e=>e.kind!=='effect'),'Observer created a result');
    const bare = make();
    const watched = structuredClone(bare);
    function run(state: typeof bare, visible: boolean) {
      seed = 91713;
      startHandsFree(state);
      const director = visible && new WatchDirector(state);
      const ids = new Set<string>();
      for (let i=0; i<30*40; i++) {
        stepSimulation(state,1/30);
        if (director && i%5===0) {
          const frame = director.tick(state,1/6);
          composeShot(state,frame,390,844,TILE_SIZE);
          if (frame.event) ids.add(frame.event.id);
        }
      }
      return ids;
    }
    run(bare,false);
    const ids = run(watched,true);
    check(ids.size>1 && watched.living!.events.some(e=>ids.has(e.id) && e.kind==='effect'),
      'No verified effects from the actual session reached the camera');
    check(JSON.stringify(bare)===JSON.stringify(watched),'A hidden or visible camera changed the replay');
    return {assertions,detail:'Timed turns, danger, visible evidence, no stale speaker and identical simulation with camera on or off'};
  } finally {
    Math.random = originalRandom;
  }
}
