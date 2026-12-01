// Rebuild the two public reference projects through the same operations as Studio.
// Only these fixed examples are written. No owner session, model key or network is used.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {developmentRequest} from '../bridge/development.mjs';

const output=new URL('../docs/examples/',import.meta.url);
const cases=[
  ['pdf-rag','fullstack','PDF를 업로드하면 문서 내용을 분석하고 질문에 답변하며 답변의 근거 페이지를 표시하는 웹앱을 만들어줘.',true],
  ['issue-agent','agent','GitHub Issue를 분석하고 관련 코드를 탐색한 뒤 수정안을 생성하고 테스트하는 AI Agent를 만들어줘.',false]
];
const selected=process.argv.slice(2);
if(selected.some(name=>!cases.some(([id])=>id===name)))throw Error('Expected pdf-rag or issue-agent.');
const folder=await mkdtemp(join(tmpdir(),'mo-reference-'));
const owner={installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
const noModel=async()=>{throw Error('A reference test requested a live model.');};
try{
  await mkdir(output,{recursive:true});
  for(const [name,projectType,brief,expectedComplete] of cases){
    if(selected.length && !selected.includes(name))continue;
    const projectId=randomUUID(),receipts=[];
    let dev;
    const call=(action,extra={})=>developmentRequest(folder,owner,{projectId,action,version:dev?.version||0,mode:'auto',...extra},{coder:noModel,planner:noModel});
    for(const action of ['plan','approve','scaffold','verify','design','deliver']){
      ({development:dev}=await call(action,action==='plan'?{brief,projectType}:{}));
      receipts.push({action,next:dev.next,sourceVersion:dev.version});
      if(action==='verify')assert.equal(dev.check.status,'passed',JSON.stringify(dev.check.results));
    }
    const result=await call('archive'),bytes=Buffer.from(result.base64,'base64');
    assert.equal(result.verified,expectedComplete);
    assert.equal(dev.delivery.status,'passed');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),dev.delivery.archiveSha256);
    const filename=name+(result.verified?'':'-draft')+'.zip';
    await writeFile(new URL(filename,output),bytes);
    if(name==='issue-agent')await writeFile(new URL('../dist/assets/issue-agent.zip',import.meta.url),bytes);
    const receipt={projectType,brief,filename,verified:result.verified,version:result.version,sha256:result.sha256,
      steps:receipts,requirements:dev.releaseVerdict.features,events:dev.events,sourceTest:dev.check,deliveryTest:dev.delivery};
    await writeFile(new URL(name+'-receipt.json',output),JSON.stringify(receipt,null,2)+'\n');
    console.log(name,dev.next,result.sha256,result.verified?'verified':'integration required');
  }
}finally{await rm(folder,{recursive:true,force:true});}
