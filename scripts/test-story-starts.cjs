// Exercises a built game through the same library as manual imports.
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chrome',url=process.argv[3]||'http://127.0.0.1:8197/';
(async()=>{
 const b=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch();
 try {
  const errors=[];
  for(const [i,[story,width,height]] of [['Last Pay',390,844],['Cost of Supper',320,568],['A Divided House',820,1180]].entries()){
   const c=await b.newContext({isMobile:true,hasTouch:true,viewport:{width,height}});
   const p=await c.newPage();
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(14000);
   const btn=name=>p.getByRole('button',{name,exact:true}).first();
   const shot=async label=>{if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+engine+'-'+width+'-'+label+'.png'})};
   const open=async()=>{
     await btn('All colonies').tap();
     await p.locator('summary').filter({hasText:'Try a story'}).tap();
     await btn('Start '+story).waitFor();
     await p.waitForTimeout(240);
     await shot('choose');
     assert(await p.locator('.library-stories').evaluate(r=>r.scrollWidth<=r.clientWidth+1 &&
       [...r.querySelectorAll('button')].every(e=>e.getBoundingClientRect().height>=44)));
   };
   await p.goto(url,{waitUntil:'domcontentloaded'});
   await open();await btn('Start '+story).tap();
   await btn('Play simulation').waitFor();
   await shot('paused');
   await btn('More').tap();await btn('Society').tap();
   if(i===1){
     await btn('Economy').tap();await btn('Craft').tap();
     await btn('Reserve 2').scrollIntoViewIfNeeded();
     assert(await btn('Reserve 2').isEnabled());
   }else{
     await btn('Households').tap();
     if(i===2)await btn('Check with Bram').waitFor();
   }
   await shot('scene');
   await p.reload({waitUntil:'domcontentloaded'});await open();
   const slots=p.locator('button.library-row');
   assert.equal(await slots.count(),1);assert((await slots.first().innerText()).includes(story));
   if(i===0){
     await btn('Start '+story).tap();await btn('Play simulation').waitFor();
     await p.reload({waitUntil:'domcontentloaded'});await open();
     assert.equal(await slots.count(),2);
   }
   console.log(engine,width,story,'PASS paused, playable and persisted'+(i===0?', replay in separate slot':''));
   await c.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(err=>{console.error(err.message.split('https://')[0]);process.exitCode=1});
