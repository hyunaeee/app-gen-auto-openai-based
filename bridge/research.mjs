// Requests use a fixed first-party catalog. No project text or user-supplied URL is sent to these sites.
const catalogs={
  web:[
    ['Vercel CLI 배포','https://vercel.com/docs/cli/deploying-from-cli',/deploy|preview|production|vercel cli/i],
    ['Vercel 배포 접근 제어','https://vercel.com/docs/deployment-protection',/protection|access|authentication|deployment/i],
  ],
  ios:[
    ['App Store Connect 앱 제출','https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/',/review|submission|version|build/i],
    ['App Review Guidelines','https://developer.apple.com/app-store/review/guidelines/',/minimum functionality|privacy|app completeness|websites|review/i],
  ],
  android:[
    ['Play Console 앱 설정','https://support.google.com/googleplay/android-developer/answer/9859152',/release|app bundle|store listing|create an app/i],
    ['Android 앱 서명','https://developer.android.com/studio/publish/app-signing',/signing|app bundle|release|upload key/i],
  ],
};
// Published design guidance read before a design is built. The addresses are fixed here and never come from a project.
const designTopic=/layout|spacing|color|contrast|typograph|hierarch|motion|animat|feedback|button|card|list|navigation|touch|readab|visual|content|pattern/i;
const appleGuide=name=>'https://developer.apple.com/tutorials/data/design/human-interface-guidelines/'+name+'.json';
const designCatalogs={
  web:[
    ['web.dev · UI 패턴','https://web.dev/learn/design/ui-patterns',designTopic],
    ['web.dev · 타이포그래피','https://web.dev/learn/design/typography',designTopic],
    ['web.dev · 인터랙션','https://web.dev/learn/design/interaction',designTopic],
    ['web.dev · 애니메이션','https://web.dev/articles/animations-guide',designTopic],
  ],
  ios:[
    ['Apple Human Interface Guidelines · Layout',appleGuide('layout'),designTopic],
    ['Apple Human Interface Guidelines · Color',appleGuide('color'),designTopic],
    ['Apple Human Interface Guidelines · Motion',appleGuide('motion'),designTopic],
    ['Apple Human Interface Guidelines · Feedback',appleGuide('feedback'),designTopic],
  ],
  android:[
    ['Android 디자인 · 레이아웃 기초','https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-basics',designTopic],
    ['Android 디자인 · 콘텐츠 구조','https://developer.android.com/design/ui/mobile/guides/layout-and-content/content-structure',designTopic],
    ['Android 디자인 · 색','https://developer.android.com/design/ui/mobile/guides/styles/color',designTopic],
    ['web.dev · 인터랙션','https://web.dev/learn/design/interaction',designTopic],
  ],
};
// Apple publishes its guidelines as structured data. Each paragraph node carries its text in pieces.
function jsonParagraphs(raw){
  let data;try{data=JSON.parse(raw);}catch{return [];}
  const found=[];
  (function walk(node,depth){
    if(!node||typeof node!=='object'||depth>40||found.length>4000)return;
    if(Array.isArray(node)){for(const item of node)walk(item,depth+1);return;}
    if(node.type==='paragraph'&&Array.isArray(node.inlineContent)){
      found.push(node.inlineContent.map(part=>typeof part?.text==='string'?part.text:typeof part?.code==='string'?part.code:'').join('').replace(/\s+/g,' ').trim());
      return;
    }
    for(const value of Object.values(node))walk(value,depth+1);
  })(data,0);
  return found;
}
const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—'};
function visibleText(content){
  return content.replace(/<[^>]+>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(whole,e)=>{
    if(e[0]!=='#')return entities[e.toLowerCase()]||' ';
    const n=e[1]?.toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1));
    return n>0 && n<=0x10ffff?String.fromCodePoint(n):' ';
  }).replace(/\s+/g,' ').trim();
}
async function boundedBody(response){
  const reader=response.body?.getReader();if(!reader)return '';
  let bytes=0;const chunks=[];
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>3*1024*1024){await reader.cancel();return '';}chunks.push(value);}}
  finally{reader.releaseLock();}
  return Buffer.concat(chunks).toString('utf8');
}
async function fetchDocument([title,url,topic],brief,signal){
  let next=new URL(url),response;
  const timeout=AbortSignal.timeout(10000);
  const requestSignal=signal?AbortSignal.any([timeout,signal]):timeout;
  for(let i=0;i<4;i++){
    response=await fetch(next,{redirect:'manual',signal:requestSignal,headers:{Accept:url.endsWith('.json')?'application/json':'text/markdown, text/html;q=0.9','Accept-Language':'en-US,en;q=0.8'}});
    if(response.status<300||response.status>=400)break;
    const location=response.headers.get('location');await response.body?.cancel();if(!location)return null;
    const redirected=new URL(location,next);
    if(redirected.origin!==new URL(url).origin||redirected.username||redirected.password)return null;
    next=redirected;
  }
  const type=response?.headers.get('content-type')||'',structured=url.endsWith('.json')&&/application\/json/i.test(type);
  if(!response?.ok||!(structured||/(text\/html|text\/markdown|text\/plain)/i.test(type))){await response?.body?.cancel();return null;}
  const raw=await boundedBody(response);
  if(structured)return excerpted(jsonParagraphs(raw));
  if(!raw||/just a moment|verify you are human|access denied|robot check|enable javascript and cookies/i.test((raw.match(/<title[^>]*>(.*?)<\/title>/is)||[])[1]||''))return null;
  let paragraphs;
  if(/<html|<!doctype html/i.test(raw)){
    const html=raw.replace(/<(script|style|nav|aside|footer|noscript|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
    const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] || html;
    paragraphs=[...main.matchAll(/<(p|li|dd)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>visibleText(m[2]));
  } else paragraphs=raw.split(/\n\s*\n/).map(s=>visibleText(s.replace(/!\[[^\]]*\]\([^)]+\)/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/^[-#`\s]+/,'').replace(/[*`]/g,'')));
  return excerpted(paragraphs);
  function excerpted(paragraphs){
  const privacy=/개인정보|로그인|권한|인증|사용자 계정|데이터 보안|privacy|login|auth/i.test(brief);
  const ranked=paragraphs.filter(p=>p.length>=45&&p.length<=1700&&topic.test(p)&&!(/^[\W\d_]+$/.test(p))).map((p,i)=>({p,rank:(privacy&&/privacy|personal|authentication|permissions/i.test(p)?4:0)+(p.length>70?2:0)+(p.length<630?2:0)-i/10000})).sort((a,b)=>b.rank-a.rank);
  const excerpts=[...new Set(ranked.map(row=>row.p))].slice(0,5).map(p=>p.slice(0,530));
  if(excerpts.join(' ').length<100)return null;
  return {title,url,fetchedAt:new Date().toISOString(),excerpts};
  }
}

async function collect(items,brief,signal){
  const documents=await Promise.allSettled(items.map(item=>fetchDocument(item,brief,signal)));
  return documents.flatMap(result=>result.status==='fulfilled'&&result.value?[result.value]:[]);
}
export function lookup(target,brief,signal){return collect(catalogs[target],brief,signal);}
// No project text is sent or used to choose the pages. The platform alone selects them.
export function designLookup(target,signal){return collect(designCatalogs[target],'',signal);}

export function platformHosts(target){return new Set(catalogs[target].map(doc=>new URL(doc[1]).hostname));}

export function containsQuote(doc,evidence){
  if(typeof evidence!=='string'||evidence.trim().length<18||evidence.length>290)return false;
  const normalize=t=>t.normalize('NFKC').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim().toLowerCase();
  const match=normalize(evidence);return doc.excerpts.some(p=>normalize(p).includes(match));
}
