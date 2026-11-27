import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {figmaDraft} from '../bridge/figma-draft.mjs';
import {draftLayout} from '../bridge/figma-layout.mjs';

const spec={name:'공방',screens:['공방 목록','수업','보관함'],userFlow:[
  {screen:'공방 목록',trigger:{kind:'item',label:'선택'}},{screen:'수업',trigger:{kind:'button',label:'담기'}},{screen:'보관함',trigger:{kind:'none'}}],
  sampleData:{collections:[{screen:'공방 목록',records:[{name:'가죽',children:['지갑','가방']},{name:'유리',children:['컵','접시']}]}]}};
const input={action:'create',planKey:'team::123',userId:'u',target:'ios',projectId:'p-craft-demo',spec};
const file='FixtureCraftFile',captureId='a3ed6c4a-a6be-4017-8087-26db51c86883';
test('each child in a related collection leads to a frame containing that choice',()=>{
  const layout=draftLayout(spec,'ios');const studio=layout.pages[0].rows.find(row=>row.name==='유리');
  const next=layout.pages[studio.to].rows;assert.deepEqual(next.map(x=>x.name),['컵','접시']);
  assert.deepEqual(layout.pages[next[1].to].rows.map(x=>x.name),['접시']);
});
function fixture(folder,limited){
  const calls=[];
  const toolNames=['whoami','create_new_file','create_session','use_figma','generate_figma_design'];
  const tools=Object.fromEntries(toolNames.map(name=>['figma.'+name,{}]));
  const connect=async()=>({cwd:folder,close:async()=>{},rpc:{request:async(method,p)=>{
    if(method==='account/read')return {account:{type:'chatgpt',email:'fixture@example.com',planType:'plus'}};
    if(method==='config/read')return {config:{}};
    if(method==='thread/start')return {thread:{id:'t'}};
    if(method==='mcpServerStatus/list')return {data:[{name:'codex_apps',tools}]};
    assert.equal(method,'mcpServer/tool/call');const tool=p.tool.split('.')[1];calls.push(tool);
    if(tool==='whoami')return {structuredContent:{whoami:{user_id:'u',plans:[{name:'팀',key:'team::123',seat:'Full'}]}}};
    if(tool==='create_new_file')return {content:[{type:'text',text:JSON.stringify({file_key:file})}]};
    if(tool==='create_session')return {structuredContent:{sessionId:'s'}};
    if(tool==='use_figma')return limited?{isError:true,content:[{type:'text',text:'Tool call limit reached'}]}:
      {content:[{type:'text',text:JSON.stringify({moStartNode:'3:1'})}]};
    if(tool==='generate_figma_design')return {content:[{type:'text',text:p.arguments.captureId?
      'The design has been added to your existing file: https://www.figma.com/design/'+file+'?node-id=2-2':'Capture ID generated: `'+captureId+'`'}]};
  }}});
  return {calls,options:{folder,owner:{installationId:'owner',assertAccount(){}},connect}};
}
for(const limited of [false,true])test(limited?'capture receipt confirms editable layers after a provider limit':'native draft receipt links the start frame and reuses its existing file',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mo-figma-test-'));t.after(()=>rm(folder,{recursive:true,force:true}));
  const {options,calls}=fixture(folder,limited);
  const plans=await figmaDraft({action:'plans'},options);assert.equal(plans.plans.length,1);assert.deepEqual(calls,['whoami']);
  await assert.rejects(figmaDraft({...input,userId:'other'},options),{code:'figma_plan_changed'});
  let result=await figmaDraft(input,options);
  if(limited){assert.equal(result.captureId,captureId);result=await figmaDraft({...input,action:'finish'},options);}
  assert.equal(result.kind,limited?'screens':'prototype');
  assert.equal(result.url,'https://www.figma.com/design/'+file+'?node-id='+(limited?'2-2':'3-1'));
  assert.deepEqual(await figmaDraft(input,options),result);
  for(const tool of ['create_new_file','use_figma'])assert.equal(calls.filter(x=>x===tool).length,1);
});
