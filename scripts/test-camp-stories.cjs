// Real new game. No edits to inventory, relations or time.
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chrome',url=process.argv[3]||'http://127.0.0.1:8197/';
(async()=>{
  const b=await (engine==='webkit'?webkit.launch():chromium.launch({channel:'chrome'}));
  try{
    const width=engine==='webkit'?320:390;
    const p=await b.newPage({viewport:{width,height:width===320?568:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(16000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const btn=name=>p.getByRole('button',{name,exact:true}).first();
    const tap=name=>btn(name).tap();
    const shot=async id=>{
      await p.waitForTimeout(140);
      if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+engine+'-'+id+'.png'});
    };
    await p.goto(url,{waitUntil:'domcontentloaded'});
    await tap('Play now');await tap('Autopilot');await tap('Hands-free');
    const caption=p.locator('[data-testid="watch-mode"][data-event-id^="news-"] .rw-words');
    await caption.waitFor({timeout:60000});
    console.log(engine,'Watch',await caption.innerText());
    await shot('witness');await caption.tap();
    const news=p.getByTestId('camp-stories');
    await news.waitFor();await shot('stories');
    const layout=()=>p.getByTestId('society-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
      [...el.querySelectorAll('button,select')].filter(x=>x.getBoundingClientRect().height)
       .every(x=>{const r=x.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1}));
    assert(await layout(),'diary width');assert((await news.locator('article').count())>0);
    const select=p.getByLabel('Filter camp stories');
    await select.selectOption('market');assert((await news.innerText()).includes('silver'));
    await select.selectOption('all');await tap('Economy');
    const group=p.getByRole('group',{name:'Independent trade'});
    await group.scrollIntoViewIfNeeded();await shot('trade');
    assert(await layout(),'trade width');
    for(const name of ['Fair only','Off']){
      const option=group.getByRole('button',{name,exact:true});await option.tap();
      assert.equal(await option.getAttribute('aria-pressed'),'true');
    }
    await tap('Households');await shot('heirs');assert(await layout(),'household width');
    await tap('Back to colony');await tap('Exit Watch');
    await tap('More');await tap('Camp stories');await news.waitFor();
    await tap('Back to colony');
    assert.deepEqual(errors,[]);
    console.log(engine,width,'PASS new colony, Watch, news filter, protected market settings, navigation');
  }finally{await b.close()}
})().catch(e=>{console.error(e.message.split('https://')[0]);process.exitCode=1});
