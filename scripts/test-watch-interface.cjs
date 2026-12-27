// Interactive regression only. This is deliberately separate from a hands-off
// recording. Run against a disposable build and isolated Playwright contexts.
// NODE_PATH=/path/to/deps node scripts/test-watch-interface.cjs chrome http://127.0.0.1:8080
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const engine = process.argv[2] || 'chrome';
const url = process.argv[3] || 'http://127.0.0.1:8080';
const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots,{recursive:true});

async function exercise(browser,width,height,enlarged=false) {
  const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,
    serviceWorkers:'block',reducedMotion:enlarged?'reduce':'no-preference'});
  const label = engine+'-'+width+'x'+height+(enlarged?'-large':'');
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  const button = name => page.getByRole('button',{name,exact:true}).first();
  const tap = name => button(name).tap();
  const shot = async name => {
    if (!shots) return;
    await page.waitForTimeout(240);
    await page.screenshot({path:path.join(shots,label+'-'+name+'.png')});
  };
  const watch = page.getByTestId('watch-mode');
  async function measure() {
    const metrics = await watch.evaluate(el=>{
      const bars = [...el.querySelectorAll('.rw-nav,.rw-feed')].map(e=>e.getBoundingClientRect());
      const area = bars.reduce((sum,r)=>sum+r.width*r.height,0);
      const violations = [...el.querySelectorAll('button, select')].filter(e=>{
        const r = e.getBoundingClientRect();
        return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth;
      }).map(e=>e.getAttribute('aria-label') || e.textContent);
      return {mapPercent:100*(1-area/innerWidth/innerHeight),violations};
    });
    assert.deepEqual(metrics.violations,[]);
    if (!enlarged) assert.ok(Math.round(metrics.mapPercent)>=75,'Fixed panels obscure too much of the map');
    return metrics.mapPercent.toFixed(1);
  }
  try {
    await page.goto(url);
    await tap('Play now');
    await tap('Watch');
    if (enlarged) await page.addStyleTag({content:'html {font-size:24px!important}'});
    assert.equal(await watch.getAttribute('data-mandate'),'ask');
    await tap('Pause simulation');
    await tap('Hands-free');
    const consent=page.getByRole('checkbox',{name:'Allow one tribute'});
    assert.equal(await consent.isChecked(),false);
    await consent.check();
    await tap('Keep current settings');
    assert.equal(await watch.getAttribute('data-mandate'),'ask');
    await button('Play simulation').waitFor();
    await tap('Hands-free');
    assert.equal(await consent.isChecked(),false,'A dismissed draft authorized spending');
    const limits=await page.getByRole('dialog').innerText();
    for (const term of ['9 reachable steel veins','No silver spent without permission','242 steel','24 wood','30 steel','4+ active raiders','175 silver','at least 75']) {
      assert.ok(limits.includes(term),'Missing spending limit '+term);
    }
    await shot('mandate');
    if(width===844)await consent.check();
    await tap('Start hands-free');
    await button('Play simulation').waitFor();
    assert.equal(await watch.getAttribute('data-mandate'),'hands-free');
    await tap('Play simulation');
    await page.locator('[data-testid="watch-mode"]:not([data-event-id=""])').waitFor();
    const percent = await measure();
    await shot('first-event');
    await tap('Why?');
    await page.getByRole('dialog').getByText('Now',{exact:true}).waitFor();
    await tap('Close');
    await tap('Transcript');
    await page.getByRole('switch').tap();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await page.getByTestId('watch-caption').count(),0);
    await tap('Transcript');
    await page.getByRole('switch').tap();
    await tap('Close');
    await page.getByTestId('watch-caption').waitFor();
    await tap('Set speed 3x');
    assert.equal(await button('Set speed 3x').getAttribute('aria-pressed'),'true');
    await page.getByRole('combobox',{name:'Follow'}).selectOption({label:'Follow Lina'});
    const lina = await page.getByRole('combobox',{name:'Follow'}).inputValue();
    await page.waitForTimeout(1100);
    assert.equal(await watch.getAttribute('data-focus'),lina);
    await page.mouse.move(width*.5,height*.5);
    await page.mouse.down();
    await page.mouse.move(width*.7,height*.5,{steps:4});
    await page.mouse.up();
    await page.waitForTimeout(1200);
    assert.equal(await watch.getAttribute('data-camera'),'fixed');
    assert.equal(await watch.getAttribute('data-mandate'),'hands-free');
    assert.equal(await button('Set speed 3x').getAttribute('aria-pressed'),'true');
    await tap('Resume camera');
    assert.equal(await watch.getAttribute('data-camera'),'director');
    assert.equal(await watch.getAttribute('data-mandate'),'hands-free');
    await button('Pause simulation').waitFor();
    await tap('Take over');
    await shot('takeover');
    await tap(enlarged ? 'This task' : 'Whole colony');
    await page.getByTestId('hud-pause-btn').waitFor();
    await tap(enlarged ? 'Hands-free' : 'Watch');
    await button('Play simulation').waitFor();
    assert.equal(await watch.getAttribute('data-mandate'),enlarged?'hands-free':'ask');
    if(width===844) {
      await tap('Hands-free');
      assert.equal(await consent.isChecked(),false,'Payment authority survived taking over');
      await tap('Keep current settings');
    }
    assert.deepEqual(errors,[]);
    console.log(label,'PASS',percent+'% map at first event');
  } catch(error) {
    await shot('failure');
    throw error;
  } finally { await page.context().close(); }
}

async function tribute(browser,width,revoke) {
  const page=await browser.newPage({viewport:{width,height:width===320?568:844},
    hasTouch:true,isMobile:true,serviceWorkers:'block'});
  const tap=name=>page.getByRole('button',{name,exact:true}).first().tap();
  const consent=page.getByRole('checkbox',{name:'Allow one tribute'});
  page.setDefaultTimeout(10000);
  try {
    await page.goto(url);
    await tap('Play now');
    await tap('Watch');
    await tap('Pause simulation');
    await tap('Hands-free');
    await consent.check();
    await tap('Start hands-free');
    await tap('Hands-free');
    await page.getByText('One tribute allowed',{exact:true}).waitFor();
    assert.equal(await consent.count(),0,'An active session can grant new authority');
    if (revoke) {
      await tap('Revoke tribute');
      await page.getByText('Tribute revoked. No payment is allowed.').waitFor();
      await tap('Keep watching');
      await tap('Hands-free');
      await page.getByText('Tribute is off for this session.').waitFor();
    }
    await tap('Keep watching');
    await tap('Exit Watch');
    await tap('Save colony');
    await page.waitForFunction(()=>{
      const id=JSON.parse(localStorage.rimfront_slots_index_v3)?.[0]?.colonyId;
      return JSON.parse(localStorage['rimfront_colony_v3_'+id])?.living?.sessions===1;
    });
    await page.reload();
    await tap('Continue');
    await tap('Watch');
    assert.equal(await page.getByTestId('watch-mode').getAttribute('data-mandate'),'ask');
    await tap('Hands-free');
    assert.equal(await consent.isChecked(),false,'Payment authority survived a reload');
    console.log(engine,width,'PASS',revoke?'revoke and reload':'unused permission expires on reload');
  }finally{await page.context().close()}
}

(async()=>{
  const browser = await (engine==='webkit' ? webkit.launch() : chromium.launch({channel:'chrome'}));
  try {
    for (const viewport of [[320,568],[390,844],[844,390],[320,568,true]]) {
      await exercise(browser,...viewport);
    }
    await tribute(browser,320,true);
    await tribute(browser,390,false);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
