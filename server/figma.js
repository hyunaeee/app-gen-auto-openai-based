import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';
import {WorkspaceError} from './workspaces.js';

const fail = (status, code, message) => new WorkspaceError(status, code, message);
const unavailable = () => fail(503,'figma_unconfigured','운영자가 Figma 연결 설정을 완료해야 합니다.');
const expired = () => fail(409,'figma_state_expired','연결 요청이 만료되었거나 다른 계정에서 시작했습니다. 다시 연결해 주세요.');
const disconnected = () => fail(409,'figma_reconnect','Figma 계정을 다시 연결해 주세요.');
const upstream = () => fail(502,'figma_unavailable','Figma에서 응답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
const digest = text => createHash('sha256').update(text).digest('base64url');
const nonce = () => randomBytes(32).toString('base64url');
const clean = (value,limit=80) => typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,limit) : '';
const scopes = 'current_user:read file_content:read';

function parseFrame(value) {
  const invalid = () => fail(400,'figma_frame_url','Figma 디자인 파일에서 프레임을 선택하고 ‘선택 항목 링크 복사’로 가져온 주소를 입력해 주세요.');
  if(typeof value!=='string' || value.length>2048)throw invalid();
  let url;
  try {url=new URL(value);} catch {throw invalid();}
  const file=/^\/(?:file|design)\/([a-zA-Z0-9]{1,128})(?:\/(?:branch\/([a-zA-Z0-9]{1,128})\/)?[^/]*)?\/?$/.exec(url.pathname);
  const id=/^(\d{1,16})[:-](\d{1,16})$/.exec(url.searchParams.get('node-id')||'');
  if(url.protocol!=='https:' || !['figma.com','www.figma.com'].includes(url.host) || url.username || url.password || !file || !id)throw invalid();
  const key=file[2]||file[1];
  return {key,nodeId:id[1]+':'+id[2],url:'https://www.figma.com/design/'+key+'/?node-id='+id[1]+'-'+id[2]};
}

function frameSummary(data, frame) {
  const root=data.nodes?.[frame.nodeId]?.document;
  if(!root)throw fail(404,'figma_frame_missing','이 계정으로 해당 프레임을 찾을 수 없습니다.');
  const colors=new Set(), fonts=new Set(), spacing=new Set(), components=new Set(), grids=new Set();
  const number=value=>Number.isFinite(value) && value>=0 && value<=100000 ? Math.round(value*10)/10 : null;
  function inspect(node) {
    if(!node || node.visible===false)return;
    for(const paint of Array.isArray(node.fills)?node.fills:[]){
      if(paint.type!=='SOLID' || paint.visible===false || paint.opacity===0 || !paint.color)continue;
      const rgb=['r','g','b'].map(channel=>paint.color[channel]);
      if(rgb.every(n=>Number.isFinite(n)&&n>=0&&n<=1))colors.add('#'+rgb.map(n=>Math.round(n*255).toString(16).padStart(2,'0')).join('').toUpperCase());
    }
    if(node.type==='TEXT' && clean(node.style?.fontFamily))fonts.add(clean(node.style.fontFamily));
    for(const key of ['itemSpacing','paddingLeft','paddingRight','paddingTop','paddingBottom']){
      const value=number(node[key]);if(value>0)spacing.add(value);
    }
    for(const grid of node.layoutGrids||[]){
      if(grid.visible===false || !['COLUMNS','ROWS','GRID'].includes(grid.pattern))continue;
      grids.add(JSON.stringify({pattern:grid.pattern,count:number(grid.count),size:number(grid.sectionSize),gutter:number(grid.gutterSize),offset:number(grid.offset)}));
    }
    if(['INSTANCE','COMPONENT','COMPONENT_SET'].includes(node.type) && clean(node.name))components.add(clean(node.name));
    for(const child of node.children||[])inspect(child);
  }
  inspect(root);
  return {url:frame.url,nodeId:frame.nodeId,name:clean(root.name),fileName:clean(data.name),
    width:number(root.absoluteBoundingBox?.width),height:number(root.absoluteBoundingBox?.height),
    colors:[...colors].slice(0,12),fonts:[...fonts].slice(0,6),spacing:[...spacing].sort((a,b)=>a-b).slice(0,12),
    layoutGrids:[...grids].slice(0,6).map(g=>JSON.parse(g)),components:[...components].slice(0,12)};
}

export function figmaConnections({blobs,origin,env=process.env,fetchImpl=fetch,now=Date.now}) {
  const {FIGMA_CLIENT_ID:client,FIGMA_CLIENT_SECRET:secret,FIGMA_REDIRECT_URI:callback}=env;
  const key=Buffer.from(env.FIGMA_TOKEN_ENCRYPTION_KEY||'','base64');
  const configured=!!(blobs && client && secret && key.length===32 && callback===origin+'/api/figma/callback');
  function seal(subject, value) {
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(subject));
    return Buffer.concat([iv,cipher.update(JSON.stringify(value),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
  }
  function open(subject, encrypted) {
    const bytes=Buffer.from(encrypted,'base64');
    const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    decipher.setAuthTag(bytes.subarray(-16));decipher.setAAD(Buffer.from(subject));
    try {return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]));}
    catch {throw fail(503,'figma_key_unavailable','저장된 Figma 연결을 읽을 수 없습니다. 운영자에게 문의해 주세요.');}
  }
  const path=subject=>'naoner/v1/figma/'+subject+'.json';
  async function change(subject, edit) {
    for(let i=0;i<6;i++){
      const row=await blobs.read(path(subject));
      const value=edit(row?.value || {});
      if(await blobs.write(path(subject),value,row?.etag??null))return value;
    }
    throw fail(409,'figma_busy','다른 Figma 연결 요청이 처리 중입니다. 잠시 뒤 다시 시도해 주세요.');
  }
  async function request(endpoint, options={},limit=262144) {
    try {
      const res=await fetchImpl('https://api.figma.com/v1/'+endpoint,{...options,redirect:'error',signal:AbortSignal.timeout(8000)});
      if(res.status===429)throw fail(429,'figma_rate_limited','Figma API 사용 한도에 도달했습니다. 잠시 뒤 다시 시도해 주세요.');
      if(!res.ok)return {status:res.status};
      const chunks=[];let length=0;
      for await(const chunk of res.body){
        length+=chunk.length;
        if(length>limit)throw fail(413,'figma_frame_too_large','조금 더 작은 Figma 프레임을 선택해 주세요.');
        chunks.push(chunk);
      }
      return {status:res.status,data:JSON.parse(Buffer.concat(chunks).toString('utf8'))};
    } catch(error) {if(error instanceof WorkspaceError)throw error;throw upstream();}
  }
  const tokenRequest=(endpoint,params)=>request('oauth/'+endpoint,{method:'POST',headers:{
    Authorization:'Basic '+Buffer.from(client+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'
  },body:new URLSearchParams(params)});
  const bearer=access=>({headers:{Authorization:'Bearer '+access}});
  function validToken(data) {
    return typeof data?.access_token==='string' && data.access_token.length>0 && Number.isFinite(data.expires_in) && data.expires_in>0;
  }
  const empty={configured,connected:false,accountName:null};
  async function accessToken(subject,rejectedToken) {
    const row=(await blobs.read(path(subject)))?.value;
    if(!row?.credentials)throw disconnected();
    const current=open(subject,row.credentials);
    if(current.expiresAt>now()+60000 && current.access!==rejectedToken)return current.access;
    // Figma invalidates the previous access token on refresh. Only one worker refreshes it.
    const ticket=nonce();
    await change(subject,latest=>{
      if(latest.credentials!==row.credentials || latest.refreshing?.until>now() || (latest.pending?.exchangingUntil||0)>now())
        throw fail(409,'figma_busy','Figma 연결을 갱신 중입니다. 잠시 뒤 다시 시도해 주세요.');
      return {...latest,refreshing:{ticket,until:now()+30000}};
    });
    try{
      const exchanged=await tokenRequest('refresh',{refresh_token:current.refresh});
      if([400,401,403].includes(exchanged.status)){
        await change(subject,latest=>latest.refreshing?.ticket===ticket?{...latest,refreshing:null,credentials:null}:latest);
        throw disconnected();
      }
      if(!validToken(exchanged.data))throw upstream();
      current.access=exchanged.data.access_token;
      current.refresh=exchanged.data.refresh_token||current.refresh;
      current.expiresAt=now()+exchanged.data.expires_in*1000;
      await change(subject,latest=>{
        if(latest.refreshing?.ticket!==ticket)throw disconnected();
        return {...latest,refreshing:null,credentials:seal(subject,current)};
      });
      return current.access;
    }catch(error){
      await change(subject,latest=>latest.refreshing?.ticket===ticket?{...latest,refreshing:null}:latest);
      throw error;
    }
  }
  return async function operation(subject,action,body,browserProof){
    if(body.expectedSubject!==undefined && body.expectedSubject!==subject)
      throw fail(409,'workspace_changed','로그인 계정이 바뀌었습니다. 새로고침해 주세요.');
    if(action==='status'){
      if(!configured)return empty;
      const row=(await blobs.read(path(subject)))?.value;
      return row?.credentials ? {configured,connected:true,accountName:open(subject,row.credentials).accountName} : empty;
    }
    if(action==='disconnect'){
      if(!blobs)throw unavailable();
      await change(subject,()=>({}));
      return empty;
    }
    if(!configured)throw unavailable();
    if(action==='connect'){
      const state=nonce(), verifier=nonce();
      const pending={id:digest(state),browser:digest(browserProof),verifier:seal(subject,verifier),until:now()+600000};
      await change(subject,row=>({...row,pending}));
      const query=new URLSearchParams({client_id:client,redirect_uri:callback,response_type:'code',scope:scopes,
        state,code_challenge:digest(verifier),code_challenge_method:'S256'});
      return {authorizationUrl:'https://www.figma.com/oauth?'+query};
    }
    if(action==='callback'){
      if(!browserProof || !/^[\w-]{43}$/.test(body.state||'') || typeof body.code!=='string' || !body.code.length || body.code.length>1200)throw expired();
      const id=digest(body.state);
      let verifier;
      await change(subject,row=>{
        const pending=row.pending;
        if(pending?.id!==id || pending.browser!==digest(browserProof) || pending.until<=now() || !pending.verifier)throw expired();
        verifier=open(subject,pending.verifier);
        if(row.refreshing?.until>now())throw fail(409,'figma_busy','Figma 연결을 갱신 중입니다. 잠시 뒤 다시 연결해 주세요.');
        return {...row,pending:{id,exchangingUntil:now()+30000}};
      });
      const {data,status}=await tokenRequest('token',{redirect_uri:callback,code:body.code,grant_type:'authorization_code',code_verifier:verifier});
      if([400,401,403].includes(status))throw fail(400,'figma_grant_failed','Figma 인증 시간이 지났거나 앱 설정이 일치하지 않습니다. 다시 연결해 주세요.');
      if(!validToken(data) || typeof data.refresh_token!=='string' || !data.refresh_token)throw upstream();
      const profile=await request('me',bearer(data.access_token));
      if(!profile.data?.id || !clean(profile.data.handle))throw upstream();
      const accountName=clean(profile.data.handle);
      await change(subject,row=>{
        if(row.pending?.id!==id)throw expired();
        return {credentials:seal(subject,{accountName,access:data.access_token,refresh:data.refresh_token,expiresAt:now()+data.expires_in*1000})};
      });
      return {configured,connected:true,accountName};
    }
    if(action==='frame'){
      const frame=parseFrame(body.url);
      let token=await accessToken(subject);
      const query=new URLSearchParams({ids:frame.nodeId,depth:'4'});
      const read=()=>request('files/'+frame.key+'/nodes?'+query,bearer(token),2*1024*1024);
      let {status,data}=await read();
      // Figma can use 403 for either a private file or an invalidated access token.
      if(status===401 || (status===403 && [401,403].includes((await request('me',bearer(token))).status))){
        token=await accessToken(subject,token);
        ({status,data}=await read());
      }
      if(status===401)throw disconnected();
      if(status===403 || status===404)throw fail(403,'figma_frame_access','연결한 Figma 계정에 이 프레임의 보기 권한이 있는지 확인해 주세요.');
      if(!data)throw upstream();
      return {reference:frameSummary(data,frame)};
    }
    throw fail(404,'not_found','페이지를 찾을 수 없습니다.');
  };
}
