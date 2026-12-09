// CSP + inline-handler regression test. Serves the site with vercel.json headers,
// walks every screen, sits a short exam and fails on any CSP violation.
const {chromium}=require('playwright');const {spawn}=require('child_process');const path=require('path');
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('  FAIL:',m);}};
(async()=>{
  const port=8766;const srv=spawn(process.execPath,[path.join(__dirname,'serve.js'),String(port)],{stdio:'ignore'});
  await new Promise(r=>setTimeout(r,600));
  const b=await chromium.launch();const p=await b.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push('pageerror '+e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push('console '+m.text());});
  await p.addInitScript(()=>{window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI+' '+(e.sample||'')));});
  const resp=await p.goto(`http://localhost:${port}/index.html`);
  const hdr=resp.headers();
  ok(/script-src 'self'(;|$)/.test(hdr['content-security-policy']||''),'CSP header served with script-src self only');
  ok(hdr['x-content-type-options']==='nosniff','nosniff header');
  ok(/frame-ancestors 'none'/.test(hdr['content-security-policy']||''),'frame-ancestors none');
  await p.waitForTimeout(800);
  ok(await p.evaluate(()=>typeof S==='object'&&SEED_QUESTIONS.length>400),'app script loaded under CSP');
  const inline=()=>p.evaluate(()=>{const bad=[];document.querySelectorAll('*').forEach(el=>{for(const a of el.attributes)if(/^on[a-z]+$/.test(a.name))bad.push(el.tagName+'['+a.name+']');});return bad;});
  const parseAll=()=>p.evaluate(()=>{const bad=[];document.querySelectorAll('*').forEach(el=>{for(const a of el.attributes)if(a.name.startsWith('data-on-'))try{_parseActions(a.value);}catch(e){bad.push(a.value.slice(0,60)+' -> '+e.message.slice(0,80));}});return bad;});
  for(const h of ['#/','#/exam','#/study','#/lab','#/review','#/analytics','#/settings','#/ref','#/sy801']){
    await p.evaluate(x=>{location.hash=x;},h);await p.waitForTimeout(250);
    const bad=await inline();ok(!bad.length,h+' has no inline handlers: '+bad.slice(0,5));
    const unp=await parseAll();ok(!unp.length,h+' every data-on action parses and is allowed: '+unp.slice(0,3).join(' | '));
  }
  // click through: settings theme button, cram flip, then launch a quick drill via a real button
  await p.evaluate(()=>{location.hash='#/ref';});await p.waitForTimeout(250);
  const flip=await p.$('[data-on-click*="refFlip"]'); if(flip){await flip.click();}
  await p.evaluate(()=>{location.hash='#/exam';});await p.waitForTimeout(300);
  await p.click('.set-card >> nth=-1');await p.waitForTimeout(400);
  if(await p.isVisible('#modal-brief.open')){await p.click('#brief-start');await p.waitForTimeout(400);}
  await p.evaluate(()=>{const m=document.getElementById('modal-resume');if(m&&m.classList.contains('open'))closeModal('modal-resume');});
  ok(await p.evaluate(()=>S.questions.length>0),'set card launches a session through the dispatcher');
  for(let i=0;i<4;i++){
    const opt=await p.$('#content-area .opt-row');if(opt)await opt.click();
    await p.click('#exam-screen [data-on-click="nextClick()"] >> visible=true').catch(()=>{});await p.waitForTimeout(150);
    const bad=await inline();ok(!bad.length,'exam view has no inline handlers: '+bad.slice(0,5));
    const unp=await parseAll();ok(!unp.length,'exam view actions parse: '+unp.slice(0,3).join(' | '));
  }
  ok(await p.evaluate(()=>Object.keys(S.answers).length>=1),'answers recorded through clicks');
  // dispatcher rejects names outside the allow-list
  ok(await p.evaluate(()=>{try{_parseActions('alert(1)');return false;}catch(e){return /not allowed/.test(e.message);}}),'dispatcher refuses functions outside the allow-list');
  ok(await p.evaluate(()=>{try{_parseActions("go('#/').constructor");return false;}catch(e){return true;}}),'dispatcher refuses property access on results');
  // keyboard shortcuts overlay and navigator filter work under CSP
  await p.keyboard.press('?');await p.waitForTimeout(150);
  ok(await p.isVisible('#modal-keys.open'),'? opens the shortcut list');
  await p.click('#modal-keys .modal-btn-cancel');
  await p.evaluate(()=>toggleDrawer());await p.waitForTimeout(200);
  await p.click('.nav-filter [data-f="open"]');await p.waitForTimeout(150);
  const dim=await p.evaluate(()=>({d:document.querySelectorAll('.q-chip.dimmed').length,a:S.questions.filter(q=>isAnswered(q.id)).length}));
  ok(dim.a>0&&dim.d===dim.a,'Unanswered filter dims exactly the answered questions '+JSON.stringify(dim));
  const csp=await p.evaluate(()=>window.__csp);
  ok(!csp.length,'no CSP violations: '+csp.slice(0,5).join(' | '));
  ok(!errors.length,'no console errors: '+errors.slice(0,5).join(' | '));
  await b.close();srv.kill();
  console.log(`csp: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
