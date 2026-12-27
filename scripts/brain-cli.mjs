// Personal Mac companion only. The installed CLI owns sign-in. No tokens,
// browser cookies, save files, user names or arbitrary prompt strings are read.
import {execFile} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const jobs=['build','cook','harvest','mine','research','chop'];
function exact(obj,keys){
  return obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).length===keys.length &&
    keys.every(k=>Object.hasOwn(obj,k));
}
const number=(n,max=9999,min=0)=>Number.isSafeInteger(n) && n>=min && n<=max;
const models=['default','gpt-6-luna','gpt-6.2-sol'];
const list=(a,min,max)=>Array.isArray(a) && a.length>=min && a.length<=max &&
  Object.keys(a).length===a.length;

export function validateBrief(b) {
  const fields=['day','crew','meals','raw','wood','steel'];
  const paired=!!b && Object.hasOwn(b,'members');
  const keys=['model','options',...fields];
  if (paired) keys.push('members','crewOptions');
  if (!exact(b,keys) || !models.includes(b.model) ||
    !fields.every(k=>number(b[k])) || !b.crew || !list(b.options,2,jobs.length) ||
    !b.options.every(o=>exact(o,['job','count','priority','skill']) && jobs.includes(o.job) &&
      number(o.count,9999,1) && number(o.skill,20) && number(o.priority,4,1)) ||
    new Set(b.options.map(o=>o.job)).size!==b.options.length) return false;
  if (!paired) return true;
  return models.includes(b.members) && list(b.crewOptions,b.options.length,b.options.length) &&
    b.crewOptions.every((group,i)=>list(group,1,Math.min(b.crew,6)) &&
      group.every(c=>exact(c,['skill','priority','rest','food']) &&
        number(c.skill,20) && c.priority===b.options[i].priority &&
        number(c.rest,100) && number(c.food,100)));
}
// Pass a narrow environment, excluding API keys, endpoints and profile overrides.
const env=Object.fromEntries(['HOME','PATH','TMPDIR','USER','LANG','LC_ALL'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
function run(args,cwd,input,timeout){
  return new Promise((resolve,reject)=>{
    const child=execFile('codex',args,{env,cwd,timeout,maxBuffer:256*1024,killSignal:'SIGKILL'},
      (err,out,diagnostics)=>err?reject(Error('Codex unavailable')):resolve(out+'\n'+diagnostics));
    child.stdin.on('error',()=>{});
    child.stdin.end(input);
  });
}
export async function signedIn(){
  try{return /Logged in using ChatGPT/i.test(await run(['login','status'],tmpdir(),'',5000))}
  catch{return false}
}
export function checkReply(data,n){
  if(!exact(data,['choice','reason'])||!number(data.choice,n-1)||typeof data.reason!=='string'||
     data.reason.trim().length<4||data.reason.length>160||/[<>\x00-\x1f]|https?:|www\./i.test(data.reason))throw Error('Invalid choice');
  return {choice:data.choice,reason:data.reason.trim()};
}
// Each turn has a fresh directory and schema. A member only receives
// the selected job enum and that job's numeric candidates.
async function ask(model, prompt, count, claim) {
  const dir=await mkdtemp(join(tmpdir(),'rimfront-council-'));
  try {
    const schema=join(dir,'schema.json'),result=join(dir,'vote.json');
    await writeFile(schema,JSON.stringify({type:'object',properties:{choice:{type:'integer'},reason:{type:'string'}},
      required:['choice','reason'],additionalProperties:false}));
    if (!claim()) throw Error('Council limit');
    await run(['exec','--ignore-user-config','--skip-git-repo-check','--ephemeral','--no-read-memories','--no-subagents',
      '--sandbox','read-only','--web-search','disabled','--disable','shell_tool','-c','forced_login_method="chatgpt"',
      ...(model==='default'?[]:['--model',model]),'--effort','low','--output-schema',schema,'-o',result,'-'],dir,prompt,30000);
    return checkReply(JSON.parse(await readFile(result,'utf8')),count);
  } finally {await rm(dir,{recursive:true,force:true})}
}

export async function decide(brief, claim=()=>true) {
  if (!validateBrief(brief)) throw Error('Invalid council data');
  const {model,members,crewOptions,...data}=brief;
  const prompt=[
    'Act as a strategy adviser for a fictional survival colony game. Pick one eligible job for the next routine shift.',
    'Return a zero-based index into options, and one short English reason of at most 100 characters. No commands or tools.',
    'Consider food security, building stock, work priorities (1 highest, 4 lowest), skill and available work.',
    'Meals are ready servings. Raw is uncooked food, two units make one basic meal. Count is work opportunities.',
    'Preserve at least two servings per person when possible. Never assume missing information. Do not invent outcomes.',
    JSON.stringify(data)
  ].join('\n');
  if (!await signedIn()) throw Error('ChatGPT sign-in required');
  const leader=await ask(model,prompt,data.options.length,claim);
  const candidates=crewOptions?.[leader.choice];
  if (!candidates || candidates.length===1) return {...leader,used:1};

  const workerPrompt=[
    'Pick one eligible worker for the specified job in a fictional survival colony.',
    'Consider skill (0 to 20), rest and food (0 to 100, higher is better). Priority 1 is highest.',
    'Return a zero-based index into candidates and one English reason of at most 100 characters. No commands or tools.',
    JSON.stringify({job:data.options[leader.choice].job,candidates})
  ].join('\n');
  let used=1;
  try {
    const member=await ask(members,workerPrompt,candidates.length,()=>{
      if (!claim()) return false;
      used++;
      return true;
    });
    return {...leader,worker:member.choice,workerReason:member.reason,used};
  } catch {
    return {...leader,memberFailed:true,used};
  }
}
