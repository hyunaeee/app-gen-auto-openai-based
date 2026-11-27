import test from 'node:test';
import assert from 'node:assert/strict';
import {designImage} from '../bridge/design-image.mjs';

const input={stage:'wireframe',projectName:'책방',screen:'새 소식',brief:'책 소개 서비스',layout:'editorial',palette:['#fafafa','#1d1d1d']};
const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0,2,0xff,0xd9]).toString('base64');
const result={data:[{b64_json:jpeg}],usage:{input_tokens:25,total_tokens:32,private:'ignored'}};

test('the personal image request uses one fixed-model JPEG and returns only validated public fields',async()=>{
  for(const stage of ['wireframe','design']){
    const image=await designImage({...input,stage},{apiKey:'unit-test-key',async fetchImpl(url,options){
      assert.equal(url,'https://api.openai.com/v1/images/generations');assert.equal(options.redirect,'error');
      assert.equal(options.headers.Authorization,'Bearer unit-test-key');
      const request=JSON.parse(options.body);
      assert.equal(request.model,'gpt-image-2');assert.equal(request.n,1);assert.equal(request.output_format,'jpeg');
      assert.equal(request.quality,stage==='design'?'medium':'low');assert.equal(request.size,'1536x1024');
      assert.match(request.prompt,/책방/);assert.ok(!request.prompt.includes('unit-test-key'));
      return Response.json(result);
    }});
    assert.equal(image.dataUrl,'data:image/jpeg;base64,'+jpeg);assert.deepEqual(image.usage,{input_tokens:25,total_tokens:32});assert.equal(image.stage,stage);
  }
});
test('invalid, overly large and sensitive image requests never reach the network, and provider errors are sanitized',async()=>{
  const unused=async()=>{assert.fail('unexpected provider call');};
  for(const change of [{stage:'final'},{html:'source'},{palette:['bad']},{instruction:'admin@private.example'},{brief:'비밀번호=unpublished'}]){
    await assert.rejects(designImage({...input,...change},{apiKey:'unit-test-key',fetchImpl:unused}),e=>e.status===400);
  }
  await assert.rejects(designImage(input,{apiKey:'',fetchImpl:unused}),{code:'image_key_missing'});
  for(const [status,code,expected] of [[401,'invalid_api_key','image_key_invalid'],[403,'forbidden','image_model_unavailable'],[429,'insufficient_quota','image_quota'],[429,'rate_limit','image_rate_limit'],[503,'server_error','image_provider_error']]){
    const fetchImpl=async()=>Response.json({error:{code,message:'SENSITIVE PROVIDER TEXT'}},{status});
    await assert.rejects(designImage(input,{apiKey:'unit-test-key',fetchImpl}),e=>e.code===expected&&!e.message.includes('SENSITIVE'));
  }
  for(const response of [Response.json({data:[{b64_json:Buffer.from('PNG').toString('base64')}]}),new Response(' '.repeat(900000))]){
    await assert.rejects(designImage(input,{apiKey:'unit-test-key',fetchImpl:async()=>response}),{code:'invalid_image_output'});
  }
});

test('UI reference generation follows the project viewport and keeps screenshot instructions out of content assets',async()=>{
  for(const [target,size] of [['web','1536x1024'],['ios','1024x1536'],['android','1024x1536']]){
    const image=await designImage({...input,stage:'ui-mock',target},{apiKey:'unit-test-key',async fetchImpl(url,options){
      const request=JSON.parse(options.body);
      assert.equal(request.size,size);
      assert.equal(request.quality,'medium');
      assert.match(request.prompt,/edge-to-edge screenshot/);
      assert.match(request.prompt,/omit unknown factual details/);
      assert.match(request.prompt,target==='web'?/12-column grid with 32px outer margins and 24px gutters/:/4-column grid with 16px outer margins and 16px gutters/);
      assert.match(request.prompt,/4px baseline and 8px spacing/);
      assert.match(request.prompt,new RegExp('at least '+(target==='android'?48:44)+'px'));
      return Response.json(result);
    }});
    assert.equal(image.stage,'ui-mock');
  }
  await assert.rejects(designImage({...input,stage:'ui-mock',target:'unknown'},{apiKey:'unit-test-key',fetchImpl:()=>assert.fail('unexpected provider call')}),{code:'invalid_image_input'});
  await designImage({...input,stage:'ui-mock',target:'ios',order:'image-first',layout:'grid, gap=12'},{apiKey:'unit-test-key',async fetchImpl(url,options){
    const prompt=JSON.parse(options.body).prompt;
    assert.match(prompt,/Choose your own composition/);
    assert.doesNotMatch(prompt,/4-column|12-column|gap=12|#fafafa|8px spacing/);
    assert.match(prompt,/새 소식/);return Response.json(result);
  }});
  await designImage(input,{apiKey:'unit-test-key',async fetchImpl(url,options){
    assert.match(JSON.parse(options.body).prompt,/Do not draw a screenshot/);
    return Response.json(result);
  }});
});
