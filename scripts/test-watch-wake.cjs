// Check the browser integration without changing workstation display settings.
// Synthetic screen-lock provider and visibility events, disposable contexts.
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const engine=process.argv[2]||'chrome',target=process.argv[3]||'http://127.0.0.1:8198/';
  const browser=await (engine==='webkit'?webkit.launch():chromium.launch({channel:'chrome'}));
  try {
    for(const mode of ['grant','deny','off','missing','delayed']){
      const errors=[];
      const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
      const p=await ctx.newPage();
      p.on('pageerror',e=>errors.push(String(e)));
      p.setDefaultTimeout(15000);
      await p.addInitScript(mode=>{
        let requests=0,locks=0,releases=0,hidden=false,deliver;
        Object.defineProperty(document,'hidden',{get:()=>hidden});
        Object.defineProperty(navigator,'wakeLock',{value:mode==='missing'?undefined:{
          async request(kind){
            if(kind!=='screen')throw Error('invalid lock');
            requests++;
            if(mode==='deny')throw Error('No permission');
            if(mode==='delayed')await new Promise(r=>deliver=r);
            const lock=new EventTarget();
            locks++;lock.released=false;
            lock.release=async()=>{if(!lock.released){releases++;locks--;lock.released=true;lock.dispatchEvent(new Event('release'))}};
            return lock;
          }
        }});
        window.wakeTest={
          late:()=>deliver(),
          counts:()=>[requests,locks,releases],
          visible:b=>{hidden=!b;document.dispatchEvent(new Event('visibilitychange'))}
        };
      },mode);
      const btn=name=>p.getByRole('button',{name,exact:true}).first(),tap=name=>btn(name).tap();
      const counts=()=>p.evaluate(()=>window.wakeTest.counts());
      await p.goto(target);
      await tap('Play now');await tap('Watch');await tap('Hands-free');
      const option=p.getByRole('checkbox',{name:'Keep screen awake during Watch'});
      if(mode==='off')await option.uncheck();
      if(mode==='missing')assert.equal(await option.count(),0);
      await tap('Start hands-free');
      await p.locator('[data-mandate="hands-free"]').waitFor();
      await p.waitForTimeout(350);
      assert.deepEqual(await counts(),[mode==='missing'||mode==='off'?0:1,mode==='grant'?1:0,0]);
      if(mode==='grant'){
        await p.evaluate(()=>wakeTest.visible(false));
        await p.waitForTimeout(300);assert.deepEqual(await counts(),[1,0,1]);
        await p.evaluate(()=>wakeTest.visible(true));
        await btn('Play simulation').waitFor();await tap('Play simulation');await p.waitForTimeout(250);
        assert.deepEqual(await counts(),[2,1,1]);
        await tap('Pause simulation');await p.waitForTimeout(180);
        assert.deepEqual(await counts(),[2,0,2]);
        await tap('Play simulation');await p.waitForTimeout(180);
        await tap('Exit Watch');await p.waitForTimeout(180);
        assert.deepEqual(await counts(),[3,0,3]);
      } else if(mode==='delayed'){
        await tap('Pause simulation');await p.waitForTimeout(180);
        await p.evaluate(()=>wakeTest.late());assert.deepEqual(await counts(),[1,0,1]);
      } else {
        await tap('Hands-free');
        if(mode==='deny')await p.getByText(/Screen lock unavailable/).first().waitFor();
        if(mode==='off')assert.equal(await option.isChecked(),false);
        await tap('Keep watching');await btn('Pause simulation').waitFor();
      }
      assert.deepEqual(errors,[]);
      console.log(engine,mode,'PASS',await counts());
      await ctx.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
