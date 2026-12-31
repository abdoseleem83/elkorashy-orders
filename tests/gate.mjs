// بوابة النشر: شغّلها قبل أي رفع —  node tests/gate.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
const {chromium} = (await import(process.env.PLAYWRIGHT_MODULE || 'playwright')).default;
const bad=[];
for(const f of ['index.html','reports/index.html','sw.js']){
  const s=fs.readFileSync(f,'utf8');
  const parts=f.endsWith('.js')?[s]:[...s.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  for(const c of parts){ try{ new vm.Script(c); }catch(e){ bad.push(f+': '+e.message); } }
  for(const [,n] of s.matchAll(/on(?:click|change)=\\?["'](\w+)\(/g))
    if(n!=='if' && !new RegExp('function\\s+'+n+'\\b|\\b'+n+'\\s*=').test(s)) bad.push(f+': زرار بينادي دالة مش موجودة '+n);
}
const srv=http.createServer((q,r)=>{let p='.'+decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html';
  if(!fs.existsSync(p)){r.writeHead(404);return r.end();}
  r.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.js':'text/javascript'}[path.extname(p)]||'application/octet-stream'});r.end(fs.readFileSync(p));}).listen(0);
const b=await chromium.launch();
for(const u of ['index.html','reports/index.html']){
  const pg=await b.newPage({serviceWorkers:'block'}); pg.on('pageerror',e=>bad.push(u+': '+e.message));
  await pg.route(/script\.google/,r=>r.abort());
  await pg.goto(`http://127.0.0.1:${srv.address().port}/${u}`,{waitUntil:'domcontentloaded'}); await pg.waitForTimeout(3000);
  if((await pg.innerText('body')).trim().length<20) bad.push(u+': الصفحة فاضية');
}
await b.close(); srv.close();
console.log(bad.length? '❌ ممنوع الرفع\n'+[...new Set(bad)].join('\n') : '✅ البوابة عدّت'); process.exit(bad.length?1:0);
