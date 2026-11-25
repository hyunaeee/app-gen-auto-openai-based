'use strict';
(async () => {
  const params=new URLSearchParams(location.search);
  history.replaceState(null,'','/api/figma/callback');
  const returnUrl=new URL('/',location.origin);
  try {
    if(params.has('error') || !params.get('code') || !params.get('state'))throw new Error('figma_cancelled');
    const response=await fetch('/api/figma/callback',{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({code:params.get('code'),state:params.get('state')})});
    const result=await response.json();
    if(!response.ok || !result.connected)throw new Error(result.code||'figma_unavailable');
    returnUrl.searchParams.set('figma','connected');
  } catch(error) {
    returnUrl.searchParams.set('figma','error');
    const reason=/^(?:figma_[a-z_]+|login_required|storage_unavailable)$/.test(error.message)?error.message:'figma_unavailable';
    returnUrl.searchParams.set('reason',reason);
  }
  location.replace(returnUrl.href);
})();
