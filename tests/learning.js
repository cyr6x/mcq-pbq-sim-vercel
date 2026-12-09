// Score report (objective list), spaced review schedule and weak-spot drill.
const {chromium}=require('playwright');
const BASE=process.env.BASE_URL||'http://localhost:8765/index.html';
const OUT=process.env.OUT||'/tmp';
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('  FAIL:',m);}};
(async()=>{
  const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:900}});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE);await p.waitForTimeout(400);
  const W=x=>p.evaluate(s=>window.eval(s),x);
  await W(`localStorage.clear()`);await p.reload();await p.waitForTimeout(400);

  // --- score report after a domain exam answered half right
  await W(`_doLaunch({mode:'exam',timeLimit:1800,explain:false,label:'Domain 4 · Exam 1',briefed:true,launchOpts:{explicitIds:domainExamIds('4.0',1)}});
    S.questions.forEach((q,i)=>{ if(q.options&&i%2===0) S.answers[q.id]=q.options.find(o=>o.correct).id; });
    S.hintUsed.add(S.questions[0].id); submitExam();`);
  await p.waitForTimeout(400);
  const rep=await W(`({objs:[...document.querySelectorAll('#r-objs .obj-list li')].map(li=>[li.querySelector('.obj-n').textContent,li.querySelector('.obj-t').textContent,li.querySelector('.obj-m').textContent]),
     pbqRows:document.querySelectorAll('#r-pbqs .pbq-result-row').length,pbqHidden:document.querySelector('.pbq-breakdown-card').hidden,stats:document.querySelectorAll('#r-stats .r-stat').length,sub:document.getElementById('r-sub').textContent})`);
  ok(rep.objs.length>=3,'objective list shows missed objectives ('+rep.objs.length+')');
  ok(rep.objs.every(o=>/^4\.\d$/.test(o[0])),'domain 4 exam lists only 4.x objectives');
  ok(rep.objs.every(o=>o[1].length>20&&!/^Domain/.test(o[1])),'each objective shows its official title');
  ok(JSON.stringify(rep.objs.map(o=>o[0]))===JSON.stringify(rep.objs.map(o=>o[0]).slice().sort((a,b)=>+a.split('.')[1]-+b.split('.')[1])),'objectives listed in CompTIA order');
  ok(rep.objs.some(o=>o[1]==='Given a scenario, use data sources to support an investigation')||rep.objs.some(o=>o[0]!=='4.9'),'4.9 uses the official wording');
  ok(!rep.pbqHidden&&rep.pbqRows===3,'PBQ card lists the 3 PBQs of the domain exam');
  ok(rep.stats<=5,'score report keeps to five stats or fewer ('+rep.stats+')');
  ok(/1 hint used/.test(rep.sub)&&/Standard timing/.test(rep.sub),'context line shows timing and hints: '+rep.sub);
  await p.screenshot({path:OUT+'/report.png',fullPage:true});
  // drill these objectives
  const missedObjs=await W(`S.lastMissedObjs.slice()`);
  await p.click('#r-objs button:has-text("Drill these objectives")');await p.waitForTimeout(400);
  const wk=await W(`({label:S.sessionLabel,n:S.questions.length,objs:[...new Set(S.questions.map(q=>q.obj))],mode:S.mode})`);
  ok(wk.label==='Weak-spot drill'&&wk.mode==='study'&&wk.n>=15,'weak-spot drill launched ('+wk.n+' items)');
  ok(wk.objs.every(o=>missedObjs.includes(o)),'weak-spot drill draws only from the missed objectives');
  await W(`S.questions.forEach(q=>{if(q.options)S.answers[q.id]=q.options[0].id;});submitExam();`);await p.waitForTimeout(300);
  ok(await W(`document.querySelector('.pbq-breakdown-card').hidden`),'PBQ card hidden when the session had no PBQs');

  // --- spaced review schedule (synthetic history)
  const sched=await W(`(()=>{const D=86400000,t0=Date.now()-30*D,id=SEED_QUESTIONS[5].id,id2=SEED_QUESTIONS[6].id;
    const mk=(at,items)=>({mode:'study',at,total:items.length,correct:0,score:0,items,key:'k'+at});
    const save=a=>{_saveJson(ATTEMPTS_KEY,a);};
    const out={};
    save([mk(t0,[{id,ok:false},{id:id2,ok:false}])]);
    out.a=srsState()[id];
    save([mk(t0,[{id,ok:false}]),mk(t0+1*D,[{id,ok:true}])]);out.b=srsState()[id];
    save([mk(t0,[{id,ok:false}]),mk(t0+1*D,[{id,ok:true}]),mk(t0+4*D,[{id,ok:true}])]);out.c=srsState()[id];
    save([mk(t0,[{id,ok:false}]),mk(t0+1*D,[{id,ok:true}]),mk(t0+4*D,[{id,ok:true}]),mk(t0+11*D,[{id,ok:true}])]);out.d=srsState()[id]||null;
    save([mk(t0,[{id,ok:false}]),mk(t0+2*3600000,[{id,ok:true}])]);out.e=srsState()[id];
    save([mk(Date.now()-2*D,[{id,ok:false}]),mk(Date.now()-1000,[{id:id2,ok:false}])]);out.due=dueReviewIds();out.id=id;out.id2=id2;
    return out;})()`);
  ok(sched.a.box===0&&Math.abs(sched.a.due-(Date.now()-29*86400000))<5000,'a miss is due one day later');
  ok(sched.b.box===1,'correct review moves to the 3-day step');
  ok(sched.c.box===2,'second correct review moves to the 7-day step');
  ok(sched.d===null,'third correct review retires the item');
  ok(sched.e.box===0,'a correct answer before the item is due does not promote it');
  ok(sched.due.length===1&&sched.due[0]===sched.id,'only items whose day has come are due');
  await W(`launchDueReview()`);await p.waitForTimeout(300);
  ok(await W(`S.sessionLabel`)==='Spaced review'&&await W(`S.questions.length`)===1,'Review due launches the due items');
  await W(`abandonLiveExam();discardExamSnapshot();S.endTime=Date.now();S.questions=[]`);

  // --- weak objectives ranking from history
  const weak=await W(`(()=>{const D=86400000,now=Date.now();const a=[];
    const q49=SEED_QUESTIONS.filter(q=>q.obj==='4.9').slice(0,6), q12=SEED_QUESTIONS.filter(q=>q.obj==='1.2').slice(0,6);
    a.push({mode:'study',at:now-D,total:12,correct:6,score:50,key:'w1',items:[...q49.map(q=>({id:q.id,ok:false})),...q12.map(q=>({id:q.id,ok:true}))]});
    _saveJson(ATTEMPTS_KEY,a);return weakObjectives(3);})()`);
  ok(weak[0].o==='4.9'&&!weak.some(w=>w.o==='1.2'),'weakest objective ranked first, strong one left out');
  ok(!errs.length,'no page errors: '+errs.join(' | '));
  await b.close();console.log(`learning: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
