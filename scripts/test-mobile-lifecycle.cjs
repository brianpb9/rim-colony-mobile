// Synthetic visibility / BFCache events, not a physical phone or OS-lock test.
const { chromium, webkit }=require('playwright-core');
const assert=require('node:assert/strict');
const web=process.argv[2]==='webkit';
const url=process.argv[3]||'http://127.0.0.1:8197';
async function test(browser,standalone,muted){
 const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:393,height:852},serviceWorkers:'block'});
 const errors=[];
 try{
   const page=await context.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(13000);
   await page.addInitScript(({standalone,muted})=>{
     const timers=new Set(),add=window.setInterval.bind(window),del=window.clearInterval.bind(window);
     window.setInterval=(f,t,...args)=>{const id=add(f,t,...args);if(t===460)timers.add(id);return id;};
     window.clearInterval=id=>{timers.delete(id);del(id);};
     let hidden=false;
     Object.defineProperty(document,'hidden',{get:()=>hidden});
     if(standalone)Object.defineProperty(navigator,'standalone',{get:()=>true});
     if(muted) localStorage.setItem('rimfront.mix.v1',JSON.stringify({muted:true,musicMuted:true}));
     window.qaLife={
       move(h){hidden=h;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event(h?'pagehide':'pageshow'));},
       read(){const slots=JSON.parse(localStorage.rimfront_slots_index_v3||'[]');
         const s=JSON.parse(localStorage['rimfront_colony_v3_'+slots[0]?.colonyId]||'{}');
         return {timers:timers.size,id:s.colonyId,rev:s.saveRevision,time:s.gameTime,n:slots.length,speed:s.speed,heap:performance.memory?.usedJSHeapSize};}
     };
   },{standalone,muted});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const tap=name=>page.getByRole('button',{name,exact:true}).first().tap();
   await tap('Play now');
   await page.getByRole('button',{name:'Approve & Build'}).first().waitFor();
   if(muted) await tap('Pause simulation');
   let prev=await page.evaluate(()=>qaLife.read());
   console.log({standalone,muted,prev});
   const samples=[];
   for(let i=0;i<10;i++){
     await page.evaluate(()=>qaLife.move(true));
     await page.waitForTimeout(230);
     const away=await page.evaluate(()=>qaLife.read());
     assert.equal(away.timers,0,'music in background');
     await page.evaluate(()=>qaLife.move(false));
     await page.waitForTimeout(390);
     const repair=page.locator('button').filter({hasText:/restore audio|resume audio|tap for sound/i}).first();
     if(!muted && await repair.isVisible())await repair.tap();
     const s=await page.evaluate(()=>qaLife.read());
     assert.equal(s.n,1);assert.equal(s.id,prev.id);
     assert.equal(s.speed,0,'pause lost');
     assert.equal(s.timers,muted?0:1,'music loop count');
     assert.ok(s.rev>=prev.rev);
     if(i)assert.equal(s.time,prev.time,'time advanced while paused');
     assert(await page.getByRole('button',{name:'Approve & Build'}).first().isVisible(),'decision lost');
     samples.push(s);prev=s;
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',browser.version(),{standalone,muted,cycles:samples.length,final:prev});
 }finally{await context.close();}
}
(async()=>{
 const b=web?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']});
 try {for(const standalone of web?[false,true]:[false])for(const muted of [false,true])await test(b,standalone,muted);}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
