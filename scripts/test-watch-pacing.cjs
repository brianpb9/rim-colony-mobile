// Separate diagnostic exercise, never a hands-off acceptance recording.
// Artificial stalls block this test renderer only. No gameplay variables,
// simulation clock, input multiplier or scheduling function are replaced.
// NODE_PATH=... node scripts/test-watch-pacing.cjs chrome http://127.0.0.1:8209 ./measurement
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {installFrameObserver,frameFiles}=require('./watch-frames.cjs');
const [engine='chrome',url='http://127.0.0.1:8209/',out='measurement']=process.argv.slice(2);

async function run(browser,mode) {
  const folder=path.join(out,engine+'-'+mode);
  fs.mkdirSync(folder,{recursive:true});
  const files=frameFiles(folder);
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  const p=await ctx.newPage();
  const errors=[];
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>errors.push(e.message));
  const tap=name=>p.getByRole('button',{name,exact:true}).first().tap();
  try {
    await p.goto(url);
    await tap('Play now');
    await tap('Watch');
    await tap('Hands-free');
    assert.equal(await p.evaluate(()=>typeof window.rimfrontQA),'function','Use a local VITE_WATCH_QA=1 build');
    await p.evaluate(installFrameObserver);
    await tap('Start hands-free');
    const watch=p.locator('[data-mandate="hands-free"]');
    await watch.waitFor();
    await p.evaluate(()=>window.watchMeter.start());
    const info={engine,version:browser.version(),mode,build:process.env.BUILD,
      exercise:mode==='stall'?'6 deliberate 240 ms busy loops, spaced 650 ms apart':mode==='lifecycle'?
      'Synthetic document visibility events, followed by user resume':'Unmodified page',
      platform:process.platform,viewport:p.viewportSize()};
    if(mode==='lifecycle'){
      await p.waitForTimeout(900);
      // Headless tabs can remain permanently visible despite an attempted
      // lifecycle freeze. Drive only the DOM visibility contract here.
      await p.evaluate(()=>{
        let hidden=false;
        Object.defineProperty(document,'hidden',{get:()=>hidden});
        Object.defineProperty(document,'visibilityState',{get:()=>hidden?'hidden':'visible'});
        window.setTestVisibility=value=>{
          hidden=!value;
          document.dispatchEvent(new Event('visibilitychange'));
        };
        window.setTestVisibility(false);
      });
      await p.waitForTimeout(1600);
      await p.evaluate(()=>window.setTestVisibility(true));
      await p.waitForTimeout(300);
      const current=()=>p.evaluate(()=>{const s=window.rimfrontQA(); return {
        id:s.colonyId,sim:s.gameTime,speed:s.speed,pause:s.pauseReason,hidden:document.hidden,
        mandate:document.querySelector('[data-testid=watch-mode]')?.dataset.mandate
      }});
      const back=await current();
      assert.equal(back.pause,'background');
      assert.equal(back.speed,0);
      assert.equal(back.hidden,false);
      await p.waitForTimeout(600);
      assert.deepEqual(await current(),back,'The clock advanced before a player resume');
      await tap('Play simulation');
      await p.waitForTimeout(1000);
      const resumed=await current();
      assert.equal(resumed.mandate,'hands-free');
      assert.equal(back.id,resumed.id);
      assert.ok(resumed.sim>back.sim && resumed.sim-back.sim<1.4,'Time advanced by the background interval');
      info.back=back;
      info.resumed=resumed;
    }else{
      if(mode==='stall')await p.evaluate(()=>{
        let count=0;
        const id=setInterval(()=>{
          const until=performance.now()+240;
          while(performance.now()<until) { /* deliberate main-thread blockage */ }
          if(++count===6)clearInterval(id);
        },650);
      });
      await p.waitForTimeout(6200);
    }
    const rows=await p.evaluate(()=>{window.watchMeter.stop();return window.watchMeter.drain()});
    files.write(rows);
    fs.writeFileSync(path.join(folder,'meta.json'),JSON.stringify(info,null,2));
    const summary=files.finish();
    console.log(mode,JSON.stringify(summary));
    assert.deepEqual(errors,[]);
    assert.ok(summary.frames>0 && summary.displayedIds.length>0);
    assert.ok(summary.hiddenSim===0,'Simulation advanced while hidden');
    assert.ok(summary.simPerSecond>0,'Clock did not advance');
    if(mode==='stall'){
      assert.ok(summary.over80ms>=5,'Renderer did not experience stalls');
      assert.ok(summary.cappedSeconds>0,'No capped app ticks captured');
    }
    if(mode==='lifecycle')assert.ok(summary.hiddenSeconds>1.3 && summary.visibilityChanges>=2);
    return summary;
  }finally{await ctx.close()}
}

(async()=>{
  const browser=await(engine==='webkit'?webkit.launch():chromium.launch({channel:'chrome'}));
  try {
    const normal=await run(browser,'normal');
    const stalled=await run(browser,'stall');
    await run(browser,'lifecycle');
    console.log('PASS',engine,'normal',normal.simPerSecond.toFixed(3),'stall',stalled.simPerSecond.toFixed(3));
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
