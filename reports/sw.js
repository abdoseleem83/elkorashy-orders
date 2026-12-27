/* Cache only successful responses. Fall back to the app shell for navigation only. */
/* v555: رقم الكاش بقى يتبع نسخة التقارير اللي بتيجي في رابط التسجيل (sw.js?v=16.79)
   بدل رقم ثابت قديم (كان v1655) بيخلي الكاش القديم مايتنضفش مع أي تحديث. */
const SW_VER_ = ((new URL(self.location.href)).searchParams.get('v') || 'dev').replace(/[^0-9.]/g,'') || 'dev';
const CACHE = 'qrashi-reports-v' + SW_VER_;
const OWN_CACHE_PREFIX = 'qrashi-reports-';
const CORE = ['./', './index.html', './manifest.webmanifest?v=20261214', './icons/icon-192.png?v=20261214', './icons/icon-512.png?v=20261214',
  './lib/xlsx.bundle.js', './lib/html2canvas.min.js', './lib/jspdf.umd.min.js', './lib/exceljs.min.js',
  './lib/fonts/cairo-arabic-wght-normal.woff2', './lib/fonts/cairo-latin-wght-normal.woff2'];
self.addEventListener('install', e=>{
  e.waitUntil(caches.open(CACHE).then(c=> Promise.all(CORE.map(u=> c.add(u).catch(()=>{})))).then(()=> self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(caches.keys().then(ks=> Promise.all(ks.filter(k=>k.startsWith(OWN_CACHE_PREFIX) && k!==CACHE).map(k=>caches.delete(k)))).then(()=> self.clients.claim()));
});
self.addEventListener('fetch', e=>{
  const req=e.request, url=new URL(req.url);
  if(req.method!=='GET' || url.origin!==location.origin) return;
  const isStatic = /\/(lib|icons)\//.test(url.pathname);
  const remember = r=>{
    if(r.ok && r.status!==206){
      const cp=r.clone();
      e.waitUntil(caches.open(CACHE).then(c=>c.put(req,cp)).catch(()=>{}));
    }
    return r;
  };
  const fallback = async r=>{
    const hit=await caches.match(req);
    if(hit && hit.ok) return hit;
    if(req.mode==='navigate'){
      const shell=await caches.match('./index.html');
      if(shell && shell.ok) return shell;
    }
    return r || Response.error();
  };
  if(isStatic){
    e.respondWith(caches.match(req).then(hit=>{
      if(hit && hit.ok) return hit;
      return fetch(req).then(remember);
    }));
    return;
  }
  e.respondWith(fetch(req).then(r=>r.status>=500 ? fallback(r) : remember(r)).catch(()=>fallback()));
});
