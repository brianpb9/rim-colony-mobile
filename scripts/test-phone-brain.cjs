// NODE_PATH=/path/to/node_modules node scripts/test-phone-brain.cjs chrome http://127.0.0.1:8197
// Repeat with webkit. Set SHOTS to capture evidence. No API keys or live models required.
const { chromium, webkit } = require('playwright-core');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const browserName = process.argv[2] || 'chrome';
const url = new URL(process.argv[3] || 'http://127.0.0.1:8197/');
assert(['chrome', 'webkit'].includes(browserName));
assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local preview only');
if (process.env.SHOTS) fs.mkdirSync(process.env.SHOTS, {recursive:true});

// Controlled tie from adviser.test.ts. A local worker harvests the rice. A safe
// cooking suggestion can instead spend two ingredients to produce one meal.
// Save before the first tick, import through the public file picker, then only UI.
const nextShift=process.env.STANDING==='1';
function fixture(team) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'rf-phone-'));
  const outfile = path.join(dir, 'fixture.cjs');
  try {
    buildSync({stdin:{resolveDir:path.resolve(__dirname, '../src/game'), contents:
      "export * from './mapGen';export * from './ai/autopilot';export * from './storage';"},
      bundle:true, define:{'import.meta':'{}'}, platform:'node', outfile});
    const game = require(outfile);
    const s = game.createInitialGameState('Private camp', 'temperate', 'chill', 'crashlanded',
      game.generateStartingCrew('crashlanded', true), [], false, false, true, false, 1760);
    s.pawns = s.pawns.filter(p=>p.faction==='colony').slice(0, 1);
    Object.assign(s, {groundItems:[], crashPods:[], nextEventAt:1e6,
      gameTime:156, day:2, hour:9, weather:{type:'clear', endsAt:1e6},
      workshop:{next:1e6,last:{},favors:{},results:{}}});
    Object.assign(s.resources, {meal:6, raw_food:10, steel:45, wood:110});
    for (const t of s.tiles.flat()) Object.assign(t, {terrain:'grass',natural:'none',
      zone:'none',designation:'none',structure:null,blueprint:null,fire:0,cropGrowth:0,filth:0});
    s.tiles[20][29].structure = {type:'campfire',hp:70,maxHp:70};
    Object.assign(s.tiles[20][33], {zone:'grow',natural:'crop_rice',cropGrowth:1,naturalHp:30});
    const p = s.pawns[0];
    Object.assign(p, {name:'Quiet Finch',x:31.5,y:20.5,rest:95,food:95,joy:95,social:95,
      hp:p.maxHp,bleeding:0,job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0});
    p.roles = {doctor:false,builder:false,hauler:false,researcher:false,grower:true,cook:true,miner:false};
    p.priorities = {doctor:0,builder:0,hauler:0,researcher:0,grower:2,cook:2,miner:0};
    p.skills.cooking = p.skills.growing = 4;
    delete p.aim;
    // In the paired case the first candidate by skill is farther away. Only
    // a real second-stage vote for worker 1 lets Finch cook before harvesting.
    if (team) {
      const peer = structuredClone(p);
      Object.assign(peer, {name:'Shy Bird',id:'private-peer',x:3.5,y:6.5});
      peer.skills.cooking=7;
      s.pawns.push(peer);
    }
    if(nextShift)for(const q of s.pawns)q.job={type:'move',label:'Returning to camp'};
    assert(game.activateAutopilot(s));
    s.autonomy.nextCheck = 1e6;
    s.speed = 0;
    s.pauseReason = 'manual';
    return Buffer.from(game.exportCurrentProgress(s));
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
}
const single = fixture(false), pair = fixture(true);

const token = 'sk-' + require('node:crypto').randomBytes(18).toString('hex');
const fakeReason = 'Use fresh ingredients for supper.';
const models = ['gpt-6.2-sol', 'gpt-6-luna'];
const authPage = 'https://auth.openai.com/api/accounts/authorize?fixture=phone';
const api = 'https://api.openai.com';
const cors = {
  'access-control-allow-origin':url.origin,
  'access-control-allow-methods':'GET, POST, OPTIONS',
  'access-control-allow-headers':'Content-Type, Authorization'
};

// Every external URL terminates here. Even the sign-in popup is a dummy page.
// No external server, Mac companion, local account, browser profile or clipboard.
async function network(context, mode, calls, errors, team, sessions) {
  let signedIn = false, release, owner;
  const pending = new Promise(resolve=>{ release=resolve; });
  const edition = mode==='mac'?'<meta name="rimfront-local-brain" content="codex">':
    mode==='subscription'?'<meta name="rimfront-device" content="local">':'';
  await context.route('**/*', async route=>{
    const req = route.request(), dest = new URL(req.url()), method = req.method();
    const local = dest.origin===url.origin;
    const reply = (json,status=200)=>route.fulfill({json, status, headers:cors});
    const answer = {choice:0,reason:fakeReason};
    try {
      assert(!dest.href.includes(token), 'Credential in URL');
      const session = req.headers()['x-rimfront-session'];
      assert(!session || (local && dest.pathname.startsWith('/device/')), 'Session left the local service');
      assert(![...sessions].some(s=>dest.href.includes(s)),'Session in URL');
      if (dest.hostname==='fonts.googleapis.com' && req.resourceType()==='stylesheet')
        return route.fulfill({contentType:'text/css', body:''});
      if (dest.href===authPage && mode==='subscription') {
        assert(calls.includes('login'));
        calls.push('popup');
        signedIn = true;
        return route.fulfill({contentType:'text/html', body:'Mock sign-in complete'});
      }
      if (local && dest.pathname.startsWith('/device/') && mode==='subscription') {
        assert(/^[0-9a-f]{64}$/.test(session),'Missing tab session');
        sessions.add(session);
        const connected = signedIn && session===owner;
        if (method==='GET' && dest.pathname==='/device/status') return reply({connected,
          active:connected?'Account 2':null, accounts:['Account 1','Account 2'],used:0,
          models:connected ? [{slug:models[1],display_name:'GPT-6 Luna'}] : []});
        assert.equal(method,'POST');
        if (dest.pathname==='/device/login') {
          owner=session;
          calls.push('login');
          return reply({url:authPage});
        }
        assert(owner===session,'Mismatched tab session');
        if (dest.pathname==='/device/logout') {
          calls.push('logout');
          if (process.env.LOGOUT_CASE==='offline') return route.abort('failed');
          signedIn=false;
          return reply({closed:true},process.env.LOGOUT_CASE==='revoke'?502:200);
        }
        assert(signedIn && dest.pathname==='/device/respond');
        assert(!req.postData().match(/Quiet Finch|Shy Bird|private-peer|Private camp|col_my/));
        calls.push('subscription');
        return reply({text:JSON.stringify(answer)});
      }
      if (local && dest.pathname==='/brain' && mode==='mac') {
        assert.equal(method,'POST');
        assert.equal(req.postDataJSON().model,models[0]);
        calls.push('mac');
        return reply({...answer,used:1});
      }
      if (local && method==='GET' && !/^\/(device|brain)(\/|$)/.test(dest.pathname)) {
        if (edition && req.resourceType()==='document') {
          const response = await route.fetch({maxRedirects:0});
          assert(response.ok());
          const html = (await response.text()).replace('<head>', '<head>'+edition);
          return route.fulfill({response,body:html});
        }
        return route.continue();
      }
      assert(dest.origin===api && !dest.search, 'Unexpected network destination');
      if (method==='OPTIONS') return route.fulfill({status:204,headers:cors});
      assert(req.headers().authorization==='Bearer '+token,'Expected test-only API credential');
      assert(!req.headers().cookie,'No cookies should accompany the key');
      if (dest.pathname==='/v1/models') {
        assert.equal(method,'GET');
        calls.push('models');
        return reply({object:'list',data:models.map(id=>({id,object:'model'}))});
      }
      assert.equal(dest.pathname,'/v1/responses');
      assert.equal(method,'POST');
      assert(!req.postData().includes(token) && !/Quiet Finch|Shy Bird|private-peer|Private camp|col_my/.test(req.postData()));
      const payload = req.postDataJSON();
      assert.equal(payload.store,false);
      assert.equal(payload.text.format.strict,true);
      const brief = JSON.parse(payload.input);
      if (brief.candidates) {
        assert(team);
        assert.equal(payload.model,models[1]);
        assert.equal(brief.job,'cook');
        assert.deepEqual(Object.keys(brief).sort(),['candidates','job']);
        assert(brief.candidates.every(c=>Object.keys(c).sort().join(',')==='food,priority,rest,skill'));
        assert.deepEqual(brief.candidates.map(c=>c.skill),[7,4]);
        answer.choice=1;
        answer.reason='Give the second worker a turn.';
        calls.push('crew');
      } else {
        if(nextShift){
          assert.equal(brief.planning,true);
          assert(payload.instructions.includes('standing colony'));
          delete brief.planning;
        }
        assert.deepEqual(Object.keys(brief).sort(),['crew','day','meals','options','raw','steel','wood']);
        assert.deepEqual(brief.options.map(o=>o.job),nextShift?['cook','harvest','chop']:['cook','harvest']);
        assert(brief.options.every(o=>Object.keys(o).sort().join(',')==='count,job,priority,skill'));
        assert.equal(payload.model,models[0]);
        calls.push('api');
      }
      if (mode==='limited') return reply({error:{message:'Do not display this raw error'}},429);
      if (mode==='cancel') await pending;
      return route.fulfill({headers:cors,json:{status:'completed',output:[{type:'message',role:'assistant',
        status:'completed',content:[{type:'output_text',text:JSON.stringify(answer)}]}]}}).catch(e=>{
        if (mode!=='cancel') throw e;
      });
    } catch (e) {
      errors.push(e.message.replaceAll(token,'[redacted]'));
      return route.abort('blockedbyclient');
    }
  });
  return release;
}

async function run(browser, width, mode) {
  const viewport = {width, height:width===320?568:1024};
  const context = await browser.newContext({isMobile:true, hasTouch:true, serviceWorkers:'block', viewport});
  const errors = [], calls = [];
  const id = [browserName,width,mode].join('-');
  const p = await context.newPage();
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.name));
  const button = name=>p.getByRole('button', {name, exact:true}).first();
  const tap = name=>button(name).tap();
  const field = name=>p.getByLabel(name, {exact:true});
  const brain = p.getByRole('region', {name:'Colony brain'});
  async function shot(label) {
    if (!process.env.SHOTS) return;
    await p.waitForTimeout(130);
    await p.screenshot({path:path.join(process.env.SHOTS, id+'-'+label+'.png')});
  }
  async function settings() {
    await p.getByText('More', {exact:true}).last().tap();
    await tap('Colony AI');
    await brain.waitFor();
  }
  p.on('console',event=>{if(event.text().includes(token))errors.push('Credential in console')});
  await context.addInitScript(()=>{
    // Read only the cancellation state. Leave request and response unmodified.
    const send=window.fetch;
    window.fetch=function(input,init){
      if (String(input)==='https://api.openai.com/v1/responses'){
        window.testRequest='pending';
        init?.signal?.addEventListener('abort',()=>{window.testRequest='aborted'});
      }
      return send.call(this,input,init);
    };
  });
  const team = width===768 && (mode==='control'||mode==='api');
  const sessions=new Set();
  const release = await network(context, mode, calls, errors, team, sessions);
  async function checkStorage() {
    const state = await context.storageState({indexedDB:true});
    const ephemeral = await p.evaluate(()=>JSON.stringify(sessionStorage));
    const data = JSON.stringify(state)+ephemeral;
    assert(!data.includes(token),'Credential in browser storage');
    assert(![...sessions].some(s=>data.includes(s)),'Session in browser storage');
    assert(!data.includes(fakeReason),'Provider reply saved');
    assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),'Horizontal overflow');
  }
  try {
    await p.goto(url.href);
    await tap('All colonies');
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), tap('Import save')]);
    await chooser.setFiles({name:'routine.json', mimeType:'application/json', buffer:team?pair:single});
    await p.getByText('Colony imported.',{exact:true}).waitFor();
    await p.locator('button.library-row').filter({hasText:'Private camp'}).tap();
    await button('Play simulation').waitFor();
    await settings();
    if (mode==='manual') {
      await tap('Live · Mac');
      await button('Pair with my Mac').waitFor();
      assert.equal(await button('Enable Codex adviser').count(),0);
      await tap('AI apps');
      await field('Job order code').fill('RF1 cook cook');
      assert(await button('Apply shift plan').isDisabled());
      await field('Job order code').fill('RF1 cook harvest');
      await tap('Apply shift plan');
      await tap('Revoke plan');
      await p.getByText('Ask your own AI app',{exact:true}).tap();
      await tap('Prepare brief');
      const prompt = await field('Shift brief').inputValue();
      assert(!prompt.includes('Quiet Finch'));
      const brief = JSON.parse(prompt.slice(prompt.indexOf('{"day":')));
      assert.deepEqual(brief.options.map(o=>o.job),['cook','harvest']);
      await field('Suggestion JSON').fill('{"choice":0,"reason":"Cook first."}');
      await tap('Use one suggestion');
      await p.getByText('Suggestion received for one shift.',{exact:true}).waitFor();
      await shot('accepted');
    }
    if (mode==='mac') {
      await tap('Live · Mac');
      await field('Crew model').selectOption('local');
      await tap('Enable Codex adviser');
      await p.getByText(fakeReason,{exact:false}).first().waitFor();
      assert.deepEqual(calls,['mac']);
    }
    if (mode==='subscription') {
      const [popup] = await Promise.all([context.waitForEvent('page'), tap('Sign in with ChatGPT')]);
      await popup.waitForLoadState();
      await p.bringToFront();
      await field('ChatGPT leader model').waitFor({timeout:11000});
      assert((await brain.innerText()).includes('ChatGPT · Account 2'));
      await field('ChatGPT leader model').selectOption(models[1]);
      await field('ChatGPT crew model').selectOption('local');
      assert.deepEqual(calls,['login','popup']);
      await tap('Enable ChatGPT adviser');
      await p.getByText(fakeReason,{exact:false}).first().waitFor();
      assert.deepEqual(calls,['login','popup','subscription']);
      await field('ChatGPT crew model').selectOption(models[1]);
      assert.equal(await field('ChatGPT crew model').inputValue(),models[1]);
      await field('ChatGPT crew model').selectOption('local');
      assert.deepEqual(calls,['login','popup','subscription']);
      assert((await brain.innerText()).includes('ChatGPT · Account 2'));
      await shot('accepted');
    }
    if (['api','limited','cancel'].includes(mode)) {
      const phone = p.getByTestId('phone-ai');
      const status = p.getByTestId('phone-status');
      await phone.waitFor();
      assert.equal(await button('Sign in with ChatGPT').count(),0);
      await shot('overview');
      await tap('Use a ChatGPT plan');
      assert.equal(await button('Sign in with ChatGPT').count(),0);
      assert(!calls.length);
      await tap('Connect API');
      const key = field('OpenAI API key');
      assert.equal(await key.getAttribute('type'),'password');
      await key.fill(token);
      await checkStorage();
      await tap('Check key');
      const leader = field('API leader model'), worker = field('API crew model');
      await leader.waitFor();
      assert.equal(await worker.inputValue(),'');
      assert.equal(await leader.inputValue(),'');
      assert(!await button('Enable API adviser').isEnabled());
      await leader.selectOption(models[0]);
      assert(!await button('Enable API adviser').isEnabled());
      await worker.selectOption(team?models[1]:'local');
      assert.deepEqual(calls,['models']);
      await checkStorage();
      const enable = button('Enable API adviser');
      await enable.scrollIntoViewIfNeeded();
      await shot('ready');
      await enable.tap();
      if (mode==='cancel') {
        await p.waitForFunction(()=>window.testRequest==='pending');
        await tap('Disconnect API');
        await p.waitForFunction(()=>window.testRequest==='aborted');
        release();
        await p.waitForTimeout(250);
        assert(!(await brain.innerText()).includes(fakeReason));
      } else if (mode==='limited') {
        await status.filter({hasText:/limit reached|rate limit/i}).waitFor();
        assert(!(await brain.innerText()).includes('raw error'));
      } else {
        await p.getByText(fakeReason,{exact:false}).first().waitFor();
      }
      assert.deepEqual(calls,team?['models','api','crew']:['models','api']);
      if(mode==='api'){
        const receipt=await p.getByTestId('shift-result').innerText();
        assert(receipt.includes(models[0]+' chose cook')&&receipt.includes('Quiet Finch')&&receipt.includes(team?models[1]:'Local AI'),receipt);
        const before=await status.innerText();
        await leader.selectOption(models[1]);
        await worker.selectOption(models[0]);
        assert.equal(await leader.inputValue(),models[1]);
        assert.equal(await worker.inputValue(),models[0]);
        assert.equal(await status.innerText(),before);
        assert.equal(await field('OpenAI API key').count(),0);
        assert.deepEqual(calls,team?['models','api','crew']:['models','api']);
      }
      await shot('result');
      await checkStorage();
    }
    if (mode==='control') {
      assert.deepEqual(calls,[]);
    }
    await tap('Close settings');
    await tap('Play simulation');
    await p.waitForTimeout(3250);
    await tap('Pause simulation');
    await tap('Save colony');
    await p.waitForFunction(()=>{
      const id=JSON.parse(localStorage.rimfront_slots_index_v3)[0].colonyId;
      return JSON.parse(localStorage['rimfront_colony_v3_'+id]).gameTime>158;
    });
    const receipt = await p.evaluate(()=>{
      const id=JSON.parse(localStorage.rimfront_slots_index_v3)[0].colonyId;
      const s=JSON.parse(localStorage['rimfront_colony_v3_'+id]);
      return {first:s.living.events.find(e=>e.action==='provision'),events:s.living.events.filter(e=>e.action==='adviser')};
    });
    if (['api','manual','subscription','mac'].includes(mode)) {
      const [decision,effect] = receipt.events;
      assert.equal(receipt.events.length,2,'Expected exactly one decision and linked effect');
      assert.equal(decision.choice,'cook');
      assert.match(decision.text,/Quiet Finch/);
      if(!nextShift)assert.equal(decision.alternative,'Harvesting');
      assert.equal(effect.decision,decision.id);
      assert.equal(effect.actor,decision.actor);
      assert.equal(effect.target,'cook');
      if(nextShift)assert.equal(effect.before,'Harvesting');
      assert.deepEqual([receipt.first.target,receipt.first.before,receipt.first.after],['meal','6','7']);
    } else {
      assert.deepEqual(receipt.events,[]);
      assert.deepEqual([receipt.first.target,receipt.first.before,receipt.first.after],['raw_food','10','16']);
    }
    if (mode==='subscription') {
      await settings();
      await tap('Disconnect ChatGPT');
      if(process.env.LOGOUT_CASE==='offline'){
        await p.getByText(/Sign-out unconfirmed/).waitFor();
        assert(!(await brain.innerText()).includes('Signed out locally.'));
      }else if(process.env.LOGOUT_CASE==='revoke')await p.getByText(/Remote revocation unconfirmed/).waitFor();
      else await button('Sign in with ChatGPT').waitFor();
      assert.deepEqual(calls,['login','popup','subscription','logout']);
    }
    if (mode==='api') {
      await settings();
      assert.equal(await field('API leader model').inputValue(),models[1]);
      assert.equal(await field('API crew model').inputValue(),models[0]);
      await checkStorage();
      await p.reload();
      await tap('Continue');
      await settings();
      await tap('Connect API');
      assert.equal(await field('OpenAI API key').inputValue(),'');
      assert.equal(await button('Enable API adviser').count(),0);
      assert.deepEqual(calls,team?['models','api','crew']:['models','api']);
    }
    if (mode==='manual'||mode==='control') assert.deepEqual(calls,[]);
    await checkStorage();
    assert.deepEqual(errors,[]);
    console.log(id,'PASS',calls.join('+')||'offline',receipt.first.text);
  } catch (e) {
    console.error('Failed at',id,calls,errors);
    await shot('failed').catch(()=>{});
    throw e;
  } finally {
    release();
    await context.close();
  }
}

(async()=>{
  const browser = await (browserName==='webkit'?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}));
  try {
    const cases = [[320,'control'],[320,'manual'],[320,'mac'],[320,'subscription'],[320,'api'],
      [320,'cancel'],[320,'limited'],[768,'subscription'],[768,'control'],[768,'api']];
    for (const [width,mode] of cases) {
      if (!process.env.CASE || (width+'-'+mode).match(process.env.CASE)) await run(browser,width,mode);
    }
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
