import { requestPhoneAdvice, requestPhoneOpenAI, testPhoneOpenAI, validPhoneModel, type PhoneBrief } from '../src/game/ai/phoneOpenAI';

export async function runPhoneOpenAITests() {
  let assertions=0;
  const check=(ok:unknown,msg:string)=>{if(!ok) throw new Error('Phone advice · '+msg);assertions++};
  const key='sk-'+'MockOnly'.repeat(4);
  const original=globalThis.fetch;
  const calls:Array<{url:string;req:RequestInit;body?:any}>=[];
  const queue:Array<()=>Response>=[];
  const reply=(value:unknown,status=200)=>queue.push(()=>Response.json(value,{status}));
  const output=(choice:number,reason='Prioritize food.')=>JSON.stringify({choice,reason});
  const message=(raw:string)=>({status:'completed',output:[{type:'reasoning'},{type:'message',role:'assistant',
    status:'completed',content:[{type:'output_text',text:raw}]}]});
  const brief:PhoneBrief={model:'gpt-6.2-sol',day:4,crew:3,meals:8,raw:3,wood:20,steel:25,
    options:[{job:'build',count:2,skill:4,priority:1},{job:'cook',count:1,skill:8,priority:2}]};
  const paired:PhoneBrief={...brief,members:'gpt-6-luna',crewOptions:[
    [{skill:4,priority:1,rest:76,food:55}],
    [{skill:8,priority:2,rest:35,food:42},{skill:7,priority:2,rest:90,food:75}],
  ]};
  const expectFail=async(fn:()=>Promise<unknown>,code:number)=>{
    let status:number|undefined;
    try{await fn()}catch(e){
      status=(e as {status:number}).status;
      check(!String(e).includes(key) && !String(e).includes('private-detail'),'error exposes no data');
    }
    check(status===code,'sanitized failure '+code);
  };
  globalThis.fetch=async(url,req={})=>{
    calls.push({url:String(url),req,body:req.body?JSON.parse(String(req.body)):undefined});
    const next=queue.shift();
    if(!next)throw new Error('unexpected request');
    return next();
  };
  try{
    check(['gpt-4o-mini','gpt-6.2-sol','gpt-6-luna','gpt-6.3-astra','gpt-5.4-mini'].every(validPhoneModel),'text models');
    check(!['default','https://example.invalid','gpt-image-1','gpt-4o-realtime-preview','gpt-5/../','gpt-6\n','local'].some(validPhoneModel),'blocked model IDs');
    reply({object:'list',data:[{id:'gpt-6-luna'},{id:'gpt-6-luna'},{id:3},{id:'gpt-image-1'},null]});
    const models=await testPhoneOpenAI(key);
    check(models.length===1 && models[0]==='gpt-6-luna' && calls.length===1,'filtered account models');
    check(calls[0].url==='https://api.openai.com/v1/models' && calls[0].req.method==='GET'&&!calls[0].req.body,'test never generates');
    await expectFail(()=>testPhoneOpenAI(key+'\nOther: value'),401);
    await expectFail(()=>requestPhoneOpenAI(key,{...brief,model:'bad'}),422);
    await expectFail(()=>requestPhoneOpenAI(key,{...brief,raw:Number.NaN}),422);
    await expectFail(()=>requestPhoneOpenAI(key,{...brief,options:[brief.options[0],brief.options[0]]}),422);
    await expectFail(()=>requestPhoneOpenAI(key,{...brief,name:'private-detail'} as PhoneBrief),422);
    const bad=structuredClone(paired);
    bad.crewOptions![1][0].priority=4;
    await expectFail(()=>requestPhoneOpenAI(key,bad),422);
    const abort=new AbortController();abort.abort(key);
    await expectFail(()=>requestPhoneOpenAI(key,paired,abort.signal),0);
    check(calls.length===1,'invalid input never leaves device');
    const mutable=structuredClone(paired);
    reply(message(output(1)));reply(message(output(1,'Rested enough.')));
    const suggestion=requestPhoneOpenAI(key,mutable);
    mutable.crewOptions![1][1].food=0;
    const vote=await suggestion;
    check(vote.used===2 && vote.worker===1 && vote.choice===1 && vote.workerReason==='Rested enough.','leader and worker');
    const leader=calls[1].body,member=calls[2].body;
    const {model,...onlyBrief}=brief;
    check(leader.model===model && JSON.stringify(onlyBrief.day)===JSON.stringify(JSON.parse(leader.input).day) &&
      Object.keys(JSON.parse(leader.input)).sort().join()===Object.keys(onlyBrief).sort().join(),'leader sees only anonymous job brief');
    check(member.model===paired.members && JSON.stringify(JSON.parse(member.input))===
      JSON.stringify({job:'cook',candidates:paired.crewOptions![1]}),'only original chosen row shared');
    for(const {url,req,body} of calls){
      check(req.cache==='no-store' && req.referrerPolicy==='no-referrer' && req.credentials==='omit' &&
        req.mode==='cors' && req.redirect==='error' && new Headers(req.headers).get('Authorization')==='Bearer '+key,'HTTPS transport');
      check(!url.includes(key)&&!String(req.body).includes(key),'key not in body or URL');
      if(!body)continue;
      check(url==='https://api.openai.com/v1/responses' && req.method==='POST' && !body.store &&
        body.max_output_tokens<=512 && !body.tools && !body.previous_response_id,'bounded independent request');
      const f=body.text.format;
      check(f.type==='json_schema' && f.strict===true && !f.schema.additionalProperties &&
        f.schema.properties.choice.enum.join()==='0,1','strict range-constrained output');
    }
    reply(message(output(0)));
    check((await requestPhoneOpenAI(key,paired)).used===1,'one candidate needs no second call');
    reply(message(output(1)));
    check((await requestPhoneOpenAI(key,{...brief,members:'local'})).used===1,'local selection needs one call');
    reply(message(output(1)));reply({error:key},429);
    const fallback=await requestPhoneOpenAI(key,paired);
    check(fallback.memberFailed && !fallback.worker && fallback.used===2,'failed request still counted');
    let slots=1;
    reply(message(output(1)));
    const limited=await requestPhoneOpenAI(key,paired,undefined,()=>slots-->0);
    check(limited.used===1 && limited.memberFailed,'prevent extra calls when capped');
    for(const code of [401,403,429,500]){
      reply({error:{message:'private-detail '+key}},code);
      await expectFail(()=>requestPhoneOpenAI(key,brief),code);
    }
    queue.push(()=>{throw Error('private-detail '+key)});
    await expectFail(()=>testPhoneOpenAI(key),0);
    for(const raw of ['invalid',output(4),output(-1),output(1,'www.invalid'),output(0,' '),
      output(0,'<script>'),output(0,'\u202eabuse'),output(0,key),'{"choice":0,"reason":"food","command":2}']){
      reply(message(raw));await expectFail(()=>requestPhoneOpenAI(key,brief),502);
    }
    for(const data of [{...message(output(1)),status:'incomplete'}, {status:'completed',output:[]},
      {status:'completed',output:[{type:'message',role:'assistant',status:'completed',content:[{type:'refusal',refusal:'private-detail'}]}]}]){
      reply(data);await expectFail(()=>requestPhoneOpenAI(key,brief),502);
    }
    const interrupted=new AbortController();
    queue.push(()=>{interrupted.abort(key);return Response.json(message(output(1)))});
    await expectFail(()=>requestPhoneOpenAI(key,paired,interrupted.signal),0);
    const prev=calls.length;
    const roles:string[]=[];
    const local=await requestPhoneAdvice(paired,async req=>{roles.push(req.role);return output(1)});
    check(local.worker===1 && roles.join()==='leader,crew' && calls.length===prev,'custom authorized transport uses identical parser');
    await expectFail(()=>requestPhoneAdvice(brief,async()=>{throw Error('private-detail '+key)}),0);
    const stop=new AbortController();
    await expectFail(()=>requestPhoneAdvice(paired,async req=>{if(req.role==='crew')stop.abort(key);return output(1)},stop.signal),0);
    check(queue.length===0,'all fixtures consumed');
    return {assertions,detail:'Mocked mobile model access, bounded briefs, strict two-tier replies, safe failures, cancellation'};
  } finally { globalThis.fetch=original; }
}
