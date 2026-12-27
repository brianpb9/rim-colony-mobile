import type { GameState, Pawn } from '../types';

export const newsTopics = {
  market:'Market', house:'Households', inheritance:'Last pay', ring:'Private debts', belief:'Beliefs'
};
export type NewsCategory=keyof typeof newsTopics;
export interface NewsItem {
  id:number; day:number; hour:number; sim:number;
  actor:string; other?:string; category:NewsCategory;
  title:string; text:string; plan:string;
}
export type CampNews={serial:number;entries:NewsItem[]};
type Bulletin={actor:Pawn;other?:Pawn;category:NewsCategory;title:string;text:string;plan:string};
export function newsOf(s:GameState):CampNews|undefined {
  const b=s.campNews;
  if(!b||!Number.isSafeInteger(b.serial)||b.serial<0||b.serial>=Number.MAX_SAFE_INTEGER||
    !Array.isArray(b.entries)||b.entries.length>36||!b.entries.every((n,i)=>n&&n.id===b.serial-i&&
      Number.isFinite(n.sim)&&Number.isFinite(n.hour)&&Number.isFinite(n.day)&&Object.hasOwn(newsTopics,n.category)&&
      [n.actor,n.title,n.text,n.plan].every(t=>typeof t==='string')&&(!n.other||typeof n.other==='string')))return;
  return b;
}
// Observer's record only. Keeping a record never informs a character or
// consumes a simulation ID, a draw of the world RNG, or a mandatory choice.
export function announce(s:GameState,b:Bulletin){
  const book=s.campNews=newsOf(s)??{serial:0,entries:[] as NewsItem[]};
  if(book.entries.slice(0,5).some(n=>n.plan===b.plan&&n.text===b.text&&n.sim===s.gameTime))return;
  book.entries.unshift({...b,actor:b.actor.id,other:b.other?.id,id:++book.serial,
    day:s.day,hour:s.hour,sim:s.gameTime});
  if(book.entries.length>36)book.entries.length=36;
}
