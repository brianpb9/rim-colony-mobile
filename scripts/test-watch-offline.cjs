// Fresh browser profile. Connect once, then take the whole context offline.
const {chromium,webkit}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const engine=process.argv[2]||'chrome', url=process.argv[3]||'http://127.0.0.1:8197/';
 const browser=await (engine==='webkit'?webkit.launch():chromium.launch({channel:'chrome'}));
 try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const p=await ctx.newPage();
  p.setDefaultTimeout(9000);
  const btn=name=>p.getByRole('button',{name,exact:true}).first(),tap=name=>btn(name).tap();
  await p.goto(url);
  await btn('Play now').waitFor();
  await p.waitForFunction(()=>!!navigator.serviceWorker?.controller);
  await tap('Play now');
  await tap('Save colony');
  const cached=await p.evaluate(async()=>{
   const files=(await Promise.all((await caches.keys()).map(async k=>(await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)))).flat();
   return files.filter(x=>x.startsWith('/assets/')||x==='/index.html')
  });
  console.log(engine,browser.version(),'cached',JSON.stringify(cached));
  assert.ok(cached.some(f=>f.endsWith('.js')) && cached.some(f=>f.endsWith('.css')));
  await ctx.setOffline(true);
  await p.reload({waitUntil:'domcontentloaded'});
  const icons=await p.evaluate(async()=>{
    const apple=document.querySelector('link[rel="apple-touch-icon"]');
    const manifest=await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
    const files=[{src:apple.href,sizes:apple.sizes.value,purpose:'apple'},...manifest.icons];
    return Promise.all(files.map(async f=>{
      const img=new Image(); img.src=f.src; await img.decode();
      return {kind:f.purpose,size:f.sizes,actual:img.naturalWidth+'x'+img.naturalHeight};
    }));
  });
  assert.ok(icons.some(f=>f.kind==='apple' && f.size==='180x180'));
  assert.ok(icons.some(f=>f.kind==='maskable' && f.size==='512x512'));
  assert.ok(icons.some(f=>f.kind==='any' && f.size==='192x192'));
  assert.ok(icons.every(f=>f.size===f.actual));
  console.log('Offline icons',JSON.stringify(icons));
  await tap('Continue');await tap('Watch');
  assert.equal(await p.locator('[data-mandate="hands-free"]').count(),0);
  if(await btn('Play simulation').isVisible())await tap('Play simulation');
  await tap('Hands-free');await tap('Start hands-free');
  await p.locator('[data-mandate="hands-free"][data-event-id^="life-"]').waitFor();
  const read=()=>p.locator('.rw-clock').innerText();
  const a=await read();await p.waitForTimeout(1500);const b=await read();
  assert.notEqual(a,b);console.log(engine,'PASS offline clock',JSON.stringify([a,b]));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
