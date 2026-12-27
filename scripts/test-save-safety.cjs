// Run against a local Vite dev server. Each run uses two tabs in a fresh,
// isolated context. No existing Chrome profile or player storage is touched.
// NODE_PATH=/path/to/deps node scripts/test-save-safety.cjs http://127.0.0.1:5173 chrome
const assert = require('node:assert/strict');
const {chromium,webkit} = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const url = process.argv[2] || 'http://127.0.0.1:5173';
const engine = process.argv[3] || 'chrome';
const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots,{recursive:true});

async function exercise(browser,fallback) {
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  if (fallback) await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
  const log = [];
  let current;
  const open = async () => {
    const page = await context.newPage();
    current = page;
    page.setDefaultTimeout(8500);
    page.on('pageerror',e=>log.push(e.message));
    await page.routeWebSocket(/localhost|127\.0\.0\.1/,()=>{});
    await page.goto(url);
    await page.waitForSelector('h1');
    await page.evaluate(async()=>{
      window.io=await import('/src/game/storage.ts');
      window.createColony=(await import('/src/game/mapGen.ts')).createInitialGameState;
    });
    return page;
  };
  const tap=(page,name)=>page.getByRole('button',{name,exact:true}).first().tap();
  const shot=async(page,name)=>{
    if(shots)await page.screenshot({path:path.join(shots,engine+'-'+(fallback?'idb':'native')+'-'+name+'.png')});
  };
  try {
    const a=await open();
    const id=await a.evaluate(async()=>{
      window.alden=createColony('QC Alden');
      window.sari=createColony('QC Sari');
      return io.accessSaves(()=>{
        if (!io.saveNewColony(alden).ok || !io.saveNewColony(sari).ok) throw Error('Setup failed');
        return sari.colonyId;
      });
    });
    const b=await open();
    assert.equal(await b.locator('h1').innerText(),'QC Sari');
    await b.waitForTimeout(280);
    const box=await b.getByRole('button',{name:'Continue'}).boundingBox();
    const x=box.x+box.width/2, y=box.y+box.height/2;
    await b.mouse.move(x,y);
    await b.mouse.down();
    assert(await a.evaluate(async()=>{alden.gameTime=2.83;return (await io.saveProgress(alden)).ok;}));
    await b.waitForTimeout(200);
    assert.equal(await b.locator('h1').innerText(),'QC Sari');
    await shot(b,'card');
    await b.mouse.up();
    await b.waitForFunction(id=>window.rimfrontQA?.()?.colonyId===id,id);
    assert(await a.evaluate(async()=>{sari.gameTime=12;return (await io.saveProgress(sari)).ok;}));
    await b.getByRole('button',{name:'Save a copy'}).waitFor();
    await shot(b,'conflict');
    await tap(b,'Save a copy');
    await b.waitForFunction(()=>window.rimfrontQA?.()?.colonyName==='QC Sari (copy)');
    assert.equal(await a.evaluate(()=>io.peekSaveSlot(sari.colonyId).gameTime),12);
    await b.close();

    // Both contexts read the exact same generation. Alternate which one
    // wins, then race both requests without prescribing the winner.
    const c=await open();
    const read=page=>page.evaluate(id=>{
      window.snapshot=io.peekSaveSlot(id);
      const key=io.COLONY_KEY_PREFIX+id;
      window.keys=[key,key+'_bak',io.SLOTS_INDEX_KEY];
      return snapshot.saveRevision;
    },id);
    const save=(page,dt)=>page.evaluate(async dt=>{
      snapshot.gameTime+=dt;
      const result=await io.saveProgress(snapshot);
      return {ok:result.ok, conflict:result.conflict, time:snapshot.gameTime, rev:snapshot.saveRevision,token:snapshot.saveToken};
    },dt);
    for (let i=0;i<100;i++) {
      const [win,lose]=i%2?[a,c]:[c,a];
      const [left,right]=await Promise.all([read(win),read(lose)]);
      assert.equal(left,right);
      const first=await save(win,2.83);
      assert(first.ok && first.rev===left+1);
      await win.evaluate(()=>window.prior=keys.map(key=>localStorage.getItem(key)));
      const second=await save(lose,0);
      assert(second.conflict&&!second.ok&&second.rev===right);
      await lose.waitForFunction(token=>io.peekSaveSlot(snapshot.colonyId)?.saveToken===token,first.token);
      assert(await win.evaluate(()=>keys.every((k,n)=>localStorage.getItem(k)===prior[n])));
      assert(await lose.evaluate(()=>io.checkpointOnExit(snapshot)===false));
    }
    for (let i=0;i<30;i++) {
      const [left,right]=await Promise.all([read(a),read(c)]);
      assert.equal(left,right);
      const pair=await Promise.all([save(a,3),save(c,5)]);
      if (pair.filter(r=>r.ok).length!==1) console.error({i,left,right,pair});
      assert.equal(pair.filter(r=>r.ok).length,1);
      assert.equal(pair.filter(r=>r.conflict).length,1);
      const winner=pair.find(r=>r.ok);
      await Promise.all([a,c].map(page=>page.waitForFunction(token=>io.peekSaveSlot(snapshot.colonyId)?.saveToken===token,winner.token)));
      assert.equal(await a.evaluate(()=>io.peekSaveSlot(sari.colonyId).gameTime),winner.time);
    }
    const d=await open();
    await d.getByRole('button',{name:'Continue'}).waitFor();
    assert.equal(await d.locator('h1').innerText(),'QC Sari');
    await read(a);
    const committed=await save(a,3);
    await tap(d,'Continue');
    await d.getByRole('button',{name:'Load latest'}).waitFor();
    await shot(d,'changed-title');
    await tap(d,'Load latest');
    await d.waitForFunction(id=>window.rimfrontQA?.()?.colonyId===id,id);
    assert(await d.evaluate(t=>window.rimfrontQA().gameTime>=t,committed.time));
    await d.waitForTimeout(880);
    const before=await d.evaluate(()=>window.rimfrontQA().gameTime);
    await d.close();
    const e=await open();
    const resumed=await e.evaluate(id=>io.peekSaveSlot(id).gameTime,id);
    assert(resumed>=before-.2,'Page close lost progress '+before+' → '+resumed);
    assert.deepEqual(log,[]);
    console.log(engine,browser.version(),fallback?'IndexedDB':'Web Locks','PASS 100 stale + 30 races, card identity, conflict copy, latest and exit',before,'→',resumed);
  } catch(error) {
    if(current&&!current.isClosed()) {
      await shot(current,'failure');
      console.error((await current.locator('body').innerText()).slice(0,550));
    }
    console.error(log);
    throw error;
  } finally { await context.close(); }
}
(async()=>{
  const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']});
  try { await exercise(browser,false); await exercise(browser,true); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
