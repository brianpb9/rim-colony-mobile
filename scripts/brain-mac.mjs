// Private Mac companion. Only the game bundle and /brain are addressable.
// No file name, executable, command-line argument or shell comes from HTTP.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { decide, validateBrief } from './brain-cli.mjs';

const test = process.argv.length === 3 && process.argv[2] === '--test';
if (process.argv.length !== 2 && !test) {
  console.error('Usage: node scripts/brain-mac.mjs [--test]');
  process.exit(2);
}
const ip = '127.0.0.1';
const maxBytes = 4096;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const mime = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/manifest+json',
  '.png':'image/png', '.jpg':'image/jpeg', '.wav':'audio/wav', '.mp3':'audio/mpeg',
};
const assets = new Map();

// Snapshot the small release once. No request-time paths or fallback to a
// directory, source tree, source map, old worker or credential file.
function readRelease() {
  const allowed = /^(?:index\.html|manifest\.json|apple-touch-icon\.png|frontier-bg\.jpg|icons\/campfire-(?:48|192|512|mask-512)\.png|audio\/(?:(?:latch|hammer|wood|wrench|rex|bark|answer|stone|wrap|embers)\.wav|home\.mp3)|assets\/index-[\w-]+\.(?:css|js))$/;
  for (const dir of ['', 'assets', 'icons', 'audio']) {
    const folder = join(dist,dir);
    if (!lstatSync(folder).isDirectory()) throw Error('Invalid release folder');
    for (const name of readdirSync(folder)) {
      const path = join(dir,name);
      if (!allowed.test(path)) continue;
      const file = join(dist,path);
      if (!lstatSync(file).isFile()) throw Error('Invalid release file');
      const bytes = readFileSync(file);
      assets.set('/'+path, {type:mime[extname(path)],bytes});
    }
  }
  const page = assets.get('/index.html');
  const html = page.bytes.toString('utf8')
    .replace(/<link\b[^>]*https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi,'')
    .replace(/<script\s*>[\s\S]*?<\/script>/gi,'')
    .replace('<head>','<head>\n    <meta name="rimfront-local-brain" content="codex">');
  if (!html.includes('name="rimfront-local-brain"') || html.includes('serviceWorker')) throw Error('Invalid game shell');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)];
  if (!scripts.length || scripts.some(([,src])=>!assets.has(src))) throw Error('Missing script');
  page.bytes = Buffer.from(html);
  assets.set('/',page);
}
try { readRelease(); } catch {
  console.error('The RimFront release is missing or incomplete. Keep dist and scripts together.');
  process.exit(1);
}

let host, origin;
let busy = false, attempts = 0, next = 0;
function json(res,status,value) {
  if (!res.destroyed) res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
}
const fail = (res,status,error) => json(res,status,{error});
async function council(req,res) {
  if (busy || attempts >= 6 || performance.now() < next) return fail(res,429,'Council limit');
  if (Number(req.headers['content-length']) > maxBytes) return fail(res,413,'Brief too large');
  busy = true;
  const deadline = setTimeout(()=>req.destroy(),5000);
  try {
    let count = 0;
    const chunks = [];
    for await (const chunk of req) {
      count += chunk.length;
      if (count > maxBytes) return fail(res,413,'Brief too large');
      chunks.push(chunk);
    }
    clearTimeout(deadline);
    if (!req.complete || res.destroyed) return;
    const brief = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if (!validateBrief(brief)) return fail(res,400,'Invalid brief');
    next = performance.now()+300000;
    try {
      // Reserve immediately before each CLI model invocation. Failed calls
      // consume a slot. Input checks and account status do not.
      const vote = await decide(brief,()=>{
        if (attempts>=6 || res.destroyed) return false;
        attempts++;
        return true;
      });
      const {choice,reason,worker,workerReason,memberFailed,used}=vote;
      if (!Number.isSafeInteger(choice) || choice<0 || choice>=brief.options.length ||
          typeof reason!=='string' || (used!==1 && used!==2)) return fail(res,502,'Invalid decision');
      if (worker!==undefined && (!Number.isSafeInteger(worker) || worker<0 ||
          worker>=(brief.crewOptions?.[choice]?.length??0) || typeof workerReason!=='string')) {
        return fail(res,502,'Invalid decision');
      }
      json(res,200,{choice,reason,worker,workerReason,memberFailed,used});
    } catch {
      fail(res,503,'Codex unavailable');
    }
  } catch {
    fail(res,400,'Invalid brief');
  } finally {
    clearTimeout(deadline);
    busy = false;
  }
}

const server = createServer({maxHeaderSize:8192,headersTimeout:5000,requestTimeout:10000},(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
  const h = req.headersDistinct;
  const exact = (key,value)=>h[key]?.length===1 && h[key][0]===value;
  if (req.socket.remoteAddress!==ip || !exact('host',host) ||
      (h.origin && !exact('origin',origin)) ||
      (h['sec-fetch-site'] && !exact('sec-fetch-site','same-origin') &&
        !(req.method==='GET' && exact('sec-fetch-site','none')))) return fail(res,403,'Forbidden');
  if (req.method==='GET') {
    const asset = assets.get(req.url);
    if (!asset) return fail(res,404,'Not found');
    return res.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.bytes.length}).end(asset.bytes);
  }
  if (req.method!=='POST' || req.url!=='/brain') return fail(res,405,'Method not allowed');
  if (!exact('origin',origin) || !exact('x-rimfront','council-v1')) return fail(res,403,'Forbidden');
  if (!exact('content-type','application/json') || h['content-encoding']) return fail(res,415,'JSON required');
  void council(req,res);
});
server.maxConnections = 32;
server.on('error',()=>{
  console.error('Could not open RimFront locally. Close any other RimFront companion first.');
  process.exitCode=1;
});
// A stable port preserves Chrome's origin-scoped local saves across sessions.
// Tests bind their own ephemeral port without opening an application.
server.listen(test?0:38187,ip,()=>{
  host = ip+':'+server.address().port;
  origin = 'http://'+host;
  console.log('RimFront local game '+origin+'/');
  console.log('Keep this window open while playing. Press Control-C here to stop.');
  if (!test) execFile('/usr/bin/open',['-a','Google Chrome',origin+'/'],error=>{
    if (error) execFile('/usr/bin/open',['-a','Chromium',origin+'/'],unavailable=>{
      if (unavailable) console.error('Open the local address above in Chrome or Chromium.');
    });
  });
});
