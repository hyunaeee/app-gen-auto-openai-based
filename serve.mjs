import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from './api/site.js';
const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.zip':'application/zip','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.mmd':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8'};
createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1:4318');
    if (req.headers.host!=='127.0.0.1:4318') {res.writeHead(403);return res.end();}
    if(url.pathname==='/home-options.html'){res.writeHead(308,{Location:'/'});return res.end();}
    const cloudRoute=/^\/api\/(project-vault|account|figma|workspace-key)\/([a-z]+)$/.exec(url.pathname);
    if (url.pathname==='/'||url.pathname==='/api/session'||cloudRoute) {
      req.query=cloudRoute?{view:{'project-vault':'vault','workspace-key':'key'}[cloudRoute[1]]||cloudRoute[1],action:cloudRoute[2]}:{view:url.pathname==='/'?'home':'session'};
      if(req.method==='POST') {
        const limit=cloudRoute?.[2]==='put'?4196352:8192;
        let body=''; for await(const chunk of req){body+=chunk; if(Buffer.byteLength(body)>limit){res.writeHead(413);return res.end();}}
        req.body=body;
      }
      return await handler(req,res);
    }
    const sample=url.pathname==='/samples/design-methods/e-rules.json'||
      /^\/samples\/(?:bookshop|component-comparison|design-methods)\/(?:assets\/)?[a-zA-Z0-9_-]+\.(?:html|js|css|svg|png|webp|jpe?g|txt|woff2)$/.test(url.pathname);
    if(!sample&&!/^\/(?:assets\/[a-zA-Z0-9_.-]+|[a-z-]+\.(?:js|css|svg)|start\.html)$/.test(url.pathname)) {res.writeHead(404);return res.end();}
    const data=await readFile(path.join(root,'dist',url.pathname));
    res.writeHead(200,{'Content-Type':mime[path.extname(url.pathname)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});
    res.end(data);
  }catch{res.writeHead(404);res.end();}
}).listen(4318,'127.0.0.1',()=>console.log('나오너 http://127.0.0.1:4318'));
