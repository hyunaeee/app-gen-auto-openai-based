(() => {
  'use strict';
  const kinds=['photo','illustration','icon'], aspects=['landscape','portrait','square'];
  const bounded=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
  const validId=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(id)&&!['constructor','prototype'].includes(id);
  function validSlots(slots,screens){
    if(!Array.isArray(slots)||slots.length>48||!Array.isArray(screens))return false;
    const ids=new Set();
    for(const slot of slots){
      if(!slot||!validId(slot.id)||ids.has(slot.id)||!screens.includes(slot.screen)||!bounded(slot.screen,500)||
        !kinds.includes(slot.kind)||!aspects.includes(slot.aspect)||!bounded(slot.subject,500)||!bounded(slot.alt,240)||
        slot.kind==='icon'&&slot.aspect!=='square'||![undefined,true,false].includes(slot.cutout))return false;
      ids.add(slot.id);
    }
    return true;
  }
  function webpDimensions(bytes){
    const ascii=(n,len)=>String.fromCharCode(...bytes.slice(n,n+len));
    if(ascii(0,4)!=='RIFF'||ascii(8,4)!=='WEBP'||bytes.length<30)return null;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(view.getUint32(4,true)+8!==bytes.length)return null;
    switch(ascii(12,4)){
      case 'VP8 ':return ascii(23,3)==='\x9d\x01\x2a'&&[view.getUint16(26,true)&0x3fff,view.getUint16(28,true)&0x3fff];
      case 'VP8L':{if(bytes[20]!==47)return null;const packed=view.getUint32(21,true);return [(packed&16383)+1,((packed>>>14)&16383)+1];}
      case 'VP8X':{const size=n=>1+bytes[n]+(bytes[n+1]<<8)+(bytes[n+2]<<16);return [size(24),size(27)];}
      default:return null;
    }
  }
  const checkedFiles=new WeakMap();
  function validFile(file,id){
    if(!file||!validId(id)||file.assetId!==id||file.stage!=='visual-asset'||!bounded(file.alt,240))return false;
    if(file.provider==='codex'?file.model!=='chatgpt-image':file.provider==='higgsfield'?file.model!=='nano_banana_pro'||file.workspaceType!=='private':
      file.provider!=='openai'||file.model!=='gpt-image-2')return false;
    const url=file.dataUrl;
    if(typeof url!=='string'||url.length>1_000_000)return false;
    const cached=checkedFiles.get(file);
    if(cached?.url===url)return cached.ok;
    let ok=false;
    try{
      const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
      if(m&&m[2].length%4===0){
        const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));
        const dimensions=m[1]==='webp'?webpDimensions(bytes):globalThis.OfficeUIMock?.dimensions(bytes,'image/'+m[1]);
        if(dimensions){
          const [w,h]=Array.isArray(dimensions)?dimensions:[dimensions.width,dimensions.height];
          ok=w>=32&&h>=32&&w<=8192&&h<=8192;
        }
      }
    }catch{}
    checkedFiles.set(file,{url,ok});return ok;
  }
  const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const attribute=/([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const tokens=/<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|template|noscript)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<\/?[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const empty=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  function process(html,slots,files,screens,write){
    const plans=new Map((slots||[]).map(s=>[s.id,s])),found=new Map(),unplanned=new Set(),stack=[];
    const result=html.replace(tokens,(tag,rawText)=>{
      if(rawText||tag.startsWith('<!--'))return tag;
      const opening=/^<(\/?)([\w:-]+)/.exec(tag),name=opening[2].toLowerCase();
      if(opening[1]){
        for(let i=stack.length-1;i>=0;i--)if(stack[i].name===name){stack.length=i;break;}
        return tag;
      }
      const attributes=tag.slice(opening[0].length,-1).replace(/\/\s*$/,'');
      const attrs=[...attributes.matchAll(attribute)];
      const get=key=>{const a=attrs.find(m=>m[1].toLowerCase()===key);return a?(a[2]??a[3]??a[4]??''):null;};
      const screen=get('data-office-screen')??stack.at(-1)?.screen;
      if(!empty.has(name)&&!tag.endsWith('/>'))stack.push({name,screen});
      if(name!=='img'){
        if(write&&(name==='body'||get('data-office-screen')!==null)&&get('data-mo-generated-art')===null)
          return tag.replace(/>$/,' data-mo-generated-art="1">');
        return tag;
      }
      const id=get('data-mo-asset'),plan=plans.get(id);
      if(!plan){
        if(id!==null||get('data-mo-user-media')===null||get('src')||get('srcset'))unplanned.add(id||'<img>');
        return tag;
      }
      const usage=found.get(id)||new Set();usage.add(screen);found.set(id,usage);
      if(!write)return tag;
      const file=Object.hasOwn(files||{},id)?files[id]:null,ready=validFile(file,id);
      // Keep dimensions, classes and decoded HTML attribute spellings. Never let
      // an alternate source or an inline handler replace the approved pixels.
      const keep=attrs.filter(a=>!/^(?:src|srcset|alt|data-mo-asset-kind|on.*)$/i.test(a[1])).map(a=>a[0]);
      keep.push('alt="'+escape(plan.alt)+'"','data-mo-asset-kind="'+plan.kind+'"');
      if(ready)keep.push('src="'+file.dataUrl+'"');
      return '<img '+keep.join(' ')+'>';
    });
    return {html:result,missingSlots:[...plans.keys()].filter(id=>!found.has(id)),missingFiles:[...plans.keys()].filter(id=>!validFile(files?.[id],id)),
      wrongScreen:[...found].filter(([id,uses])=>screens&&!uses.has(String(screens.indexOf(plans.get(id).screen)))).map(([id])=>id),
      unplanned:[...unplanned]};
  }
  function decorate(html,slots,files){
    if(typeof html!=='string'||!Array.isArray(slots))return html;
    return process(html,slots,files,null,true).html;
  }
  function audit(html,slots,files,screens){
    const {missingSlots,missingFiles,wrongScreen,unplanned}=process(html,slots,files,screens,false);
    return {missingSlots,missingFiles,wrongScreen,unplanned};
  }
  // This substitution is limited to the model request. The artifact used by
  // browser checks, backups, previews and exports retains the original bytes.
  async function modelRequest(send,kind,input,...args){
    const html=input?.html;
    if(typeof html!=='string'||html.length<65536)return send(kind,input,...args);
    const raster=/data:image\/(?:jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}/gi;
    const images=new Map(),byRef=new Map();
    for(const match of html.matchAll(raster)){
      const url=match[0];
      if(images.has(url))continue;
      // Do not turn arbitrary strings with a data: prefix into cached media.
      let header;
      try{header=atob(url.slice(url.indexOf(',')+1,url.indexOf(',')+33));}catch{continue;}
      const mime=url.slice(11,url.indexOf(';')).toLowerCase();
      const recognized={jpeg:header.startsWith('\xff\xd8\xff'),png:header.startsWith('\x89PNG\r\n\x1a\n'),
        webp:header.startsWith('RIFF')&&header.slice(8,12)==='WEBP',gif:/^GIF8[79]a/.test(header),
        avif:header.slice(4,8)==='ftyp'&&/avif|avis/.test(header.slice(8))};
      if(!recognized[mime])continue;
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));
      const ref='mo-raster:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      images.set(url,ref);byRef.set(ref,url);
    }
    if(!images.size)return send(kind,input,...args);
    const packed=html.replace(raster,url=>images.get(url)||url);
    const result=await send(kind,{...input,html:packed},...args);
    if(kind!=='build'||typeof result?.html!=='string')return result;
    const marker=/mo-raster:[A-Za-z0-9_-]*/g,used=new Set();
    let restoredLength=result.html.length;
    const incomplete=()=>Object.assign(Error('기존 그림을 복원할 수 없어 수정을 적용하지 않았습니다. 다시 시도해 주세요.'),{code:'embedded_artwork_missing'});
    for(const match of result.html.matchAll(marker)){
      const ref=match[0],url=byRef.get(ref);
      if(!url)throw incomplete();
      used.add(ref);restoredLength+=url.length-ref.length;
    }
    // Bound expansion before allocating the restored document. Existing large
    // artifacts may round-trip with up to the model's 400K source-edit budget.
    if(used.size!==byRef.size||restoredLength>Math.max(6*1024*1024,html.length+400000))throw incomplete();
    return {...result,html:result.html.replace(marker,ref=>byRef.get(ref))};
  }
  globalThis.OfficeVisualAssets={validSlots,validFile,webpDimensions,decorate,audit,modelRequest};
})();
