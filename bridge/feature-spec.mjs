const text={type:'string'};
const list=items=>({type:'array',items});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const methods=['api','feed','permitted-crawl','upload','manual','unresolved'];
const states=['sample','connection-needed','user-input','verified'];
const sampleRecord=object({name:text,detail:text,children:list(text)});
export const mobileJourneySchema=object({
  label:text,
  steps:list(object({action:{type:'string',enum:['click','fill','change','assertText','assertValue']},selector:text,value:text}))
});
export const mobileJourneyPlanBrief=[
  '모바일 앱에서는 spec.description에 누가 첫 실행에서 무엇을 해내려는지 적으세요. spec.userFlow는 새로 연 앱에서 그 목표를 한 번 달성하는 순서입니다.',
  '이 동선을 미리보기에서 재생할 spec.mobileJourney도 기획할 때 작성하세요. label에 과업 이름을 쓰고 steps에는 userFlow의 각 단계에 대응하는 조작을 같은 순서로 하나씩 넣으세요. 앱에서 누르는 항목·버튼은 click, 입력란은 fill, 선택란은 change입니다. 입력 후 확인 버튼을 누르면 userFlow에도 두 단계로 적으세요.',
  '각 selector는 그 조작에 쓸 실제 컨트롤의 고유한 #id입니다. # 뒤에는 영문자로 시작하는 영문자·숫자·밑줄·하이픈을 64자 이내로 씁니다. click의 value는 빈 문자열이고, 입력·선택의 value는 미리보기에서 쓸 고정된 예시 값입니다.',
  '마지막 단계에는 결과를 읽을 요소의 #id와 기대 문구 또는 값을 assertText 또는 assertValue로 지정하세요. 입력란에 방금 친 글자를 그대로 확인하는 대신 앞에서 고르거나 제출한 값이 결과 화면에 어떻게 반영됐는지 확인하세요.',
  '결과는 featureDetails의 합격 기준과 맞아야 합니다. 예시 데이터, 사용자가 넣은 값, 연결 대기 중인 기능은 dataSources와 화면 안내에서 구분하세요. 체험만 가능한 기능에서 서버 접수나 외부 전송 성공을 기대값으로 쓰지 마세요.'
].join(' ');
export const mobileJourneyBuildBrief=[
  'spec.mobileJourney는 기획에서 확정한 사용자 동선입니다. 처음 연 앱에서 steps를 순서대로 실행할 수 있게, 해당 화면에서 보이는 실제 버튼·입력란·결과에 지정한 id를 붙이세요. 버튼·입력란의 표시 이름은 spec.userFlow의 같은 순번에 있는 trigger.label을 따르세요.',
  '첫 동작으로 바뀐 선택과 입력이 마지막 결과에 반영되어야 합니다. 예시 값만 맞춘 분기나 숨은 검사용 요소를 추가하지 마세요. 기능별 acceptanceTests와 별개로 작업실이 이 동선을 처음부터 직접 실행합니다. 디자인과 수리 단계에서도 이 조작과 id를 유지하세요.'
].join(' ');

export function cleanMobileJourney(journey,flow,fail){
  if(!Array.isArray(flow)||flow.length<2||flow.length>6||!Array.isArray(journey?.steps)||journey.steps.length!==flow.length)throw fail();
  if(typeof journey.label!=='string'||!journey.label.trim()||journey.label.length>120)throw fail();
  const actions={item:['click'],button:['click'],field:['fill','change'],none:['assertText','assertValue']};
  const steps=journey.steps.map((step,index)=>{
    const kind=flow[index].trigger?.kind;
    if(!Object.hasOwn(actions,kind)||!actions[kind].includes(step?.action))throw fail();
    if(typeof step.selector!=='string'||!/^#[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(step.selector))throw fail();
    if(typeof step.value!=='string'||step.value.length>400||(step.action==='click'?step.value!=='':!step.value.trim()))throw fail();
    return {action:step.action,selector:step.selector,value:step.value};
  });
  return {label:journey.label.trim(),steps};
}
export const sampleSchema=object({reason:text,collections:list(object({id:text,screen:text,kind:{type:'string',enum:['list','detail','related']},saved:{type:'string',enum:['none','records','children']},records:list(sampleRecord)}))});
export const samplePlanBrief='spec.sampleData.collections에는 서로 다른 예시가 필요한 주요 데이터 목록을 화면별로 적으세요. 목록마다 짧은 영문 소문자 id, 정확한 화면명, 서로 다른 가상의 records 3~12개(보통 3개)를 만드세요. 각 record의 name은 실제로 표시할 제목, detail은 그 항목에만 있는 구분 정보입니다. 단순 목록은 kind=list, 항목별 상세는 detail, 부모 선택에 따라 자식 목록이 바뀌면 related입니다. related는 모든 부모에 서로 다른 자식 이름을 children 2~12개씩 넣습니다. 다른 종류는 children=[]입니다. 보관함이 있으면 무엇을 보관하는지 saved=records 또는 children, 없으면 none. 예시 책방 3곳이면 각 책방에 다른 책을 적어도 2권씩 두세요. 한 카드 안의 장식 배지만 늘리지 마세요. 개인정보·실제 API/수집 결과와 예시를 구분하세요. 사용자가 요청에 직접 적어 준 메뉴·가격·상품·일정·연락처는 예시가 아니라 실제 내용입니다. 이런 목록은 collections에 넣지 말고 적힌 그대로 화면에 쓰세요. 사용자 기록이나 업로드 목록을 체험하는 예시는 분리된 예시 모드에서만 제공하고 실제 보관함은 비워 두세요. 실데이터만 요청했거나 단일 대상 계산·도구 등 목록 예시가 무의미하면 collections=[]로 두고 reason에 구체적 이유를 적으세요. 예시 목록을 만드는 경우도 reason에 실제로 무엇을 시험할지 짧게 쓰세요. 실제 사진이 필요하지 않은 항목은 고유한 텍스트 행으로 디자인해도 됩니다.';
export const sampleBuildBrief='기획한 spec.sampleData.collections의 실제 레코드를 그대로 앱에 연결하세요. 가상 자료는 화면에서 예시라고 표시하고 실제 입력·수집 결과와 분리하세요. 먼저 빈 개인 데이터로 시작하는 앱은 예시 보기에서만 테스트 자료를 여세요. 다음 data 속성은 이용자가 실제로 보는 버튼·목록에 붙입니다. 숨긴 검사용 요소나 가짜 버튼을 만들지 마세요. C는 collection.id, K는 C에 하이픈과 1부터 시작하는 레코드 순번을 붙인 값(shops-1), J는 K에 하이픈과 자식 순번을 붙인 값(shops-1-1)입니다. 목록 컨테이너 data-mo-sample-list=C, 화면에 보이는 예시 안내 data-mo-sample-notice=C, 실제 각 행 data-mo-sample-record=K. 목록이 다른 화면 또는 예시 모드에 있으면 그곳으로 가는 실제 탐색과 상세에서 돌아오는 버튼에 data-mo-sample-nav=C를 붙이세요(여러 목적지는 공백으로 구분). list는 행에 name·detail 표시. detail/related는 행의 클릭할 버튼에 data-mo-sample-select=K를 붙이고, 그 행을 누르면 name과 고유한 detail을 표시하는 data-mo-sample-detail=K 영역을 여세요. related는 그 상세 안에 해당 부모의 자식만 표시하고 각 자식 행에 data-mo-sample-child=J. 각 레코드의 이름과 detail, 자식 이름은 기획안 원문 그대로 실제 읽히는 글자로 씁니다. saved가 none이면 저장 기능용 표식은 생략하세요. records 또는 children이면 해당 상세나 행에서 보이는 담기 버튼에 data-mo-sample-save=K 또는 J를 붙이세요. 비어 있는 개인 보관함으로 이동하는 실제 탐색 data-mo-sample-nav="C-saved", 보관함 컨테이너 data-mo-sample-shelf="C-saved", 보관한 행 data-mo-sample-saved=K 또는 J, 개별 해제 버튼 data-mo-sample-remove=같은 키, 마지막 항목을 지웠을 때 보이는 안내 data-mo-sample-empty=C. 독립 검수는 서로 다른 두 항목을 담은 뒤 하나씩 지우고 남은 항목과 빈 상태를 확인합니다. 검수용 코드로만 보이는 데이터를 만들지 마세요.';
export const detailSchema={
  featureDetails:list(object({name:text,screen:text,actor:text,action:text,precondition:text,outcome:text,acceptance:list(text),sourceIds:list(text)})),
  dataSources:list(object({id:text,name:text,url:text,method:{type:'string',enum:methods},fields:list(text),policy:text,refresh:text,dedup:text,validation:text,fallback:text,status:{type:'string',enum:states}}))
};
export const planningBrief='spec.featureDetails에는 spec.features의 각 기능 이름을 그대로 한 번씩 넣으세요. 실제 화면(screen), 누가(actor) 무엇을 하는지(action), 전제 조건(precondition), 상태 변화(outcome), 관찰 가능한 합격 기준(acceptance 1~3개)을 각각 구체화하세요. 데이터 연동이나 수집이 필요한 기능에는 sourceIds로 spec.dataSources의 짧은 영문 id를 연결하세요. 각 소스에는 실제 제공처 또는 미정인 출처, 확인 가능한 공식 URL(모르면 빈 문자열), 수집 방법, 필드명, 이용약관·접근 허용/robots 확인 과제(policy), 갱신 주기(refresh), 중복 판정(dedup), 유효성 검사(validation), 실패 시 화면과 재시도(fallback)를 적으세요. 원문 데이터를 조회했다고 단정하지 마세요. api와 feed를 우선하고 permitted-crawl은 대상과 허용 범위가 확인된 경우에만 계획하세요. 미정이면 unresolved로 두세요. 실제 외부 커넥터 증거가 없으므로 status는 샘플이면 sample, 연동 대기면 connection-needed, 업로드·직접 입력이면 user-input입니다. 데이터 소스가 필요 없는 프로젝트는 dataSources와 sourceIds를 빈 배열로 작성하세요. 기능 3~5개, 연결 소스 0~6개로 구체화하세요. 결과물은 서버 없이 한 기기에서 실행되는 앱입니다. 사용자가 서버, 계정, 결제, 다른 사람과의 공유, 외부 데이터 연동을 직접 요청하지 않았다면 사용자가 입력한 내용은 그 기기에 저장하는 방식으로 기획하세요. 요청에 없는 접수 서버, 운영자·관리자 절차, 접수번호 대조, 외부 접수처를 새로 만들지 말고 dataSources와 sourceIds는 빈 배열로 두세요. iOS·Android 앱으로 요청받아도 결과물은 웹 기술로 만든 한 파일이라 기기 설정(주 시작 요일, 지역, 글자 크기), 알림, 건강 데이터, 위젯을 읽을 수 없습니다. 사용자가 직접 요청하지 않았다면 이런 기기 값에 의존하는 기준을 기획하지 말고, 앱 안에서 정한 기준(예: 한 주는 월요일에 시작)을 쓰세요. 미리보기와 검수 환경에서는 기기 저장소가 차단되며, 그때 앱은 이번 실행 동안 메모리에 보관하며 정상 동작해야 합니다. 저장소가 차단되면 동작을 거부하거나 실패로 처리하라는 합격 기준은 쓰지 마세요.';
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
