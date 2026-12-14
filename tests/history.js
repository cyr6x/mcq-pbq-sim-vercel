// Attempt history: delete one, undo, multi-select delete, show all, results
// "don't count", erase all, import/export round trip, legacy SY0-801 rows.
const {chromium}=require('playwright');
const fs=require('fs'),os=require('os'),path=require('path');
const BASE=process.env.BASE_URL||'http://localhost:8765/index.html';
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('  FAIL:',m);}};
(async()=>{
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
  const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  p.on('dialog',d=>d.accept());
  await p.goto(BASE);await p.waitForTimeout(300);
  const W=x=>p.evaluate(s=>window.eval(s),x);
  await W(`localStorage.clear()`);await p.reload();await p.waitForTimeout(300);
  const n=()=>W(`_loadJson(ATTEMPTS_KEY,[]).length`);

  // twelve synthetic attempts: 11 SY0-701 plus one retired SY0-801 row
  await W(`(()=>{const D=86400000,t0=Date.now()-20*D,id=SEED_QUESTIONS[3].id,a=[];
    for(let i=0;i<11;i++)a.push({mode:i%3?'study':'exam',at:t0+i*D,total:10,correct:i%10,score:i*9,dur:600+i,label:'Drill '+i,key:'k'+i,
      items:[{id,d:'1.0',type:'mcq-single',ok:i!==10,obj:'1.2'}]});
    a.push({mode:'exam',track:'801',at:t0+11*D,total:90,correct:60,score:66,dur:4000,label:'SY0-801 Preview',key:'k801',items:[{id:'sy801-p1',d:'2.0',type:'pbq-order',ok:false}]});
    _saveJson(ATTEMPTS_KEY,a);rebuildStatsFromAttempts(a);})()`);
  await W(`location.hash='#/analytics'`);await p.waitForTimeout(300);
  ok(await p.locator('#hist-panel .review-row').count()===8,'history shows the 8 most recent by default');
  ok(/Retired SY0-801/.test(await p.textContent('#hist-panel')),'legacy SY0-801 attempt is labelled as retired');
  await p.click('#hist-panel button:has-text("Show all 12")');await p.waitForTimeout(150);
  ok(await p.locator('#hist-panel .review-row').count()===12,'Show all lists every attempt');
  const del=p.locator('#hist-panel .hist-del').first();
  ok(/^Delete SY0-801 Preview/.test(await del.getAttribute('aria-label')),'delete buttons have a descriptive accessible name');

  // delete one, then undo
  ok(await W(`everMissed().includes(SEED_QUESTIONS[3].id)`),'question missed in attempt k10 is in the review queue');
  await p.click('#hist-panel .review-row[data-key="k10"] .hist-del');await p.waitForTimeout(150);
  ok(await n()===11&&await p.isVisible('#toast')&&/Attempt deleted/.test(await p.textContent('#toast')),'single delete removes the row and shows an undo toast');
  ok(!(await W(`everMissed().includes(SEED_QUESTIONS[3].id)`)),'stats rebuilt: the miss leaves the review queue');
  ok(await W(`_tombs().k10`)===0,'local tombstone recorded');
  await p.click('#toast .toast-act');await p.waitForTimeout(150);
  ok(await n()===12&&await W(`_loadJson(ATTEMPTS_KEY,[]).map(a=>a.key).join()`)===[...Array(11)].map((_,i)=>'k'+i).concat('k801').join(),'undo restores the attempt in order');
  ok(await W(`everMissed().includes(SEED_QUESTIONS[3].id)`)&&!(await W(`'k10' in _tombs()`)),'undo restores stats and clears the tombstone');

  // keyboard: focus a delete button and press Enter
  await p.focus('#hist-panel .review-row[data-key="k801"] .hist-del');await p.keyboard.press('Enter');await p.waitForTimeout(150);
  ok(await n()===11&&!(await W(`_loadJson(ATTEMPTS_KEY,[]).some(a=>a.key==='k801')`)),'delete works from the keyboard (legacy 801 row removed)');
  await W(`_commitUndo()`);await p.waitForTimeout(100);
  ok(await p.isHidden('#toast'),'toast closes when the undo window ends');

  // multi-select
  await p.click('#hist-panel button:has-text("Select")');await p.waitForTimeout(150);
  ok(await p.locator('#hist-panel .hist-pick').count()>=8&&await p.isDisabled('#hist-del'),'select mode shows checkboxes; Delete disabled until something is picked');
  await p.check('#hist-panel .review-row[data-key="k0"] .hist-pick');await p.check('#hist-panel .review-row[data-key="k1"] .hist-pick');await p.check('#hist-panel .review-row[data-key="k2"] .hist-pick');
  ok(await p.textContent('#hist-del')==='Delete 3','Delete button counts the selection');
  await p.click('#hist-del');await p.waitForTimeout(150);
  ok(await n()===8&&/3 attempts deleted/.test(await p.textContent('#toast')),'three selected attempts deleted together');
  ok(await p.locator('#hist-panel .hist-pick').count()===0,'select mode ends after deleting');
  await p.click('#toast .toast-act');await p.waitForTimeout(150);
  ok(await n()===11,'undo brings back the whole batch');
  await p.click('#hist-panel button:has-text("Select")');await p.click('#hist-panel button:has-text("Cancel")');await p.waitForTimeout(100);
  ok(await p.locator('#hist-panel .hist-del').count()>0,'Cancel leaves select mode');

  // export -> erase -> import
  await W(`location.hash='#/settings'`);await p.waitForTimeout(250);
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('button:has-text("Export JSON")')]);
  const file=path.join(os.tmpdir(),'hist-export.json');await dl.saveAs(file);
  const exported=JSON.parse(fs.readFileSync(file,'utf8'));
  ok(exported.attempts.length===11,'export contains every attempt');
  await p.click('button:has-text("Erase all")');await p.waitForTimeout(200);
  ok(await n()===0&&await W(`Object.keys(_loadJson(STATS_KEY,{})).length`)===0,'erase all clears attempts and stats');
  await p.setInputFiles('input[type=file]',file);await p.waitForTimeout(400);
  ok(await n()===11&&/Imported 11 attempts/.test(await p.textContent('#toast')),'import restores the export');
  ok(await W(`everMissed().includes(SEED_QUESTIONS[3].id)`),'imported history rebuilds stats');
  await p.setInputFiles('input[type=file]',file);await p.waitForTimeout(400);
  ok(await n()===11&&/Nothing new/.test(await p.textContent('#toast')),'importing the same file twice adds nothing');
  const bad=path.join(os.tmpdir(),'hist-bad.json');
  fs.writeFileSync(bad,JSON.stringify({attempts:[{key:'<img src=x onerror=alert(1)>',mode:'exam',at:Date.now(),total:5,correct:9,score:500,items:[{id:'<script>',ok:true}]},{key:'ok-1',mode:'study',at:Date.now(),total:5,correct:9,score:500,label:'<b>x</b>',items:[{id:'<script>',ok:true},{id:'r001',ok:true,d:'1.0'}]}]}));
  await p.setInputFiles('input[type=file]',bad);await p.waitForTimeout(400);
  const imp=await W(`_loadJson(ATTEMPTS_KEY,[]).filter(a=>!/^k\\d+$/.test(a.key))`);
  ok(imp.length===1&&imp[0].key==='ok-1'&&imp[0].correct===5&&imp[0].score===100&&imp[0].items.length===1,'hostile import: bad key rejected, values clamped, bad item ids dropped');
  await W(`location.hash='#/analytics'`);await p.waitForTimeout(250);
  ok(await W(`document.querySelectorAll('#hist-panel b').length`)===0,'imported label rendered as text, not markup');
  const notJson=path.join(os.tmpdir(),'hist-not.json');fs.writeFileSync(notJson,'hello');
  await W(`location.hash='#/settings'`);await p.waitForTimeout(250);
  await p.setInputFiles('input[type=file]',notJson);await p.waitForTimeout(300);
  ok(/Not a progress export/.test(await p.textContent('#toast')),'a non-export file is refused with a message');

  // results screen: don't count this attempt
  const before=await n();
  await W(`_doLaunch({mode:'study',count:5,explain:false});S.questions.forEach(q=>{if(q.options)S.answers[q.id]=q.options[0].id;});submitExam();`);await p.waitForTimeout(300);
  ok(await n()===before+1&&!(await p.isDisabled('#r-discard')),'finished drill is recorded; discard button available');
  await p.click('#r-discard');await p.waitForTimeout(150);
  ok(await n()===before&&await p.isDisabled('#r-discard')&&/Not counted/.test(await p.textContent('#r-discard')),"'Don't count this attempt' removes it and disables itself");
  await p.click('#toast .toast-act');await p.waitForTimeout(150);
  ok(await n()===before+1&&!(await p.isDisabled('#r-discard')),'undo from the results screen re-enables the button');
  await W(`exitReviewMode();restartExam();`);
  await W(`_doLaunch({mode:'study',count:5,explain:false});submitExam();`);await p.waitForTimeout(300);
  ok(!(await p.isDisabled('#r-discard')),'next results screen starts with the button enabled');
  await W(`exitReviewMode();restartExam();`);

  // phone: toast sits above the tab bar, rows do not overflow
  await p.setViewportSize({width:384,height:854});await W(`location.hash='#/analytics'`);await p.waitForTimeout(300);
  await p.click('#hist-panel .hist-del');await p.waitForTimeout(150);
  const geo=await W(`(()=>{const t=document.getElementById('toast').getBoundingClientRect(),bar=document.getElementById('tabbar');const bb=bar?bar.getBoundingClientRect():{top:innerHeight};
    return {over:document.documentElement.scrollWidth>innerWidth,toastBottom:t.bottom,barTop:bb.top,left:t.left,right:t.right,w:innerWidth}})()`);
  ok(!geo.over,'no horizontal overflow on phone');
  ok(geo.toastBottom<=geo.barTop+1&&geo.left>=0&&geo.right<=geo.w,'toast clears the tab bar and fits the screen '+JSON.stringify(geo));

  ok(errs.length===0,'no page errors: '+errs.join(' | '));
  console.log(`history: ${pass} passed, ${fail} failed`);
  await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2);});
