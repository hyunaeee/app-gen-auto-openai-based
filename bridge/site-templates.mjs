// Open-source website templates used as the starting point for a site's layout and motion.
// The catalog (site-templates.json) is written by launcher/import-site-templates.mjs; every entry is MIT licensed
// and pinned to a commit, so the same request always reads the same source.
import {readFileSync} from 'node:fs';
const catalog=JSON.parse(readFileSync(new URL('./site-templates.json',import.meta.url),'utf8'));
const maxSource=400000, maxReference=180000;
const text=value=>typeof value==='string'?value.normalize('NFKC').toLowerCase():'';
const sourceUrl=row=>'https://github.com/'+catalog.owner+'/'+row.repo;
const marker='mo-site-template';

export function pickTemplate(input={}){
  if(input.target&&input.target!=='web')return null;
  const spec=input.spec||{};
  const words=[input.brief,...Object.values(input.answers||{}),spec.name,spec.description,...(Array.isArray(spec.features)?spec.features:[])].map(text).join(' ');
  let best=null,high=0;
  for(const row of catalog.templates){
    // A longer matching word says more about the business than a short one.
    const score=row.terms.reduce((sum,term)=>sum+(words.includes(term.toLowerCase())?1+Math.min(term.length,6)/6:0),0);
    if(score>high){best=row;high=score;}
  }
  return best&&{id:best.id,repo:best.repo,sha:best.sha,source:sourceUrl(best),license:catalog.license};
}

// Whether a web request asks for a page that introduces something, judged from the request text alone
// so that planning, building and review always reach the same answer.
const siteWords=['소개','홈페이지','웹사이트','사이트','랜딩','홍보','안내 페이지','브랜드 페이지','포트폴리오','website','landing','homepage'];
const toolWords=['대시보드','관리자','관리 도구','계산기','게임','편집기','에디터','dashboard','admin','calculator','editor'];
export function isSitePage(input={}){
  if(input.target!=='web')return false;
  const words=text(input.brief);
  if(toolWords.some(word=>words.includes(word)))return false;
  return siteWords.some(word=>words.includes(word))||Boolean(pickTemplate({brief:input.brief,target:'web'}));
}

// Keeps the structure, styles and motion; drops what the finished site may not load or reuse:
// photos (Unsplash licence, not MIT), web fonts, social previews and anything fetched from another host.
export function referenceSource(html){
  let out=String(html)
    .replace(/<!--[\s\S]*?-->/g,'')
    .replace(/<meta\b[^>]*(?:property=|name="(?:twitter:|description|generator|theme-color))[^>]*>\s*/gi,'')
    .replace(/<link\b[^>]*>\s*/gi,'')
    .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>\s*/gi,'')
    .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\s*/gi,'')
    .replace(/@font-face\s*\{[^}]*\}\s*/gi,'')
    .replace(/\s(?:srcset|sizes)="[^"]*"/gi,'')
    .replace(/url\((["']?)https?:\/\/[^)]*\1\)/gi,'none')
    .replace(/(["'])https?:\/\/[^"'\s]*\1/gi,'$1#$1')
    .replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi,'')
    .replace(/[ \t]+\n/g,'\n').replace(/\n{2,}/g,'\n');
  return out.length>maxReference?out.slice(0,maxReference):out;
}

const cache=new Map();
export async function loadTemplate(picked,{signal,fetcher=globalThis.fetch}={}){
  if(!picked||!/^[0-9a-f]{40}$/.test(picked.sha)||!/^[a-z0-9-]+$/.test(picked.repo))return null;
  if(cache.has(picked.sha))return cache.get(picked.sha);
  // The unit tests never reach the network.
  if(fetcher===globalThis.fetch&&process.env.NODE_TEST_CONTEXT)return null;
  try{
    const timeout=AbortSignal.timeout(12000);
    const response=await fetcher('https://raw.githubusercontent.com/'+catalog.owner+'/'+picked.repo+'/'+picked.sha+'/index.html',{redirect:'error',signal:signal?AbortSignal.any([timeout,signal]):timeout});
    if(!response.ok)return null;
    const body=await response.text();
    if(body.length>maxSource||!/^\s*<!doctype html/i.test(body))return null;
    const html=referenceSource(body);
    if(cache.size>=8)cache.delete(cache.keys().next().value);
    cache.set(picked.sha,html);
    return html;
  }catch{return null;}
}

const permission='Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
const noticePattern=new RegExp('<script type="application/json" id="'+marker+'">[\\s\\S]*?</script>\\s*','i');
export const creditedTemplate=html=>{
  const found=noticePattern.exec(String(html||''));
  if(!found)return null;
  try{const id=JSON.parse(found[0].replace(/^<script[^>]*>|<\/script>\s*$/gi,'')).id;return catalog.templates.some(row=>row.id===id)?id:null;}catch{return null;}
};
// The MIT licence asks that its notice travel with copies, so the finished page carries it.
export function creditTemplate(html,id){
  const row=catalog.templates.find(entry=>entry.id===id);
  const bare=String(html).replace(noticePattern,'');
  if(!row)return bare;
  const notice='<script type="application/json" id="'+marker+'">'+JSON.stringify({id:row.id,name:'8B '+row.repo,source:sourceUrl(row),revision:row.sha,license:catalog.license,copyright:catalog.copyright,permission}).replace(/</g,'\\u003c')+'</script>';
  return bare.replace(/<\/head>/i,notice+'</head>');
}
export const templateCount=()=>catalog.templates.length;
