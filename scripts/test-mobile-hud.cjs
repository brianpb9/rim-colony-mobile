// Run against the built game with playwright-core from the QA environment.
// Only the isolated browser context is seeded. No changes to a player's slots.
const {chromium,webkit} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function run() {
  const engine = process.argv[2] || 'chrome';
  const browser = engine==='webkit' ? await webkit.launch() : await chromium.launch({channel:'chrome',args:['--mute-audio']});
  const url = process.argv[3] || 'http://127.0.0.1:8197/';
  const issues = [];
  try {
    const page = await browser.newPage({viewport:{width:428,height:926}, isMobile:true,hasTouch:true});
    page.setDefaultTimeout(9000);
    page.on('pageerror',e=>issues.push(e.message));
    const tap=name=>page.getByRole('button',{name,exact:true}).first().tap();
    const banner=page.getByTestId('hud-expedition-dilemma-pill');
    const plans=page.locator('[data-plan-source="plans"]');
    const shots=process.env.SHOTS;
    async function check(label) {
      await page.waitForTimeout(160);
      const result = await page.evaluate(()=>{
        const pill=document.querySelector('[data-testid="hud-expedition-dilemma-pill"]');
        const plans=document.querySelector('[data-plan-source="plans"]');
        const zoom=document.querySelector('button[aria-label="Zoom in"]');
        const buttons=[...pill.parentElement.children,...plans.parentElement.children,...zoom.parentElement.children];
        const rect=e=>e.getBoundingClientRect();
        const name=e=>e.getAttribute('aria-label') || e.textContent.trim().slice(0,20);
        const errors=[];
        const a=rect(pill),p=rect(plans);
        for(const el of buttons){
          const r=rect(el);
          if(r.width<43.9 || r.height<43.9 || r.top<0 || r.bottom>innerHeight || r.left<0 || r.right>innerWidth) errors.push(name(el)+' bounds');
          for(const x of [r.left+15,r.left+r.width/2,r.right-15]) for(const y of [r.top+5,r.bottom-5]){
            if(!el.contains(document.elementFromPoint(x,y))) errors.push(name(el)+' obscured');
          }
        }
        for(const el of [plans,plans.nextElementSibling,...zoom.parentElement.children]){
          for(const alert of pill.parentElement.children){
            const t=rect(el), b=rect(alert);
            if(Math.max(t.left-b.right,b.left-t.right,t.top-b.bottom,b.top-t.bottom)<5.9) errors.push(name(el)+' too close to '+name(alert));
          }
        }
        return {viewport:[innerWidth,innerHeight],bottom:Math.round(a.bottom),plansTop:Math.round(p.top),errors:[...new Set(errors)]};
      });
      console.log(label,JSON.stringify(result));
      issues.push(...result.errors.map(e=>label+' '+e));
      if(shots) {
        fs.mkdirSync(shots,{recursive:true});
        await page.screenshot({path:path.join(shots,engine+'-'+label+'.png')});
      }
    }
    async function size(w,h,top=0,bottom=0,side=0,font=16) {
      await page.setViewportSize({width:w,height:h});
      await page.addStyleTag({content:':root{--sat:'+top+'px;--sab:'+bottom+'px;--sal:'+side+'px;--sar:'+side+'px;font-size:'+font+'px}'});
    }
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await tap('Play now');
    await page.locator('[data-testid="portrait-card-lina"]').waitFor();
    const seed=await page.evaluate(()=>{
      const slot=JSON.parse(localStorage.rimfront_slots_index_v3)[0];
      const s=JSON.parse(localStorage['rimfront_colony_v3_'+slot.colonyId]);
      const node=s.worldNodes[0];
      node.name="Dax's Missing Kin";
      const team=s.pawns.filter(p=>p.faction==='colony');
      s.pawns.push({...structuredClone(team[2]),id:'crew4',name:'Jaxon'});
      const pair=team.slice(0,2);
      for(const p of pair)p.awayOnExpeditionId='exp-hud';
      s.activeExpeditions=[{id:'exp-hud',nodeName:node.name,nodeId:node.id,pawnIds:pair.map(p=>p.id),status:'dilemma',departedAt:0,arrivesAt:1,returnsAt:50,dilemmaTitle:node.name,dilemmaText:'Decide what to do next.',choices:[]}];
      s.colonyName='New Horizon';
      s.day=9;s.hour=0.05;s.speed=3;s.nextEventAt=100000;
      s.autonomy.projects=[];s.autonomy.policy.mode='manual';
      s.resources.wood=14;
      return s;
    });
    for (const many of [false,true]) {
      await page.goto(url,{waitUntil:'domcontentloaded'});
      // Import distinct copies. Never write across a pending pagehide
      // checkpoint or replace a newer revision from a previous viewport.
      const s=structuredClone(seed);
      s.colonyId='test-hud-'+Number(many);
      s.colonyName=many?'New Horizon Alerts':'New Horizon';
      if(many){s.trader.available=true;s.trader.name='Pine Ridge Caravan';s.weather.type='heatwave';}
      await tap('All colonies');
      await page.locator('input[type=file]').first().setInputFiles({
        name:'New-Horizon.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))
      });
      await page.locator('.library-row').filter({hasText:s.colonyName}).first().tap();
      await banner.waitFor();
      await tap('Dismiss welcome back banner');
      await page.getByText('Needs orders',{exact:true}).first().waitFor();
      await size(428,926,59,34);
      const prefix=many?'several-':'';
      await check(prefix+'phone');
      await size(393,812,64,34);
      await check(prefix+'running');
      await size(428,926,59,34);
      await tap('Pause simulation');
      await check(prefix+'paused');
      await size(393,852,59,34);
      await check(prefix+'notch');
      await size(375,667,20,0,0,20);
      await check(prefix+'larger');
      await size(320,568);
      await check(prefix+'small');
      await size(852,393,0,21,59);
      await check(prefix+'rotated');
      await size(667,375);
      await check(prefix+'compact-landscape');
      await size(1366,768);
      await check(prefix+'desktop');
      await size(428,926,59,34);
      if (!process.env.BASELINE) {
        await plans.tap();
        await tap('Close plans');
        await banner.tap();
        await tap('Back to Colony');
        await plans.waitFor();
      }
    }
    assert.deepEqual(issues,[]);
    console.log('PASS · expedition, Plans, pause, rotation, safe areas and multiple alerts');
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
