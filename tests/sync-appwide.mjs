// اختبار «المزامنة على مستوى التطبيق» + «التبديلات في المزامنة» (v593)
// جهازين (سياقين منفصلين) + سيرفر مزامنة وهمي على نفس بورت الملفات.
// التشغيل: node tests/sync-appwide.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PW = process.env.PLAYWRIGHT_MODULE || '/workspace/node_modules/playwright-core';
const { chromium } = require(PW);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = Number(process.env.PORT || 8099);
const LOCAL = 'http://127.0.0.1:' + PORT;
// BASE_URL: نجرب على الملفات المحلية (افتراضي) أو على اللايف
const BASE = process.env.BASE_URL || LOCAL;
const REMOTE = BASE.indexOf(LOCAL) !== 0;
// سيرفر المزامنة الوهمي — لو اللايف، لازم CORS
const SYNC = process.env.SYNC_URL || (LOCAL + '/fakesync');
const TOKEN = 'k1';

let fails = 0;
const ok = (name, cond, extra = '') => {
  console.log((cond ? '✅' : '❌') + ' ' + name + (extra ? (' — ' + extra) : ''));
  if (!cond) fails++;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 60000, step = 1000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) return null;
    await sleep(step);
  }
}

/* ═══ سيرفر المزامنة الوهمي + ملفات التطبيق ═══ */
const store = new Map();               // مفتاح -> نص JSON
const srvGet = k => (store.has(k) ? JSON.parse(store.get(k)) : null);
const hits = { get: 0, set: 0 };

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json'
};

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/fakesync') {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(''); }
    if (req.method === 'GET') {
      hits.get++;
      if ((u.searchParams.get('token') || '') !== TOKEN) return json(res, { ok: false, needKey: true });
      const key = u.searchParams.get('key') || '';
      return json(res, { ok: true, value: store.has(key) ? store.get(key) : null });
    }
    let body = '';
    for await (const c of req) body += c;
    let d = {};
    try { d = JSON.parse(body || '{}'); } catch (e) { d = {}; }
    if ((d.token || '') !== TOKEN) return json(res, { ok: false, needKey: true });
    if (d.action === 'set') { hits.set++; store.set(d.key, d.value); return json(res, { ok: true }); }
    return json(res, { ok: true });
  }
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (REMOTE || !f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-private-network': 'true', 'access-control-max-age': '600' };
const json = (res, o) => { res.writeHead(200, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, CORS)); res.end(JSON.stringify(o)); };

/* ═══ سيرفر الطلبات الوهمي (Apps Script) ═══ */
async function fakeBackend(route) {
  const r = route.request();
  let post = null;
  try { post = r.method() === 'POST' ? JSON.parse(r.postData() || '{}') : null; } catch (e) { post = null; }
  const action = post ? (post.action || '') : (new URL(r.url()).searchParams.get('action') || '');
  let p = { ok: true };
  if (action === 'version') p = { ok: true, version: 'v592', adminWhatsapp: '01000000000' };
  else if (action === 'catalog') p = { ok: true, items: [
      { name: 'حلق ابيض', main: 'قطاعات PVC كومبن', sub: 'كومبن ابيض', unit: 4, product: 'حلق كومبن', color: 'ابيض', price: 100, available: true, inStock: true, stock: 40 },
      { name: 'حلق بيج', main: 'قطاعات PVC كومبن', sub: 'كومبن ابيض', unit: 4, product: 'حلق كومبن', color: 'بيج', price: 110, available: true, inStock: true, stock: 8 }
    ], discounts: {} };
  else if (action === 'login') p = { ok: true, username: 'test', distName: 'فرع طنطا', distRegion: 'طنطا', distPhone: '01000000001', distType: 'موزع', token: 'FAKE.TOKEN' };
  else if (action === 'ordersMeta') p = { ok: true, count: 0 };
  else if (action === 'lookup') p = [];
  await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(p) });
}

/* ═══ جهاز ═══ */
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
// على اللايف: سيرفر المزامنة الوهمي محلي، وكروم بيمنع الأصل العام يكلم 127.0.0.1
// (Private Network Access). في الاختبار بس بنفك الحماية دي — اللايف الحقيقي بيتكلم
// مع سيرفر Apps Script عام، فمفيش المشكلة دي أصلاً.
const ARGS = ['--no-sandbox'].concat(REMOTE ? ['--disable-web-security'] : []);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ARGS });

async function device(name) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: 'block', userAgent: MOBILE_UA, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(name + ' PAGEERROR: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/ERR_CONNECTION_RESET|fonts\.googleapis|favicon|ERR_INTERNET_DISCONNECTED|Failed to fetch/i.test(t)) return;
    errors.push(name + ' CONSOLE: ' + t.slice(0, 200));
  });
  await page.route('**/script.google.com/**', fakeBackend);
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.addInitScript(`window.__SYNC_URL__ = ${JSON.stringify(SYNC)};`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('_sync_', JSON.stringify({ url: window.__SYNC_URL__ || (location.origin + '/fakesync'), key: 'k1', token: 'k1' }));
      sessionStorage.setItem('qurashi_admin_token', 'FAKE.ADMIN');
    } catch (e) {}
  });
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const by = await page.$('[data-act="bypass-install"]');
  if (by) { await by.click(); await page.waitForTimeout(400); }
  await page.fill('[data-act="auth-username"]', 'test');
  await page.fill('[data-act="auth-password"]', 'secret');
  await page.click('[data-act="login-submit"]');
  await page.waitForTimeout(1500);
  const admin = await page.evaluate(() => !!state.adminUnlocked);
  return { name, ctx, page, errors, admin };
}

try {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  console.log('التطبيق: ' + BASE + (REMOTE ? ' (لايف)' : ' (ملفات محلية)') + ' · سيرفر المزامنة الوهمي: ' + SYNC);

  /* ═══════════ ١) الأساس: بيانات التقارير توصل جهاز تاني من غير ما يفتح شاشتها ═══════════ */
  const A = await device('A');
  ok('A داخل كأدمن', A.admin);

  await A.page.evaluate(() => { state.view = 'reports'; state.reportsModule = 'sales'; render(); });
  const fr = await waitFor(async () => A.page.frames().find(f => f.url().includes('/reports/index.html')), 30000);
  ok('إطار التقارير فتح على A', !!fr);
  await fr.waitForFunction(() => typeof bumpRev === 'function' && typeof save === 'function', null, { timeout: 20000 });
  await fr.evaluate(() => { save('payData_v1', { rows: [{ id: 'e1', name: 'موظف تجربة', pay: 1234 }] }); bumpRev('payData_v1'); });
  const pushedPay = await waitFor(() => srvGet('elk2:payData_v1'), 40000);
  ok('المرتبات اترفعت من A للسيرفر', !!pushedPay && JSON.stringify(pushedPay).includes('موظف تجربة'));

  const B = await device('B');
  ok('B داخل كأدمن وواقف على الهوم (مش شاشة الجرد)', B.admin && (await B.page.evaluate(() => state.view)) !== 'inv');
  ok('B مافيهوش payData_v1 قبل أي مزامنة', (await B.page.evaluate(() => localStorage.getItem('payData_v1'))) === null);

  await B.page.evaluate(() => appSyncProbe_());
  const spawned = await waitFor(() => B.page.evaluate(() => !!document.getElementById('appSyncFrame')), 20000);
  ok('B فتح إطار مزامنة مخفي لوحده (من غير ما حد يفتح التقارير)', !!spawned);
  const gotPay = await waitFor(() => B.page.evaluate(() => localStorage.getItem('payData_v1')), 90000, 1500);
  ok('المرتبات وصلت B من غير ما يفتح شاشة المرتبات', !!gotPay && String(gotPay).includes('موظف تجربة'), String(gotPay || '').slice(0, 80));

  /* ═══════════ ٢) نوع بيانات تاني من التقارير: بيتعدل على A وينزل على B لوحده ═══════════ */
  await fr.evaluate(() => { save('employees_v1', [{ id: 'm1', name: 'موظف تاني' }]); bumpRev('employees_v1'); });
  const pushedEmp = await waitFor(() => srvGet('elk2:employees_v1'), 40000);
  ok('الموظفين اترفعوا من A', !!pushedEmp && JSON.stringify(pushedEmp).includes('موظف تاني'));
  await B.page.evaluate(() => appSyncProbe_());
  const gotEmp = await waitFor(() => B.page.evaluate(() => localStorage.getItem('employees_v1')), 90000, 1500);
  ok('الموظفين وصلوا B لوحدهم', !!gotEmp && String(gotEmp).includes('موظف تاني'), String(gotEmp || '').slice(0, 70));

  /* ═══════════ ٣) التبديلات: إضافة، انتقال، فك ربط ═══════════ */
  const whId = await A.page.evaluate(() => invWhList_()[0].id);
  const add = await A.page.evaluate(wh => { const r = invSwapAdd_(wh, { name: 'صنف أ', diff: -5 }, { name: 'صنف ب', diff: 5 }); return r; }, whId);
  ok('التبديل اتضاف على A', !!(add && add.ok));
  await A.page.evaluate(() => invSyncNow(true));
  const sw1 = await waitFor(() => srvGet('elk2:_invSwaps_'), 30000);
  ok('التبديل اترفع للسيرفر', !!sw1 && JSON.stringify(sw1).includes('صنف أ'));

  await B.page.evaluate(() => invSyncNow(true));
  const pairsB = await waitFor(() => B.page.evaluate(wh => invSwapPairs_(wh).length, whId), 60000);
  ok('B شاف التبديل (وهو على الهوم مش شاشة الجرد)', pairsB === 1, 'عدد التبديلات=' + pairsB);

  await A.page.evaluate(wh => { const p = invSwapPairs_(wh)[0]; invSwapRemove_(wh, p.id); }, whId);
  await A.page.evaluate(() => invSyncNow(true));
  const sw2 = await waitFor(() => { const v = srvGet('elk2:_invSwaps_'); return v && Object.keys(v.__del || {}).length ? v : null; }, 30000);
  ok('فك الربط اتسجل على السيرفر (شاهد __del)', !!sw2);

  await B.page.evaluate(() => invSyncNow(true));
  const pairsB2 = await waitFor(async () => {
    const n = await B.page.evaluate(wh => invSwapPairs_(wh).length, whId);
    return n === 0 ? { zero: true } : null;
  }, 60000, 800);
  ok('التبديل اتشال من B بعد فك الربط', !!pairsB2);

  /* ═══════════ ٤) جهاز أوفلاين يرجع ═══════════ */
  await B.ctx.setOffline(true);
  await A.page.evaluate(wh => { invSwapAdd_(wh, { name: 'صنف ج', diff: -2 }, { name: 'صنف د', diff: 2 }); }, whId);
  await A.page.evaluate(() => invSyncNow(true));
  const sw3 = await waitFor(() => { const v = srvGet('elk2:_invSwaps_'); return v && JSON.stringify(v).includes('صنف ج') ? v : null; }, 30000);
  ok('تبديل جديد اترفع من A والباقي أوفلاين', !!sw3);
  const bOffline = await B.page.evaluate(wh => invSwapPairs_(wh).length, whId);
  ok('B أوفلاين ماستلمش الجديد لسه', bOffline === 0, 'عدد=' + bOffline);
  await B.ctx.setOffline(false);
  await B.page.evaluate(() => invSyncNow(true));
  const pairsB3 = await waitFor(() => B.page.evaluate(wh => invSwapPairs_(wh).length, whId), 60000, 800);
  ok('B أول ما رجع أونلاين استلم التبديل الجديد', pairsB3 === 1, 'عدد=' + pairsB3);

  /* ═══════════ ٥) مفيش محركين مزامنة في نفس الوقت ═══════════ */
  await B.page.evaluate(() => { state.view = 'reports'; state.reportsModule = 'sales'; render(); });
  await sleep(700);
  const noHidden = await B.page.evaluate(() => !document.getElementById('appSyncFrame'));
  ok('فتح شاشة التقارير بيقفل الإطار المخفي', noHidden);

  /* ═══════════ ٦) مفيش أخطاء في الكونسول ═══════════ */
  ok('مفيش أخطاء JavaScript على A', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  ok('مفيش أخطاء JavaScript على B', B.errors.length === 0, B.errors.slice(0, 3).join(' | '));

  console.log('\nطلبات السيرفر: قراية ' + hits.get + ' · كتابة ' + hits.set);
  console.log(fails ? ('\n❌ فشل ' + fails) : '\n✅ كله تمام');
} catch (e) {
  console.log('❌ خطأ في التشغيل: ' + (e && e.stack || e));
  fails++;
} finally {
  try { await browser.close(); } catch (e) {}
  try { server.close(); } catch (e) {}
  process.exit(fails ? 1 : 0);
}
