// Visual regression fixture, entirely separate from the untouched sessions.
// Requires the local QA build with VITE_WATCH_QA=1.
const {chromium,webkit}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const engine=process.argv[2]||'chrome', url=process.argv[3]||'http://127.0.0.1:8208/';
 const dir=process.env.SHOTS;
 if(dir)fs.mkdirSync(dir,{recursive:true});
 const browser=await (engine==='webkit'?webkit.launch():chromium.launch({channel:'chrome'}));
 try {
  for (const [width,height] of [[390,844],[320,568],[844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const tap=async name=>page.getByRole('button',{name,exact:true}).first().tap();
   await page.goto(url);
   await tap('Play now');await tap('Watch');await tap('Pause simulation');
   await page.waitForTimeout(300);
   await page.evaluate(()=>{
    const s=window.rimfrontQA();
    const cam=window.rimfrontFrame();
    const {x,y,tile}=cam;
    const points=[[0,0],[.5,.15],[1,.05],[-.32,.1]];
    const pawns=s.pawns.filter(p=>['colony','pet'].includes(p.faction));
    const ids=pawns.map(p=>p.name);
    for(const [i,p] of pawns.slice(0,4).entries()){
      p.x=x/tile+points[i][0];p.y=y/tile+points[i][1];p.path=[];
      p.speechBubble=i<2?{icon:'',text:i?'Here to help':'Let’s build!',until:s.gameTime+10}:undefined;
    }
    const lines=['Nuzzled +5','+22 Wood'];
    s.floatingTexts=lines.map(text=>({text,x:x/tile,y:y/tile-.75,life:1,maxLife:1,color:'#ffa8be'}));
    const api=CanvasRenderingContext2D.prototype;
    const clear=api.clearRect, draw=api.fillText;
    window.labels={};
    api.clearRect=function(...args){
      if(this.canvas.clientWidth>innerWidth*.8)window.labels={};
      return clear.apply(this,args)
    };
    api.fillText=function(value,x,y,...rest){
      const key=String(value).trim().replace(/^(Lina|Bram) · /,'');
      if([...ids,...lines,'Here to help','Let’s build!'].includes(key)){
        const m=this.getTransform(), t=this.measureText(value);
        const point=new DOMPoint(x,y).matrixTransform(m);
        const h=(parseFloat(this.font.match(/([.0-9]+)px/)[1]))*m.d;
        window.labels[key]=[point.x-t.width*m.a/2,point.y-h*.81,point.x+t.width*m.a/2,point.y+h*.19];
      }
      return draw.call(this,value,x,y,...rest);
    };
   });
   await page.waitForTimeout(550);
   const labels=await page.evaluate(()=>window.labels);
   const hits=[];
   const keys=Object.keys(labels);
   for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){
    const a=labels[keys[i]],b=labels[keys[j]];
    if(a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1])hits.push([keys[i],keys[j]]);
   }
   if(dir)await page.screenshot({path:path.join(dir,engine+'-'+width+'.png')});
   console.log(engine,width,JSON.stringify({keys,hits}));
   assert.deepEqual(errors,[]);
   assert.ok(keys.includes('Lina') && keys.includes('Bram') && keys.includes('Dax'));
   if(!process.env.BASELINE){
    assert.deepEqual(hits,[]);
    assert.ok(keys.includes('Nuzzled +5') && keys.includes('Let’s build!') && keys.includes('Here to help'));
    if(height>500)assert.ok(keys.includes('+22 Wood'));
   }
   await page.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
