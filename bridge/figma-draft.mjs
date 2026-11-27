import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openFigmaRpc,StudioError,validateAccount} from './codex.mjs';
import {composeFigma,draftLayout} from './figma-layout.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const active=new Set();
const unavailable=()=>new StudioError(409,'figma_app_required','ChatGPT 설정의 앱에서 Figma를 연결한 뒤 다시 시도해 주세요.');
const failed=()=>new StudioError(502,'figma_draft_failed','Figma에서 시안을 완성하지 못했습니다. 잠시 후 같은 프로젝트에서 다시 시도해 주세요.');
function contents(reply){
  if(reply.isError){
    const detail=JSON.stringify(reply.content);
    if(/rate.limit|quota|tool call limit/i.test(detail))throw new StudioError(429,'figma_rate_limited','Figma의 호출 한도에 도달했습니다. 한도가 갱신되면 다시 시도해 주세요.');
    if(/not connected|authenticate|log in|unauthorized/i.test(detail))throw unavailable();
    throw failed();
  }
  if(reply.structuredContent)return reply.structuredContent;
  for(const item of reply.content||[]){if(item.type==='text'){try{return JSON.parse(item.text);}catch{}}}
  return reply.content;
}
function valueOf(result,key){
  if(!result||typeof result!=='object')return;
  if(Object.hasOwn(result,key))return result[key];
  for(const value of Object.values(result)){
    if(typeof value==='string'&&value.startsWith('{')){try{const found=valueOf(JSON.parse(value),key);if(found!==undefined)return found;}catch{}}
    const found=valueOf(value,key);if(found!==undefined)return found;
  }
}
function captureState(result,fileKey){
  const text=JSON.stringify(result).replaceAll('\\n',' ');
  const link=text.match(/https:\/\/(?:www\.)?figma\.com\/design\/([A-Za-z0-9]+)[^\s"<>)]*?[?&]node-id=([0-9]+)[-:%]+([0-9]+)/i);
  if(link&&link[1]===fileKey)return link[2]+':'+link[3];
  if(/capture (?:has )?failed|capture (?:has )?expired|capture id (?:is )?invalid/i.test(text))throw new StudioError(409,'figma_capture_expired','Figma 가져오기가 만료됐습니다. 시안 만들기를 다시 눌러 주세요.');
  return null;
}
export async function figmaDraft(input,{folder,owner,connect=openFigmaRpc}){
  const {rpc,cwd,close}=await connect();
  try{
    owner.assertAccount(validateAccount((await rpc.request('account/read',{refreshToken:false})).account));
    const settings=(await rpc.request('config/read',{includeLayers:false,cwd})).config?.mcp_servers||{};
    const disabled=Object.fromEntries(Object.entries(settings).filter(([name])=>name!=='codex_apps').map(([name,value])=>[
      name,value.url?{url:value.url,enabled:false}:{command:value.command||'disabled',enabled:false}]));
    const {thread}=await rpc.request('thread/start',{cwd,ephemeral:true,sandbox:'read-only',approvalPolicy:'never',config:{mcp_servers:disabled}},60000);
    const threadId=thread.id,server='codex_apps';
    const inventory=await rpc.request('mcpServerStatus/list',{threadId,serverName:server,detail:'toolsAndAuthOnly'},60000);
    const available=inventory.data.find(s=>s.name===server)?.tools||{};
    async function call(name,args={}){
      const tool='figma.'+name;if(!Object.hasOwn(available,tool))throw unavailable();
      return contents(await rpc.request('mcpServer/tool/call',{threadId,server,tool,arguments:args},130000));
    }
    const identity=valueOf(await call('whoami'),'whoami');
    if(!identity?.user_id||!Array.isArray(identity.plans))throw unavailable();
    const plans=identity.plans.filter(p=>p.key&&p.seat!=='View').map(({key,name})=>({key,name}));
    if(input.action==='plans')return {userId:identity.user_id,handle:identity.handle,plans};
    if(!['create','finish'].includes(input.action)||!/^([a-f0-9-]{36}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/.test(input.projectId)||!['web','ios','android'].includes(input.target)||
      !Array.isArray(input.spec?.screens)||!input.spec.screens.length||input.spec.screens.length>24||
      !plans.some(p=>p.key===input.planKey)||identity.user_id!==input.userId)throw new StudioError(409,'figma_plan_changed','프로젝트와 Figma 계정을 다시 확인해 주세요.');
    const layout=draftLayout(input.spec,input.target,input.colors);
    if(!layout)throw new StudioError(400,'figma_no_plan','먼저 프로젝트 기획에서 화면을 정해 주세요.');
    const stamp=hash(JSON.stringify(layout)),id=hash(JSON.stringify([owner.installationId,identity.user_id,input.planKey,input.projectId]));
    if(active.has(id))throw new StudioError(409,'figma_busy','이 프로젝트의 Figma 시안을 만드는 중입니다.');
    active.add(id);
    try{
      const dir=join(folder,'.private','figma-drafts');await mkdir(dir,{recursive:true});
      const path=join(dir,id+'.json');
      let record={};try{record=JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
      const save=async()=>{const tmp=path+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(record),{mode:0o600});await rename(tmp,path);};
      const url=()=> 'https://www.figma.com/design/'+record.fileKey+'?node-id='+record.nodeId.replace(':','-');
      const receipt=()=>({url:url(),frames:record.frames,kind:record.kind||'prototype'});
      if(record.stamp===stamp&&record.nodeId)return receipt();
      if(!record.fileKey){
        const file=await call('create_new_file',{fileName:layout.name+' · 나오너',planKey:input.planKey,editorType:'design'});
        const key=valueOf(file,'file_key')||valueOf(file,'fileKey');
        if(typeof key!=='string'||!/^[A-Za-z0-9]{8,128}$/.test(key))throw failed();
        record.fileKey=key;await save();
      }
      const pending=record.capture;
      if(pending?.stamp===stamp){
        const args={fileKey:record.fileKey,sessionId:pending.sessionId,promptId:pending.promptId,captureId:pending.id};
        try{
          for(let attempt=0;attempt<(input.action==='finish'?12:1);attempt++){
            const result=await call('generate_figma_design',args);
            const nodeId=captureState(result,record.fileKey);
            if(nodeId){Object.assign(record,{nodeId,stamp,frames:layout.pages.length,kind:'screens'});delete record.capture;await save();return receipt();}
            if(input.action==='finish')await new Promise(resolve=>setTimeout(resolve,5000));
          }
        }catch(error){if(error.code==='figma_capture_expired'){delete record.capture;await save();}throw error;}
        if(input.action==='finish')throw new StudioError(504,'figma_capture_pending','Figma에서 화면을 가져오는 중입니다. 잠시 뒤 시안 만들기를 다시 눌러 완료를 확인하세요.');
        return {captureId:pending.id,promptId:pending.promptId,layout};
      }
      if(input.action==='finish')throw failed();
      const session=await call('create_session',{fileKey:record.fileKey,description:'프로젝트 기획의 화면과 동선을 편집 가능한 Figma 프로토타입으로 만듭니다.'});
      const sessionId=valueOf(session,'sessionId')||valueOf(session,'session_id')||JSON.stringify(session).match(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/i)?.[0];
      if(!sessionId)throw failed();
      let result;
      try{result=await call('use_figma',{fileKey:record.fileKey,sessionId,description:'프로젝트별 화면과 클릭 동선을 만들기',skillNames:'figma-use,figma-generate-design',
        code:'return await ('+composeFigma.toString()+')('+JSON.stringify(layout)+','+JSON.stringify(stamp)+');'});}
      catch(error){
        if(error.code!=='figma_rate_limited')throw error;
        // Figma offers code-to-canvas capture independently of the prototype editing allowance.
        const promptId=randomUUID(),capture=await call('generate_figma_design',{fileKey:record.fileKey,sessionId,promptId});
        const id=JSON.stringify(capture).match(/Capture ID generated:\s*`?([a-f0-9-]{36})/i)?.[1];
        if(!id)throw failed();
        record.capture={id,promptId,sessionId,stamp};await save();
        return {captureId:id,promptId,layout};
      }
      const node=valueOf(result,'moStartNode');
      if(typeof node!=='string'||!/^\d+:\d+$/.test(node))throw failed();
      Object.assign(record,{nodeId:node,stamp,frames:layout.pages.length,kind:'prototype'});delete record.capture;await save();
      return receipt();
    }finally{active.delete(id);}
  }finally{await close();}
}
