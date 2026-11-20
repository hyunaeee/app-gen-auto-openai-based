import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const browser={window:{}};
const script=await readFile(new URL('../dist/model-usage.js',import.meta.url),'utf8');
runInNewContext(script,browser);
const usage=browser.window.OfficeModelUsage;
test('standard credit equivalents separate cached input and ignore unavailable telemetry',()=>{
  assert.equal(usage.creditValue('gpt-6.2-astra',10000,2000,3000),4.62);
  assert.equal(usage.creditValue('gpt-6.2-sol',10000,2000,3000),1.155);
  assert.equal(usage.creditValue('gpt-6.2-sol',1000,2000,500),null);
  assert.equal(usage.creditValue('gpt-6.2-sol',1000,null,500),null);
  assert.equal(usage.creditValue('unknown',1,0,1),null);
  const p={},receipt={id:'turn-1',model:'gpt-6.2-sol',elapsedMs:70000,inputTokens:10000,cachedInputTokens:2000,outputTokens:3000,totalTokens:13000};
  usage.record(p,'build',receipt);usage.record(p,'build',receipt);
  assert.equal(p.modelUsage.length,1);assert.equal(p.modelUsage[0].credits,1.155);
  usage.record(p,'build',{...receipt,id:'turn-2',outputTokens:null});
  assert.equal(p.modelUsage[1].credits,null);
});
test('forecast accounts for approval rounds, scope, and actual calls from this workspace',()=>{
  const simple=usage.forecast('책 모음','auto',[]);
  assert.ok(usage.forecast('책 모음','guided',[]).creditHigh>simple.creditHigh);
  assert.ok(usage.forecast('협업 화면','auto',[]).minutesHigh>simple.minutesHigh);
  const project={};
  for(let i=0;i<3;i++)usage.record(project,'plan',{id:String(i),model:'gpt-6.2-astra',elapsedMs:360000,inputTokens:5000,cachedInputTokens:0,outputTokens:6000,totalTokens:11000});
  assert.equal(usage.forecast('책 모음','auto',[project]).calibrated,1);
  assert.equal(usage.forecast('책 모음','auto',[]).calibrated,0);
  assert.doesNotMatch(usage.preflight(false,'','auto',[]),/Astra|Sol/);
});
