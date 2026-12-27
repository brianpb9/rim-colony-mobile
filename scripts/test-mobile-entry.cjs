// Run against a local build. Uses only disposable contexts and real game orders.
// NODE_PATH=/path/to/node_modules node scripts/test-mobile-entry.cjs chrome http://127.0.0.1:8080/
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');

async function run() {
  const browser = await (process.argv[2] === 'webkit' ? webkit.launch() : chromium.launch({channel:'chrome'}));
  const url = process.argv[3] ?? 'http://127.0.0.1:8080/';
  const errors = [];
  let page;
  const button = name => page.getByRole('button', {name, exact:typeof name === 'string'}).first();
  const tap = name => button(name).tap();
  const shot = async name => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(250);
    await page.screenshot({path:path.join(process.env.SHOTS, name+'.png')});
  };
  async function fresh(seed, width = 390, height = 844) {
    if (page) await page.context().close();
    page = await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(9000);
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(n => {
      Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
    }, seed);
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await button('Play now').waitFor();
    assert.equal(await page.locator('.entry-primary:visible').count(), 1);
  }
  const save = () => page.evaluate(() => {
    const slots = JSON.parse(localStorage.rimfront_slots_index_v3);
    if (slots.length !== 1) throw Error('Expected exactly one colony');
    const s = JSON.parse(localStorage['rimfront_colony_v3_' + slots[0].colonyId]);
    const dorm = s.autonomy.projects.find(p => p.goal === 'dorm');
    const table = s.autonomy.projects.find(p => p.goal === 'table');
    return {day:s.day, hour:s.hour, speed:s.speed, pause:s.pauseReason, colony:s.colonyName,
      biome:s.biome, scenario:s.scenario, difficulty:s.difficulty, firstLight:!!s.firstLight?.enabled,
      crew:s.pawns.filter(p=>p.faction==='colony').map(p=>p.name), wood:s.resources.wood,
      status:dorm?.status, progress:dorm?.completed, trust:dorm?.trust, id:dorm?.id, table:table?.status,
      mode:s.autonomy.policy.mode, objective:slots[0].nextChallenge};
  });
  try {
    await fresh(315);
    await shot('01-home');
    await tap('Play now');
    await page.getByTestId('portrait-card-lina').waitFor();
    assert.equal((await save()).colony, 'First Roof');
    await button('Approve & Build').waitFor();
    await shot('06-proposal');
    await tap('Approve & Build');
    await button(/^Follow /).waitFor();
    await tap(/^Follow /);
    const watch = page.getByRole('region', {name:'Watch mode'});
    for (const name of ['Exit Watch','Pause simulation','Set speed 1x','Set speed 2x','Set speed 3x',
      'Hands-free','Transcript','Why?','Plans']) {
      assert.equal(await watch.getByRole('button',{name,exact:true}).count(),1,'Missing '+name);
    }
    assert.equal(await watch.getByRole('combobox',{name:'Follow'}).count(),1);
    assert.equal(await watch.locator('[data-plan-source=watch]').count(),1);
    await tap('Set speed 3x');
    await button(/Project result.*Dorm ready/).waitFor({timeout:55000});
    await tap(/Project result.*Dorm ready/);
    const result = page.getByRole('region', {name:'Project result'});
    await result.waitFor();
    assert.match(await result.innerText(), /trust \+4/);
    assert.equal(await button('Approve & Build').count(), 0);
    const completed = await save();
    assert.equal(completed.trust, 4);
    assert.equal(completed.table, 'proposed');
    await shot('07-result');
    console.log('A PASS', completed);
    // A regular arrival. Seed 315 also generates an escape pod with a sixth survivor.
    await fresh(316);
    await tap('Customize colony');
    await shot('03-crew');
    await tap(/Wayfarer Clan/);
    await tap('Next');
    await tap(/^Tundra/);
    await shot('04-location');
    await tap('Next');
    await tap(/^Steady/);
    await page.locator('.cw-review').tap();
    await page.getByLabel('Colony name', {exact:true}).fill('QC Ridge');
    await tap('Done');
    await tap('Back');
    await tap('Next');
    await shot('05-pace');
    await tap('Start colony');
    await page.locator('[data-testid^=portrait-card-]').first().waitFor();
    const ridge = await save();
    assert.deepEqual([ridge.colony, ridge.crew.length, ridge.biome, ridge.difficulty, ridge.wood],
      ['QC Ridge',5,'tundra','chill',205]);
    await page.getByText(/3 beds now · 2 still needed/).first().waitFor();
    await button(/^Find /).waitFor({timeout:18000});
    await shot('08-tundra');
    await tap(/^Find /);
    await tap('Show fire');
    console.log('B PASS',ridge);
    await fresh(561);
    await tap('Play now');
    await tap('Later');
    await tap('Plans');
    await tap('Resume Plan');
    await tap('Approve & Build');
    await page.waitForFunction(() => document.querySelector('progress[aria-label=Construction]')?.value >= 6,
      null, {timeout:40000});
    await tap('Pause simulation');
    await tap('Save colony');
    await page.waitForFunction(()=>{
      const slot=JSON.parse(localStorage.rimfront_slots_index_v3)[0];
      const saved=JSON.parse(localStorage['rimfront_colony_v3_'+slot.colonyId]);
      return saved.speed===0 && saved.pauseReason==='manual';
    });
    const before = await save();
    assert.ok(before.progress >= 6 && before.progress < 18);
    await tap('More');
    assert.equal(await button(/Trigger Raid/).count(), 0);
    await tap('Main Menu');
    await button('Continue').waitFor();
    assert.equal(await page.locator('.entry-intro p').first().innerText(),before.objective);
    await shot('02-returning');
    await tap('Continue');
    await button('Play simulation').waitFor();
    await tap('Save colony');
    assert.deepEqual(await save(), before);
    await tap('More');
    await tap('Survival Guide');
    assert.match(await page.locator('body').innerText(),new RegExp(before.progress+'/18'));
    await page.keyboard.press('Escape');
    await tap('Plans');
    await tap('Take Over');
    await tap('Plans');
    await tap('Policies');
    await tap('Manual');
    await tap('Done');
    await tap('Watch');
    await button('Play simulation').waitFor();
    await page.waitForFunction(()=>{
      const slot=JSON.parse(localStorage.rimfront_slots_index_v3)[0];
      return JSON.parse(localStorage['rimfront_colony_v3_'+slot.colonyId]).autonomy.policy.mode==='manual';
    });
    assert.equal((await save()).mode,'manual');
    console.log('C PASS', before);
    await fresh(70, 320, 568);
    await tap('Customize colony');
    await tap(/Zero-Manifest/);
    await tap('Next');
    await tap('Back');
    await tap('Close customization');
    await tap('Customize colony');
    assert.equal(await button(/Zero-Manifest/).getAttribute('aria-pressed'),'true');
    await tap('Next');
    await tap('Next');
    await tap('Advanced');
    assert.equal(await button(/First Light/).count(),0);
    await tap('Done');
    await button('Start colony').evaluate(b => { b.click(); b.click(); });
    await page.locator('[data-testid^=portrait-card-]').first().waitFor();
    const solo = await save();
    assert.equal(solo.crew.length,1);
    assert.equal(solo.wood,0);
    assert.equal(solo.firstLight,false);
    console.log('D PASS',solo);
    await fresh(751, 375,667);
    for (const action of ['Customize colony','Next','Next','Start colony']) await tap(action);
    await page.locator('[data-testid^=portrait-card-]').first().waitFor();
    assert.equal((await save()).crew.length,3);
    assert.deepEqual(errors, []);
    console.log('PASS: four taps to start with defaults, no page errors');
  } catch(e) {
    console.log((await page.locator('body').innerText()).slice(0,900), errors);
    await shot('failure');
    throw e;
  } finally { await browser.close(); }
}
run().catch(e => {console.error(e); process.exitCode=1;});
