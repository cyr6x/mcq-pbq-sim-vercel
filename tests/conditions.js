// Exam conditions: briefing screen, timing options, strike-out, highlighter,
// hints in exam mode, persistence across a reload.
const {chromium}=require('playwright');
const BASE=process.env.BASE_URL||'http://localhost:8765/index.html';
const OUT=process.env.OUT||'/tmp';
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('  FAIL:',m);}};
(async()=>{
  const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:860}});const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE);await p.waitForTimeout(500);
  const W=x=>p.evaluate(s=>window.eval(s),x);
  await W(`localStorage.clear();location.hash='#/exam'`);await p.reload();await p.waitForTimeout(500);
  await W(`location.hash='#/exam'`);await p.waitForTimeout(300);
  await p.click('.set-card.exam-set >> nth=0');await p.waitForTimeout(300);
  ok(await p.isVisible('#modal-brief.open'),'full exam opens the briefing first');
  ok(await W(`S.questions.length`)===0||await W(`!isExamLive()`),'clock not started while the briefing is open');
  ok(/90/.test(await p.textContent('#brief-body'))&&/750/.test(await p.textContent('#brief-body')),'briefing shows question count and pass mark');
  await p.screenshot({path:OUT+'/cond-brief.png'});
  await p.click('#brief-body .seg-b >> nth=1');await p.waitForTimeout(200);
  ok(/75 min/.test(await p.textContent('#brief-time')),'pressure timing shows 75 minutes');
  await p.click('#brief-start');await p.waitForTimeout(500);
  ok(await W(`S.timeRemaining`)>=4490&&await W(`S.timeRemaining`)<=4500,'pressure exam starts at 75:00 ('+await W(`S.timeRemaining`)+')');
  ok(await W(`S.timing`)==='pressure'&&await W(`S.questions.length`)===90,'90-question form launched with pressure timing');
  ok(await W(`PREFS.timing`)==='pressure','timing choice remembered');
  // exhibit questions show their evidence while answering
  const exIdx=await W(`S.questions.findIndex(q=>q.evidence&&q.type==='mcq-single')`);
  if(exIdx>=0){ await W(`goTo(${exIdx})`);await p.waitForTimeout(200);
    ok(await p.$$eval('#content-area .q-card .pbq-evidence',e=>e.length)===1,'exhibit rendered once with the question');
    ok(await p.$eval('#content-area .q-card',c=>{const st=c.querySelector('.q-stem'),ev=c.querySelector('.pbq-evidence'),op=c.querySelector('.options-list');return !!(st.compareDocumentPosition(ev)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(ev.compareDocumentPosition(op)&Node.DOCUMENT_POSITION_FOLLOWING);}),'exhibit sits between the stem and the options');
  } else ok(false,'form B should contain an exhibit question');
  // move to first MCQ
  await W(`goTo(S.questions.findIndex(q=>q.type==='mcq-single'))`);await p.waitForTimeout(200);
  const qid=await W(`S.questions[S.currentIdx].id`);
  // strike via button
  await p.click('#content-area .opt-cell >> nth=1 >> .opt-strike');await p.waitForTimeout(150);
  ok(await p.$eval('#content-area .opt-row >> nth=1',el=>el.classList.contains('struck')),'strike button marks the option');
  ok(await W(`S.answers['${qid}']`)===undefined,'striking does not select the option');
  // strike via Shift+C
  await p.keyboard.press('Shift+C');await p.waitForTimeout(150);
  ok(await W(`isStruck('${qid}','C')`),'Shift+C strikes option C');
  await p.keyboard.press('Shift+C');await p.waitForTimeout(150);
  ok(!(await W(`isStruck('${qid}','C')`)),'Shift+C again restores it');
  // highlight: select a word range in the stem, press H
  const sel=await p.evaluate(()=>{const st=document.querySelector('#content-area .q-stem');const tw=document.createTreeWalker(st,NodeFilter.SHOW_TEXT);let t;while((t=tw.nextNode())&&t.nodeValue.trim().length<20);if(!t)return null;
    const r=document.createRange();r.setStart(t,2);r.setEnd(t,14);const s=getSelection();s.removeAllRanges();s.addRange(r);return s.toString();});
  ok(!!sel,'selected stem text');
  await p.keyboard.press('h');await p.waitForTimeout(150);
  ok(await p.$$eval('#content-area .q-stem mark.hl',m=>m.length)>=1,'H wraps the selection in a highlight');
  ok(await p.$eval('#content-area .q-stem',el=>el.textContent.includes(el.querySelector('mark.hl').textContent)),'stem text unchanged by highlight');
  await p.screenshot({path:OUT+'/cond-strike-hl.png'});
  // hint available in exam mode and recorded
  ok(await p.isVisible('#content-area .hint-btn'),'hint is available in exam mode');
  await p.click('#content-area .hint-btn');await p.waitForTimeout(150);
  ok(await W(`S.hintUsed.has('${qid}')`),'hint use recorded');
  // persistence across reload
  await W(`saveExamSnapshot()`);await p.reload();await p.waitForTimeout(600);
  await W(`resumeExamFromSnapshot()`);await p.waitForTimeout(300);
  ok(await W(`S.timing`)==='pressure'&&await W(`(S.struck['${qid}']||[]).length`)===1&&await W(`(S.hl['${qid}']||[]).length`)===1&&await W(`S.hintUsed.has('${qid}')`),'strikes, highlights, hints and timing survive a reload');
  await W(`goTo(S.questions.findIndex(q=>q.id==='${qid}'))`);await p.waitForTimeout(150);
  ok(await p.$$eval('#content-area .q-stem mark.hl',m=>m.length)>=1,'highlight re-rendered after resume');
  // click on a highlight removes it
  await p.click('#content-area .q-stem mark.hl');await p.waitForTimeout(150);
  ok(!(await W(`(S.hl['${qid}']||[]).length`)),'clicking a highlight removes it');
  // answer selected clears strike on that option
  const struckId=await W(`S.struck['${qid}'][0]`);
  await p.click(`#content-area .opt-row[data-opt="${struckId}"]`);await p.waitForTimeout(150);
  ok(!(await W(`isStruck('${qid}','${struckId}')`)),'choosing a struck option restores it');
  // submit: attempt records hint + timing + obj (answer a third so it is not an abandoned sitting)
  await W(`S.questions.filter(q=>q.type==='mcq-single'&&!isAnswered(q.id)).slice(0,30).forEach(q=>{S.answers[q.id]=q.options[0].id;})`);
  await W(`submitExam()`);await p.waitForTimeout(400);
  const rec=await W(`_loadJson(ATTEMPTS_KEY,[]).slice(-1)[0]`);
  ok(rec&&rec.timing==='pressure'&&rec.items.some(i=>i.h)&&rec.items.filter(i=>i.obj).length>=80,'attempt stores timing, hints and objectives');
  // retake goes through the briefing again with standard limit as base
  await W(`exitReviewMode()`);await W(`retakeExam()`);await p.waitForTimeout(300);
  ok(await p.isVisible('#modal-brief.open'),'retake shows the briefing again');
  await p.click('#brief-body .seg-b >> nth=0');await p.click('#brief-start');await p.waitForTimeout(400);
  ok(await W(`S.timeRemaining`)>=5390,'standard timing is 90 minutes on retake');
  // domain exam pressure scales to 25 min
  await W(`abandonLiveExam();discardExamSnapshot();S.questions=[];showScreen('screen-sets');PREFS.timing='pressure';launchDomainExam('4.0',1)`);await p.waitForTimeout(300);
  ok(/25 min/.test(await p.textContent('#brief-time')),'domain exam pressure timing is 25 minutes');
  await p.click('#brief-start');await p.waitForTimeout(300);
  ok(await W(`S.timeRemaining`)>=1490&&await W(`S.timeRemaining`)<=1500,'domain exam starts at 25:00');
  // study sessions skip the briefing
  await W(`abandonLiveExam();discardExamSnapshot();S.questions=[];launchSession({mode:'study',count:10})`);await p.waitForTimeout(300);
  ok(!(await p.isVisible('#modal-brief.open'))&&await W(`S.questions.length`)===10,'study sessions start without a briefing');
  ok(!errs.length,'no page errors: '+errs.join(' | '));
  await b.close();console.log(`conditions: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
