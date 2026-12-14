// Static server that applies the headers from vercel.json, so tests see the production CSP.
// Usage: node tests/serve.js [port]
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const root=path.resolve(__dirname,'..');
const cfg=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8'));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.json':'application/json','.svg':'image/svg+xml','.txt':'text/plain'};
function rx(src){return new RegExp('^'+src.replace(/[.+?^${}|[\]\\]/g,'\\$&').replace(/\(\\\.\*\)|\(\.\*\)/g,'(.*)')+'$');}
const rules=(cfg.headers||[]).map(h=>({re:rx(h.source),headers:h.headers}));
const port=+process.argv[2]||8766;
http.createServer((req,res)=>{
  let u=decodeURIComponent(req.url.split('?')[0]); if(u==='/')u='/index.html';
  const f=path.join(root,path.normalize(u));
  if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(f,(err,buf)=>{
    if(err){res.writeHead(404);return res.end('not found');}
    const h={'Content-Type':types[path.extname(f)]||'application/octet-stream'};
    rules.forEach(r=>{if(r.re.test(u))r.headers.forEach(x=>{h[x.key]=x.value;});});
    // Vercel compresses text responses; do the same so size measurements are realistic.
    if(/gzip/.test(req.headers['accept-encoding']||'')&&/text|javascript|json|svg/.test(h['Content-Type'])){h['Content-Encoding']='gzip';h['Vary']='Accept-Encoding';buf=zlib.gzipSync(buf,{level:9});}
    res.writeHead(200,h);res.end(buf);
  });
}).listen(port,()=>console.log('serving with vercel.json headers on',port));
