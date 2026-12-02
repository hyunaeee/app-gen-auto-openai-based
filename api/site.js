import { randomBytes, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { newWorkspaces, privateBlobs, publicIdentity, requestLimit, WorkspaceError } from '../server/workspaces.js';
import { figmaConnections } from '../server/figma.js';

const cookieValue = (request, name) => (request.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(name+'='))?.slice(name.length + 1);
const json = (response, status, data) => {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(data));
};
export function verifyProof(proof, key, origin, time = Math.floor(Date.now()/1000)) {
  if (typeof proof !== 'string' || proof.length > 2400) return null;
  try {
    const parts = proof.split('.');
    if (parts.length !== 2 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return null;
    const bytes = Buffer.from(parts[0], 'base64url');
    const signature = Buffer.from(parts[1], 'base64url');
    if (!verify(null, Buffer.from(parts[0]), key, signature)) return null;
    const claims = JSON.parse(bytes);
    if (claims.aud !== origin || claims.purpose !== 'little-office-session' || !/^[\w-]{43}$/.test(claims.nonce) || !Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat) || claims.iat > time + 10 || claims.exp <= time || claims.iat >= claims.exp || claims.exp - claims.iat > 8 * 3600) return null;
    return claims;
  } catch { return null; }
}
export function createHandler(options={}) {
  return async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Vary','Cookie');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:4317; frame-src 'self' blob:; font-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
  const local = req.headers.host === '127.0.0.1:4318' && !process.env.VERCEL;
  const origin = (local ? 'http://' : 'https://') + req.headers.host;
  const url = new URL(req.url,origin);
  const view = req.query?.view || url.searchParams.get('view') || 'home';
  const suffix = '; Path=/; HttpOnly; SameSite=Strict' + (local ? '' : '; Secure');
  const prefix = local ? 'lo_' : '__Host-lo_';
  const ownerKey = options.ownerKey || await readFile(path.join(process.cwd(),'config','owner-public.pem'),'utf8').catch(()=>null);
  const owner = ownerKey && publicIdentity(ownerKey);
  const service = owner && (options.blobs || process.env.BLOB_READ_WRITE_TOKEN) ? newWorkspaces(options.blobs || privateBlobs,owner.subject) : null;
  const rawSession=cookieValue(req,prefix+'session') || '';
  let principal=null;
  const unavailable=()=>new WorkspaceError(503,'storage_unavailable','계정 저장소에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.');
  async function info(subject) {
    if(service){
      try{return await service.status(subject);}
      catch(error){if(subject!==owner?.subject)throw error;}
    }
    if(subject!==owner?.subject)throw unavailable();
    return {authenticated:true,subject,installationId:subject,role:'owner',isOwner:true,cloudAvailable:false,backupEnabled:false,cloudEnabled:false};
  }
  function readBody(limit) {
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw new WorkspaceError(415,'invalid_type','JSON 형식이 필요합니다.');
    const size=Number(req.headers['content-length']);
    if(size>limit)throw new WorkspaceError(413,'record_too_large','전송할 수 있는 프로젝트 크기를 초과했습니다.');
    const raw=req.body;
    if(typeof raw==='string' && Buffer.byteLength(raw)>limit)throw new WorkspaceError(413,'record_too_large','전송할 수 있는 프로젝트 크기를 초과했습니다.');
    try{
      const body=typeof raw==='string'?JSON.parse(raw):raw;
      if(!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>limit)throw Error();
      return body;
    }catch{throw new WorkspaceError(400,'invalid_request','요청 형식을 확인해 주세요.');}
  }
  try{
  if(owner && rawSession.length<=2550){
    if(verifyProof(rawSession,ownerKey,origin))principal=owner.subject;
    else if(service && /^gMCowBQYDK2VwAyEA[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(rawSession)){
      const split=rawSession.indexOf('.');
      const keyBytes=Buffer.from(rawSession.slice(1,split),'base64url');
      const candidate=publicIdentity('-----BEGIN PUBLIC KEY-----\n'+keyBytes.toString('base64')+'\n-----END PUBLIC KEY-----\n');
      if(verifyProof(rawSession.slice(split+1),candidate.publicKey,origin)){
        const guest=await service.member(candidate.subject);
        if(guest?.publicKey===candidate.publicKey)principal=candidate.subject;
      }
    }
  }
  const active=Boolean(principal);
  // The generated app and its smoke test use inline scripts inside opaque sandbox frames.
  // Preview frames inherit this policy, and a generated app carries its font as a data: URL.
  if (active && view==='home') res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' http://127.0.0.1:4317; frame-src 'self' blob: https://embed.figma.com https://www.openstreetmap.org/export/embed.html; worker-src 'self'; font-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
  if (view === 'session') {
    if (req.method === 'GET') {
      const nonce = randomBytes(32).toString('base64url');
      res.setHeader('Set-Cookie',prefix+'nonce='+nonce+'; Max-Age=180'+suffix);
      return json(res,200,{...(active?await info(principal):{authenticated:false}),nonce});
    }
    if (req.headers.origin !== origin) return json(res,403,{reason:'허용된 스튜디오에서 다시 시도해 주세요.'});
    if (req.method === 'DELETE') {
      res.setHeader('Set-Cookie',[prefix+'session=; Max-Age=0'+suffix,prefix+'nonce=; Max-Age=0'+suffix]);
      return json(res,200,{authenticated:false});
    }
    if (req.method !== 'POST') return json(res,405,{reason:'지원하지 않는 요청입니다.'});
    const body=readBody(4096);
    const candidate=body.publicKey?publicIdentity(body.publicKey):owner;
    const claims=candidate && verifyProof(body.assertion,candidate.publicKey,origin);
    if(!claims || cookieValue(req,prefix+'nonce')!==claims.nonce || Math.floor(Date.now()/1000)-claims.iat>180) return json(res,401,{code:'invalid_session',reason:'등록한 실행기에서 로그인을 다시 시도해 주세요.'});
    const isOwner=candidate.subject===owner?.subject;
    if(!isOwner && (!service || (await service.member(candidate.subject))?.publicKey!==candidate.publicKey)){
      // The signature above proves this launcher holds the key. While the studio is open it enrolls itself;
      // once the owner closes it, only a valid invitation link can.
      if(!service)return json(res,403,{code:'membership_required',reason:'운영자에게 초대 링크를 받아 연 뒤 다시 시도해 주세요.'});
      // The same Codex account already has a workspace elsewhere: offer its key before enrolling a second, empty one.
      const salt=body.fresh===true?null:await service.keySalt(body.accountId);
      if(salt)return json(res,403,{code:'workspace_password_required',reason:'이 계정으로 쓰던 작업실이 있습니다. 작업실 암호를 입력하면 이 기기에서 이어서 씁니다.',salt});
      // Enrolling shows this person's name to the owner, so an ordinary sign-in never carries it: a new launcher
      // is told it may join and asks again with its name.
      if(body.invite===undefined&&body.join!==true&&await service.open())
        return json(res,403,{code:'join_available',reason:'처음 들어오는 실행기입니다. 페이지를 새로고침한 뒤 다시 눌러 주세요.'});
      if(!await service.join(candidate.publicKey,body.invite,body.label))return json(res,403,body.invite===undefined
        ?{code:'membership_required',reason:'지금은 초대받은 사람만 가입할 수 있습니다. 운영자에게 초대 링크를 받아 연 뒤 다시 시도해 주세요.'}
        :{code:'invite_invalid',reason:'초대 링크가 꺼졌거나 새 링크로 바뀌었습니다. 운영자에게 새 링크를 요청해 주세요.'});
    }
    const details=await info(candidate.subject);
    const pemBody=candidate.publicKey.split('\n').slice(1,-2).join('');
    const sessionValue=(isOwner?'':'g'+Buffer.from(pemBody,'base64').toString('base64url')+'.')+body.assertion;
    res.setHeader('Set-Cookie',[prefix+'session='+sessionValue+'; Max-Age='+Math.max(1,claims.exp-Math.floor(Date.now()/1000))+suffix,prefix+'nonce=; Max-Age=0'+suffix]);
    return json(res,200,details);
  }
  if(view==='figma'){
    const action=req.query?.action || url.searchParams.get('action');
    if(action==='capture'&&req.method==='GET'){
      // This opaque frame only receives the chosen design. The external capture script
      // cannot read the parent, its project vault, cookies or launcher connection.
      res.setHeader('X-Frame-Options','SAMEORIGIN');
      res.setHeader('Content-Security-Policy',"sandbox allow-scripts; default-src 'none'; script-src "+origin+" https://mcp.figma.com/mcp/html-to-design/capture.js; style-src 'unsafe-inline'; img-src data: blob:; connect-src https://mcp.figma.com; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end(await readFile(path.join(process.cwd(),'views','figma-capture.html')));
    }
    if(action==='callback' && req.method==='GET'){
      // A new same-origin document restores the Strict session cookie on its POST.
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Figma 연결 · 나오너</title><body><p>Figma 계정을 연결하고 있습니다.</p><noscript>브라우저에서 자바스크립트를 켜고 연결을 다시 시작해 주세요.</noscript><script src="/figma-callback.js"></script></body></html>');
    }
    if(!['status','connect','callback','disconnect','frame'].includes(action))return json(res,404,{reason:'페이지를 찾을 수 없습니다.'});
    if(req.method!=='POST')return json(res,405,{code:'method_not_allowed',reason:'지원하지 않는 요청입니다.'});
    if(req.headers.origin!==origin)return json(res,403,{code:'origin_mismatch',reason:'허용된 스튜디오에서 다시 시도해 주세요.'});
    if(!active)return json(res,401,{code:'login_required',reason:'나오너에 로그인한 뒤 연결해 주세요.'});
    const body=readBody(8192);
    const figma=figmaConnections({origin,env:options.figmaEnv,fetchImpl:options.figmaFetch,now:options.now,
      blobs:service?(options.blobs||privateBlobs):null});
    const proof=action==='connect'?randomBytes(32).toString('base64url'):cookieValue(req,prefix+'figma');
    const data=await figma(principal,action,body,proof);
    if(action==='connect')res.setHeader('Set-Cookie',prefix+'figma='+proof+'; Max-Age=600'+suffix);
    if(action==='callback'||action==='disconnect')res.setHeader('Set-Cookie',prefix+'figma=; Max-Age=0'+suffix);
    return json(res,200,data);
  }
  if(view==='key'){
    const action=req.query?.action || url.searchParams.get('action');
    if(!['status','put','get'].includes(action))return json(res,404,{reason:'페이지를 찾을 수 없습니다.'});
    if(req.method!=='POST')return json(res,405,{code:'method_not_allowed',reason:'지원하지 않는 요청입니다.'});
    if(req.headers.origin!==origin)return json(res,403,{code:'origin_mismatch',reason:'허용된 스튜디오에서 다시 시도해 주세요.'});
    // A new device has no session yet, so 'get' is checked by the password verifier instead.
    if(!active&&action!=='get')return json(res,401,{code:'login_required',reason:'로그인 후 다시 시도해 주세요.'});
    const body=readBody(8192);
    if(!service)throw unavailable();
    return json(res,200,await service.key(principal,action,body));
  }
  if(view==='vault'||view==='account'){
    if(req.method!=='POST')return json(res,405,{code:'method_not_allowed',reason:'지원하지 않는 요청입니다.'});
    if(req.headers.origin!==origin)return json(res,403,{code:'origin_mismatch',reason:'허용된 스튜디오에서 다시 시도해 주세요.'});
    if(!active)return json(res,401,{code:'login_required',reason:'로그인 후 다시 시도해 주세요.'});
    const action=req.query?.action || url.searchParams.get('action');
    if(!(view==='vault'?['list','get','put','usage']:['status','invite','remove','backup','link','open']).includes(action))return json(res,404,{reason:'페이지를 찾을 수 없습니다.'});
    const body=readBody(view==='vault'&&action==='put'?requestLimit:8192);
    if(!service){
      if(view==='account'&&action==='status')return json(res,200,{...await info(principal),members:[]});
      throw unavailable();
    }
    return json(res,200,await service[view==='vault'?'vault':'account'](principal,action,body));
  }
  if (view!=='home' || req.method!=='GET') return json(res,404,{reason:'페이지를 찾을 수 없습니다.'});
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(await readFile(path.join(process.cwd(),'views',active?'studio.html':'gate.html')));
  }catch(error){
    const result=error instanceof WorkspaceError?error:unavailable();
    return json(res,result.status,{code:result.code,reason:result.message});
  }
  };
}
export default createHandler();
