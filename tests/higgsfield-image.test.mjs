import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePersonalMock} from '../bridge/higgsfield-image.mjs';
import {designImage} from '../bridge/design-image.mjs';

const input={stage:'ui-mock',target:'ios',screen:'서점',brief:'신간 보기',projectName:'책방',palette:[],provider:'higgsfield'};
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4LsAAAAASUVORK5CYII=','base64');
const cdn='https://d8j0ntlcm91z4.cloudfront.net/example.png';
const personalId='00000000-0000-4000-8000-000000000001';
function fixture(status='No workspace selected.',result={status:'completed',result_url:cdn}){
  const calls=[];
  const run=async(folder,args,options)=>{
    calls.push(args);assert.equal(folder,'installation-dir');
    if(args[0]==='workspace'&&args[1]==='status')return status;
    if(args[0]==='workspace'&&args[1]==='list')return JSON.stringify({workspaces:[{type:'shared',user_role:'owner',id:'team'},{type:'private',user_role:'owner',id:personalId}]});
    assert.equal(options.workspaceId,personalId);
    return JSON.stringify(result);
  };
  return {calls,run};
}

test('no image is sent or charged for a shared, selected or unrecognized workspace',async()=>{
  for(const status of ['team workspace','{"type":"shared","id":"workspace"}','{}','']){
    const {calls,run}=fixture(status);
    await assert.rejects(generatePersonalMock({folder:'installation-dir',prompt:'test',run}),{code:'higgsfield_workspace_denied'});
    assert.deepEqual(calls.map(row=>row[0]),['workspace']);
  }
  for(const spaces of [[{id:personalId,type:'shared',user_role:'owner'}],[{id:personalId,type:'private',user_role:'member'}],[]]){
    const run=async(_folder,args)=>{
      assert.equal(args[0],'workspace');
      return args[1]==='status'?'No workspace selected.':JSON.stringify(spaces);
    };
    await assert.rejects(generatePersonalMock({folder:'installation-dir',prompt:'test',run}),{code:'higgsfield_workspace_denied'});
  }
});
test('only UI mockups use Nano Banana Pro; content images and provider fallbacks stay separate',async()=>{
  const {calls,run}=fixture();
  const fetchImpl=async(url,options)=>{
    assert.equal(url.href,cdn);assert.equal(options.credentials,'omit');
    assert.equal(options.headers,undefined);assert.equal(options.redirect,'error');
    return new Response(image);
  };
  const result=await designImage(input,{folder:'installation-dir',apiKey:'',fetchImpl,personalMock:args=>generatePersonalMock({...args,run})});
  assert.equal(result.workspaceType,'private');assert.equal(result.model,'nano_banana_pro');
  assert.equal(result.dataUrl,'data:image/png;base64,'+image.toString('base64'));
  assert.equal(calls.filter(args=>args[1]==='create').length,1);
  assert.equal(calls.at(-1)[2],'nano_banana_2');assert(calls.at(-1).includes('9:16'));
  for(const other of [{...input,stage:'wireframe'},{...input,provider:'other'}]){
    await assert.rejects(designImage(other,{folder:'x',fetchImpl:()=>assert.fail()}),{code:'invalid_image_input'});
  }
});
test('unexpected result origins, malformed raster and CLI failures never resubmit or leak provider output',async()=>{
  for(const [url,bytes] of [['https://example.com/x',image],[cdn,'not a PNG']]){
    const {calls,run}=fixture(undefined,{status:'completed',result_url:url});
    await assert.rejects(generatePersonalMock({folder:'installation-dir',run,fetchImpl:async()=>new Response(bytes)}),{code:'higgsfield_image_failed'});
    assert.equal(calls.filter(r=>r[1]==='create').length,1);
  }
});

test('a queued Pro image is polled in the same private workspace with no second submission',async()=>{
  const scoped=fixture();
  const operations=[];
  const id='11111111-1111-4111-8111-111111111111';
  const run=(folder,args,options)=>{
    if(args[0]==='workspace')return scoped.run(folder,args,options);
    assert.equal(options.workspaceId,personalId);
    operations.push(args[1]);
    if(args[1]==='create')return JSON.stringify({jobs:[{id,status:'queued'}]});
    assert.equal(args[2],id);
    if(args[1]==='wait')return '';
    return JSON.stringify({id,status:'completed',result_url:cdn});
  };
  await generatePersonalMock({folder:'installation-dir',prompt:'mock',target:'ios',run,fetchImpl:async()=>new Response(image)});
  assert.deepEqual(operations,['create','wait','get']);
});

test('the official CLI display format uses a fresh default-personal context, never a listed team ID',async()=>{
  let verifiedPath;
  const run=async(_folder,args,options={})=>{
    if(args[0]==='workspace'&&args[1]==='status'){
      if(options.configPath)verifiedPath=options.configPath;
      return 'No workspace selected.';
    }
    if(args[0]==='workspace')return JSON.stringify({items:[{id:'team',name:'Shared',user_role:'owner',is_selected:false}]});
    if(args[0]==='account')return '{"id":"authenticated"}';
    assert(verifiedPath);assert.equal(options.configPath,verifiedPath);assert.equal(options.workspaceId,undefined);
    return JSON.stringify({status:'completed',result_url:cdn});
  };
  await generatePersonalMock({folder:'installation-dir',prompt:'mock',run,fetchImpl:async()=>new Response(image)});
});
