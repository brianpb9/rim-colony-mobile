// Start with an empty browser profile. Block provider navigation and AI calls.
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
const url=process.argv[3]||'http://127.0.0.1:8197/',engine=process.argv[2]||'chrome';
const apps={ChatGPT:'https://chatgpt.com/',Grok:'https://grok.com/',Gemini:'https://gemini.google.com/app',Claude:'https://claude.ai/new'};
async function exercise(b,width,height) {
  const errors=[],calls=[];
  const c=await b.newContext({hasTouch:true,isMobile:true,viewport:{width,height},serviceWorkers:'block'});
  try{
    await c.route('**/*',route=>{
      const target=new URL(route.request().url());
      if(target.pathname==='/brain'||Object.values(apps).some(link=>target.hostname===new URL(link).hostname)){
        calls.push('unexpected connection');return route.abort();
      }
      if(target.hostname==='fonts.googleapis.com'||target.hostname==='fonts.gstatic.com')return route.abort();
      return route.continue()
    });
    const p=await c.newPage();
    p.setDefaultTimeout(10500);
    const label=engine+'-'+width;
    p.on('pageerror',e=>errors.push(e.message));
    const btn=name=>p.getByRole('button',{name,exact:true}).first();
    const tap=name=>btn(name).tap();
    const snap=async name=>{
      await p.waitForTimeout(90);
      if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+label+'-'+name+'.png'});
      assert(await p.locator('.rf-modal-frame').last().evaluate(n=>[...n.querySelectorAll('button,input,select,a')].every(e=>{
        const r=e.getBoundingClientRect();return !r.width||(r.left>=-1&&r.right<innerWidth+1)
      })));
    };
    await p.goto(url,{waitUntil:'domcontentloaded'});
    await tap('Play now');await tap('Autopilot');
    const open=async()=>{await tap('More');await tap('Colony AI')};
    await open();
    await snap('AI');
    for (const [name,address] of Object.entries(apps)){
      await p.getByLabel('Job order',{exact:true}).selectOption(name);
      const a=p.getByRole('link',{name:'Open '+name,exact:true});
      assert.equal(await a.getAttribute('href'),address);
      assert.equal(await a.getAttribute('target'),'_blank');
      assert.equal(await a.getAttribute('referrerpolicy'),'no-referrer');
    }
    await p.getByLabel('Choose between eligible workers').selectOption('Gemini');
    const code=p.getByLabel('Job order code');
    await code.fill('RF1 attack pay');
    await p.getByLabel('Worker code').fill('CREW1 balanced');
    assert(await btn('Apply shift plan').isDisabled());
    await code.fill('RF1 research mine chop cook harvest build');
    await tap('Apply shift plan');await btn('Revoke plan').waitFor();
    await snap('plan');
    await tap('Close settings');await open();
    await tap('Revoke plan');
    assert.equal(await p.getByLabel('Job order',{exact:true}).inputValue(),'Claude');
    assert.equal(await p.getByLabel('Choose between eligible workers').inputValue(),'Gemini');
    await tap('Close settings');
    await tap('More');await tap('Society');
    await snap('home');
    await tap('Briefing');
    const card=p.getByTestId('camp-briefing');
    await card.getByRole('button',{name:/^Crew/}).tap();
    await tap('Search briefing');
    await card.getByRole('searchbox').fill('Lina');
    await card.getByText(/Lina/).first().waitFor({state:'attached'});
    await snap('briefing');
    await tap('Close search');
    await tap('Economy');await tap('Routes');
    await p.getByText('Freight network',{exact:true}).waitFor();
    await snap('freight');
    for(const section of ['Infirmary','Beliefs','Households']){
      await tap(section);
      assert(await btn('Back to colony').isVisible());
    }
    await tap('Back to colony');await btn('More').waitFor();
    assert.deepEqual(errors,[]);
    assert.deepEqual(calls,[]);
    console.log(label,height,'PASS 4 app links, worker split, invalid order refused, plan, revoke, preferences, routes, 4 sections, back, no model call');
  } finally{await c.close()}
}
(async()=>{
 const b=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']});
 try{ for(const [w,h] of [[390,844],[320,568],[844,390],[820,1180]])await exercise(b,w,h) }
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
