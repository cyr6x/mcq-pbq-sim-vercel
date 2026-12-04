// Cram sheet: content integrity, search, filters and flashcards on PC and phone.
const BASE = process.env.BASE_URL || 'http://localhost:8000/index.html';
const OUT = process.argv[2] || null;
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

(async () => {
  const b = await chromium.launch();
  for (const [name, vp, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['phone', { width: 384, height: 832 }, true]]) {
    console.log('# ' + name);
    const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(BASE); await p.waitForTimeout(300);
    const W = s => p.evaluate(x => window.eval(x), s);

    if (name === 'desktop') {
      const integ = await W(`(()=>{const bad=[];const seen={};REF_SECTIONS.forEach(s=>{if(!s.rows.length)bad.push(s.id+':empty');
        s.rows.forEach((r,i)=>{if(r.length!==s.cols.length)bad.push(s.id+'#'+i+':cols');if(!String(r[0]).trim()||!String(r[1]).trim())bad.push(s.id+'#'+i+':blank');
          const k=s.id+'|'+r[0];if(seen[k])bad.push('dup '+k);seen[k]=1;});});
        return {bad,sections:REF_SECTIONS.length,rows:refCards().length};})()`);
      ok(!integ.bad.length, 'rows well-formed: ' + integ.bad.join(', '));
      ok(integ.sections >= 12 && integ.rows >= 200, `coverage: ${integ.sections} sections, ${integ.rows} rows`);
      const facts = await W(`(()=>{const f=(sec,key)=>(REF_SECTIONS.find(s=>s.id===sec).rows.find(r=>r[0]===key)||[]).join(' ');
        return {ldaps:f('ports','636 TCP'),rdp:f('ports','3389 TCP'),tacacs:f('ports','49 TCP'),kerb:f('ports','88 TCP/UDP'),
          ale:f('risk','ALE'),sle:f('risk','SLE'),aes:f('crypto','AES'),md5:f('crypto','MD5'),ocsp:f('pki','OCSP stapling'),pfs:f('crypto','Perfect forward secrecy')};})()`);
      ok(/LDAPS/.test(facts.ldaps) && /RDP/.test(facts.rdp) && /TACACS/.test(facts.tacacs) && /Kerberos/.test(facts.kerb), 'key port facts present');
      ok(/SLE x ARO/.test(facts.ale) && /value x exposure/i.test(facts.sle), 'risk formulas correct');
      ok(/128-bit block/.test(facts.aes) && /128-bit/.test(facts.md5), 'crypto facts present');
    }

    await W(`location.hash='#/ref'`); await p.waitForTimeout(300);
    ok(await W(`document.getElementById('screen-ref').classList.contains('active')`), name + ': route #/ref shows the cram sheet');
    if (mobile) ok(await W(`document.querySelector('.tab-item[data-route="#/ref"]').classList.contains('active')`), name + ': Cram tab highlighted');
    else ok(await W(`document.querySelector('.nav-item[data-route="#/ref"]').classList.contains('active')`), name + ': Cram sheet highlighted in sidebar');
    const total = await W(`document.querySelectorAll('#ref-body .ref-row:not(.ref-head)').length`);
    ok(total === await W('refCards().length'), name + ': all rows rendered (' + total + ')');
    // search keeps focus while typing
    await p.click('#ref-q'); await p.keyboard.type('636', { delay: 40 }); await p.waitForTimeout(250);
    ok(await W(`document.activeElement&&document.activeElement.id==='ref-q'`), name + ': search box keeps focus while typing');
    const hits = await W(`[...document.querySelectorAll('#ref-body .ref-row:not(.ref-head)')].map(r=>r.textContent)`);
    ok(hits.length >= 1 && hits.every(t => /636/.test(t)) && hits.some(t => /LDAPS/.test(t)), name + ': "636" finds LDAPS only (' + hits.length + ')');
    await p.fill('#ref-q', 'zzzz-nothing'); await p.waitForTimeout(250);
    ok(/Nothing matches/.test(await p.textContent('#ref-body')), name + ': empty state');
    await p.fill('#ref-q', ''); await p.waitForTimeout(250);
    // section filter
    await p.click('.ref-chips .chip[data-sec="pki"]'); await p.waitForTimeout(150);
    const secs = await W(`[...document.querySelectorAll('#ref-body .ref-sec')].map(s=>s.id)`);
    ok(secs.length === 1 && secs[0] === 'ref-pki', name + ': chip filters to one section');
    // flashcards
    await p.click('.ref-bar button'); await p.waitForTimeout(150);
    ok(await W(`_refState.mode==='cards'&&_refState.deck.length===REF_SECTIONS.find(s=>s.id==='pki').rows.length`), name + ': flashcards dealt from the chosen section');
    ok(/Tap to reveal/.test(await p.textContent('.ref-card')), name + ': card starts hidden');
    await p.click('.ref-card'); await p.waitForTimeout(100);
    ok(await W(`!!document.querySelector('.ref-card-back')`), name + ': card flips');
    await p.click('.ref-card-nav .btn-primary'); await p.waitForTimeout(100);
    ok(await W(`_refState.i===1&&_refState.known===1&&!_refState.flip`), name + ': Got it advances and counts');
    if (OUT) await p.screenshot({ path: `${OUT}/cram-${name}-cards.png` });
    await p.click('.ref-bar button'); await p.click('.ref-chips .chip[data-sec="all"]'); await p.waitForTimeout(150);
    const ov = await p.evaluate(() => { const a = document.querySelector('.screen.active'); return a.scrollWidth - a.clientWidth; });
    ok(ov <= 1, name + ': no horizontal overflow (' + ov + 'px)');
    if (OUT) await p.screenshot({ path: `${OUT}/cram-${name}.png` });
    ok(errs.length === 0, name + ': page errors ' + errs.join(' | '));
    await ctx.close();
  }
  console.log(`cram: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
