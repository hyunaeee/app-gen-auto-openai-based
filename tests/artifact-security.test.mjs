import test from 'node:test';
import assert from 'node:assert/strict';
import {job} from '../bridge/jobs.mjs';
import '../dist/artifact-security.js';

const security=globalThis.OfficeArtifactSecurity;
const flagged=(html,js)=>security.risks(html,js).filter(check=>!check.ok).map(check=>check.label);
test('generated app checks distinguish direct unsafe handling from normal offline forms and documentation',()=>{
  assert.deepEqual(flagged('<form><label>이름</label></form>',
    'result.textContent = input.value; localStorage.setItem("draft", field.value); /* navigator.sendBeacon() */ const help="eval(input.value)";'),[]);
  assert.deepEqual(flagged('','target.innerHTML = escapeHtml(field.value);'),[]);
  assert.deepEqual(flagged('','result.innerHTML = field.value;'),['사용자 입력 처리']);
  assert.deepEqual(flagged('','const run = Function(event.target.value);'),['사용자 입력 처리']);
  assert.deepEqual(flagged('','sessionStorage.setItem("refresh_token", state.token);'),['브라우저 자격증명 보관']);
  assert.deepEqual(flagged('<button formaction="https://example.invalid/submit">보내기</button>',''),['폼 및 비콘 전송']);
  assert.deepEqual(flagged('','navigator.sendBeacon(endpoint, data);'),['폼 및 비콘 전송']);
});

test('the bridge masks recognized credentials in a legacy artifact and review fields before any model call',async()=>{
  const fake='ghp_'+'x'.repeat(36);
  const pem=['-----BEGIN PRIVATE KEY-----','a'.repeat(10),'-----END PRIVATE KEY-----'].join('\n');
  assert.equal(security.redact('abc '+pem+' def'),'abc [REDACTED_CREDENTIAL] def');
  const html='<html><head></head><body><main>'+fake+'</main></body></html>';
  const input={brief:'작업 메모 '+fake,target:'web',phase:'repair',html,checks:[{label:'소스 검사',ok:false,detail:fake}]};
  let called=false;
  await assert.rejects(job('build', input,{runModel:async({input:request})=>{
    called=true;const sent=JSON.stringify(request);
    assert.ok(!sent.includes(fake));assert.ok(request.html.includes('[REDACTED_CREDENTIAL]'));
    assert.ok(request.brief.includes('[REDACTED_CREDENTIAL]'));assert.ok(request.checks[0].detail==='[REDACTED_CREDENTIAL]');
    return {value:{html:'<!doctype html>'+html},usage:null};
  }}),error=>error.code==='artifact_credential'&&!error.message.includes(fake));
  assert.ok(called);
});
