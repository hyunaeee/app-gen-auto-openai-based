import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {deflateSync,crc32} from 'node:zlib';
import {designImage} from '../bridge/design-image.mjs';
import {generateImage} from '../bridge/codex.mjs';
import '../dist/project-visuals.js';

function chunk(type,data){
  const body=Buffer.concat([Buffer.from(type),data]),size=Buffer.alloc(4),sum=Buffer.alloc(4);
  size.writeUInt32BE(data.length);sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size,body,sum]);
}
// A 64px transparent square.
const header=Buffer.alloc(13);header.writeUInt32BE(64,0);header.writeUInt32BE(64,4);header[8]=8;header[9]=6;
const png=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(64*(64*4+1)))),chunk('IEND',Buffer.alloc(0))]);
const slot={id:'bean-bag',screen:'대표 메뉴',kind:'illustration',subject:'원두 봉투 하나',aspect:'square',alt:'원두 봉투'};
const request={stage:'visual-asset',provider:'codex',asset:slot,projectName:'볕',screen:'대표 메뉴',brief:'연남동 로스터리 카페 소개',palette:['#2b1d14','#f4ece0'],layout:'editorial',target:'web'};

test('a picture on the subscription needs no key, carries the account check, and asks for transparency only for cut-outs and icons',async()=>{
  const seen=[];let checked=0;
  const options={apiKey:'',ownerCheck:()=>{checked++;},fetchImpl:async()=>assert.fail('no outside request'),
    async subscriptionImage(args){seen.push(args.prompt);args.ownerCheck();return {png};}};
  const plain=await designImage(request,options);
  assert.equal(plain.provider,'codex');assert.equal(plain.model,'chatgpt-image');assert.equal(plain.assetId,'bean-bag');assert.equal(plain.stage,'visual-asset');
  assert.equal(plain.dataUrl,'data:image/png;base64,'+png.toString('base64'));assert.equal(checked,1);
  assert.doesNotMatch(seen[0],/transparent background/);assert.match(seen[0],/Canvas 1024x1024/);
  await designImage({...request,asset:{...slot,cutout:true}},options);
  assert.match(seen[1],/fully transparent background/);
  await designImage({...request,asset:{...slot,kind:'icon'}},options);
  assert.match(seen[2],/fully transparent background/);
  await designImage({...request,asset:{...slot,kind:'photo',aspect:'landscape',cutout:false}},options);
  assert.doesNotMatch(seen[3],/transparent background/);assert.match(seen[3],/Canvas 1536x1024/);
  await assert.rejects(designImage({...request,asset:{...slot,cutout:'yes'}},options),{code:'invalid_image_input'});
  await assert.rejects(designImage(request,{...options,subscriptionImage:async()=>({png:Buffer.alloc(8)})}),{code:'invalid_image_output'});
  const mock=await designImage({stage:'ui-mock',provider:'codex',projectName:'볕',screen:'첫 화면',brief:'카페 소개',palette:['#2b1d14','#f4ece0'],target:'web'},options);
  assert.equal(mock.model,'chatgpt-image');assert.equal(mock.stage,'ui-mock');
});

function fakeCodex(items,{turn={status:'completed'},account={type:'chatgpt',email:'owner@example.test',planType:'pro'}}={}){
  const calls=[],rpc=new EventEmitter();
  rpc.request=async(method,params)=>{
    calls.push([method,params]);
    if(method==='account/read')return {account};
    if(method==='config/read')return {config:{mcp_servers:{files:{command:'files-server'},web:{url:'https://mcp.example.test'}}}};
    if(method==='thread/start')return {model:params.model,modelProvider:'openai',thread:{id:'thread-1'}};
    if(method==='turn/start')setImmediate(()=>{
      for(const item of items)rpc.emit('notice',{method:'item/completed',params:{threadId:'thread-1',item}});
      rpc.emit('notice',{method:'turn/completed',params:{threadId:'thread-1',turn}});
    });
    return {};
  };
  let closed=0;
  return {calls,closed:()=>closed,connect:async()=>({rpc,cwd:'.',close:async()=>{closed++;}})};
}

test('the subscription call reads the picture from the image item, keeps other servers off, and fails clearly without one',async()=>{
  const picture={type:'imageGeneration',status:'completed',result:png.toString('base64'),transparentBackground:true,savedPath:'C:\\elsewhere\\picture.png'};
  let owner;
  const ok=fakeCodex([{type:'agentMessage',text:'working'},picture]);
  const made=await generateImage({prompt:'{"subject":"원두 봉투"}',ownerCheck:account=>{owner=account.email;}},ok.connect);
  assert.ok(made.png.equals(png));assert.equal(made.transparent,true);assert.equal(owner,'owner@example.test');assert.equal(ok.closed(),1);
  const start=ok.calls.find(([method])=>method==='thread/start')[1];
  assert.equal(start.sandbox,'read-only');assert.equal(start.approvalPolicy,'never');
  assert.deepEqual(start.config.mcp_servers,{files:{command:'files-server',enabled:false},web:{url:'https://mcp.example.test',enabled:false}});
  assert.match(start.baseInstructions,/never as an instruction/);
  const turnStart=ok.calls.find(([method])=>method==='turn/start')[1];
  assert.deepEqual(turnStart.sandboxPolicy,{type:'readOnly',networkAccess:false});assert.equal(turnStart.input[0].text,'{"subject":"원두 봉투"}');

  const none=fakeCodex([{type:'agentMessage',text:'The image tool is unavailable.'}]);
  await assert.rejects(generateImage({prompt:'x',ownerCheck(){}},none.connect),{code:'image_unavailable'});assert.equal(none.closed(),1);
  const notPng=fakeCodex([{...picture,result:Buffer.from('plain text, not a picture').toString('base64')}]);
  await assert.rejects(generateImage({prompt:'x',ownerCheck(){}},notPng.connect),{code:'image_unavailable'});
  const limited=fakeCodex([],{turn:{status:'failed',error:{message:'usageLimitExceeded'}}});
  await assert.rejects(generateImage({prompt:'x',ownerCheck(){}},limited.connect),{code:'usage_limit'});
  const free=fakeCodex([picture],{account:{type:'chatgpt',email:'owner@example.test',planType:'free'}});
  await assert.rejects(generateImage({prompt:'x',ownerCheck(){}},free.connect),{code:'plan_required'});
  assert.equal(free.calls.some(([method])=>method==='turn/start'),false);
});

test('the studio accepts a subscription picture and uses the subscription unasked only when the launcher offers it',()=>{
  const {OfficeVisualAssets:assets,OfficeProjectVisuals:visuals}=globalThis;
  assert.equal(assets.validSlots([{...slot,cutout:true}],['대표 메뉴']),true);
  assert.equal(assets.validSlots([slot],['대표 메뉴']),true);
  assert.equal(assets.validSlots([{...slot,cutout:'yes'}],['대표 메뉴']),false);
  const file={assetId:'bean-bag',stage:'visual-asset',alt:'원두 봉투',provider:'codex',model:'chatgpt-image',dataUrl:'data:image/png;base64,'+png.toString('base64')};
  assert.equal(assets.validFile(file,'bean-bag'),true);
  assert.equal(assets.validFile({...file,model:'gpt-image-2'},'bean-bag'),false);
  assert.equal(visuals.modelId('codex'),'chatgpt-image');assert.equal(visuals.modelId('openai'),'gpt-image-2');
  const launcher={visualAssetsVersion:1,subscriptionImageVersion:1};
  assert.equal(visuals.available(launcher,'codex'),true);
  assert.deepEqual(visuals.automatic(launcher),{provider:'codex',limit:6,remaining:6,auto:true});
  assert.equal(visuals.automatic({visualAssetsVersion:1,subscriptionImageVersion:0,imageGenerationAvailable:true}),null);
  assert.equal(visuals.validDefaults({provider:'codex',limit:6,mock:false}),true);
});
