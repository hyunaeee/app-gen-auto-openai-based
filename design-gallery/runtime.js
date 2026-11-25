function installGallery(data){
  'use strict';
  const {repository,revision,entries,tokens,license}=data;
  const byId=new Map(entries.map(entry=>[entry.id,entry]));
  const root=repository+'/blob/'+revision+'/';
  const creditFile='licenses/design-gallery-LICENSE.txt';
  const publicEntries=new Map(entries.map(entry=>[entry.id,Object.freeze({
    id:entry.id,title:entry.title,name:entry.title,category:entry.category,pattern:entry.pattern,
    source:root+'demos/'+entry.id+'.html',preview:'https://hyunaeee.github.io/design-gallery/demos/'+entry.id+'.html',
    tokens:Object.keys(tokens[entry.tokenSet]||{}),license:'MIT',revision,layout:entry.layout
  })]));
  const get=id=>publicEntries.get(id);
  const list=()=>[...publicEntries.values()];
  const clean=s=>typeof s==='string'?s.normalize('NFKC').toLowerCase():'';
  function select(input={}){
    if(get(input.galleryReference))return get(input.galleryReference);
    const brief=clean(input.brief);
    const preferred=input.target==='android'||input.target==='ios'?'app':'web';
    const edits=Array.isArray(input.stageRequests)?input.stageRequests.filter(r=>r&&(!r.state||r.state==='applied')).map(r=>clean(r.text)).filter(Boolean):[];
    const answers=input.answers&&typeof input.answers==='object'?clean(Object.values(input.answers).join(' ')):'';
    function relevance(entry,text){
      return entry.terms.reduce((score,term)=>score+(text.includes(term)?2+Math.min(term.length,8):0),0);
    }
    function score(entry){
      let s=entry.category===preferred?2:0;
      if(entry.id===(preferred==='web'?'clean-template':'app-search'))s+=1;
      s+=relevance(entry,brief)*10+relevance(entry,answers)*12;
      // The latest edit that names a design domain takes precedence.
      for(let i=edits.length-1;i>=0;i--){
        const fit=relevance(entry,edits[i]);
        if(fit){s+=1000*(i+1)+fit*14;break;}
      }
      return s;
    }
    let best=entries[0], high=-1;
    for(const entry of entries){
      if(preferred==='app' && entry.category!=='app')continue;
      const value=score(entry);if(value>high){best=entry;high=value;}
    }
    return get(best.id);
  }
  const px=(key,value)=>key.endsWith('duration')?value+'ms':key.startsWith('color-')||key.endsWith('fontWeight')||key.endsWith('category-grid')||value.endsWith('%')?value:value+'px';
  const metric=(id,key)=>tokens[id]?.[key];
  function guidance(ref){
    const entry=byId.get(typeof ref==='string'?ref:ref?.id);if(!entry)return null;
    const values=tokens[entry.tokenSet]||{};
    const metrics=Object.fromEntries(Object.entries(values).filter(([key])=>/^(spacing|radius|component)-/.test(key)).slice(0,12));
    return {id:entry.id,title:entry.title,pattern:entry.pattern,source:get(entry.id).source,
      layout:Object.fromEntries(Object.entries(entry.layout).map(([role,r])=>[role,r.value])),metrics,
      classes:'.mo-ref-grid (peer card grid), .mo-ref-row (item row gap), .mo-ref-summary (overview card padding), .mo-ref-heading (headline tracking), .mo-ref-toolbar (action group), .mo-ref-measure (content max width)'};
  }
  function styles(entry){
    const style=entry.layout, t=tokens[entry.tokenSet]||{};
    const vars=Object.entries(t).map(([key,v])=>'--mo-gallery-'+key+':'+px(key,v));
    const roles={row:['.mo-ref-row','gap'],summary:['.mo-ref-summary','padding'],tracking:['.mo-ref-heading','letter-spacing'],toolbar:['.mo-ref-toolbar','gap'],measure:['.mo-ref-measure','max-width']};
    let css=vars.length?':root{'+vars.join(';')+'}':'';
    for(const [role,[selector,property]] of Object.entries(roles)){
      if(style[role])css+=selector+'{'+property+':'+style[role].value+'}';
    }
    if(style.grid)css+='@media(min-width:700px){.mo-ref-grid{display:grid;grid-template-columns:'+style.grid.value+'}.mo-ref-grid>:where(*){min-inline-size:0}}';
    if(style.row)css+='.mo-ref-grid{gap:'+style.row.value+'}';
    // Apply token-backed metrics to named roles while allowing project colors,
    // outer screen geometry, and the chosen kit's touch targets to take priority.
    const pad=Object.keys(t).find(key=>/^(spacing-(?:card|row-x|cell-y|screen-x|log-x))$/.test(key));
    if(pad)css+='.mo-ref-content{padding-inline:var(--mo-gallery-'+pad+')}';
    const card=Object.keys(t).find(key=>['radius-card','radius-bubble','radius-profile','radius-thumbnail','radius-searchbar','radius-art'].includes(key));
    if(card)css+='.mo-ref-item{border-radius:var(--mo-gallery-'+card+')}';
    if(metric(entry.tokenSet,'typography-caption-fontSize'))css+='.mo-ref-caption{font-size:var(--mo-gallery-typography-caption-fontSize)}';
    return css;
  }
  const opaque=/<!--[\s\S]*?-->|<(script|style|textarea|title|pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  const managedStyle=/^<style data-mo-gallery="[a-z0-9-]+">/i;
  const managedNotice=/^<script type="application\/json" id="mo-gallery-notices">([\s\S]*)<\/script>$/i;
  function licenses(html){
    if(typeof html!=='string')return {};
    for(const part of html.match(opaque)||[]){
      const match=part.match(managedNotice);if(!match)continue;
      try{
        const v=JSON.parse(match[1]);
        if(typeof v==='string'&&v.length<=32000&&v.includes('MIT License'))return {[creditFile]:v};
      }catch{}
    }
    return {};
  }
  function apply(html,ref){
    const entry=byId.get(typeof ref==='string'?ref:ref?.id);
    if(!entry||typeof html!=='string'||!/<head\b/i.test(html))return html;
    const source=html.replace(opaque,part=>managedStyle.test(part)||managedNotice.test(part)?'':part);
    const credit=get(entry.id).source+'\n'+(entry.tokenSet?root+'exports/tokens/'+entry.tokenSet+'.tokens.json\n':'')+'\n'+license;
    const block='<style data-mo-gallery="'+entry.id+'">'+styles(entry)+'</style><script type="application/json" id="mo-gallery-notices">'+JSON.stringify(credit).replace(/</g,'\\u003c')+'</script>';
    return source.replace(/<head(?:\s[^>]*)?>(?:\s*<meta\b[^>]*>)*/i,head=>head+block);
  }
  globalThis.OfficeGalleryReferences=Object.freeze({get,list,select,guidance,apply,licenses,repository,revision,
    previewCSS:id=>byId.has(id)?styles(byId.get(id)):'',
    tokenCount:Object.values(tokens).reduce((sum,group)=>sum+Object.keys(group).length,0)});
}
