// Dashboard (countdown, readiness, next step) and accessibility basics.
const {chromium}=require('playwright');
const BASE=process.env.BASE_URL||'http://localhost:8765/index.html';
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('  FAIL:',m);}};
(async()=>{
  const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:860}});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE);await p.waitForTimeout(300);
  const W=x=>p.evaluate(s=>window.eval(s),x);
  await W(`localStorage.clear()`);await p.reload();await p.waitForTimeout(400);
  ok(await W(`document.documentElement.dataset.theme`)==='amoled','Black (AMOLED) is the default theme');
  // empty state
  let t=await p.textContent('#dashboard-root');
  ok(/Sit Full Exam A/.test(t),'with no history the next step is a first full form');
  ok(/Sit a full 90-question form to get a reading/.test(t),'readiness explains how to get a reading');
  ok(await p.$$eval('#dashboard-root .stat-card',e=>e.length)===0,'no stat-card clutter on the dashboard');
  // exam date countdown
  await p.fill('.dash-date input','2099-01-01');await p.waitForTimeout(200);
  ok(/days out/.test(await p.textContent('.dash-title')),'countdown appears after setting the exam date');
  ok(await W(`PREFS.examDate`)==='2099-01-01','exam date saved');
  await p.click('.dash-count .link-btn');await p.waitForTimeout(150);
  ok(await p.isVisible('.dash-date input'),'date can be cleared');
  // history: one full form → weak-spot next
  await W(`(()=>{const f=mcqForms()[0];_saveJson(ATTEMPTS_KEY,[{mode:'exam',variant:1,label:'Full Exam A',total:90,correct:50,score:60,dur:5000,at:Date.now()-3600000,key:'x1',
     items:f.slice(0,90).map((q,i)=>({id:q.id,d:q.domain,type:q.type,obj:q.obj,ok:i%3!==0}))}]);route();})()`);
  await p.waitForTimeout(200);t=await p.textContent('#dashboard-root');
  ok(/Drill your weakest objectives/.test(t),'after a full form the next step targets weak objectives');
  ok(/\d{3}\/900/.test(t.replace(/\s/g,'')),'readiness shows a scaled score');
  ok(await p.$('.ready-svg')!==null,'readiness trend drawn');
  // a11y: exactly one h1 on each routed screen
  for(const h of ['#/','#/exam','#/study','#/lab','#/review','#/analytics','#/settings','#/ref']){
    await W(`location.hash='${h}'`);await p.waitForTimeout(200);
    const n=await p.evaluate(()=>document.querySelector('.screen.active').querySelectorAll('h1').length);
    ok(n===1,`${h} has exactly one h1 (${n})`);
  }
  ok(await p.evaluate(()=>document.activeElement&&document.activeElement.tagName==='H1'),'focus moves to the new screen heading after navigation');
  // skip link is first in tab order and moves focus to the heading
  await W(`location.hash='#/'`);await p.waitForTimeout(200);
  await p.reload();await p.waitForTimeout(400);await p.keyboard.press('Tab');
  ok(await p.evaluate(()=>document.activeElement.classList.contains('skip-link')),'skip link is the first tab stop');
  await p.keyboard.press('Enter');
  ok(await p.evaluate(()=>document.activeElement.tagName==='H1'),'skip link focuses the screen heading');
  // timer: no per-second live region; minute announcements go to #timer-sr
  ok(!(await p.$('#timer[aria-live]')),'timer is not a per-second live region');
  await W(`_announceTime(600)`);ok(/10 minutes remaining/.test(await p.textContent('#timer-sr')),'5-minute announcement');
  await W(`_announceTime(540)`);ok(/10 minutes/.test(await p.textContent('#timer-sr')),'no announcement at 9 minutes');
  await W(`_announceTime(240)`);ok(/4 minutes remaining/.test(await p.textContent('#timer-sr')),'every minute in the last five');
  // new question receives focus
  await W(`launchSession({mode:'study',count:5})`);await p.waitForTimeout(300);
  await W(`nextClick()`);await p.waitForTimeout(200);
  ok(await p.evaluate(()=>document.activeElement&&document.activeElement.classList.contains('q-stem')),'focus moves to the new question');
  ok(!errs.length,'no page errors: '+errs.join(' | '));
  await b.close();console.log(`dashboard: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
