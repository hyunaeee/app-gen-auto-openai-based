const text={type:'string'};
const list=items=>({type:'array',items});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const methods=['api','feed','permitted-crawl','upload','manual','unresolved'];
const states=['sample','connection-needed','user-input'];
export const detailSchema={
  featureDetails:list(object({name:text,screen:text,actor:text,action:text,precondition:text,outcome:text,acceptance:list(text),sourceIds:list(text)})),
  dataSources:list(object({id:text,name:text,url:text,method:{type:'string',enum:methods},fields:list(text),policy:text,refresh:text,dedup:text,validation:text,fallback:text,status:{type:'string',enum:states}}))
};
export const planningBrief='spec.featureDetails에는 spec.features의 각 기능 이름을 그대로 한 번씩 넣으세요. 실제 화면(screen), 누가(actor) 무엇을 하는지(action), 전제 조건(precondition), 상태 변화(outcome), 관찰 가능한 합격 기준(acceptance 1~3개)을 각각 구체화하세요. 데이터 연동이나 수집이 필요한 기능에는 sourceIds로 spec.dataSources의 짧은 영문 id를 연결하세요. 각 소스에는 실제 제공처 또는 미정인 출처, 확인 가능한 공식 URL(모르면 빈 문자열), 수집 방법, 필드명, 이용약관·접근 허용/robots 확인 과제(policy), 갱신 주기(refresh), 중복 판정(dedup), 유효성 검사(validation), 실패 시 화면과 재시도(fallback)를 적으세요. 원문 데이터를 조회했다고 단정하지 마세요. api와 feed를 우선하고 permitted-crawl은 대상과 허용 범위가 확인된 경우에만 계획하세요. 미정이면 unresolved로 두세요. 실제 외부 커넥터 증거가 없으므로 status는 샘플이면 sample, 연동 대기면 connection-needed, 업로드·직접 입력이면 user-input입니다. 데이터 소스가 필요 없는 프로젝트는 dataSources와 sourceIds를 빈 배열로 작성하세요. 기능 3~5개, 연결 소스 0~6개로 구체화하세요.';
export const implementationBrief='spec.featureDetails의 기능별 상태 변화와 합격 기준을 구현·검수하고 sourceIds를 spec.dataSources와 대조하세요. 독립 실행 HTML에는 요청된 파일/사용자 입력 경로나 명확하게 표시된 예시 데이터만 사용하고, 외부 수집·검증이 필요한 곳에는 연동 대기 또는 예시 표시와 실패·빈 상태를 구현하세요. 실제 수집/동기화 완료라고 쓰지 마세요. 출시 검수에는 미연결 출처와 이용 조건 확인 등 남은 작업을 outstanding에 포함하세요.';

export function cleanFeatureSpec(value,core,fail,required=false){
  if(value.featureDetails==null&&value.dataSources==null&&!required)return {};
  const str=(s,max=300)=>{
    if(typeof s!=='string'||!s.trim()||s.length>max)throw fail();
    return s.trim();
  };
  const rows=(a,max)=>{if(!Array.isArray(a)||a.length>max)throw fail();return a;};
  const words=(a,max)=>rows(a,max).map(s=>str(s));
  const dataSources=rows(value.dataSources,6).map(s=>{
    if(!s||!methods.includes(s.method)||!states.includes(s.status)||typeof s.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(s.id))throw fail();
    if(typeof s.url!=='string'||s.url.length>500)throw fail();
    const url=s.url.trim();
    if(url){
      let source;try{source=new URL(url);}catch{throw fail();}
      if(source.protocol!=='https:'||source.username||source.password||[...source.searchParams.keys()].some(k=>/key|token|secret|password|signature|credential/i.test(k)))throw fail();
    }
    const local=['upload','manual'].includes(s.method);
    if(s.status==='user-input'&&!local)throw fail();
    const fields=words(s.fields,12);if(!fields.length)throw fail();
    return {id:s.id,name:str(s.name,130),url,method:s.method,fields,policy:str(s.policy,450),refresh:str(s.refresh),dedup:str(s.dedup),validation:str(s.validation),fallback:str(s.fallback,450),status:s.status};
  });
  const ids=new Set(dataSources.map(s=>s.id));if(ids.size!==dataSources.length)throw fail();
  const featureDetails=rows(value.featureDetails,20).map(f=>{
    if(!f||!core.features.includes(f.name)||!core.screens.includes(f.screen))throw fail();
    const acceptance=words(f.acceptance,4),sourceIds=words(f.sourceIds,6);
    if(!acceptance.length||sourceIds.some(id=>!ids.has(id)))throw fail();
    return {name:f.name,screen:f.screen,actor:str(f.actor,180),action:str(f.action,400),precondition:str(f.precondition,400),outcome:str(f.outcome,400),acceptance,sourceIds:[...new Set(sourceIds)]};
  });
  const names=new Set(featureDetails.map(f=>f.name));
  if(!featureDetails.length||names.size!==featureDetails.length||required&&core.features.some(f=>!names.has(f)))throw fail();
  if(dataSources.some(s=>!featureDetails.some(f=>f.sourceIds.includes(s.id))))throw fail();
  return {featureDetails,dataSources};
}
