import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const context=vm.createContext({crypto:webcrypto});
for(const file of ['team','specialists'])vm.runInContext(await readFile(new URL('../dist/'+file+'.js',import.meta.url),'utf8'),context);
const {OfficeSpecialists:S,OfficeTeam:T}=context;
const output={worker:'specialist',roleId:'sol',purpose:'보안 검토',deliverable:'입력 검수 기준',recommendations:['사용자 입력은 텍스트로 출력합니다.'],usage:{id:'unique'}};

test('persisted specialist requests resume the same ID and only completed advice is included in a handoff',async()=>{
  const project={id:'fixture',brief:'로그인 보안',stage:2},sol=S.find('sol');
  const calls=[],saved=[],recorded=[];
  let phase=0;
  const callbacks={input:p=>({brief:p.brief}),record:(p,k,u)=>recorded.push([k,u.id]),show:()=>{},save:async p=>saved.push(structuredClone(p)),api:async(name,input,id,resume,key)=>{
    calls.push({name,input,id,resume,key});
    if(!phase++)throw Object.assign(new Error('disconnected'),{transport:true});
    return output;
  }};
  await assert.rejects(S.run(project,2,sol,'보안 검토','auto',callbacks));
  assert.equal(project.specialistRuns[0].status,'pending');assert.equal(S.advice(project,2).length,0);
  const restored=structuredClone(saved.at(-1));
  await S.run(restored,2,sol,'보안 검토','auto',callbacks);
  assert.equal(calls[0].key,calls[1].key);assert.equal(calls[1].resume,true);
  assert.equal(S.advice(restored,2)[0].roleId,'sol');assert.equal(S.advice(restored,1).length,0);
  await S.run(restored,2,sol,'보안 검토','auto',callbacks);
  assert.equal(calls.length,2);assert.deepEqual(recorded,[['specialist','unique']]);
  const bad={...callbacks,api:async()=>({worker:'specialist',deliverable:'wrong role'})};
  await assert.rejects(S.run(restored,2,S.find('danbi'),'QA 검토','manual',bad));
  assert.equal(restored.specialistRuns[1].status,'failed');assert.equal(S.advice(restored,2).length,1);
  assert.equal(T.autoSpecialist(project,2).id,'sol');assert.equal(T.autoSpecialist({brief:'연필'},0),null);
});
