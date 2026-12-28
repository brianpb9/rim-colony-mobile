import { handsFreeActive, endHandsFree, startHandsFree } from './living';
import { stepOffers } from './handsFree';
import type { GameState } from '../types';

export interface Autopilot {
  enabled:boolean;
  invite?:boolean;
  since:number;
  day:number;
  wood:number;
  food:number;
  crew:string[];
  deaths:number;
  projects:string[];
}
const completed=(s:GameState)=>s.autonomy?.projects.filter(p=>p.status==='used'||p.status==='operational').map(p=>p.id)??[];
export function clockSpeed(s:GameState) {
  const speed=s.speed||s.lastActiveSpeed;
  return speed===2 || speed===3 || speed===5 ? speed : 1;
}
function resume(s:GameState) {
  s.lastActiveSpeed=clockSpeed(s);
  s.speed=s.lastActiveSpeed;
  s.pauseReason=null;
  s.pauseDetail=undefined;
}
export interface ActivateAutopilotOptions {
  invite?: boolean;
  tribute?: boolean;
}
export function activateAutopilot(s:GameState, options?: 'manual' | ActivateAutopilotOptions) {
  if(s.gameOver||s.victory||!s.autonomy) return false;
  if(s.living?.disabled) s.living.disabled=false;
  const opts = options && typeof options === 'object' ? options : undefined;
  if(!startHandsFree(s, opts?.tribute === true ? { tribute: true } : undefined))return false;
  const explicitInvite = typeof opts?.invite === 'boolean' ? opts.invite : undefined;
  if(!s.autopilot?.enabled) {
    s.autopilot={
      enabled:true,
      invite: explicitInvite !== undefined ? explicitInvite : s.autopilot?.invite===true,
      since:s.gameTime,day:s.day,wood:s.resources.wood,food:s.resources.meal,
      crew:s.pawns.filter(p=>p.faction==='colony'&&!p.dead).map(p=>p.id),deaths:s.memorials?.length??0,projects:completed(s),
    };
  } else if (explicitInvite !== undefined) {
    s.autopilot.invite = explicitInvite;
  }
  // Start any outstanding clocks even if a dialog stopped the old update loop.
  // No offline simulation and no renewal of the one-use payment permission.
  stepOffers(s);
  resume(s);
  return true;
}
export function restoreAutopilot(s:GameState) {
  const pref=s.autopilot;
  if(!pref || pref.enabled!==true || !Array.isArray(pref.crew) || !Array.isArray(pref.projects) ||
     !Number.isFinite(pref.since) || pref.since>s.gameTime || s.gameOver || s.victory || s.living?.disabled) return;
  const paused=!s.speed && s.pauseReason==='manual';
  if(!startHandsFree(s) || paused)return;
  stepOffers(s);
  resume(s);
}
export function returnToCamp(s:GameState) {
  if(!s.speed && s.pauseReason==='background' && handsFreeActive(s)) resume(s);
}
export function stopAutopilot(s:GameState) {
  endHandsFree(s);
  if(s.autopilot)s.autopilot.enabled=false;
}
export function pilotReport(s:GameState) {
  const a=s.autopilot;
  if(!a?.enabled||!Array.isArray(a.crew)||!Array.isArray(a.projects))return;
  return {
    day:a.day, wood:s.resources.wood-a.wood, meals:s.resources.meal-a.food,
    arrivals:s.pawns.filter(p=>p.faction==='colony'&&!a.crew.includes(p.id)).map(p=>p.name),
    lost:Math.max(0,(s.memorials?.length??0)-a.deaths),
    projects:completed(s).filter(id=>!a.projects.includes(id)).length,
    recent:s.living?.events.filter(e=>e.kind==='effect'&&e.sim>=a.since).slice(-4).reverse()??[],
  };
}
