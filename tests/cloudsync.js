// Cloud sync end to end: two browser profiles ("devices") sync through the
// real supabase/schema.sql. Supabase's REST gateway is stood in by
// tests/fakerest (or any server on FAKE_REST) that runs each RPC as `anon`
// against a Postgres with the schema applied. Requests the app makes to
// https://test-proj.supabase.co are routed there by Playwright.
const BASE = process.env.BASE_URL || 'http://localhost:8000/index.html';
const REST = process.env.FAKE_REST || 'http://localhost:54321';
const PSQL = process.env.PSQL || '';           // optional: shell command printing row count
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const URL_ = 'https://test-proj.supabase.co', KEY = 'sb_publishable_testkey_0123456789';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };
const dbCount = () => PSQL ? +execSync(PSQL).toString().trim() : null;

async function device(b, name) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route(URL_ + '/**', async route => {
    const r = route.request();
    const resp = await route.fetch({ url: REST + new URL(r.url()).pathname, headers: r.headers() }).catch(() => null);
    if (!resp) return route.abort('connectionrefused');
    route.fulfill({ response: resp, headers: { ...resp.headers(), 'access-control-allow-origin': '*' } });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto(BASE); await p.waitForTimeout(400);
  const W = s => p.evaluate(x => window.eval(x), s);
  return { ctx, p, W, errs, name };
}
async function connect(d, url, key, syncKey) {
  await d.W(`location.hash='#/settings'`); await d.p.waitForTimeout(200);
  await d.p.fill('#cloud-url', url); await d.p.fill('#cloud-key', key);
  if (syncKey) await d.p.fill('#cloud-sync-key', syncKey);
  await d.p.click('button:has-text("Connect")');
  await d.p.waitForFunction(() => ['online', 'error'].includes(window.eval('_cloud.status')), null, { timeout: 15000 });
  return d.W(`({status:_cloud.status,msg:_cloud.message,cfg:cloudCfg()})`);
}
const takeDrill = d => d.W(`_doLaunch({mode:'study',count:10,explain:false});S.questions.forEach((q,i)=>{if(i%2)S.answers[q.id]=q.options?q.options.find(o=>o.correct).id:undefined});submitExam();exitReviewMode();restartExam();`);
const waitIdle = d => d.p.waitForFunction(() => !window.eval('_cloud.busy') && window.eval('_cloud.status') !== 'connecting', null, { timeout: 15000 });

(async () => {
  const b = await chromium.launch();
  const start = dbCount();

  // --- bad inputs never get saved
  const A = await device(b, 'A');
  let r = await connect(A, URL_, 'sb_publishable_WRONGKEY_000000000000');
  ok(r.status === 'error' && /rejected the API key/.test(r.msg) && !r.cfg, 'wrong key → clear error, nothing saved: ' + r.msg);
  await A.W(`location.hash='#/';route()`);
  r = await connect(A, URL_, 'sb_secret_abcdefghijklmnopqrstuvwxyz');
  ok(r.status === 'error' && /secret key/.test(r.msg) && !r.cfg, 'secret key refused client-side');
  await A.W(`location.hash='#/';route()`);
  r = await connect(A, 'http://evil.example.com', KEY);
  ok(r.status === 'error' && !r.cfg, 'non-Supabase URL refused');

  // --- device A connects, a new sync key is generated
  await A.W(`location.hash='#/';route()`);
  r = await connect(A, URL_, KEY);
  ok(r.status === 'online' && r.cfg && /^sk_[A-Za-z0-9_-]{43}$/.test(r.cfg.syncKey), 'A connects with a fresh 256-bit sync key');
  const syncKey = r.cfg.syncKey;
  ok(await A.p.isVisible('#cloud-sync-show'), 'settings shows the sync key field');

  // --- an attempt on A is pushed automatically
  await takeDrill(A); await A.p.waitForTimeout(500); await waitIdle(A);
  ok(await A.W(`_cloud.status`) === 'online', 'auto-sync after attempt: ' + await A.W(`_cloud.message`));
  if (PSQL) ok(dbCount() === start + 1, 'one row stored server-side');

  // --- reload: still configured, auto-syncs on load
  await A.p.reload(); await A.p.waitForTimeout(500); await waitIdle(A);
  ok(await A.W(`_cloud.status`) === 'online' && await A.W(`document.getElementById('nav-cloud-state').textContent`) === 'Cloud synced', 'auto-sync on page load');

  // --- device B (empty browser) joins with the same sync key and gets the history
  const B = await device(b, 'B');
  ok(await B.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 0, 'B starts empty');
  r = await connect(B, URL_, KEY, syncKey);
  ok(r.status === 'online' && r.cfg.syncKey === syncKey, 'B connects with A\'s sync key');
  ok(await B.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 1, 'B pulled A\'s attempt');
  await B.W(`location.hash='#/analytics'`); await B.p.waitForTimeout(300);
  ok(/1 full-length · 0 drills|0 full-length · 1 drill/.test(await B.p.textContent('#analytics-root')), 'B analytics reflect the pulled attempt');

  // --- B records an attempt; A sees it after Sync now
  await takeDrill(B); await B.p.waitForTimeout(500); await waitIdle(B);
  await A.W(`location.hash='#/settings'`); await A.p.waitForTimeout(200);
  await A.p.click('button:has-text("Sync now")'); await waitIdle(A);
  ok(await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 2, 'A pulls B\'s attempt (2 total)');
  if (PSQL) ok(dbCount() === start + 2, 'two rows server-side, no duplicates after repeated syncs');

  // --- offline: attempt kept locally, synced when back online
  await A.ctx.setOffline(true);
  await takeDrill(A); await A.p.waitForTimeout(500);
  ok(await A.W(`_cloud.status`) === 'offline' && await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 3, 'offline attempt kept locally');
  await A.ctx.setOffline(false); await A.p.waitForTimeout(800); await waitIdle(A);
  ok(await A.W(`_cloud.status`) === 'online', 'back online → synced');
  if (PSQL) ok(dbCount() === start + 3, 'offline attempt reached the server');

  // --- rows from the server are untrusted: hostile fields are dropped or clamped
  await A.W(`cloudRpc('sim_push',{p_key:cloudCfg().syncKey,p_rows:[{client_key:'evil-1',mode:'exam',track:'701',variant:900,label:'<img src=x>',score:100,correct:2,total:2,duration:10,items:[{id:'<img src=x onerror=1>',ok:true},{id:'q1',ok:'yes',d:'9.0',type:'<b>'}],at:new Date().toISOString()}]})`);
  await A.W(`cloudSyncNow()`); await waitIdle(A);
  const evil = await A.W(`_loadJson(ATTEMPTS_KEY,[]).find(a=>a.key==='evil-1')`);
  ok(evil && evil.variant === 99 && evil.correct === 2 && evil.items.length === 1 && evil.items[0].ok === false && evil.items[0].d === null && evil.items[0].type === 'mcq-single',
     'hostile server row is sanitised (bad ids dropped, values clamped): ' + JSON.stringify(evil && {v:evil.variant,c:evil.correct,items:evil.items}));
  await A.W(`deleteAttempts(['evil-1']);_commitUndo()`); await A.p.waitForTimeout(300); await waitIdle(A);
  if (PSQL) ok(dbCount() === start + 3, 'hostile row deleted from Supabase via sim_delete');

  // --- deleting an attempt reaches Supabase and the other device
  await A.W(`location.hash='#/analytics'`); await A.p.waitForTimeout(300);
  // the oldest attempt, which B also holds
  const firstKey = await A.W(`[...document.querySelectorAll('#hist-panel .review-row')].pop().dataset.key`);
  await A.p.locator('#hist-panel .hist-del').last().click(); await A.p.waitForTimeout(200);
  ok(await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 2 && await A.p.isVisible('#toast'), 'A deletes one attempt from History; undo toast shown');
  if (PSQL) ok(dbCount() === start + 3, 'nothing is deleted server-side during the undo window');
  await A.W(`_commitUndo()`); await A.p.waitForTimeout(300); await waitIdle(A);
  if (PSQL) ok(dbCount() === start + 2, 'after the undo window the row is deleted in Supabase');
  ok(await A.W(`_tombs()['${firstKey}']`) === 1, 'tombstone marked as confirmed by the server');
  ok(await B.W(`_loadJson(ATTEMPTS_KEY,[]).some(a=>a.key==='${firstKey}')`), 'B still holds the deleted attempt before syncing');
  await B.W(`cloudSyncNow()`); await waitIdle(B);
  ok(!(await B.W(`_loadJson(ATTEMPTS_KEY,[]).some(a=>a.key==='${firstKey}')`)), 'B drops the attempt deleted on A');
  if (PSQL) ok(dbCount() === start + 2, 'B\'s stale copy was not uploaded again');
  ok(await B.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 2, 'B now matches A (2 attempts)');

  // --- undo inside the window: nothing leaves the device
  const k2 = await A.W(`_loadJson(ATTEMPTS_KEY,[])[0].key`);
  await A.W(`deleteAttempts(['${k2}'])`); await A.p.click('#toast .toast-act'); await A.p.waitForTimeout(300);
  ok(await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 2 && !(await A.W(`'${k2}' in _tombs()`)), 'undo restores the attempt and clears its tombstone');
  await A.W(`cloudSyncNow()`); await waitIdle(A);
  if (PSQL) ok(dbCount() === start + 2, 'undone delete never reached Supabase');

  // --- older schema without sim_delete: delete stays local, nothing comes back, flushed once updated
  const legacy = route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }) });
  await A.p.route('**/rest/v1/rpc/sim_delete', legacy); await A.p.route('**/rest/v1/rpc/sim_deleted_keys', legacy);
  await A.W(`deleteAttempts(['${k2}']);_commitUndo()`); await A.p.waitForTimeout(300); await waitIdle(A);
  ok(await A.W(`_cloud.status`) === 'online' && /schema\.sql/.test(await A.W(`_cloud.message`)), 'old schema: sync still succeeds and says to re-run schema.sql');
  ok(await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 1, 'old schema: the deleted attempt is not pulled back');
  if (PSQL) ok(dbCount() === start + 2, 'old schema: server row untouched');
  await A.p.unroute('**/rest/v1/rpc/sim_delete'); await A.p.unroute('**/rest/v1/rpc/sim_deleted_keys');
  await A.W(`cloudSyncNow()`); await waitIdle(A);
  if (PSQL) ok(dbCount() === start + 1, 'pending delete flushed once the functions exist');

  // --- erase all with sync on clears the cloud copy too (fresh profile E)
  const E = await device(b, 'E');
  r = await connect(E, URL_, KEY);
  await takeDrill(E); await E.p.waitForTimeout(400); await waitIdle(E);
  await takeDrill(E); await E.p.waitForTimeout(400); await waitIdle(E);
  const before = dbCount();
  await E.W(`location.hash='#/settings'`); await E.p.waitForTimeout(200);
  await E.p.click('button:has-text("Erase all")'); await E.p.waitForTimeout(400); await waitIdle(E);
  ok(await E.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 0, 'erase all clears local history');
  if (PSQL) ok(dbCount() === before - 2, 'erase all also removes the rows in Supabase');
  await E.W(`cloudSyncNow()`); await waitIdle(E);
  ok(await E.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 0, 'nothing returns on the next sync');

  const C = await device(b, 'C');
  const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({role:'service_role'})).toString('base64').replace(/=+$/,'') + '.sig';
  r = await connect(C, URL_, fakeJwt);
  ok(r.status === 'error' && !r.cfg, 'a legacy service_role JWT is refused before any request');
  r = await connect(C, URL_, KEY);
  ok(r.status === 'online' && await C.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 0, 'a different sync key cannot see this history');

  // --- turn off keeps data; delete cloud copy removes server rows only
  await A.W(`location.hash='#/settings'`); await A.p.waitForTimeout(200);
  await A.p.click('button:has-text("Delete cloud copy")'); await A.p.waitForTimeout(600);
  ok(!(await A.W(`cloudCfg()`)) && await A.W(`_loadJson(ATTEMPTS_KEY,[]).length`) === 1, 'delete cloud copy: sync off, local history kept');
  if (PSQL) ok(dbCount() === start, 'server rows for that key deleted');

  for (const d of [A, B, C, E]) ok(d.errs.length === 0, d.name + ' page errors: ' + d.errs.join(' | '));
  console.log(`cloudsync: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
