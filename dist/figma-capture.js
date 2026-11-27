(() => {
  'use strict';
  const studio=new URL(document.URL).origin;
  function tell(state){parent.postMessage({moFigmaCapture:state},studio);}
  function add(parent,tag,content,cls){
    const element=document.createElement(tag);element.textContent=content||'';if(cls)element.className=cls;parent.append(element);return element;
  }
  window.addEventListener('message',async event=>{
    if(event.source!==parent||event.origin!==studio||!event.ports[0])return;
    const port=event.ports[0],{layout,captureId,promptId}=event.data||{};
    if(![captureId,promptId].every(x=>/^[a-f0-9-]{36}$/i.test(x))||!Array.isArray(layout?.pages)||!layout.pages.length)return;
    try{
      const main=document.getElementById('draft');main.classList.toggle('web',layout.web);
      const [ink,paper,accent]=layout.colors;for(const [key,color] of Object.entries({ink,paper,accent}))main.style.setProperty('--'+key,color);
      const channels=[1,3,5].map(i=>parseInt(accent.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
      main.style.setProperty('--on-accent',.2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.179?'#111':'#fff');
      for(const p of layout.pages){
        const frame=add(main,'article');frame.setAttribute('aria-label',p.title);
        add(frame,'strong',layout.name);add(frame,'h1',p.title);if(p.action)add(frame,'p',p.action);
        if(p.context&&!p.rows.some(r=>r.name===p.context))add(frame,'p',p.context);
        for(const row of p.rows){const item=add(frame,'div','','record');add(item,'strong',row.name);if(row.detail)add(item,'small',row.detail);if(row.cta)add(item,'b',row.cta);}
        if(p.button)add(frame,'b',p.button.label,'action');
      }
      const script=document.createElement('script');script.src='https://mcp.figma.com/mcp/html-to-design/capture.js?mode=single-capture';
      await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.head.append(script);});
      await window.figma.captureOnceForDesign({captureId,endpoint:'https://mcp.figma.com/mcp/capture/'+captureId+'/submit?bindVariables=true&promptId='+promptId,selector:'#draft'});
      port.postMessage('submitted');
    }catch{port.postMessage('failed');}
  },{once:true});
  tell('ready');
})();
