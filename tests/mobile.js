// Phone and desktop UI: compact exam layout on a Galaxy S24+ sized viewport
// (384x832 CSS px, portrait and landscape) and the full layout on a 1440px PC.
const BASE = process.env.BASE_URL || 'http://localhost:8000/index.html';
const OUT = process.argv[2] || null;
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

async function open(b, vp, mobile) {
  const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto(BASE); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400);
  return { ctx, p, errs, W: s => p.evaluate(x => window.eval(x), s) };
}
const vis = (p, sel) => p.evaluate(s => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1; }, sel);
async function swipe(p, dx) {
  // middle of the visible question card, where a thumb would actually swipe
  const box = await p.$eval('#content-area', el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const cdp = p.__cdp || (p.__cdp = await p.context().newCDPSession(p));
  const pt = (x, y) => [{ x, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(box.x, box.y) });
  for (let i = 1; i <= 3; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(box.x + dx * i / 3, box.y + 4) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(250);
}

(async () => {
  const b = await chromium.launch();

  for (const [name, vp] of [['portrait', { width: 384, height: 832 }], ['landscape', { width: 832, height: 384 }]]) {
    console.log('# S24+ ' + name);
    const { ctx, p, errs, W } = await open(b, vp, true);
    // app navigation
    ok(await vis(p, '#tabbar'), name + ': bottom tab bar visible');
    ok(!(await vis(p, '#nav-burger')), name + ': floating burger replaced by tab bar');
    await p.tap('.tab-item[data-route="#/exam"]'); await p.waitForTimeout(250);
    ok(await W('location.hash') === '#/exam', name + ': Exams tab routes');
    await p.tap('#tab-more'); await p.waitForTimeout(250);
    ok(await W(`document.getElementById('app-nav').classList.contains('open')`), name + ': More opens the menu');
    await p.tap('#nav-scrim', { position: { x: vp.width - 20, y: vp.height / 2 } }); await p.waitForTimeout(250);
    ok(!(await W(`document.getElementById('app-nav').classList.contains('open')`)), name + ': tapping outside closes the menu');
    // launch a full exam from the UI
    await p.tap('.set-card.exam-set >> nth=0'); await p.tap('#brief-start'); await p.waitForTimeout(400);
    ok(await W(`document.getElementById('exam-screen').dataset.layout`) === 'compact', name + ': compact layout auto-selected');
    ok(!(await vis(p, '#tabbar')), name + ': tab bar hidden during the exam');
    const mi = await W(`S.questions.findIndex(q=>q.type==='mcq-single')`);
    await W(`goTo(${mi})`); await p.waitForTimeout(250);
    const m = await p.evaluate(() => ({ stemTop: document.querySelector('#content-area .q-stem').getBoundingClientRect().top, ih: innerHeight }));
    ok(m.stemTop <= 80, `${name}: question starts near the top (${Math.round(m.stemTop)}px)`);
    for (const sel of ['#timer', '#xm-count', '#xm-menu', '#xb-prev', '#xb-flag', '#xb-grid', '#xb-next']) ok(await vis(p, sel), `${name}: ${sel} on screen`);
    for (const sel of ['.xhead', '#tb-pause-btn', '.xbrand', '#x-next']) ok(!(await vis(p, sel)), `${name}: ${sel} moved off screen`);
    ok(!(await vis(p, '#content-area .q-meta-tag.domain')), name + ': domain tag hidden in live exam');
    const small = await p.evaluate(() => [...document.querySelectorAll('#x-bottom button, #xm-menu')].filter(x => { const r = x.getBoundingClientRect(); return r.height < 38 || r.width < 38; }).length);
    ok(small === 0, name + ': touch targets at least 38px');
    ok(await W(`document.getElementById('xm-count').textContent`) === `${mi + 1} / 90`, name + ': counter shows position');
    // bottom bar actions
    await p.tap('#xb-next'); ok(await W('S.currentIdx') === mi + 1, name + ': Next advances');
    await p.tap('#xb-prev'); ok(await W('S.currentIdx') === mi, name + ': Prev goes back');
    await p.tap('#xb-flag'); ok(await W('S.flags.size') === 1 && await vis(p, '#xm-flag'), name + ': Flag toggles and shows in top bar');
    await p.tap('#xb-flag'); ok(await W('S.flags.size') === 0, name + ': Flag toggles off');
    await p.tap('#content-area .opt-row >> nth=0'); await p.waitForTimeout(100);
    ok(await W(`document.getElementById('xb-grid-lbl').textContent`) === '1/90', name + ': answered count updates');
    // swipe
    await swipe(p, -160); ok(await W('S.currentIdx') === mi + 1, name + ': swipe left = next');
    await swipe(p, 160); ok(await W('S.currentIdx') === mi, name + ': swipe right = previous');
    // menu sheet
    await p.tap('#xm-menu'); await p.waitForTimeout(300);
    ok(await vis(p, '#x-sheet .xs-grid'), name + ': menu sheet opens');
    ok(/1 of|answered/.test(await p.textContent('#xs-info')), name + ': sheet shows progress');
    await p.tap('#xs-meta'); await p.waitForTimeout(150);
    ok(/Domain/.test(await p.textContent('#xs-info')), name + ': Show domain reveals domain in sheet');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    ok(!(await vis(p, '#x-sheet .xs-grid')), name + ': Escape closes the sheet');
    ok(await vis(p, '#content-area .q-meta-tag.domain'), name + ': domain tag shown after toggle');
    await W(`PREFS.examMeta=false;savePrefs();renderQ()`);
    await p.tap('#xm-menu'); await p.waitForTimeout(250);
    await p.tap('#xs-pause'); await p.waitForTimeout(200);
    ok(await W('S.pauseStart!==null') && await vis(p, '#pause-overlay .pause-card'), name + ': Pause from the sheet');
    await p.tap('#pause-overlay button'); await p.waitForTimeout(150);
    ok(await W('S.pauseStart===null'), name + ': resume');
    // PBQs fit the width
    const pbqIdx = await W(`S.questions.map((q,i)=>q.type.startsWith('pbq')?i:-1).filter(i=>i>=0)`);
    for (const i of pbqIdx) {
      await W(`goTo(${i})`); await p.waitForTimeout(120);
      const ov = await p.evaluate(() => { const c = document.getElementById('content-area'); return c.scrollWidth - c.clientWidth; });
      ok(ov <= 1, `${name}: PBQ ${i + 1} fits the width (overflow ${ov}px)`);
    }
    if (OUT) { await W(`goTo(${pbqIdx[0]})`); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/mobile-${name}-pbq.png` }); }
    // last item: Next becomes Review and opens the grid; bottom bar hides there
    await W('goTo(89)'); await p.waitForTimeout(150);
    ok(/Review/.test(await p.textContent('#xb-next')), name + ': last item shows Review');
    await p.tap('#xb-next'); await p.waitForTimeout(250);
    ok(await W(`document.getElementById('exam-screen').dataset.ephase`) === 'review' && !(await vis(p, '#x-bottom')), name + ': review grid opens, bottom bar hidden');
    ok(!/\bCorrect\b|\bIncorrect\b/.test(await p.textContent('#exam-review-phase')), name + ': live grid still hides grading');
    // submit and post-exam review
    await W(`triggerEndExam()`); await p.waitForTimeout(150);
    await p.tap('#modal-end [data-on-click*="submitExam"]'); await p.waitForTimeout(400);
    ok(await W(`document.getElementById('results-screen').classList.contains('active')`), name + ': results shown');
    const rov = await p.evaluate(() => { const r = document.getElementById('results-screen'); return r.scrollWidth - r.clientWidth; });
    ok(rov <= 1, name + ': results fit the width');
    await W(`showReview('all');openReviewItem(${mi})`); await p.waitForTimeout(250);
    ok(!(await vis(p, '#x-bottom')) && await W(`!!document.querySelector('.xfoot')`), name + ': post-exam review uses its own Prev/Next bar');
    ok(await vis(p, '#content-area .q-meta-tag.domain'), name + ': domain shown again in review');
    ok(errs.length === 0, name + ': page errors ' + errs.join(' | '));
    if (OUT) await p.screenshot({ path: `${OUT}/mobile-${name}-review.png` });
    await ctx.close();
  }

  console.log('# desktop 1440x900');
  {
    const { ctx, p, errs, W } = await open(b, { width: 1440, height: 900 }, false);
    ok(!(await vis(p, '#tabbar')), 'desktop: no phone tab bar');
    ok(await vis(p, '#app-nav'), 'desktop: sidebar visible');
    await W(`_doLaunch({mode:'exam',variant:2,label:'Full Exam B'});goTo(10)`); await p.waitForTimeout(300);
    ok(await W(`document.getElementById('exam-screen').dataset.layout`) === 'full', 'desktop: full layout by default');
    for (const sel of ['.xhead', '#tb-pause-btn', '#x-next', '#x-prev', '#timer', '.xbrand']) ok(await vis(p, sel), 'desktop: ' + sel + ' visible');
    ok(!(await vis(p, '#x-bottom')) && !(await vis(p, '#xm-menu')), 'desktop: compact bars hidden');
    ok(!(await vis(p, '#content-area .q-meta-tag.domain')) && !(await vis(p, '#tb-domain')), 'desktop: domain hidden in live exam (setting off)');
    await p.keyboard.press('m'); await p.waitForTimeout(250);
    ok(await vis(p, '#x-sheet .xs-grid'), 'desktop: M opens the exam menu');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.keyboard.press('ArrowRight'); ok(await W('S.currentIdx') === 11, 'desktop: arrow keys still navigate');
    await W(`PREFS.examLayout='compact';applyExamLayout()`); await p.waitForTimeout(150);
    ok(await vis(p, '#x-bottom') && !(await vis(p, '.xhead')), 'desktop: compact layout can be chosen');
    if (OUT) await p.screenshot({ path: `${OUT}/desktop-compact.png` });
    await W(`PREFS.examLayout='auto';applyExamLayout()`);
    if (OUT) await p.screenshot({ path: `${OUT}/desktop-full.png` });
    await W(`abandonLiveExam();S.endTime=Date.now();restartExam();_doLaunch({mode:'study',count:10,explain:true})`); await p.waitForTimeout(200);
    ok(await vis(p, '#content-area .q-meta-tag.domain'), 'desktop: domain shown in study mode');
    ok(errs.length === 0, 'desktop: page errors ' + errs.join(' | '));
    await ctx.close();
  }
  console.log(`mobile: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
