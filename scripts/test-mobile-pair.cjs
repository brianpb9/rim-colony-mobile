// Two isolated browser contexts. Exercise real WebRTC on the local network.
// Test data never reaches an external model. Pairing text is never logged.
const {chromium,webkit}=require('playwright-core');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const decode=require('jsqr');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chrome', base=process.argv[3]||'http://127.0.0.1:8197';
const button=(p,name)=>p.getByRole('button',{name,exact:true}).first();
async function signal(from,to) {
  await from.locator('canvas[aria-label="Pairing QR code"]').waitFor({timeout:7000});
  const uri=await from.locator('canvas[aria-label="Pairing QR code"]').evaluate(c=>c.toDataURL());
  const {width,data:pixels}=require('pngjs').PNG.sync.read(Buffer.from(uri.split(',')[1],'base64'));
  const code=decode(new Uint8ClampedArray(pixels),width,width)?.data;
  assert(code?.startsWith('RF1'));
  await to.getByText('Paste pairing text',{exact:true}).click();
  await to.getByLabel('Other device code').fill(code);
  await button(to,'Use pairing text').click();
}
async function main(){
  const proc=spawn('node',['scripts/brain-mac.mjs','--test'],{stdio:['ignore','pipe','inherit']});
  let desktop,mobile,host,phone;
  try {
    const url=(await once(proc.stdout,'data'))[0].toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
    desktop=await chromium.launch({channel:'chrome',args:['--mute-audio']});
    mobile=engine==='webkit'?await webkit.launch():desktop;
    host=await desktop.newPage();
    phone=await mobile.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    let calls=0;const errors=[];
    for (const p of [host,phone]){
      p.setDefaultTimeout(8500);
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/brain',r=>{calls++;return r.fulfill({status:503,json:{error:'test only'}})});
    }
    await host.goto(url+'/#pair');
    await phone.goto(base);
    for(const name of ['Play now','Autopilot'])await button(phone,name).tap();
    await phone.getByText('More',{exact:true}).last().tap();
    await button(phone,'Colony AI').tap();
    await button(host,'Create pairing code').click();
    if(await button(phone,'Live · Mac').count())await button(phone,'Live · Mac').tap();
    await button(phone,'Pair with my Mac').tap();
    await signal(host,phone);
    if(engine==='webkit'){
      const unavailable=phone.getByText(/No local address/);
      await unavailable.or(phone.getByLabel('Pairing QR code')).first().waitFor();
      if(await unavailable.isVisible()){
        assert.equal(await phone.getByLabel('Leader model').count(),0);
        await button(phone,'AI apps').tap();
        await button(phone,'Copy strategy brief').waitFor();
        assert.equal(calls,0);
        assert.deepEqual(errors,[]);
        console.log('WebKit no local candidates. Direct pairing unavailable. PASS for fallback to AI apps without calling a model.');
        return;
      }
    }
    await signal(phone,host);
    await button(host,'Codes match · Allow').waitFor({timeout:14500});
    await phone.getByText('Check both codes on the two screens.').waitFor();
    const compare=p=>p.locator('p.font-mono').innerText();
    assert.ok((await compare(host))===(await compare(phone)));
    assert.equal(await button(phone,'Enable Codex adviser').count(),0);
    assert.equal(calls,0);
    await button(host,'Codes match · Allow').click();
    await button(phone,'Enable Codex adviser').waitFor();
    await phone.getByLabel('Crew model').selectOption('local');
    assert.equal(await phone.getByLabel('Leader model').inputValue(),'gpt-6.2-sol');
    if(process.env.SHOTS)await phone.screenshot({path:process.env.SHOTS+'/paired-'+engine+'.png'});
    await button(phone,'Enable Codex adviser').tap();
    await button(host,'Disconnect').click();
    await button(phone,'Pair with my Mac').waitFor();
    assert.equal(await phone.getByLabel('Leader model').count(),0);
    assert.deepEqual(errors,[]);
    console.log(engine,'PASS • both QR codes decoded, direct WebRTC connected, codes matched, consent gate, role selection, disconnect, local fallback. No real model requests.');
  } catch(error){
    for(const p of [host,phone]) if(p)console.log(await p.locator('[role=status]').allTextContents());
    throw error;
  } finally {proc.kill();await desktop?.close();if(mobile!==desktop)await mobile?.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
