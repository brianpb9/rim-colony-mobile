import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import QR from 'qrcode';
import decode from 'jsqr';
import { Camera, Laptop, Link2, Unlink } from 'lucide-react';
import { confirmDevice, disconnect, isCompanion, linkView, readLink, startLink, subscribeLink } from './councilLink';

const button='w-full min-h-11 px-2 text-sm font-bold rounded-xl rim-btn-steel flex items-center justify-center gap-2';
function Scanner({close}:{close:()=>void}){
  const video=useRef<HTMLVideoElement>(null);
  const [note,set]=useState('Point the camera at the other screen.');
  useEffect(()=>{
    let alive=true,stream:MediaStream|undefined;
    const stop=()=>stream?.getTracks().forEach(t=>t.stop());
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    const scan=()=>{
      const v=video.current;
      if(!alive||!v)return;
      const size=Math.min(v.videoWidth,v.videoHeight);
      if(size>0){
        canvas.height=canvas.width=Math.min(size,850);
        ctx.drawImage(v,(v.videoWidth-size)/2,(v.videoHeight-size)/2,size,size,0,0,canvas.width,canvas.height);
        const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
        const result=decode(frame.data,frame.width,frame.height,{inversionAttempts:'dontInvert'});
        if(result?.data.startsWith('RF1')){
          stop();close();void readLink(result.data);
          return;
        }
      }
      window.setTimeout(scan,250);
    };
    void (async()=>{
      try{
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
        if(!alive||!video.current)return stop();
        video.current.srcObject=stream;
        await video.current.play();
        scan();
      }catch{stop();if(alive)set('Camera unavailable. Paste the pairing text instead.')}
    })();
    return ()=>{alive=false;stop()};
  },[close]);
  return <><video ref={video} playsInline muted className="w-full aspect-square max-w-64 mx-auto object-cover"/>
    <p>{note}</p><button className={button} onClick={close} type="button">Stop camera</button></>
}
function ShowCode({text}:{text:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [hint,set]=useState('');
  useEffect(()=>{
    if(canvas.current)void QR.toCanvas(canvas.current,text,{scale:6,margin:4,errorCorrectionLevel:'M'})
      .catch(()=>set('Use pairing text below.'));
  },[text]);
  return <>
    <canvas aria-label="Pairing QR code" ref={canvas} className="!w-full !h-auto max-w-sm mx-auto rounded-md"/>
    <details>
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-[#f7c36e]">Copy pairing text</summary>
      <textarea readOnly aria-label="My pairing text" value={text} className="bg-black/20 w-full text-base p-2 select-text" onFocus={e=>e.target.select()}/>
      <button type="button" className={button} onClick={()=>navigator.clipboard?.writeText(text).then(()=>set('Copied. Paste on your own device.')).catch(()=>set('Select the text and copy it.'))}>Copy code</button>
    </details>{hint&&<p role="status">{hint}</p>}
  </>
}
export function PairPanel(){
  const {stage,message,code,compare}=useSyncExternalStore(subscribeLink,linkView);
  const [raw,set]=useState('');
  const [scan,scanning]=useState(false);
  const [close]=useState(()=>()=>scanning(false));
  const mac=isCompanion();
  useEffect(()=>{set('');scanning(false)},[stage]);
  return <div className="space-y-2 my-2 text-sm">
    {stage==='off'&&<>
      <p>{mac?'Sign in to ChatGPT through Codex on this Mac first. To sign in from a phone, launch ChatGPT-Login.command on your Mac. Pair only your own phone or tablet.':'For automatic ChatGPT advice, open More → Colony AI → Live · Mac → Pair a phone in the private Mac edition. Both devices need the same Wi-Fi.'}</p>
      <button type="button" className={button} onClick={()=>void startLink()}><Laptop size={17}/>{mac?'Create pairing code':'Pair with my Mac'}</button>
    </>}
    {message&&<p role="status" className="font-semibold text-[#abe3c8]">{message}</p>}
    {stage==='scan'&&<>
      {!scan&&code&&<ShowCode text={code}/>}
      {(!code||mac)&&(scan?<Scanner close={close}/>:<>
        <button className={button} type="button" onClick={()=>scanning(true)}><Camera size={17}/>{mac?'Scan phone reply':'Scan Mac code'}</button>
        <details>
          <summary className="cursor-pointer min-h-11 py-3 font-bold text-[#f7c36e]">Paste pairing text</summary>
          <textarea aria-label="Other device code" value={raw} autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={6200} onChange={e=>set(e.target.value)} className="w-full bg-black/25 rounded-lg p-2 text-base select-text"/>
          <button type="button" className={button} disabled={!raw} onClick={()=>void readLink(raw)}>Use pairing text</button>
        </details>
      </>)}
      <p className="text-[#b0c5c9]">Codes expire in three minutes. Keep them private. The camera reads codes on this device only.</p>
    </>}
    {stage==='verify'&&<>
      <p className="text-center font-mono text-base tracking-wide py-2 bg-black/25 rounded-lg">{compare}</p>
      {mac?<><p>Allow this device to use your ChatGPT allowance for anonymous game choices for up to one hour. Only approve if both codes match.</p>
        <button type="button" className={button} onClick={confirmDevice}><Link2 size={18}/>Codes match · Allow</button></>:
        <p>Confirm matching codes on the Mac, then enable the adviser here.</p>}
    </>}
    {stage!=='off'&&<button className={button} type="button" onClick={()=>disconnect('Link closed.')}><Unlink size={16}/>{stage==='active'?'Disconnect':'Cancel pairing'}</button>}
  </div>
}
export function PairHost(){
  return <main className="h-dvh overflow-y-auto bg-[#10191d] px-4 py-6 text-[#efece2]">
    <section className="mx-auto w-full max-w-lg rim-panel-warm rounded-2xl space-y-3 p-5">
      <h1 className="rim-display font-bold text-[#f7c36e] text-2xl">RimFront · Pair a phone</h1>
      <p>On your phone, open More → Colony AI. Choose Live · Mac, then Pair with my Mac. The link stays on this network. No account keys or save files are sent.</p>
      <PairPanel/>
      <small className="block">Only routine jobs, paired skill scores and basic stock counts are sent for advice. The limit is six model calls per launch across all tabs. Close this window to stop sharing.</small>
    </section>
  </main>
}
