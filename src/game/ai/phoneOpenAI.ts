import type { Brief, crewFor } from './adviser';

export type PhoneBrief = Brief & {planning?:boolean;model:string;members?:string;crewOptions?:ReturnType<typeof crewFor>};
export type PhoneAdvice = {
  choice:number;reason:string;worker?:number;workerReason?:string;memberFailed?:boolean;used:1|2;
};
export type PhoneInference = {
  role:'leader'|'crew'; model:string; instructions:string; prompt:string; schema:object;
};
type Infer = (request:PhoneInference, signal?:AbortSignal)=>Promise<string>;
type Reserve = ()=>boolean;

// No credential, client or transcript lives on a save, in a URL, or at module scope.
const api='https://api.openai.com/v1/';
const jobs=['build','cook','harvest','mine','research','chop'];
const integer=(n:unknown,max=9999,min=0):n is number=>Number.isSafeInteger(n) && Number(n)>=min && Number(n)<=max;
const list=(a:unknown,min:number,max:number)=>Array.isArray(a)&&a.length>=min&&a.length<=max&&Object.keys(a).length===a.length;
const object=(x:unknown):x is Record<string,unknown>=>x!=null && typeof x==='object' && !Array.isArray(x);
const only=(o:unknown,keys:string[])=>object(o) && Object.keys(o).every(key=>keys.includes(key));

// A model listing shows access, not endpoint compatibility. Keep the selection
// to text families and reject tool, audio, image, chat-only and fine-tuned IDs.
export function validPhoneModel(id:unknown):id is string {
  return typeof id==='string' && id.length<=64 &&
    /^gpt-(?:4o|4\.1|[56](?:\.\d{1,2})?)(?:-(?:nano|mini|luna|sol|astra))?(?:-\d{4}-\d{2}-\d{2})?$/.test(id);
}

class PhoneError extends Error {
  constructor(message:string, readonly status=0) { super(message); }
}
function unavailable(status:number) {
  switch(status) {
    case 401: return new PhoneError('OpenAI rejected this key. Check it or use a new key.',status);
    case 403: return new PhoneError('OpenAI denied access. Check the key permissions and model access.',status);
    case 400: case 404: return new PhoneError('This model or response format is unavailable. Try another listed model.',status);
    case 429: return new PhoneError('OpenAI limit reached. Check API credit and rate limits.',status);
    case 0: return new PhoneError('Cannot reach OpenAI. Check the connection and browser permissions.');
    default: return new PhoneError('OpenAI is unavailable. Local AI continues.',status);
  }
}
function cancelled(signal?:AbortSignal) {
  if (signal?.aborted) {
    const error=new PhoneError('Request cancelled.');
    error.name='AbortError';
    throw error;
  }
}
const malformed=()=>new PhoneError('No usable suggestion received. Local AI continues.',502);
const invalid=()=>new PhoneError('Review the selected models and refresh the available jobs.',422);

// Copy only typed scalars before either asynchronous call. Never pass through
// a save object, untrusted extra field, name, pawn ID or model-generated prompt.
function snapshot(input:PhoneBrief):PhoneBrief {
  if (!only(input,['planning','model','members','crewOptions','options','day','crew','meals','raw','wood','steel'])) throw invalid();
  const {model,members,day,crew,meals,raw,wood,steel,options,crewOptions}=input;
  if (!validPhoneModel(model)||![day,crew,meals,raw,wood,steel].every(n=>integer(n))||!crew||
      !list(options,2,jobs.length)) throw invalid();
  const safe:Brief['options']=[];
  for (const o of options) {
    if (!only(o,['job','skill','priority','count'])) throw invalid();
    const {job,skill,priority,count}=o;
    if (!jobs.includes(job)||!integer(skill,20)||!integer(priority,4,1)||!integer(count,9999,1)||
        safe.some(x=>x.job===job)) throw invalid();
    safe.push({job,skill,priority,count});
  }
  if(input.planning!==undefined&&input.planning!==true)throw invalid();
  const copy:PhoneBrief={model,day,crew,meals,raw,wood,steel,options:safe,...(input.planning?{planning:true}:{})};
  if (members===undefined || members==='local') {
    if (crewOptions!==undefined) throw invalid();
    return copy;
  }
  if (!validPhoneModel(members)||!crewOptions||!list(crewOptions,safe.length,safe.length)) throw invalid();
  copy.members=members;
  copy.crewOptions=safe.map((o,i)=>{
    const row=crewOptions[i];
    if (!list(row,1,Math.min(crew,6))) throw invalid();
    return Array.from(row,p=>{
      if (!only(p,['skill','priority','rest','food'])) throw invalid();
      const {skill,priority,rest,food}=p;
      if (!integer(skill,20)||priority!==o.priority||!integer(rest,100)||!integer(food,100)) throw invalid();
      return {skill,priority,rest,food};
    });
  });
  return copy;
}
function parseVote(raw:string,count:number) {
  if (typeof raw!=='string'||raw.length>650) throw malformed();
  let value:unknown;
  try { value=JSON.parse(raw); } catch { throw malformed(); }
  if (!object(value) || !only(value,['choice','reason']) || !integer(value.choice,count-1) ||
      typeof value.reason!=='string'||value.reason.trim().length<4||value.reason.length>160||
      /[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\bsk-[\w-]{8,}/i.test(value.reason)) throw malformed();
  return {choice:value.choice,reason:value.reason.trim()};
}

async function vote(role:PhoneInference['role'],model:string,data:object,count:number,infer:Infer,
    signal?:AbortSignal,reserve?:Reserve) {
  const instructions=(role==='leader'?
    object(data)&&data.planning===true?'Set a standing colony work priority for the next shifts. Count is relative demand, 1 is maintenance only. Protect food, shelter and scarce materials.':
    'Choose one routine job for a survival colony. Protect two meals per person. Two raw food make a meal. Priority 1 is highest. Count means available work.':
    'Choose one eligible worker for this job. Prefer skill (0–20), rest and food (0–100, higher is better).')+
    ' Return JSON only, {"choice":0,"reason":"short English reason"}. Use a zero-based '+
    (role==='leader'?'options':'candidates')+' index and under 100 characters for the reason. No links or commands.';
  const schema={type:'object',additionalProperties:false,required:['choice','reason'],
    properties:{choice:{type:'integer',enum:Array.from({length:count},(_,i)=>i)},reason:{type:'string'}}};
  cancelled(signal);
  if (reserve && !reserve()) throw new PhoneError('Council request limit reached.',429);
  try {
    const raw=await infer({role,model,instructions,prompt:JSON.stringify(data),schema},signal);
    cancelled(signal);
    return parseVote(raw,count);
  } catch (error) {
    cancelled(signal);
    if (error instanceof PhoneError) throw error;
    // Provider messages can include fragments of the user's credentials.
    throw unavailable(object(error)&&integer(error.status,599,400)?error.status:0);
  }
}

// Every invocation is authorizable separately. Caller still validates the
// original proposal against the live world before it may influence one job.
export async function requestPhoneAdvice(input:PhoneBrief,infer:Infer,signal?:AbortSignal,reserve?:Reserve):Promise<PhoneAdvice> {
  const {model,members,crewOptions,...data}=snapshot(input);
  const leader=await vote('leader',model,data,data.options.length,infer,signal,reserve);
  cancelled(signal);
  const candidates=crewOptions?.[leader.choice];
  if (!members || !candidates || candidates.length<2) return {...leader,used:1};
  let used:1|2=1;
  try {
    const member=await vote('crew',members,{job:data.options[leader.choice].job,candidates},candidates.length,infer,signal,()=>{
      if (reserve && !reserve()) return false;
      used=2;
      return true;
    });
    cancelled(signal);
    return {...leader,worker:member.choice,workerReason:member.reason,used};
  } catch {
    cancelled(signal);
    return {...leader,memberFailed:true,used};
  }
}

async function apiCall(key:string,path:'models'|'responses',body:object|undefined,signal?:AbortSignal) {
  cancelled(signal);
  if (typeof key!=='string'||!/^sk-[a-zA-Z0-9_-]{16,480}$/.test(key)) throw new PhoneError('Enter an OpenAI API key.',401);
  if (typeof window!=='undefined' && !window.isSecureContext) throw new PhoneError('A secure connection is required.');
  const controller=new AbortController();
  const abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,body?25000:12000);
  try {
    const response=await fetch(api+path,{
      method:body?'POST':'GET',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      headers:{Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,signal:controller.signal,
    });
    if (!response.ok) throw unavailable(response.status);
    if (Number(response.headers.get('content-length'))>524288) throw malformed();
    const text=await response.text();
    cancelled(signal);
    if (text.length>524288 || text.includes(key)) throw malformed();
    try { return JSON.parse(text) as unknown; } catch { throw malformed(); }
  } catch(error) {
    cancelled(signal);
    if (controller.signal.aborted) throw new PhoneError('OpenAI took too long. Local AI continues.',408);
    if (error instanceof PhoneError) throw error;
    throw unavailable(0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
  }
}

// A read-only permissions check. Never generate a token to test a key.
export async function testPhoneOpenAI(key:string,signal?:AbortSignal):Promise<string[]> {
  const models=await apiCall(key,'models',undefined,signal);
  if (!object(models)||!Array.isArray(models.data)) throw new PhoneError('Cannot read the OpenAI model list.',502);
  return [...new Set(models.data.flatMap(m=>object(m)&&validPhoneModel(m.id)?[m.id]:[]))].sort();
}

export function requestPhoneOpenAI(key:string,input:PhoneBrief,signal?:AbortSignal,reserve?:Reserve) {
  return requestPhoneAdvice(input,async ({model,instructions,prompt,schema,role},signal)=>{
    const result=await apiCall(key,'responses',{
      model,instructions,input:prompt,store:false,max_output_tokens:320,
      ...(model.startsWith('gpt-4')?{}:{reasoning:{effort:'low'}}),
      text:{format:{type:'json_schema',name:'rimfront_'+role,strict:true,schema}},
    },signal);
    if (!object(result)||result.status!=='completed'||result.error||result.incomplete_details||!Array.isArray(result.output)) throw malformed();
    const messages=result.output.filter(item=>object(item)&&item.type!=='reasoning');
    const message=messages[0];
    if (messages.length!==1||message?.type!=='message'||message.role!=='assistant'||message.status!=='completed'||
        !Array.isArray(message.content)||message.content.length!==1) throw malformed();
    const text=message.content[0];
    if (text?.type!=='output_text'||typeof text.text!=='string') throw malformed();
    return text.text;
  },signal,reserve);
}
