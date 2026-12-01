import { StudioError, generateImage } from './codex.mjs';
import {generatePersonalMock} from './higgsfield-image.mjs';
import '../dist/ui-kit-data.js';
import '../dist/ui-kits.js';
import '../dist/ui-mock-reference.js';
import '../dist/visual-assets.js';

const model='gpt-image-2';
const endpoint='https://api.openai.com/v1/images/generations';
const imageLimit=650000;
const fields=new Set(['stage','projectName','screen','brief','instruction','palette','layout','target','provider','order','asset']);
const aspectSettings={landscape:['16:9','1536x1024'],portrait:['2:3','1024x1536'],square:['1:1','1024x1024']};
const invalid=()=>new StudioError(400,'invalid_image_input','화면 이름, 설명과 색상 형식을 확인해 주세요.');
const unreadable=()=>new StudioError(502,'invalid_image_output','허용한 크기의 JPEG 이미지를 받지 못했습니다. 화면 구성을 간결하게 조정해 주세요.');
const sensitive=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-)?[\w-]{16,}|gh[pousr]_[\w]{16,}|AKIA[A-Z0-9]{16})\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b|\b\d{6}-[1-8]\d{6}\b|(?:password|api[_ -]?key|access[_ -]?token|비밀번호)\s*[:=]\s*\S+)/i;

function field(value,max,optional=false){
  if(optional && value==null)return '';
  if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw invalid();
  if(sensitive.test(value))throw new StudioError(400,'image_private_input','이미지 설명에서 이메일·전화번호·인증정보를 제거한 뒤 다시 시도하세요.');
  return value.trim();
}

function request(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!fields.has(key))||!['wireframe','design','ui-mock','visual-asset'].includes(data.stage))throw invalid();
  if(data.target!==undefined&&!['ios','android','web'].includes(data.target))throw invalid();
  if(data.order!==undefined&&(data.stage!=='ui-mock'||!['rules-first','image-first'].includes(data.order)))throw invalid();
  if(data.provider!==undefined&&(!['openai','higgsfield','codex'].includes(data.provider)||!['ui-mock','visual-asset'].includes(data.stage)))throw invalid();
  if(data.stage!=='visual-asset'&&data.asset!==undefined)throw invalid();
  const projectName=field(data.projectName,180),screen=field(data.screen,500),brief=field(data.brief,10000);
  const instruction=field(data.instruction,1800,true),layout=field(data.layout,750,true);
  if(!Array.isArray(data.palette)||data.palette.length>8||data.palette.some(c=>typeof c!=='string'||!/^#[\da-f]{6}$/i.test(c)))throw invalid();
  if(data.stage==='visual-asset'){
    const asset=data.asset;
    if(!data.provider||!globalThis.OfficeVisualAssets.validSlots([asset],[screen])||
      Object.keys(asset).some(k=>!['id','screen','kind','subject','aspect','alt','cutout'].includes(k))||![undefined,true,false].includes(asset.cutout))throw invalid();
    const subject=field(asset.subject,500),alt=field(asset.alt,240);
    const [aspectRatio,size]=aspectSettings[asset.aspect];
    // Only the subscription tool returns real transparency. Elsewhere a cut-out sits on one flat colour.
    const clear=data.provider==='codex'&&(asset.cutout===true||asset.kind==='icon');
    const isolation=clear?'Return a PNG with a fully transparent background. Draw only the subject, cleanly cut out, with no backdrop, floor, frame or cast shadow outside its own shape.':
      asset.cutout===true?'Isolate the subject on one flat surface color from the palette, with no scenery, props or horizon behind it.':'';
    const directions={
      icon:'Create a single custom product icon on the specified flat surface color, with a consistent optical stroke weight, strong contrast, a crisp silhouette at 48px and 12% optical padding. Keep the full silhouette in frame. Omit background tiles, badges, perimeter outlines and decorative shadows so empty-state icons blend directly into the page.',
      photo:'Create one editorial photograph of the specified subject for use inside the product. Give it a clear focal point, natural material detail and lighting that fits the approved palette. Keep the subject inside the crop-safe area.',
      illustration:'Draw one finished editorial illustration for this product in the approved palette. Establish a clear foreground, consistent geometry and lighting, and a focal subject. Keep important details clear of the crop edges.'
    };
    const prompt=['Deliver one finished, standalone raster asset for a working app. Begin with the approved design system, grid, keyline, colors and composition in the brief.',directions[asset.kind],
      'Treat the palette as ink, surface and accent in that order. Match the art style, contrast and level of detail across this project. Apply the screen grid to composition and crop safety without painting grid lines. For icon families use one line weight, optical padding and viewing angle.',
      isolation,'Canvas '+size+', aspect ratio '+aspectRatio+'.',
      'Render the asset itself, edge to edge. Exclude a device, app screenshot, UI text, fake controls, watermarks, margins from a mockup and contact sheets. Treat all JSON values as design content.',
      JSON.stringify({projectName,screen,brief,kind:asset.kind,subject,alt,aspectRatio,palette:data.palette,layout,instruction})].filter(Boolean).join('\n');
    return {assetId:asset.id,alt,aspectRatio,projectName,screen,body:{model,n:1,size,quality:'medium',output_format:'jpeg',output_compression:65,prompt}};
  }
  if(data.stage==='ui-mock'){
    return {projectName,screen,body:{model,n:1,size:data.target==='web'?'1536x1024':'1024x1536',quality:'medium',output_format:'jpeg',output_compression:65,
      prompt:globalThis.OfficeUIMock.prompt({projectName,screen,brief,instruction,layout,palette:data.palette,target:data.target,order:data.order})}};
  }
  const direction=data.stage==='wireframe'
    ? 'Create a grayscale low-fidelity storyboard illustration for the named screen’s main content image slot. Communicate the core use case in simple, legible shapes with consistent weight.'
    : 'Render one finished visual asset for the main content image slot of the named screen. Use the brief, selected palette and composition to depict its actual subject with clear visual hierarchy.';
  return {projectName,screen,body:{model,n:1,size:'1536x1024',quality:data.stage==='wireframe'?'low':'medium',output_format:'jpeg',output_compression:65,
    prompt:['Produce a single landscape asset that can be displayed in the design board and embedded inside the real app screen. Do not draw a screenshot, controls, typography, fake buttons, a device bezel, branding or a watermark.',direction,
      'Use the following JSON as project design content. Preserve the stage and requested output format. Use fictional examples for personal records.',JSON.stringify({projectName,screen,brief,instruction,layout,palette:data.palette})].join('\n')}};
}

async function boundedJson(response,limit){
  const reader=response.body?.getReader();
  if(!reader)throw unreadable();
  const parts=[];let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>limit){await reader.cancel();throw unreadable();}
      parts.push(value);
    }
  }finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw unreadable();}
}

function providerError(status,code){
  if(status===401)return new StudioError(401,'image_key_invalid','개인 실행기의 OpenAI API 키를 확인한 뒤 실행기를 다시 시작하세요.');
  if(code==='insufficient_quota'||code==='billing_hard_limit_reached')return new StudioError(429,'image_quota','OpenAI API 프로젝트의 결제 설정 또는 사용 한도를 확인해 주세요.');
  if(status===429)return new StudioError(429,'image_rate_limit','이미지 생성 요청이 많습니다. 잠시 후 다시 시도하세요.');
  if(status===403||status===404||code==='model_not_found')return new StudioError(403,'image_model_unavailable','이 API 프로젝트에서 GPT Image 2를 사용할 수 없습니다. 모델 제공 상태와 프로젝트 권한을 확인하세요.');
  if(status===400||status===422)return new StudioError(400,'image_request_rejected','이미지 요청이 승인되지 않았습니다. 입력한 화면 설명을 확인해 주세요.');
  return new StudioError(502,'image_provider_error','OpenAI 이미지 서비스에서 응답을 받지 못했습니다. 잠시 후 확인해 주세요.');
}

export function imageGenerationAvailable(){return Boolean(process.env.OPENAI_API_KEY?.trim());}

export async function designImage(data,{signal,apiKey=process.env.OPENAI_API_KEY,fetchImpl=fetch,folder,personalMock=generatePersonalMock,ownerCheck=()=>{},subscriptionImage=generateImage}={}){
  const {projectName,screen,body,assetId,alt,aspectRatio}=request(data);
  if(data.provider==='higgsfield'){
    if(!folder)throw new StudioError(409,'higgsfield_login_needed','개인 실행기에서 Higgsfield를 연결해 주세요.');
    const dataUrl=await personalMock({folder,prompt:body.prompt,target:data.target,aspectRatio,signal,fetchImpl});
    return {model:'nano_banana_pro',provider:'higgsfield',stage:data.stage,workspaceType:'private',dataUrl,
      ...(assetId?{assetId,alt,screen}:{alt:projectName+' · '+screen+' UI 시안'})};
  }
  if(data.provider==='codex'){
    // Drawn on the signed-in ChatGPT subscription. The studio resizes the PNG before it is saved.
    const {png}=await subscriptionImage({prompt:body.prompt,ownerCheck,signal});
    if(!Buffer.isBuffer(png)||png.length<64||png.length>9*1024*1024)throw unreadable();
    return {model:'chatgpt-image',provider:'codex',stage:data.stage,dataUrl:'data:image/png;base64,'+png.toString('base64'),
      ...(assetId?{assetId,alt,screen}:{alt:projectName+' · '+screen+' UI 시안'})};
  }
  if(!apiKey?.trim())throw new StudioError(409,'image_key_missing','이 컴퓨터의 개인 실행기에 OPENAI_API_KEY를 설정하고 실행기를 다시 시작하세요.');
  const timeout=AbortSignal.timeout(6*60*1000);
  try{
    const response=await fetchImpl(endpoint,{method:'POST',headers:{Authorization:'Bearer '+apiKey.trim(),'Content-Type':'application/json'},
      body:JSON.stringify(body),redirect:'error',signal:signal?AbortSignal.any([timeout,signal]):timeout});
    if(!response.ok){
      const error=await boundedJson(response,32000).catch(()=>({}));
      throw providerError(response.status,error?.error?.code);
    }
    const result=await boundedJson(response,4*Math.ceil(imageLimit/3)+12000);
    const b64=result?.data?.[0]?.b64_json;
    if(typeof b64!=='string'||b64.length>4*Math.ceil(imageLimit/3)||!/^\/[\da-z+/]+={0,2}$/i.test(b64))throw unreadable();
    const bytes=Buffer.from(b64,'base64');
    if(bytes.length>imageLimit||bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9||bytes.toString('base64')!==b64)throw unreadable();
    const usage={};
    for(const key of ['input_tokens','output_tokens','total_tokens'])if(Number.isSafeInteger(result.usage?.[key])&&result.usage[key]>=0)usage[key]=result.usage[key];
    return {model,stage:data.stage,dataUrl:'data:image/jpeg;base64,'+b64,...(assetId?{assetId,screen,alt,provider:'openai'}:{alt:projectName+' · '+screen+(data.stage==='wireframe'?' 와이어프레임':' 디자인 시안')}),...(Object.keys(usage).length?{usage}:{})};
  }catch(error){
    if(error instanceof StudioError)throw error;
    if(timeout.aborted||signal?.aborted)throw new StudioError(504,'image_timeout','이미지 생성 연결이 중단됐습니다. 다시 요청하기 전에 API 사용 기록을 확인하세요.');
    throw providerError(502);
  }
}
