import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptLiveAdviceResult,
  adviserContext,
  planningBrief,
  adoptFocusResult,
  civDirectiveLabel,
  focusLabel,
  adviceHold,
  briefFor,
  crewFor,
  clearAdvice,
  clearCouncilFeed,
  estimateCouncilCallCost,
  estimateSingleCallTokens,
  getCivDirectives,
  getCouncilFeed,
  isCallLimitReached,
  normalizeCouncilCallLimit,
  recordCouncilFeed,
  requestProviderCouncil,
  sanitizeCouncilText,
  strategicFallbackBrief,
  validateCouncilEndpoint,
  validCouncilModel,
  COUNCIL_CALL_LIMIT_PRESETS,
  COUNCIL_FEED_MAX,
  PROVIDER_PRESETS,
  type AdviceOutcome,
  type CouncilCallLimit,
  type CouncilProviderId,
  type LeaderCivDirectives,
} from '../game/ai/adviser';
import { handsFreeActive } from '../game/ai/living';
import { requestPhoneAdvice, testPhoneOpenAI, validPhoneModel } from '../game/ai/phoneOpenAI';
import * as liveBridgeModule from '../game/liveRuntimeBridge';
import {
  createAiMindStream,
  deserializeAiMindStream,
  extractColonyTelemetrySnapshot,
  recordLiveLlmCouncilDecision,
  synthesizeGroundedCouncilExchange,
  type AiMindStreamState,
  type AiThoughtCategory,
} from '../game/systems/aiThoughtStream';
import type { GameState } from '../game/types';

const LazyAiMindFeedPanel = lazy(() => import('./AiMindFeedPanel'));

type Kind='API'|'ChatGPT';
export type PhoneDecisionTrace={
  mode:'direct'|'priority';
  job:string;
  provider?:CouncilProviderId;
  leaderModel:string;
  crewModel:string;
  accepted:boolean;
  actor?:string;
  actorId?:string;
  plan?:string;
  blocker?:string;
  directives?:LeaderCivDirectives;
  strategicNote?:string;
  leaderSpeech?:string;
  crewSpeech?:string;
};
type Model={slug:string;display_name:string};
type Link={
  kind:Kind;
  provider:CouncilProviderId;
  endpoint:string;
  callLimit:CouncilCallLimit;
  cap:number;
  interval:number;
  result?:string;
  trace?:PhoneDecisionTrace;
  models:Model[];
  crewModels?:Model[];
  key:string;
  owner?:string;
  label?:string;
  leader:string;
  crew:string;
  grant:number;
  used:number;
  next:number;
  message:string;
  transientFailures?:number;
  pending?:AbortController;
};
export const PHONE_DEVICE_PROFILE_KEY='rimfront_device_ai_profile_v1';
export type StickyDeviceAIProfile={
  provider:CouncilProviderId;
  endpoint:string;
  key:string;
  leader:string;
  crew:string;
  interval:number;
  callLimit:CouncilCallLimit;
  autoReconnect:boolean;
  rememberOnDevice:boolean;
  models?:Model[];
  crewModels?:Model[];
};
const links=new WeakMap<GameState,Link>();
const device=()=>typeof location!=='undefined'&&typeof document!=='undefined'&&location.hostname==='127.0.0.1'&&!!document.querySelector('meta[name="rimfront-device"][content="local"]');
const hidden=()=>typeof document!=='undefined'&&document.hidden;
export const PHONE_SESSION_LIMIT=6;
export const PHONE_INTERVAL_PRESETS=[30000,60000,120000,300000] as const;
export const DEFAULT_PHONE_INTERVAL=60000;
export function normalizePhoneInterval(raw:unknown,fallback:number=DEFAULT_PHONE_INTERVAL):number{
  const parsed=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw.trim()):NaN;
  if((PHONE_INTERVAL_PRESETS as readonly number[]).includes(parsed))return parsed;
  return (PHONE_INTERVAL_PRESETS as readonly number[]).includes(fallback)?fallback:DEFAULT_PHONE_INTERVAL;
}
const PROVIDER_ORDER:CouncilProviderId[]=['openai','gemini','anthropic','custom_bridge'];
// Fresh per authorization, private to this document. Never use sessionStorage:
// browsers can copy it into a duplicated tab.
let tab='';
const freshTab=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
async function local(op:'status'|'login'|'respond'|'logout',body?:unknown,signal?:AbortSignal,owner=tab){
  if(!device())throw Error('Local edition required.');
  if(!owner)owner=tab=freshTab();
  const r=await fetch('/device/'+op,{method:op==='status'?'GET':'POST',signal,mode:'same-origin',cache:'no-store',redirect:'error',
    credentials:'omit',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json','X-RimFront':'1','X-RimFront-Session':owner},
    body:op==='status'?undefined:JSON.stringify(body??{})});
  if(op==='logout'){
    if((r.ok||r.status===502)&&(await r.json()).closed===true)return {revoked:r.ok};
    throw Error('Logout not confirmed.');
  }
  if(!r.ok)throw Object.assign(new Error('ChatGPT plan unavailable.'),{status:r.status});
  return r.json();
}
function dedupeModels(list:Model[]):Model[]{
  const seen=new Set<string>();
  const out:Model[]=[];
  for(const m of list){
    if(!seen.has(m.slug)){seen.add(m.slug);out.push(m)}
  }
  return out;
}
function isValidProviderModel(provider:CouncilProviderId,slug:unknown):slug is string{
  return typeof slug==='string'&&(provider==='openai'?validPhoneModel(slug):validCouncilModel(provider,slug));
}
function sanitizeModelList(provider:CouncilProviderId,raw:unknown):Model[]{
  if(!Array.isArray(raw))return [];
  const valid:Model[]=[];
  for(const item of raw){
    if(item&&typeof item==='object'&&isValidProviderModel(provider,(item as {slug?:unknown}).slug)&&
        typeof (item as {display_name?:unknown}).display_name==='string'){
      valid.push({slug:(item as Model).slug,display_name:(item as Model).display_name.slice(0,80)});
    }
  }
  return dedupeModels(valid);
}
function resolveProfileModels(profile:StickyDeviceAIProfile):{models:Model[];crewModels:Model[]}{
  const preset=PROVIDER_PRESETS[profile.provider];
  const leaderSeed:Model[]=[
    ...(profile.models??[]),
    ...preset.leaderModels.map(m=>({slug:m.slug,display_name:m.display_name})),
    ...(isValidProviderModel(profile.provider,profile.leader)?[{slug:profile.leader,display_name:profile.leader}]:[]),
  ];
  const crewSeed:Model[]=[
    ...(profile.crewModels??profile.models??[]),
    ...preset.crewModels.map(m=>({slug:m.slug,display_name:m.display_name})),
    ...(profile.crew!=='local'&&isValidProviderModel(profile.provider,profile.crew)?[{slug:profile.crew,display_name:profile.crew}]:[]),
  ];
  return {
    models:sanitizeModelList(profile.provider,leaderSeed),
    crewModels:sanitizeModelList(profile.provider,crewSeed),
  };
}
function getDeviceStorage():Storage|null{
  try{
    if(typeof localStorage==='undefined')return null;
    return localStorage;
  }catch{return null}
}
function normalizeStickyProfile(raw:unknown):StickyDeviceAIProfile|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const obj=raw as Record<string,unknown>;
  const provider=obj.provider;
  if(typeof provider!=='string'||!Object.hasOwn(PROVIDER_PRESETS,provider))return null;
  const pid=provider as CouncilProviderId;
  const preset=PROVIDER_PRESETS[pid];
  const endpointRaw=typeof obj.endpoint==='string'&&obj.endpoint.trim()?obj.endpoint:preset.defaultEndpoint;
  const endpointCheck=validateCouncilEndpoint(endpointRaw,pid);
  if(!endpointCheck.ok)return null;
  const key=typeof obj.key==='string'?obj.key.trim():'';
  if(key.length>500||/[\r\n\u0000-\u001f\u007f]/.test(key))return null;
  if(preset.requiresKey&&!key)return null;
  const leader=typeof obj.leader==='string'?obj.leader.trim():'';
  const crew=typeof obj.crew==='string'?obj.crew.trim():'local';
  if(!isValidProviderModel(pid,leader))return null;
  if(crew!=='local'&&!isValidProviderModel(pid,crew))return null;
  const interval=normalizePhoneInterval(obj.interval,DEFAULT_PHONE_INTERVAL);
  const callLimit=normalizeCouncilCallLimit(obj.callLimit as CouncilCallLimit|number|string|undefined,PHONE_SESSION_LIMIT);
  const rememberOnDevice=obj.rememberOnDevice!==false;
  if(!rememberOnDevice)return null;
  const autoReconnect=obj.autoReconnect!==false;
  const models=sanitizeModelList(pid,obj.models);
  const crewModels=sanitizeModelList(pid,obj.crewModels);
  return {
    provider:pid,
    endpoint:endpointCheck.url,
    key,
    leader,
    crew,
    interval,
    callLimit,
    autoReconnect,
    rememberOnDevice:true,
    ...(models.length?{models}:{}),
    ...(crewModels.length?{crewModels}:{}),
  };
}
export function loadStickyPhoneProfile():StickyDeviceAIProfile|null{
  const store=getDeviceStorage();
  if(!store)return null;
  try{
    const raw=store.getItem(PHONE_DEVICE_PROFILE_KEY);
    if(!raw)return null;
    return normalizeStickyProfile(JSON.parse(raw));
  }catch{return null}
}
export function saveStickyPhoneProfile(profile:StickyDeviceAIProfile):boolean{
  const normalized=normalizeStickyProfile(profile);
  if(!normalized)return false;
  const store=getDeviceStorage();
  if(!store)return false;
  try{
    store.setItem(PHONE_DEVICE_PROFILE_KEY,JSON.stringify(normalized));
    return true;
  }catch{return false}
}
export function pauseStickyPhoneAutoReconnect():void{
  const saved=loadStickyPhoneProfile();
  if(!saved||!saved.autoReconnect)return;
  saveStickyPhoneProfile({...saved,autoReconnect:false});
}
export function forgetStickyPhoneProfile():void{
  const store=getDeviceStorage();
  if(!store)return;
  try{store.removeItem(PHONE_DEVICE_PROFILE_KEY)}catch{ /* ignore storage restrictions */ }
}
function formatUsd(usd:number):string{
  if(usd<=0)return '$0.00';
  if(usd<0.001)return '<$0.001';
  return '$'+usd.toFixed(4).replace(/0+$/,'').replace(/\.$/,'');
}
export function stopPhone(s:GameState){
  const x=links.get(s);
  if(x){links.delete(s);x.pending?.abort();x.key='';clearAdvice(s)}
}
export function disconnectPhone(s:GameState,forgetSaved=false){
  if(forgetSaved)forgetStickyPhoneProfile();
  else pauseStickyPhoneAutoReconnect();
  stopPhone(s);
}
export const phoneLink=(s:GameState)=>links.get(s);
function attachStickyPhoneAPI(s:GameState,triggerTick:boolean):boolean{
  if(!handsFreeActive(s)||!s.living||s.gameOver||s.victory)return false;
  const existing=links.get(s);
  if(existing){
    if(existing.kind!=='API')return false;
    const preset=PROVIDER_PRESETS[existing.provider];
    const usable=Number.isFinite(existing.next)&&!isCallLimitReached(existing.used,existing.callLimit)&&
      (!preset.requiresKey||Boolean(existing.key));
    if(existing.grant===s.living.sessions)return usable;
    existing.pending?.abort();
    delete existing.pending;
    clearAdvice(s);
    if(usable){
      existing.grant=s.living.sessions;
      existing.next=0;
      existing.transientFailures=0;
      existing.message='Reconnected for Autopilot.';
      if(triggerTick)tickPhone(s);
      return true;
    }
    links.delete(s);
  }
  const saved=loadStickyPhoneProfile();
  if(!saved||!saved.rememberOnDevice||!saved.autoReconnect)return false;
  const {models,crewModels}=resolveProfileModels(saved);
  if(!models.some(m=>m.slug===saved.leader)||(saved.crew!=='local'&&!crewModels.some(m=>m.slug===saved.crew)))return false;
  const cap=saved.callLimit==='unlimited'?Infinity:saved.callLimit;
  links.set(s,{
    kind:'API',
    provider:saved.provider,
    endpoint:saved.endpoint,
    callLimit:saved.callLimit,
    cap,
    interval:saved.interval,
    models,
    crewModels,
    key:saved.key,
    leader:saved.leader,
    crew:saved.crew,
    grant:s.living.sessions,
    used:0,
    next:0,
    transientFailures:0,
    message:'Reconnected saved device API.',
  });
  if(triggerTick)tickPhone(s);
  return true;
}
export function ensureStickyPhoneAPI(s:GameState):boolean{
  return attachStickyPhoneAPI(s,true);
}
export function startPhoneAPI(s:GameState,config:{
  key:string;
  models:Model[];
  crewModels?:Model[];
  leader:string;
  crew:string;
  interval?:number;
  reset?:()=>void;
  provider?:CouncilProviderId;
  endpoint?:string;
  callLimit?:CouncilCallLimit;
  sessionCap?:CouncilCallLimit;
  rememberOnDevice?:boolean;
}):boolean{
  const provider:CouncilProviderId=config.provider??'openai';
  const preset=PROVIDER_PRESETS[provider];
  if(!preset)return false;
  const endpointCheck=validateCouncilEndpoint(config.endpoint??preset.defaultEndpoint,provider);
  if(!endpointCheck.ok)return false;
  const checkModel=(slug:string)=>isValidProviderModel(provider,slug);
  const models=dedupeModels(config.models.filter(m=>checkModel(m.slug)&&typeof m.display_name==='string'));
  const crewPool=dedupeModels((config.crewModels??config.models).filter(m=>checkModel(m.slug)&&typeof m.display_name==='string'));
  const trimmed=config.key.trim();
  const interval=normalizePhoneInterval(config.interval,DEFAULT_PHONE_INTERVAL);
  const callLimit=normalizeCouncilCallLimit(config.callLimit??config.sessionCap,PHONE_SESSION_LIMIT);
  const cap=callLimit==='unlimited'?Infinity:callLimit;
  if(!handsFreeActive(s)||!s.living||(preset.requiresKey&&!trimmed)||!models.some(m=>m.slug===config.leader)||
      config.crew!=='local'&&!crewPool.some(m=>m.slug===config.crew))return false;
  config.reset?.();
  stopPhone(s);
  if(config.rememberOnDevice===false){
    forgetStickyPhoneProfile();
  }else{
    saveStickyPhoneProfile({
      provider,
      endpoint:endpointCheck.url,
      key:trimmed,
      leader:config.leader,
      crew:config.crew,
      models,
      crewModels:crewPool,
      interval,
      callLimit,
      autoReconnect:true,
      rememberOnDevice:true,
    });
  }
  links.set(s,{
    kind:'API',provider,endpoint:endpointCheck.url,callLimit,cap,interval,models,crewModels:crewPool,
    key:trimmed,leader:config.leader,crew:config.crew,
    grant:s.living.sessions,used:0,next:0,transientFailures:0,message:'Waiting for safe work.',
  });
  tickPhone(s);
  return true;
}
export function setPhoneCallLimit(s:GameState,nextLimit:CouncilCallLimit):boolean{
  const link=links.get(s);
  if(!link||!Number.isFinite(link.next)||isCallLimitReached(link.used,link.callLimit))return false;
  const normalized=normalizeCouncilCallLimit(nextLimit,link.callLimit);
  link.callLimit=normalized;
  link.cap=normalized==='unlimited'?Infinity:normalized;
  if(link.kind==='API'){
    const saved=loadStickyPhoneProfile();
    if(saved&&saved.provider===link.provider){
      saveStickyPhoneProfile({...saved,callLimit:normalized});
    }
  }
  return true;
}
export function setPhoneInterval(s:GameState,nextInterval:number):boolean{
  const link=links.get(s);
  if(!link||!Number.isFinite(link.next)||isCallLimitReached(link.used,link.callLimit))return false;
  const normalized=normalizePhoneInterval(nextInterval,link.interval);
  link.interval=normalized;
  if(link.next>performance.now()+normalized){
    link.next=performance.now()+normalized;
  }
  if(link.kind==='API'){
    const saved=loadStickyPhoneProfile();
    if(saved&&saved.provider===link.provider){
      saveStickyPhoneProfile({...saved,interval:normalized});
    }
  }
  return true;
}
export function askPhoneNow(s:GameState):boolean{
  if(!handsFreeActive(s)||s.gameOver||s.victory||hidden())return false;
  let link=links.get(s);
  if(!link){
    if(!attachStickyPhoneAPI(s,false))return false;
    link=links.get(s);
  }
  if(!link||link.pending||!Number.isFinite(link.next)||isCallLimitReached(link.used,link.callLimit))return false;
  link.next=0;
  tickPhone(s);
  return Boolean(links.get(s)?.pending);
}
export function setPhoneModel(s:GameState,role:'leader'|'crew',slug:string):boolean{
  const link=links.get(s);
  if(!link||!Number.isFinite(link.next)||isCallLimitReached(link.used,link.callLimit))return false;
  const pool=role==='crew'?(link.crewModels??link.models):link.models;
  if(!(role==='crew'&&slug==='local')&&!pool.some(m=>m.slug===slug))return false;
  // The request in flight already has a snapshot. Retain budget, grant and cooldown.
  link[role]=slug;
  if(link.kind==='API'){
    const saved=loadStickyPhoneProfile();
    if(saved&&saved.provider===link.provider){
      saveStickyPhoneProfile({...saved,[role]:slug,models:link.models,crewModels:link.crewModels??link.models});
    }
  }
  return true;
}
export function tickPhone(s:GameState){
  let x=links.get(s);
  if(!handsFreeActive(s)||s.gameOver||s.victory){
    if(x)stopPhone(s);
    return false;
  }
  if(!x){
    if(!attachStickyPhoneAPI(s,false))return false;
    x=links.get(s);
    if(!x)return false;
  }
  if(x.grant!==s.living?.sessions){
    if(x.kind==='API'&&s.living){
      x.pending?.abort();
      delete x.pending;
      clearAdvice(s);
      const preset=PROVIDER_PRESETS[x.provider];
      const stillUsable=Number.isFinite(x.next)&&!isCallLimitReached(x.used,x.callLimit)&&
        (!preset.requiresKey||Boolean(x.key));
      if(stillUsable){
        x.grant=s.living.sessions;
        x.next=0;
        x.transientFailures=0;
        x.message='Reconnected for Autopilot.';
      }else{
        links.delete(s);
        if(!attachStickyPhoneAPI(s,false))return false;
        x=links.get(s);
        if(!x)return false;
      }
    }else{
      stopPhone(s);return false;
    }
  }
  if(x.pending||isCallLimitReached(x.used,x.callLimit)||performance.now()<x.next||hidden())return true;
  x.next=performance.now()+2400;
  const wait=adviceHold(s);
  if(wait){x.message=wait;return true}
  const direct=briefFor(s);
  const needsStrategy=direct.options.length<2||direct.meals<direct.crew*2||
      direct.wood<(s.autonomy?.policy.reserve??0);
  const planned=needsStrategy?planningBrief(s):undefined;
  const fallback=planned&&planned.brief.options.length<2&&x.kind==='API'?strategicFallbackBrief(s):null;
  const strategy=fallback??planned;
  const strategicReview=Boolean(fallback?.strategicReview);
  const brief=strategy?.brief??direct;
  if(brief.options.length<(strategicReview?1:2)){
    x.message='No choice between work roles. Check who is on duty and which roles are enabled.';return true
  }
  const req=x.pending=new AbortController();
  const crewRows=strategy?.profiles??crewFor(s,brief);
  const civContext=adviserContext(s);
  const body={...brief,model:x.leader,...(strategy?{planning:true}:{}),
    ...(x.crew==='local'?{}:{members:x.crew,crewOptions:crewRows})};
  const active=()=>links.get(s)===x&&handsFreeActive(s)&&x.grant===s.living?.sessions&&!req.signal.aborted&&
    !s.gameOver&&!s.victory&&!hidden();
  const reserve=()=>{if(!active()||isCallLimitReached(x.used,x.callLimit))return false;x.used++;return true};
  x.message=(strategicReview?'Strategic council review · ':strategy?'Planning the next shifts · ':'Comparing ')+brief.options.map(o=>o.job).join(', ')+'…';
  x.next=performance.now()+x.interval;
  const timer=setTimeout(()=>req.abort(),60000);
  const request=x.kind==='ChatGPT'
    ? requestPhoneAdvice(body,async({model,instructions,prompt},signal)=>(await local('respond',{model,instructions,prompt},signal,x.owner)).text,req.signal,reserve)
    : requestProviderCouncil({
        provider:x.provider,endpoint:x.endpoint,key:x.key,
        leaderModel:x.leader,crewModel:x.crew,planning:Boolean(strategy),strategicReview,civContext,
      },brief,x.crew==='local'?undefined:crewRows,req.signal,reserve);
  void request.then(a=>{
    if(links.get(s)!==x)return;
    x.transientFailures=0;
    const mode:'direct'|'priority'=strategy?'priority':'direct';
    const job=brief.options[a.choice].job;
    const crewModel=a.worker!==undefined?body.members!:'Local AI';
    const leaderTokens='leaderTokens' in a&&typeof a.leaderTokens==='number'?a.leaderTokens:estimateSingleCallTokens('leader',brief.options.length);
    const crewTokens='crewTokens' in a&&typeof a.crewTokens==='number'?a.crewTokens:(a.worker!==undefined?estimateSingleCallTokens('crew',crewRows?.[a.choice]?.length??2):0);
    const directives:LeaderCivDirectives|undefined='directives' in a?(a as {directives?:LeaderCivDirectives}).directives:undefined;
    const crewSpeech:string|undefined='crewSpeech' in a&&(a as {crewSpeech?:unknown}).crewSpeech&&typeof (a as {crewSpeech?:unknown}).crewSpeech==='string'
      ? (a as {crewSpeech?:string}).crewSpeech
      : undefined;
    const meta={
      provider:x.provider,
      leaderModel:body.model,
      leaderTokens,
      crewModel:x.crew==='local'?undefined:x.crew,
      crewTokens,
      crewReason:a.workerReason,
      crewSpeech,
      crewFallback:Boolean(a.memberFailed),
      directives,
      secrets:x.key?[x.key]:undefined,
    };
    const outcome:AdviceOutcome=!active()
      ? {ok:false,blocker:hidden()?'Tab moved to the background. Local AI kept control.':
          req.signal.aborted?'Request was cancelled. Local AI kept control.':
          s.gameOver||s.victory?'Colony session ended.':'Autopilot session changed. Local AI kept control.'}
      : strategy
        ? adoptFocusResult(s,brief,a.choice,a.reason,a.worker,meta)
        : acceptLiveAdviceResult(s,brief,a.choice,a.reason,a.worker,meta);
    if(!active()&&!outcome.ok){
      if(hidden())x.next=Math.min(x.next,performance.now()+5000);
      recordCouncilFeed(s,{
        role:'leader',provider:x.provider,model:body.model,proposal:(strategy?'priority:':'')+job,
        status:'rejected',reason:outcome.blocker,estTokens:leaderTokens,
      },meta.secrets);
    }
    if(outcome.ok){
      x.result='Leader · '+body.model+' chose '+job+'. Crew · '+crewModel+' · '+outcome.actor+'.';
      x.trace={mode,job:outcome.job,provider:x.provider,leaderModel:body.model,crewModel,accepted:true,
        actor:outcome.actor,actorId:outcome.actorId,plan:outcome.plan,
        ...(directives?{directives}:{}),
        ...(directives?.strategic_note?{strategicNote:directives.strategic_note}:{}),
        ...(directives?.leader_speech?{leaderSpeech:directives.leader_speech}:{}),
        ...(crewSpeech&&!a.memberFailed?{crewSpeech}:{})};
      x.message=a.reason+(a.workerReason?' '+a.workerReason:
        a.memberFailed?' Local AI chose the worker.':body.members?' Only one worker qualified.':'');
    }else{
      x.result=undefined;
      x.trace={mode,job,provider:x.provider,leaderModel:body.model,crewModel,accepted:false,blocker:outcome.blocker};
      x.message=outcome.blocker;
    }
  }).catch((e:unknown)=>{
    if(links.get(s)!==x)return;
    const prevKey=x.key;
    const errStatus=typeof (e as {status?:unknown})?.status==='number'?(e as {status:number}).status:0;
    const transient=x.kind==='API'&&(req.signal.aborted||hidden()||errStatus===0||errStatus===408||errStatus>=500);
    if(transient){
      const failures=(x.transientFailures??0)+1;
      x.transientFailures=failures;
      const cooldownMs=Math.min(x.interval,15000*Math.min(4,failures));
      x.next=performance.now()+cooldownMs;
      const rawTransient=hidden()?'Tab moved to background. Will resume automatically. Local AI continues.':
        req.signal.aborted?'Request timed out. Retrying after cooldown. Local AI continues.':
        e instanceof Error?e.message:'Temporary network hiccup. Retrying after cooldown. Local AI continues.';
      const cleanTransient=sanitizeCouncilText(rawTransient,125,prevKey?[prevKey]:undefined)||'Temporary network hiccup.';
      x.message=/retry|resume/i.test(cleanTransient)?cleanTransient:cleanTransient+' Retrying after cooldown.';
    }else{
      x.key='';x.next=Infinity;
      if(x.kind==='API'&&(errStatus===401||errStatus===403)){
        pauseStickyPhoneAutoReconnect();
      }
      const rawMsg=req.signal.aborted?'Request timed out. Local AI continues.':
        x.kind==='API'&&e instanceof Error?e.message:'Check your ChatGPT plan and sign in again. Local AI continues.';
      x.message=sanitizeCouncilText(rawMsg,160,prevKey?[prevKey]:undefined)||'Adviser unavailable. Local AI continues.';
    }
    x.trace={mode:strategy?'priority':'direct',job:brief.options.map(o=>o.job).join('/'),provider:x.provider,
      leaderModel:body.model,crewModel:body.members??'Local AI',accepted:false,blocker:x.message};
    recordCouncilFeed(s,{
      role:'leader',provider:x.provider,model:body.model,proposal:brief.options.map(o=>o.job).join('/'),
      status:'fallback',reason:x.message,estTokens:0,
    },prevKey?[prevKey]:undefined);
  }).finally(()=>{
    clearTimeout(timer);delete x.pending;
    if(isCallLimitReached(x.used,x.callLimit))x.key='';
  });
  return true;
}
const box='rounded-xl bg-[#17272d] border border-[#42555c] p-3 space-y-2 min-w-0';
const btn='w-full rounded-xl min-h-11 px-2 py-2 font-bold disabled:opacity-50 disabled:text-slate-400 ';
const field='block w-full min-w-0 max-w-full rounded-lg bg-[#24383f] p-2 min-h-11 border border-white/20 text-base';
function ModelControls({kind,leaderModels,crewModels,leader,crew,chooseLeader,chooseCrew}:{
  kind:Kind;leaderModels:Model[];crewModels:Model[];leader:string;crew:string;
  chooseLeader:(id:string)=>void;chooseCrew:(id:string)=>void;
}){
  const leaderNames=leaderModels.map(m=><option key={m.slug} value={m.slug}>{m.display_name}</option>);
  const crewNames=crewModels.map(m=><option key={m.slug} value={m.slug}>{m.display_name}</option>);
  return <>
    <label className="block">Leader Model · multi-day districts, quotas &amp; strategy
      <select className={field} aria-label={kind+' leader model'} value={leader} onChange={e=>chooseLeader(e.target.value)}>
        {!leader&&<option value="" disabled>Choose leader model</option>}{leaderNames}
      </select>
    </label>
    <label className="block">Crew Model · tactical shift voice &amp; worker pick
      <select className={field} aria-label={kind+' crew model'} value={crew} onChange={e=>chooseCrew(e.target.value)}>
        {!crew&&<option value="" disabled>Choose crew model</option>}
        <option value="local">Local AI (0 extra calls)</option>{crewNames}
      </select>
    </label>
    {leaderModels.length===1&&crewModels.length===1&&<p className="text-xs text-[#f4cd9a]">This account listed one compatible model.</p>}
  </>;
}
function CouncilFeedLog({s,update}:{s:GameState;update:()=>void}){
  const feed=getCouncilFeed(s);
  const badge=(status:'applied'|'rejected'|'fallback')=>
    status==='applied'?'bg-emerald-900/70 text-emerald-200 border-emerald-500/40':
    status==='rejected'?'bg-amber-900/70 text-amber-200 border-amber-500/40':
    'bg-slate-800/80 text-slate-200 border-slate-500/40';
  const roleBadge=(role:'leader'|'crew')=>
    role==='leader'
      ? 'bg-amber-950/80 text-[#f7c36e] border-amber-500/40'
      : 'bg-cyan-950/80 text-[#b6e9d6] border-cyan-500/40';
  return <details data-testid="council-feed" className={box}>
    <summary className="cursor-pointer min-h-11 py-2 font-bold text-[#f7c36e] flex items-center justify-between gap-2">
      <span>Live Council Decisions</span>
      <span className="text-xs font-normal text-[#b6e9d6]">{feed.length} / {COUNCIL_FEED_MAX}</span>
    </summary>
    <div className="space-y-2 pt-1">
      {!feed.length
        ? <p className="text-xs text-[#bfcdcd]">No council decisions recorded yet. Enable an adviser to watch Leader strategy and Crew shift proposals validated live against local colony safety rules.</p>
        : <>
          <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {feed.slice().reverse().map(entry=><li key={entry.id} className="rounded-lg bg-[#101c20] border border-white/10 p-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className={'px-1.5 py-0.5 rounded border text-[11px] font-bold uppercase tracking-wide '+roleBadge(entry.role)}>
                  {entry.role==='leader'?'Leader · Strategy':'Crew · Tactics'} · {entry.provider}
                </span>
                <span className={'px-1.5 py-0.5 rounded border text-[11px] font-semibold uppercase '+badge(entry.status)}>{entry.status}</span>
              </div>
              <p className="text-[#c9e6df] break-words"><strong>{entry.proposal}</strong> · {entry.model} · ~{entry.estTokens} tok</p>
              <p className="text-[#bfcdcd] break-words">{entry.reason}</p>
              {entry.speech&&<p className="text-[#f7d996] break-words">{entry.role==='leader'?'👑':'💬'} &ldquo;{entry.speech}&rdquo;</p>}
              {entry.directiveSummary&&<p className="text-[#f6c987] break-words font-semibold">Directives · {entry.directiveSummary}</p>}
              {entry.strategicNote&&<p className="text-[#b6e9d6] break-words italic">Council note · {entry.strategicNote}</p>}
            </li>)}
          </ul>
          <button type="button" className={btn+'rim-btn-steel text-xs'} onClick={()=>{clearCouncilFeed(s);update()}}>Clear decision log</button>
        </>}
    </div>
  </details>;
}
function CallLimitControls({callLimit,onChange,disabled=false}:{
  callLimit:CouncilCallLimit;onChange:(next:CouncilCallLimit)=>void;disabled?:boolean;
}){
  const isUnlimited=callLimit==='unlimited';
  const [customText,setCustomText]=useState(isUnlimited?'50':String(callLimit));
  useEffect(()=>{
    if(callLimit!=='unlimited')setCustomText(String(callLimit));
  },[callLimit]);
  return <div data-testid="call-limit-controls" className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-[#e5f3f2]">Session call budget</span>
      <span className="text-xs text-[#b6e9d6]">{isUnlimited?'Unlimited (no cap)':callLimit+' calls'}</span>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Call budget presets">
      {COUNCIL_CALL_LIMIT_PRESETS.map(presetVal=>{
        const selected=callLimit===presetVal;
        return <button key={String(presetVal)} type="button" disabled={disabled}
          aria-pressed={selected}
          onClick={()=>onChange(presetVal)}
          className={'min-h-[44px] min-w-0 rounded-lg px-2 py-2 text-xs font-bold whitespace-nowrap disabled:text-slate-400 '+(selected?'rim-btn-brass':'rim-btn-steel')}>
          {presetVal==='unlimited'?'Unlimited':presetVal}
        </button>;
      })}
    </div>
    <div className="grid grid-cols-2 gap-2 items-end">
      <label className="block text-xs">Custom call limit
        <input className={field} type="number" min={1} step={1} inputMode="numeric"
          aria-label="Custom session call limit"
          disabled={disabled||isUnlimited}
          value={isUnlimited?'':customText}
          placeholder={isUnlimited?'Unlimited':'e.g. 50 or 500'}
          onChange={e=>{
            const raw=e.target.value;
            setCustomText(raw);
            if(/^\d+$/.test(raw)){
              const parsed=Number(raw);
              if(Number.isSafeInteger(parsed)&&parsed>=1)onChange(parsed);
            }
          }}/>
      </label>
      <button type="button" disabled={disabled} aria-pressed={isUnlimited}
        onClick={()=>onChange(isUnlimited?normalizeCouncilCallLimit(customText,25):'unlimited')}
        className={btn+(isUnlimited?'rim-btn-brass':'rim-btn-steel')+' text-xs'}>
        {isUnlimited?'Unlimited calls: ON':'Unlimited calls'}
      </button>
    </div>
  </div>;
}
export function maskSavedApiKey(raw:string):string{
  const trimmed=raw.trim();
  if(!trimmed)return '';
  if(trimmed.length<=8)return '••••••••';
  return `${trimmed.slice(0,4)}••••••${trimmed.slice(-4)}`;
}
export interface PhoneBrainKeyStatusViewModel{
  hasSavedKey:boolean;
  statusBadge:'API Key Saved · Ready'|'No API Key Saved';
  statusHint:string;
  maskedPreview:string;
  showInputByDefault:boolean;
  primaryActionLabel:'Change Key'|'Enter API Key';
  secondaryActionLabel:'Remove'|null;
}
export function buildPhoneBrainKeyStatusViewModel(rawKey:string):PhoneBrainKeyStatusViewModel{
  const trimmed=typeof rawKey==='string'?rawKey.trim():'';
  if(!trimmed){
    return {
      hasSavedKey:false,
      statusBadge:'No API Key Saved',
      statusHint:'Enter your provider API key below to enable the Hybrid Council.',
      maskedPreview:'',
      showInputByDefault:true,
      primaryActionLabel:'Enter API Key',
      secondaryActionLabel:null,
    };
  }
  const maskedPreview=trimmed.length>=8?`••••${trimmed.slice(-4)}`:'••••';
  return {
    hasSavedKey:true,
    statusBadge:'API Key Saved · Ready',
    statusHint:'Saved on this device and ready to use. Tap Change Key only if you want to switch keys.',
    maskedPreview,
    showInputByDefault:false,
    primaryActionLabel:'Change Key',
    secondaryActionLabel:'Remove',
  };
}
export interface CouncilVoiceItem{
  id:string;
  role:'leader'|'crew';
  icon:'👑'|'💬';
  speaker:string;
  text:string;
  at:number;
}
const VOICE_RAW_ID_RE=/\b(?:col|pawn|practice|proj|project|plan|life|story|storylet|st|hl|off|echo|cf|ord|order|task|job|item|adviser|priority|mandate|council|w\d+)[-_][a-zA-Z0-9._-]+\b/gi;
function cleanVoiceUtterance(raw:string,secrets?:string[]):string{
  return sanitizeCouncilText(raw,120,secrets).replace(VOICE_RAW_ID_RE,'').replace(/\s+/g,' ').trim();
}
export function collectRecentCouncilVoices(s:GameState,maxEntries=3):CouncilVoiceItem[]{
  const link=phoneLink(s);
  const secrets=link?.key?[link.key]:undefined;
  const pawnNameById=new Map<string,string>();
  for(const p of s.pawns){
    if(p?.id&&p?.name)pawnNameById.set(p.id,p.name);
  }
  const collected:Array<CouncilVoiceItem & {order:number}>=[];
  const seen=new Set<string>();
  let order=0;

  const pushUnique=(item:CouncilVoiceItem)=>{
    const cleanText=cleanVoiceUtterance(item.text,secrets);
    if(cleanText.length<2)return;
    const norm=cleanText.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const dedupeKey=`${item.role}:${norm}`;
    if(!norm||seen.has(dedupeKey))return;
    seen.add(dedupeKey);
    collected.push({...item,text:cleanText,order:++order});
  };

  const livingEvents=s.living?.events??[];
  for(const ev of livingEvents){
    if(!ev)continue;
    if(ev.action==='council_speech'||ev.action==='crew_speech'){
      const role:CouncilVoiceItem['role']=ev.action==='council_speech'?'leader':'crew';
      const speaker=pawnNameById.get(ev.actor)||(role==='leader'?'Leader':'Crew');
      const quotedMatch=ev.text.match(/"([^"]{2,120})"/);
      const rawLine=quotedMatch?quotedMatch[1]:ev.text;
      pushUnique({
        id:`living-${ev.id}`,
        role,
        icon:role==='leader'?'👑':'💬',
        speaker,
        text:rawLine,
        at:Number.isFinite(ev.sim)?ev.sim:0,
      });
    }
  }

  const feed=getCouncilFeed(s);
  for(const entry of feed){
    const rawVoice=entry.speech||(entry.role==='leader'&&entry.status==='applied'?entry.strategicNote:undefined);
    if(!rawVoice)continue;
    const arrowParts=entry.proposal.split('->');
    const actorHint=arrowParts.length>1?arrowParts[arrowParts.length-1].trim():'';
    const speaker=entry.role==='crew'
      ? (actorHint||'Crew')
      : 'Leader';
    pushUnique({
      id:`feed-${entry.id}`,
      role:entry.role,
      icon:entry.role==='leader'?'👑':'💬',
      speaker,
      text:rawVoice,
      at:Number.isFinite(entry.at)?entry.at:0,
    });
  }

  const activeDir=getCivDirectives(s);
  if(activeDir?.lastLeaderSpeech){
    pushUnique({
      id:'active-leader-speech',
      role:'leader',
      icon:'👑',
      speaker:'Leader',
      text:activeDir.lastLeaderSpeech,
      at:s.gameTime,
    });
  }

  collected.sort((a,b)=>b.at-a.at||b.order-a.order);
  return collected.slice(0,Math.max(1,maxEntries)).map(({order:_order,...rest})=>rest);
}
function LiveCouncilVoicesCard({s}:{s:GameState}){
  const voices=collectRecentCouncilVoices(s,3);
  return <section data-testid="phone-brain-council-voices" className={box+' overflow-hidden'}>
    <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
      <strong className="text-[#f7c36e] text-xs uppercase tracking-wide">Live Council Voices</strong>
      <span className="text-[11px] text-[#b6e9d6]">{voices.length} / 3 recent</span>
    </div>
    {!voices.length?(
      <p className="text-xs text-[#bfcdcd] break-words">
        No Leader or Crew voices yet. Enable Autopilot and your AI Council to hear them plan shifts and debate colony life.
      </p>
    ):(
      <ul className="space-y-1.5 min-w-0">
        {voices.map(v=>(
          <li key={v.id} className="rounded-lg bg-[#101c20] border border-white/10 px-2.5 py-2 text-xs space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className={'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-bold '+(
                v.role==='leader'
                  ?'bg-amber-950/80 text-[#f7c36e] border-amber-500/40'
                  :'bg-cyan-950/80 text-[#b6e9d6] border-cyan-500/40'
              )}>
                <span aria-hidden="true">{v.icon}</span>
                <span>{v.role==='leader'?'Leader':'Crew'}</span>
              </span>
              <span className="font-semibold text-[#e5f3f2] truncate">{v.speaker}</span>
            </div>
            <p className="text-[#d6e7e5] break-words leading-snug">&ldquo;{v.text}&rdquo;</p>
          </li>
        ))}
      </ul>
    )}
  </section>;
}
function IntervalSelect({value,onChange,disabled=false,testId}:{
  value:number;onChange:(next:number)=>void;disabled?:boolean;testId?:string;
}){
  return <label className="block">Decision interval
    <select className={field} data-testid={testId} aria-label="Decision interval" disabled={disabled}
      value={normalizePhoneInterval(value,DEFAULT_PHONE_INTERVAL)}
      onChange={e=>onChange(normalizePhoneInterval(Number(e.target.value),DEFAULT_PHONE_INTERVAL))}>
      <option value={30000}>30 seconds</option>
      <option value={60000}>1 minute</option>
      <option value={120000}>2 minutes</option>
      <option value={300000}>5 minutes</option>
    </select>
  </label>;
}
export type PhoneBrainViewTab='ai_mind'|'setup';

export interface PhoneBrainAiMindResolution{
  stream:AiMindStreamState;
  source:'live_bridge'|'grounded_snapshot';
  hasLiveLlm:boolean;
}

function inferCouncilCategory(proposal:string,reason:string):AiThoughtCategory{
  const text=`${proposal} ${reason}`.toLowerCase();
  if(/raid|defen|turret|wall|guard|combat|weapon/.test(text))return 'defense';
  if(/tend|med|heal|injur|hospital|bleed|ill/.test(text))return 'medical';
  if(/build|dorm|bed|house|roof|floor|table|construct/.test(text))return 'building';
  if(/research|tech|bench|study|scholar/.test(text))return 'research';
  if(/faith|ritual|temple|sermon|prophecy/.test(text))return 'faith';
  if(/trade|caravan|diplom|envoy|gift|treaty|ally/.test(text))return 'diplomacy';
  return 'economy';
}

function readExistingLiveAiMindStream(state:GameState):AiMindStreamState|null{
  if(!state||typeof state!=='object')return null;

  const bridge=liveBridgeModule as unknown as {
    getLiveAiMindStream?:(s:GameState)=>AiMindStreamState|null|undefined;
  };
  if(typeof bridge.getLiveAiMindStream==='function'){
    const live=bridge.getLiveAiMindStream(state);
    if(live&&(live.thoughts.length>0||live.dialogues.length>0)){
      return deserializeAiMindStream(live);
    }
  }

  const rawState=state as unknown as Record<string,unknown>;
  const expansion=
    rawState.livingExpansion&&typeof rawState.livingExpansion==='object'
      ? (rawState.livingExpansion as Record<string,unknown>)
      : null;

  const directCandidate=
    expansion?.aiMind??
    expansion?.aiMindStream??
    expansion?.aiMindStreamJson??
    expansion?.aiMindStreamCompact??
    rawState.aiMindStream;

  if(directCandidate){
    const parsed=deserializeAiMindStream(directCandidate);
    if(parsed.thoughts.length>0||parsed.dialogues.length>0){
      return parsed;
    }
  }

  return null;
}

/**
 * Pure read-only resolver for `AiMindFeedPanel`.
 * Reads a populated live stream from `liveRuntimeBridge` / `livingExpansion` when present,
 * or synthesizes an instant zero-mutation grounded snapshot from live colony telemetry
 * on legacy or fresh saves. Never mutates `state` and never leaks API keys.
 */
export function resolveLiveAiMindResolution(state:GameState):PhoneBrainAiMindResolution{
  const activeLink=phoneLink(state);
  const secrets=activeLink?.key?[activeLink.key]:undefined;
  const hasLiveLlm=Boolean(activeLink&&activeLink.leader);

  const liveStream=readExistingLiveAiMindStream(state);
  let stream:AiMindStreamState;
  let source:'live_bridge'|'grounded_snapshot';

  if(liveStream){
    stream=liveStream;
    source='live_bridge';
  }else{
    const snapshot=extractColonyTelemetrySnapshot(
      state,
      hasLiveLlm?{brainSource:'llm_live',llmModelLabel:activeLink!.leader}:{}
    );
    stream=synthesizeGroundedCouncilExchange(createAiMindStream(),snapshot,{maxExchanges:3});
    source='grounded_snapshot';
  }

  const councilFeed=getCouncilFeed(state);
  if(councilFeed.length>0&&source==='grounded_snapshot'){
    const recentLeaders=councilFeed.filter(e=>e.role==='leader').slice(-2);
    const recentCrew=councilFeed.filter(e=>e.role==='crew').slice(-2);
    const colonists=Array.isArray(state.pawns)?state.pawns.filter(p=>p&&p.faction==='colony'&&!p.dead):[];
    const mayor=colonists.find(p=>p.id===state.mayorId||p.isMayor);
    const fallbackSpecialist=colonists.find(p=>p.id!==mayor?.id)??colonists[0];

    for(let i=0;i<recentLeaders.length;i++){
      const entry=recentLeaders[i];
      const crewPeer=recentCrew[i];
      const cleanProposal=sanitizeCouncilText(entry.proposal,80,secrets)||'Colony priority shift';
      const cleanReason=sanitizeCouncilText(entry.reason,140,secrets)||'Evaluated current colony safety and work reserves.';
      const cleanSpeech=entry.speech?sanitizeCouncilText(entry.speech,140,secrets):'';
      const cleanCrewSpeech=crewPeer?.speech?sanitizeCouncilText(crewPeer.speech,140,secrets):'';
      const applied=entry.status==='applied';

      stream=recordLiveLlmCouncilDecision(stream,{
        day:state.day,
        hour:state.hour,
        modelLabel:sanitizeCouncilText(entry.model,40,secrets)||activeLink?.leader||'Hybrid Council',
        leaderId:mayor?.id??'leader',
        leaderName:mayor?.name??'Leader AI',
        specialistId:fallbackSpecialist?.id??'specialist-crew',
        specialistName:fallbackSpecialist?.name??'Crew Steward',
        specialistRole:'Crew AI',
        category:inferCouncilCategory(cleanProposal,cleanReason),
        situation:`Hybrid Council reviewed live colony priorities for ${cleanProposal}.`,
        optionsConsidered:[
          {
            label:`Execute ${cleanProposal}`,
            score:applied?93:52,
            chosen:applied,
            ...(applied?{}:{rejectedReason:cleanReason}),
          },
          {
            label:'Keep local safety schedule active',
            score:applied?66:88,
            chosen:!applied,
            ...(applied?{rejectedReason:'Leader council directive ranked higher for current colony needs.'}:{}),
          },
        ],
        decision:applied?`Approved ${cleanProposal}`:`Held local safety plan instead of ${cleanProposal}`,
        actionTaken:cleanReason,
        outcome:entry.directiveSummary
          ? sanitizeCouncilText(entry.directiveSummary,120,secrets)
          : applied
            ? 'Dispatched live to colony work queue.'
            : 'Local AI safety guardrails remained active.',
        leaderReply:cleanSpeech||cleanReason,
        specialistAck:cleanCrewSpeech||undefined,
      });
    }
  }

  return {
    stream,
    source,
    hasLiveLlm:hasLiveLlm||councilFeed.length>0,
  };
}

export function resolveLiveAiMindStream(state:GameState):AiMindStreamState{
  return resolveLiveAiMindResolution(state).stream;
}

export function PhoneBrain({s,reset,update,startPilot,initialTab='ai_mind'}:{s:GameState;reset:()=>void;update:()=>void;startPilot?:()=>void;initialTab?:PhoneBrainViewTab}){
  const [activeTab,setActiveTab]=useState<PhoneBrainViewTab>(initialTab);
  const [savedProfile,setSavedProfile]=useState<StickyDeviceAIProfile|null>(()=>loadStickyPhoneProfile());
  const [rememberOnDevice,setRememberOnDevice]=useState<boolean>(()=>savedProfile?.rememberOnDevice??true);
  const [accounts,setAccounts]=useState<string[]>([]),[selected,choose]=useState('');
  const [show,setShow]=useState(false),[plan,setPlan]=useState(false);
  const [provider,setProvider]=useState<CouncilProviderId>(()=>savedProfile?.provider??'openai');
  const [endpoint,setEndpoint]=useState(()=>savedProfile?.endpoint??PROVIDER_PRESETS.openai.defaultEndpoint);
  const [callLimit,setCallLimit]=useState<CouncilCallLimit>(()=>savedProfile?.callLimit??PHONE_SESSION_LIMIT);
  const [key,setKey]=useState(()=>savedProfile?.key??''),[editingKey,setEditingKey]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const [list,options]=useState<Model[]>([]),[crewList,setCrewList]=useState<Model[]>([]),[kind,method]=useState<Kind>('API');
  const [leader,pick]=useState(()=>savedProfile?.leader??''),[crew,pickCrew]=useState(()=>savedProfile?.crew??'');
  const [interval,period]=useState(()=>normalizePhoneInterval(savedProfile?.interval,DEFAULT_PHONE_INTERVAL));
  const [account,identify]=useState<{owner:string;label:string;used:number}>();
  const [closing,setClosing]=useState(false),[warning,warn]=useState('');
  const attempt=useRef<AbortController|undefined>(undefined);
  const signing=useRef('');
  const link=phoneLink(s),enabled=handsFreeActive(s);
  const preset=PROVIDER_PRESETS[provider];
  const endpointCheck=validateCouncilEndpoint(endpoint,provider);
  const activeLeader=link?.leader||leader||preset.defaultLeader;
  const activeCrew=link?.crew||crew||'local';
  const activeProvider=link?.provider??provider;
  const activeCallLimit:CouncilCallLimit=link?.callLimit??callLimit;
  const cost=estimateCouncilCallCost({
    provider:activeProvider,
    leaderModel:activeLeader,
    crewModel:activeCrew,
    callLimit:activeCallLimit,
  });
  const syncSaved=()=>setSavedProfile(loadStickyPhoneProfile());
  const init=(k:Kind,models:Model[],nextCrewModels?:Model[],defaultL='',defaultC='')=>{
    method(k);options(models);setCrewList(nextCrewModels??models);pick(defaultL);pickCrew(defaultC);
    setMsg(models.length?'Choose both roles. Select Local AI for crew to save requests.':'No compatible models. Check your access.');
  };
  const restore=(info:{active:string;used:number;models:Model[]},owner:string)=>{
    if(owner!==tab||typeof info.active!=='string'||!/^Account [0-9]+$/.test(info.active)||
      !Number.isInteger(info.used)||info.used<0||info.used>PHONE_SESSION_LIMIT||!Array.isArray(info.models))return false;
    const models=info.models.filter(m=>validPhoneModel(m.slug)&&typeof m.display_name==='string');
    if(!models.length)return false;
    identify({owner,label:info.active,used:info.used});
    init('ChatGPT',models);
    return true;
  };
  useEffect(()=>{
    const t=setInterval(update,550);
    return ()=>{
      clearInterval(t);attempt.current?.abort();
      if(signing.current)void local('logout',{},undefined,signing.current).catch(()=>{});
    };
  },[update]);
  useEffect(()=>{
    if(!enabled||closing||busy)return;
    if(ensureStickyPhoneAPI(s)){
      syncSaved();
      update();
    }
  },[s,enabled,s.living?.sessions,closing,busy,update]);
  useEffect(()=>{
    if(typeof document==='undefined')return;
    const onVisible=()=>{
      if(document.hidden||closing||busy)return;
      if(handsFreeActive(s)){
        ensureStickyPhoneAPI(s);
        tickPhone(s);
        syncSaved();
        update();
      }
    };
    document.addEventListener('visibilitychange',onVisible);
    return ()=>document.removeEventListener('visibilitychange',onVisible);
  },[s,closing,busy,update]);
  useEffect(()=>{
    if(!device()||busy||closing||link||list.length||show)return;
    const req=new AbortController();
    void local('status',undefined,req.signal).then(r=>{
      if(req.signal.aborted)return;
      if(Array.isArray(r.accounts)){
        const labels=r.accounts.filter((a:unknown)=>typeof a==='string'&&/^Account [0-9]+$/.test(a));
        setAccounts(labels);choose(labels.includes(r.active)?r.active:labels[0]??'');
      }
      if(r.connected)restore(r,tab);
    }).catch(()=>{});
    return ()=>req.abort();
  },[busy,closing,link,list.length,show]);
  function openSetupForm(){
    const saved=loadStickyPhoneProfile();
    setSavedProfile(saved);
    setEditingKey(false);
    if(saved){
      setProvider(saved.provider);
      setEndpoint(saved.endpoint);
      setKey(saved.key);
      setCallLimit(saved.callLimit);
      period(normalizePhoneInterval(saved.interval,DEFAULT_PHONE_INTERVAL));
      setRememberOnDevice(saved.rememberOnDevice);
      if(saved.provider==='openai'){
        const p=PROVIDER_PRESETS.openai;
        options(saved.models?.length?saved.models:p.leaderModels);
        setCrewList(saved.crewModels?.length?saved.crewModels:p.crewModels);
      }else{
        const p=PROVIDER_PRESETS[saved.provider];
        options(p.leaderModels);
        setCrewList(p.crewModels);
      }
      pick(saved.leader);
      pickCrew(saved.crew);
    }
    setShow(true);
  }
  function selectProvider(next:CouncilProviderId){
    const nextPreset=PROVIDER_PRESETS[next];
    const saved=loadStickyPhoneProfile();
    setProvider(next);
    setMsg('');
    if(saved&&saved.provider===next){
      setEndpoint(saved.endpoint);
      setKey(saved.key);
      setEditingKey(false);
      setCallLimit(saved.callLimit);
      period(normalizePhoneInterval(saved.interval,DEFAULT_PHONE_INTERVAL));
      if(next==='openai'){
        options(saved.models?.length?saved.models:nextPreset.leaderModels);
        setCrewList(saved.crewModels?.length?saved.crewModels:nextPreset.crewModels);
        pick(saved.leader);pickCrew(saved.crew);
      }else{
        options(nextPreset.leaderModels);
        setCrewList(nextPreset.crewModels);
        pick(saved.leader);
        pickCrew(saved.crew);
      }
      return;
    }
    setEndpoint(nextPreset.defaultEndpoint);
    setKey('');
    setEditingKey(true);
    if(next==='openai'){
      options([]);setCrewList([]);pick('');pickCrew('');
    }else{
      options(nextPreset.leaderModels);
      setCrewList(nextPreset.crewModels);
      pick(nextPreset.defaultLeader);
      pickCrew(nextPreset.defaultCrew);
    }
  }
  function cancel(){
    const saved=loadStickyPhoneProfile();
    attempt.current?.abort();setBusy(false);setKey(saved?.key??'');setEditingKey(false);options([]);setCrewList([]);identify(undefined);setMsg('');setShow(false);method('API');
  }
  async function check(){
    const request=attempt.current=new AbortController();
    setBusy(true);setMsg('Checking model access…');
    try{
      const names=await testPhoneOpenAI(key.trim(),request.signal);
      const mapped=names.map(slug=>({slug,display_name:slug}));
      if(!request.signal.aborted)init('API',mapped,mapped);
    }catch(e){if(!request.signal.aborted)setMsg(e instanceof Error?e.message:'Unable to check this key.')}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  function loadPresetModels(){
    const p=PROVIDER_PRESETS[provider];
    init('API',p.leaderModels,p.crewModels,p.defaultLeader,p.defaultCrew);
  }
  async function signIn(){
    cancel();
    warn('');
    const request=attempt.current=new AbortController();
    const popup=window.open('about:blank','_blank');
    if(!popup){setMsg('Allow pop-ups for this local game, then try again.');return}
    popup.opener=null;
    const owner=signing.current=tab=freshTab();
    setBusy(true);setMsg('Complete ChatGPT sign-in and allow plan usage, then return here.');
    try{
      const r=await local('login',selected?{account:selected}:{},request.signal,owner);
      const u=new URL(r.url);
      if(u.origin!=='https://auth.openai.com'||u.pathname!=='/api/accounts/authorize'||u.username||u.password)throw Error();
      popup.location.replace(u.href);
      for(let i=0;i<180&&!request.signal.aborted;i++){
        await new Promise(r=>setTimeout(r,1200));
        const info=await local('status',undefined,request.signal,owner);
        if(request.signal.aborted)return;
        if(info.failed)break;
        if(info.connected){
          if(!restore(info,owner))throw Error();
          return;
        }
      }
      throw Error();
    }catch{if(!request.signal.aborted){
      setMsg('Sign-in not completed. Check plan access or try again.');
      await endSession(owner);
    }}
    finally{if(signing.current===owner)signing.current='';if(!request.signal.aborted)setBusy(false)}
  }
  async function endSession(owner:string){
    signing.current='';
    setClosing(true);
    try{
      const result=await local('logout',{},undefined,owner);
      if(tab===owner)tab='';
      warn(result.revoked?'':'Signed out locally. Remote revocation unconfirmed. Check ChatGPT settings.');
    }catch{
      warn('Sign-out unconfirmed. Stop the local Python service and check ChatGPT settings.');
    }finally{setClosing(false)}
  }
  function stop(){
    const owner=link?.owner||account?.owner||signing.current;
    const isApi=link?.kind==='API';
    cancel();
    if(isApi)disconnectPhone(s,false);
    else stopPhone(s);
    syncSaved();
    update();
    if(owner)void endSession(owner);
  }
  function forgetSavedKey(){
    const owner=link?.owner||account?.owner||signing.current;
    disconnectPhone(s,true);
    cancel();
    setKey('');
    setEditingKey(false);
    setRememberOnDevice(true);
    setSavedProfile(null);
    setMsg('Saved device key forgotten.');
    update();
    if(owner)void endSession(owner);
  }
  function toggleRemember(next:boolean){
    setRememberOnDevice(next);
    if(link&&link.kind==='API'){
      if(next){
        const presetForLink=PROVIDER_PRESETS[link.provider];
        if(!presetForLink.requiresKey||link.key){
          saveStickyPhoneProfile({
            provider:link.provider,
            endpoint:link.endpoint,
            key:link.key,
            leader:link.leader,
            crew:link.crew,
            models:link.models,
            crewModels:link.crewModels??link.models,
            interval:link.interval,
            callLimit:link.callLimit,
            autoReconnect:true,
            rememberOnDevice:true,
          });
        }
      }else{
        forgetStickyPhoneProfile();
      }
      syncSaved();
    }
  }
  function reconnectSaved(){
    const saved=loadStickyPhoneProfile();
    if(!saved)return;
    saveStickyPhoneProfile({...saved,autoReconnect:true,rememberOnDevice:true});
    syncSaved();
    if(ensureStickyPhoneAPI(s)){
      setMsg('');
      update();
    }
  }
  function start(){
    if(kind==='API'){
      const leaderPool=list.length?list:preset.leaderModels;
      const crewPool=crewList.length?crewList:preset.crewModels;
      const effectiveLeader=leader||(provider!=='openai'?preset.defaultLeader:'');
      const effectiveCrew=crew||(provider!=='openai'?preset.defaultCrew:'');
      if(!startPhoneAPI(s,{
        key,models:leaderPool,crewModels:crewPool,leader:effectiveLeader,crew:effectiveCrew,interval,reset,
        provider,endpoint,callLimit,rememberOnDevice,
      }))return;
      syncSaved();
      cancel();update();
      return;
    }
    if(!enabled||!list.find(m=>m.slug===leader)||crew!=='local'&&!list.find(m=>m.slug===crew))return;
    if(!account||account.owner!==tab||account.used>=PHONE_SESSION_LIMIT)return;
    reset();
    links.set(s,{
      kind,provider:'openai',endpoint:PROVIDER_PRESETS.openai.defaultEndpoint,
      callLimit:PHONE_SESSION_LIMIT,cap:PHONE_SESSION_LIMIT,
      interval,models:list,crewModels:list,key:'',...account,leader,crew,
      grant:s.living!.sessions,used:account.used,next:0,message:'Waiting for safe work.',
    });
    cancel();tickPhone(s);update();
  }
  function changeModel(role:'leader'|'crew',slug:string){
    if(!link||links.get(s)!==link||!setPhoneModel(s,role,slug))return;
    syncSaved();
    update();
  }
  function changeCallLimit(next:CouncilCallLimit){
    setCallLimit(next);
    if(link&&links.get(s)===link&&link.kind==='API'&&setPhoneCallLimit(s,next)){
      syncSaved();
      update();
    }
  }
  function changeInterval(next:number){
    const normalized=normalizePhoneInterval(next,DEFAULT_PHONE_INTERVAL);
    period(normalized);
    if(link&&links.get(s)===link&&setPhoneInterval(s,normalized)){
      syncSaved();
      update();
    }
  }
  const limitReached=Boolean(link&&isCallLimitReached(link.used,link.callLimit));
  const seconds=link&&Number.isFinite(link.next)?Math.max(0,Math.ceil((link.next-performance.now())/1000)):0;
  const status=link?link.message+(!link.pending&&limitReached?' Limit reached. Local AI continues.':''):msg;
  const readyNonOpenAI=provider!=='openai'&&endpointCheck.ok&&(!preset.requiresKey||Boolean(key.trim()));
  const budgetSummary=cost.callLimit==='unlimited'
    ? 'Unlimited calls (no cap)'
    : `Cap: ${cost.callLimit} calls/session`;
  const maxCostSummary=cost.isLocalFree
    ? 'Estimated cost: $0.00 (Local / Bridge)'
    : cost.estMaxSessionUsd===null
      ? `Est. ${formatUsd(cost.estUsdPerDecision)}/decision · pay-per-decision (no session cap)`
      : `Est. ${formatUsd(cost.estUsdPerDecision)}/decision · max ${formatUsd(cost.estMaxSessionUsd)}/session`;
  const civSnap=adviserContext(s);
  const activeCiv=getCivDirectives(s);
  const civLabel=civDirectiveLabel(s);
  const stationTotal=civSnap.districts.productionStations.forge+civSnap.districts.productionStations.mill+
    civSnap.districts.productionStations.loom+civSnap.districts.productionStations.sewing_table+
    civSnap.districts.productionStations.herb_bench;
  const venueTotal=civSnap.districts.socialVenues.tavern_bar+civSnap.districts.socialVenues.hearth_cafe+
    civSnap.districts.socialVenues.game_hall;
  const stickyStateText=savedProfile
    ? savedProfile.autoReconnect
      ? 'Saved on this device · Auto-resumes with Autopilot'
      : 'Saved on this device · Paused until reconnected'
    : 'Session only · Clears on reload';
  const callCounterText=link
    ? link.callLimit==='unlimited'
      ? `${link.used} / Unlimited`
      : `${link.used} / ${link.callLimit}`
    : '';
  const connectedKeyVm=buildPhoneBrainKeyStatusViewModel(link?.kind==='API'?link.key:'');
  const setupKeyVm=buildPhoneBrainKeyStatusViewModel(kind==='API'?key:'');
  const savedProfileKeyVm=buildPhoneBrainKeyStatusViewModel(savedProfile?.key??'');
  const formKeyVm=buildPhoneBrainKeyStatusViewModel(savedProfile&&savedProfile.provider===provider?savedProfile.key:'');
  function startReplaceConnectedKey(){
    if(!link||link.kind!=='API')return;
    const prevProvider=link.provider;
    const prevEndpoint=link.endpoint;
    disconnectPhone(s,false);
    const saved=loadStickyPhoneProfile();
    setSavedProfile(saved);
    setProvider(saved?.provider??prevProvider);
    setEndpoint(saved?.endpoint??prevEndpoint);
    setKey('');
    setEditingKey(true);
    options([]);
    setCrewList([]);
    setShow(true);
    update();
  }
  const liveExpansionRaw=(s as unknown as Record<string,unknown>).livingExpansion as Record<string,unknown>|undefined;
  const liveMindRaw=(liveExpansionRaw?.aiMind??liveExpansionRaw?.aiMindStream) as {nextId?:number}|string|undefined;
  const liveBridgeNextId=typeof liveBridgeModule.getLiveAiMindStream==='function'
    ? (liveBridgeModule.getLiveAiMindStream(s)?.nextId??0)
    : 0;
  const liveMindTickKey=`${liveBridgeNextId}:${typeof liveMindRaw==='string'?liveMindRaw.length:(liveMindRaw?.nextId??0)}`;
  const councilFeedCount=getCouncilFeed(s).length;
  const mindRefreshBucket=Math.floor((s.gameTime??0)/2);
  const mindResolution=useMemo(
    ()=>resolveLiveAiMindResolution(s),
    [s,s.day,mindRefreshBucket,s.living?.serial,councilFeedCount,link?.used,link?.leader,liveMindTickKey]
  );
  const mindEntryCount=mindResolution.stream.thoughts.length+mindResolution.stream.dialogues.length;
  const setupStatusTag=link?'Live':savedProfileKeyVm.hasSavedKey?'Ready':'Setup';
  const rememberToggle=(
    <label data-testid="remember-key-toggle" className="flex items-start gap-2 rounded-lg bg-[#101c20] border border-white/10 p-2 min-h-11 cursor-pointer">
      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#f7c36e]" checked={rememberOnDevice}
        disabled={busy} onChange={e=>toggleRemember(e.target.checked)}/>
      <span className="text-xs text-[#d6e7e5]">
        <strong className="block text-[#f6c987]">Remember key on this device</strong>
        Saved only in this browser&apos;s local storage so Take Over or Safari reloads never drop your API key. Never stored in colony saves or exports.
      </span>
    </label>
  );
  return <div data-testid="phone-ai" className="space-y-2 text-sm min-w-0 max-w-full overflow-x-hidden">
    <nav data-testid="phone-brain-tabs" role="tablist" aria-label="Colony AI views" className="grid grid-cols-2 gap-1.5 min-w-0">
      <button
        type="button"
        role="tab"
        data-testid="phone-brain-tab-mind"
        aria-selected={activeTab==='ai_mind'}
        aria-pressed={activeTab==='ai_mind'}
        onClick={()=>setActiveTab('ai_mind')}
        className={'min-h-[44px] min-w-0 rounded-xl border px-1.5 sm:px-2 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition disabled:text-slate-400 '+(
          activeTab==='ai_mind'
            ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-100 shadow-sm'
            : 'bg-[#17272d] border-[#42555c] text-[#d6e7e5] hover:border-emerald-400/50'
        )}
      >
        <span className="leading-tight break-words min-w-0">Live AI Mind &amp; Chat</span>
        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-950/75 text-[10px] leading-none tabular-nums text-emerald-200">
          {mindEntryCount}
        </span>
      </button>
      <button
        type="button"
        role="tab"
        data-testid="phone-brain-tab-setup"
        aria-selected={activeTab==='setup'}
        aria-pressed={activeTab==='setup'}
        onClick={()=>setActiveTab('setup')}
        className={'min-h-[44px] min-w-0 rounded-xl border px-1.5 sm:px-2 py-1.5 text-[11px] sm:text-xs font-bold leading-tight text-center flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition disabled:text-slate-400 '+(
          activeTab==='setup'
            ? 'bg-amber-500/20 border-amber-400/70 text-[#fde5b4] shadow-sm'
            : 'bg-[#17272d] border-[#42555c] text-[#d6e7e5] hover:border-amber-400/50'
        )}
      >
        <span className="leading-tight break-words min-w-0">AI Setup &amp; Keys</span>
        <span className={'shrink-0 px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold '+(
          link||savedProfileKeyVm.hasSavedKey
            ? 'bg-emerald-900/80 text-emerald-200'
            : 'bg-slate-900/80 text-slate-300'
        )}>
          {setupStatusTag}
        </span>
      </button>
    </nav>
    {activeTab==='ai_mind'?(
      <div data-testid="phone-brain-mind-view" className="space-y-2 min-w-0">
        <div data-testid="phone-brain-mind-status" className="rounded-xl bg-[#132227] border border-[#3a5258] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold text-emerald-200 break-words min-w-0">
              {link?`Live LLM · ${link.leader}`:'Colony Brain · Real-Time Reasoning'}
            </p>
            <p className="text-[11px] text-[#bfcdcd] break-words">
              {mindResolution.source==='live_bridge'
                ? 'Live simulation thought & council dialogue stream'
                : 'Instant telemetry snapshot · updates live as the colony runs'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {link&&enabled&&Number.isFinite(link.next)&&!limitReached&&!link.pending&&(
              <button
                type="button"
                data-testid="mind-tab-ask-leader"
                onClick={()=>{askPhoneNow(s);update();}}
                className="min-h-[44px] px-2.5 py-1.5 rounded-xl font-bold text-xs rim-btn-brass whitespace-nowrap disabled:text-slate-400"
              >
                Ask Leader Now
              </button>
            )}
            <button
              type="button"
              data-testid="mind-tab-open-setup"
              onClick={()=>setActiveTab('setup')}
              className="min-h-[44px] px-2.5 py-1.5 rounded-xl font-semibold text-xs rim-btn-steel whitespace-nowrap disabled:text-slate-400"
            >
              {link||savedProfileKeyVm.hasSavedKey?'Keys & Council':'Setup API Key'}
            </button>
          </div>
        </div>
        {!enabled&&startPilot&&!closing&&!busy&&(
          <div className={box}>
            <b className="text-[#f6c987]">Autopilot is off</b>
            <p className="text-xs text-[#cfddde]">Turn on Autopilot to stream live autonomous decisions and specialist council chats.</p>
            <button type="button" className={btn+'rim-btn-steel'} onClick={startPilot}>Start Autopilot here</button>
          </div>
        )}
        <Suspense
          fallback={
            <div
              data-testid="phone-brain-mind-loading"
              className="rounded-2xl bg-slate-950/90 border border-slate-700/70 p-4 text-xs text-slate-300"
            >
              Loading Live AI Mind &amp; Council Dialogue…
            </div>
          }
        >
          <LazyAiMindFeedPanel stream={mindResolution.stream} className="max-h-[68dvh]" />
        </Suspense>
      </div>
    ):(
      <div data-testid="phone-brain-setup-view" className="space-y-2 min-w-0">
    {!enabled&&startPilot&&!closing&&!busy&&<div className={box}>
      <b className="text-[#f6c987]">Autopilot is off</b>
      <p>Let residents build, assign work and handle threats. Automatic advice needs Autopilot. No AI request is sent until you enable an adviser.</p>
      <button type="button" className={btn+'rim-btn-steel'} onClick={startPilot}>Start Autopilot here</button>
    </div>}
    {warning&&<p role="alert" className="text-amber-200">{warning}</p>}
    {closing?<p role="status">Signing out of ChatGPT…</p>:link?<div className={box}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <b className="text-[#f6c987]">{link.label?'ChatGPT · '+link.label:PROVIDER_PRESETS[link.provider].label+' · Hybrid Council'}</b>
        {link.kind==='API'&&<span data-testid="sticky-status-badge" className="rounded-md bg-emerald-950/70 border border-emerald-500/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
          {stickyStateText}
        </span>}
      </div>
      {link.kind==='API'&&connectedKeyVm.hasSavedKey&&<div data-testid="saved-key-mask" className="rounded-lg bg-emerald-950/45 border border-emerald-500/40 p-2.5 space-y-2 text-xs text-emerald-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/70 border border-emerald-400/40 px-2 py-0.5 font-bold text-emerald-200">
            {connectedKeyVm.statusBadge}
          </span>
          <code className="font-mono text-emerald-200 font-semibold">{connectedKeyVm.maskedPreview}</code>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" data-testid="change-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-white/15 px-2.5 py-2 text-xs font-semibold text-[#f6c987]" onClick={startReplaceConnectedKey}>
            {connectedKeyVm.primaryActionLabel}
          </button>
          <button type="button" data-testid="remove-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-amber-500/30 px-2.5 py-2 text-xs font-semibold text-amber-200" onClick={forgetSavedKey}>
            {connectedKeyVm.secondaryActionLabel}
          </button>
        </div>
      </div>}
      {enabled&&Number.isFinite(link.next)&&!limitReached&&!link.pending&&<button
        type="button"
        data-testid="ask-leader-now"
        className="w-full rounded-xl min-h-[44px] px-3 py-2 font-bold rim-btn-brass"
        onClick={()=>{askPhoneNow(s);update()}}>
        Ask Leader Now
      </button>}
      {Number.isFinite(link.next)&&!limitReached?<><ModelControls kind={link.kind}
          leaderModels={link.models} crewModels={link.crewModels??link.models}
          leader={link.leader} crew={link.crew} chooseLeader={id=>changeModel('leader',id)} chooseCrew={id=>changeModel('crew',id)}/>
        <IntervalSelect value={link.interval} onChange={changeInterval} testId="connected-interval-select"/>
        {link.kind==='API'&&<CallLimitControls callLimit={link.callLimit} onChange={changeCallLimit}/>}
        {link.kind==='API'&&rememberToggle}
        <p className="text-xs text-[#bfcdcd]">Changes apply to the next decision. Choosing Local AI for Crew saves calls and tokens.</p>
      </>:<p>Disconnect to set up a new session.</p>}
      <div data-testid="council-cost-readout" className="border-t border-white/15 pt-2 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-[#b6e9d6]">
            {link.used===0
              ? 'No AI calls sent yet'
              : link.callLimit==='unlimited'
                ? `${link.used} AI calls used · Unlimited`
                : `${link.used} of ${link.callLimit} AI calls used`}
          </strong>
          <span data-testid="council-call-counter" className="rounded-md bg-[#101c20] border border-white/15 px-2 py-0.5 text-xs font-bold text-[#f7c36e]">
            {callCounterText}
          </span>
        </div>
        <p className="text-xs text-[#cfddde]">
          {link.callLimit==='unlimited'?'No session cap':`${Math.max(0,link.callLimit-link.used)} calls left this session`} · ~{cost.estTokensPerDecision} tok/decision · {maxCostSummary}
        </p>
        <div data-testid="civ-director-banner" className="rounded-lg bg-[#101c20] border border-white/10 p-2 text-xs space-y-1">
          <p className="text-[#b6e9d6] font-semibold">
            Civilization Brief · {stationTotal} stations · {venueTotal} venues · {civSnap.districts.thermal.coldCellars} cellars · Stress {civSnap.society.topStressed.stress}/400 · {civSnap.economy.forgedHeirlooms} heirlooms
          </p>
          {civLabel&&<p className="text-[#f6c987] break-words">Active Directives · {civLabel}</p>}
          {activeCiv?.lastLeaderSpeech&&<p className="text-[#f7d996] break-words">Leader Decree · &ldquo;{activeCiv.lastLeaderSpeech}&rdquo;</p>}
          {activeCiv?.strategicNote&&<p className="text-[#d6e7e5] break-words italic">Leader Rationale · {activeCiv.strategicNote}</p>}
        </div>
        {link.result&&<p className="break-words" data-testid="shift-result"><strong>Last decision</strong><br/>{link.result}</p>}
        {focusLabel(s)&&<p className="text-[#b6e9d6]">{focusLabel(s)}</p>}
        {link.pending?<p>Asking your models…</p>:link.used>0&&!limitReached&&seconds>3&&<p>Next check in {Math.floor(seconds/60)}m {seconds%60}s</p>}
      </div>
      <button type="button" className={btn+'rim-btn-steel'} onClick={stop}>Disconnect {link.kind}</button>
      {link.kind==='API'&&savedProfile&&<button type="button" data-testid="forget-saved-key" className={btn+'rim-btn-steel text-xs text-amber-200'} onClick={forgetSavedKey}>Forget saved key</button>}
    </div>:list.length&&(kind==='ChatGPT'||provider==='openai')?<div className={box}>
      {account&&<p>ChatGPT · {account.label} · {PHONE_SESSION_LIMIT-account.used} requests left</p>}
      {kind==='API'&&setupKeyVm.hasSavedKey&&<div data-testid="api-key-filled-banner" className="rounded-lg bg-emerald-950/45 border border-emerald-500/40 p-2.5 space-y-2 text-xs text-emerald-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/70 border border-emerald-400/40 px-2 py-0.5 font-bold text-emerald-200">
            {setupKeyVm.statusBadge}
          </span>
          <code className="font-mono text-emerald-200 font-semibold">{setupKeyVm.maskedPreview}</code>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" data-testid="change-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-white/15 px-2.5 py-2 text-xs font-semibold text-[#f6c987]" onClick={()=>{options([]);setCrewList([]);setKey('');setEditingKey(true);setShow(true);}}>
            {setupKeyVm.primaryActionLabel}
          </button>
          <button type="button" data-testid="remove-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-amber-500/30 px-2.5 py-2 text-xs font-semibold text-amber-200" onClick={forgetSavedKey}>
            {setupKeyVm.secondaryActionLabel}
          </button>
        </div>
      </div>}
      <ModelControls kind={kind} leaderModels={list} crewModels={crewList.length?crewList:list}
        leader={leader} crew={crew} chooseLeader={pick} chooseCrew={pickCrew}/>
      <IntervalSelect value={interval} onChange={period} testId="setup-interval-select"/>
      {kind==='API'&&<CallLimitControls callLimit={callLimit} onChange={setCallLimit}/>}
      {kind==='API'&&rememberToggle}
      <div data-testid="council-cost-readout" className="rounded-lg bg-[#101c20] border border-white/10 p-2 text-xs text-[#cfddde] space-y-0.5">
        <strong className="text-[#b6e9d6]">Estimated Usage / Budget</strong>
        <p>{budgetSummary} · {cost.callsPerDecision} call{cost.callsPerDecision>1?'s':''}/decision · ~{cost.estTokensPerDecision} tokens</p>
        <p>{maxCostSummary}</p>
      </div>
      <p className="text-[#bfcdcd]">Leader directs multi-day districts, auto-supply quotas, and crew morale plans. Crew gives tactical shift advice and picks a qualified resident. Local AI handles emergencies and carries out every real-cost action.</p>
      <p className="text-xs">{callLimit==='unlimited'?'Unlimited calls enabled for this session.':'Up to '+callLimit+' calls this session.'} One for the leader and one if crew has a choice. Sends anonymous colony telemetry and worker scores only.</p>
      <p>{kind==='API'?preset.billingNote:'Uses your ChatGPT plan allowance.'} Replaces any current shift plan.</p>
      {!enabled&&<p className="text-amber-200">Turn on Autopilot before enabling advice.</p>}
      <button type="button" disabled={!enabled||!leader||!crew||account?.used===PHONE_SESSION_LIMIT} className={btn+'rim-btn-brass'} onClick={start}>Enable {kind} adviser</button>
      <button type="button" className={btn+'rim-btn-steel'} onClick={stop}>Cancel connection</button>
      {kind==='API'&&savedProfile&&<button type="button" data-testid="forget-saved-key" className={btn+'rim-btn-steel text-xs text-amber-200'} onClick={forgetSavedKey}>Forget saved key</button>}
    </div>:<>
      <section className={box}>
        <strong className="text-[#f7c36e]">ChatGPT subscription</strong>
        {device()?<>
          <p>Sign in on this device and authorize plan usage. Signing in replaces any other tab’s ChatGPT session.</p>
          {!!accounts.length&&<label className="block">ChatGPT registration
            <select className={field} value={selected} disabled={busy} onChange={e=>choose(e.target.value)}>
              {accounts.map(a=><option key={a}>{a}</option>)}<option value="new">Add another account</option>
            </select>
          </label>}
          <button type="button" disabled={busy} className={btn+'bg-white text-black'} onClick={signIn}>Sign in with ChatGPT</button>
        </>:<>
          <p>ChatGPT plan access is not available on this website yet. Sign in from the personal edition with its local service.</p>
          <button type="button" aria-expanded={plan} className={btn+'rim-btn-steel'} onClick={()=>setPlan(!plan)}>Use a ChatGPT plan</button>
          {plan&&<p>Start the personal edition on the same device and open http://127.0.0.1:18767/ in its browser. Open Colony AI there, choose Sign in with ChatGPT, and allow plan usage. Use Export save to move a colony. Never paste login codes here.</p>}
        </>}
      </section>
      <section className={box}>
        <strong className="text-[#f7c36e]">Hybrid Council API / Bridge</strong>
        <p>Connect OpenAI, Google Gemini, Anthropic, or a Local / Subscription Bridge on this phone or tablet. Local AI always validates every proposal and handles emergencies first.</p>
        {!show&&savedProfile&&<div data-testid="saved-device-profile" className="rounded-lg bg-[#101c20] border border-[#42555c] p-2.5 space-y-2 text-xs">
          <p data-testid="sticky-status-badge" className="text-[#b6e9d6] font-semibold">
            {stickyStateText}
          </p>
          {savedProfileKeyVm.hasSavedKey&&<div data-testid="saved-key-mask" className="rounded-lg bg-emerald-950/45 border border-emerald-500/40 p-2 space-y-2 text-emerald-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/70 border border-emerald-400/40 px-2 py-0.5 font-bold text-emerald-200">
                {savedProfileKeyVm.statusBadge}
              </span>
              <code className="font-mono text-emerald-200 font-semibold">{savedProfileKeyVm.maskedPreview}</code>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" data-testid="change-saved-key" disabled={busy} className="min-h-[44px] rounded-lg bg-[#152429] border border-white/15 px-2.5 py-2 text-xs font-semibold text-[#f6c987] disabled:text-slate-400" onClick={()=>{openSetupForm();setKey('');setEditingKey(true);}}>
                {savedProfileKeyVm.primaryActionLabel}
              </button>
              <button type="button" data-testid="remove-saved-key" disabled={busy} className="min-h-[44px] rounded-lg bg-[#152429] border border-amber-500/30 px-2.5 py-2 text-xs font-semibold text-amber-200 disabled:text-slate-400" onClick={forgetSavedKey}>
                {savedProfileKeyVm.secondaryActionLabel}
              </button>
            </div>
          </div>}
          <p className="text-[#f6c987]">
            {PROVIDER_PRESETS[savedProfile.provider].label} · Leader: {savedProfile.leader} · Budget: {savedProfile.callLimit==='unlimited'?'0 / Unlimited':'0 / '+savedProfile.callLimit}
          </p>
          <p className="text-[#bfcdcd]">
            {savedProfile.autoReconnect
              ? enabled
                ? 'Auto-reconnect is ready for this Autopilot session.'
                : 'Paused while you are in manual control. Will auto-reconnect when Autopilot resumes.'
              : 'Disconnected on request. Your key stays saved on this device until you reconnect or forget it.'}
          </p>
          {!savedProfile.autoReconnect&&<button type="button" data-testid="reconnect-saved-api" disabled={!enabled||busy} className={btn+'rim-btn-brass text-xs'} onClick={reconnectSaved}>Reconnect saved API</button>}
          <button type="button" className={btn+'rim-btn-steel text-xs'} disabled={busy} onClick={openSetupForm}>Edit saved API settings</button>
          <button type="button" data-testid="forget-saved-key" className={btn+'rim-btn-steel text-xs text-amber-200'} disabled={busy} onClick={forgetSavedKey}>Forget saved key</button>
        </div>}
        {show?<>
          <div data-testid="provider-selector" role="radiogroup" aria-label="AI provider" className="grid grid-cols-2 gap-1.5">
            {PROVIDER_ORDER.map(id=><button key={id} type="button" role="radio" aria-checked={provider===id}
              disabled={busy} onClick={()=>selectProvider(id)}
              className={'min-h-11 rounded-xl px-2 py-2 text-xs font-bold disabled:text-slate-400 '+(provider===id?'rim-btn-brass':'rim-btn-steel')}>
              {PROVIDER_PRESETS[id].label}
            </button>)}
          </div>
          <p className="text-xs text-[#f4cd9a]">{preset.privacyNote}</p>
          <p className="text-xs text-[#bfcdcd]">{preset.billingNote}</p>
          {preset.allowsCustomEndpoint&&<label className="block">Bridge endpoint (HTTPS or localhost only)
            <input className={field} type="url" aria-label="Bridge endpoint URL" value={endpoint} autoCapitalize="none" spellCheck={false} autoComplete="off" autoCorrect="off" maxLength={256} disabled={busy} onChange={e=>setEndpoint(e.target.value)}/>
            {!endpointCheck.ok&&<span role="alert" className="block text-xs text-amber-200 mt-1">{endpointCheck.error}</span>}
          </label>}
          {formKeyVm.hasSavedKey&&!editingKey?(
            <div data-testid="api-key-filled-banner" className="rounded-lg bg-emerald-950/50 border border-emerald-500/45 p-2.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/75 border border-emerald-400/45 px-2 py-0.5 font-bold text-emerald-200">
                  {formKeyVm.statusBadge}
                </span>
                <code className="font-mono text-emerald-200 font-semibold">{formKeyVm.maskedPreview}</code>
              </div>
              <p className="text-emerald-200 font-semibold">
                {preset.label} API Key: Filled &amp; Saved
              </p>
              <p className="text-[#c5dfd9]">{formKeyVm.statusHint}</p>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="change-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-white/15 px-3 py-2 text-xs font-semibold text-[#f6c987] disabled:text-slate-400" disabled={busy} onClick={()=>{setKey('');setEditingKey(true);}}>
                  {formKeyVm.primaryActionLabel}
                </button>
                <button type="button" data-testid="remove-saved-key" className="min-h-[44px] rounded-lg bg-[#152429] border border-amber-500/30 px-3 py-2 text-xs font-semibold text-amber-200 disabled:text-slate-400" disabled={busy} onClick={forgetSavedKey}>
                  {formKeyVm.secondaryActionLabel}
                </button>
              </div>
            </div>
          ):(
            <label className="block">{preset.label} {preset.requiresKey?'API key':'token (optional)'}
              <input className={field} type="password" aria-label={preset.label+' API key'} placeholder={preset.keyPlaceholder} value={key} autoCapitalize="none" spellCheck={false} autoComplete="off" autoCorrect="off" inputMode="text" maxLength={500} disabled={busy} onChange={e=>setKey(e.target.value)}/>
              {formKeyVm.hasSavedKey&&editingKey&&savedProfile&&(
                <button type="button" className="mt-1.5 min-h-[44px] rounded-lg bg-[#152429] border border-white/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 disabled:text-slate-400" disabled={busy} onClick={()=>{setKey(savedProfile.key);setEditingKey(false);}}>
                  Keep Saved Key ({formKeyVm.maskedPreview})
                </button>
              )}
            </label>
          )}
          {rememberToggle}
          {provider==='openai'?<>
            <p className="text-xs">Check key only lists models (zero inference calls). Grant Models read and Responses write access only, or load safe presets.</p>
            <button type="button" className={btn+'rim-btn-brass'} disabled={busy||!key.trim()} onClick={check}>Check key</button>
            <button type="button" className={btn+'rim-btn-steel'} disabled={busy||!key.trim()} onClick={loadPresetModels}>Use OpenAI presets</button>
          </>:<>
            <ModelControls kind="API" leaderModels={preset.leaderModels} crewModels={preset.crewModels}
              leader={leader||preset.defaultLeader} crew={crew||preset.defaultCrew}
              chooseLeader={pick} chooseCrew={pickCrew}/>
            <IntervalSelect value={interval} onChange={period} disabled={busy} testId="setup-interval-select"/>
            <CallLimitControls callLimit={callLimit} onChange={setCallLimit} disabled={busy}/>
            <div data-testid="council-cost-readout" className="rounded-lg bg-[#101c20] border border-white/10 p-2 text-xs text-[#cfddde] space-y-0.5">
              <strong className="text-[#b6e9d6]">Estimated Usage / Budget</strong>
              <p>{budgetSummary} · {cost.callsPerDecision} call{cost.callsPerDecision>1?'s':''}/decision · ~{cost.estTokensPerDecision} tokens</p>
              <p>{maxCostSummary}</p>
            </div>
            {!enabled&&<p className="text-amber-200">Turn on Autopilot before enabling advice.</p>}
            <button type="button" disabled={!enabled||!readyNonOpenAI||busy} className={btn+'rim-btn-brass'} onClick={start}>Enable {preset.shortLabel} adviser</button>
          </>}
          {savedProfile&&<button type="button" data-testid="forget-saved-key" className={btn+'rim-btn-steel text-xs text-amber-200'} disabled={busy} onClick={forgetSavedKey}>Forget saved key</button>}
        </>:!savedProfile&&<button type="button" className={btn+'rim-btn-brass'} disabled={busy} onClick={openSetupForm}>Connect API / Bridge</button>}
      </section>
      {(busy||show)&&<button type="button" className={btn+'rim-btn-steel'} onClick={busy&&!show?stop:cancel}>Cancel connection</button>}
    </>}
    <LiveCouncilVoicesCard s={s}/>
    <CouncilFeedLog s={s} update={update}/>
    <p data-testid="phone-status" className="text-[#abdfca] break-words" role="status">{status}</p>
      </div>
    )}
  </div>
}


