// Live content and exam audit. Launches every exam path in Chromium and checks
// answer-position patterns, item logic, PBQ key integrity and UI grading.
// Prints every finding; exits non-zero if any are found.
const BASE = process.env.BASE_URL || 'http://localhost:8000/index.html';
const { chromium } = require('playwright');
const path = require('path');
const findings = [];
const flag = (area, msg) => findings.push(area + ': ' + msg);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  await p.addInitScript({ path: path.join(__dirname, 'oracle.js') });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(BASE); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400);
  const W = s => p.evaluate(x => window.eval(x), s);

  // ---------- 1. answer-position patterns on every exam path ----------
  const paths = await W(`(()=>{const res=[];
    const share=qs=>{const s=qs.filter(q=>q.type==='mcq-single');const c={};s.forEach(q=>{const l=q.options.find(o=>o.correct).id;c[l]=(c[l]||0)+1;});
      const max=Math.max(0,...Object.values(c));return {n:s.length,max,top:Object.keys(c).find(k=>c[k]===max),c};};
    const run=(label,cfg)=>{_resetForLaunch(cfg);buildExamQuestions();_balanceKeys(S.questions);res.push({label,...share(S.questions)});};
    EXAM_VARIANTS.forEach(v=>run(v.label,{mode:'exam',variant:v.id,label:v.label}));
    ['1.0','2.0','3.0','4.0','5.0'].forEach(d=>[1,2,3].forEach(k=>run('Domain '+d+' exam '+k,{mode:'exam',timeLimit:1800,label:'D',launchOpts:{explicitIds:domainExamIds(d,k)}})));
    [1,2,3].forEach(v=>run('SY0-801 v'+v,{mode:'exam',track:'801',variant:v}));
    [10,20,45,65].forEach(n=>run('Drill '+n,{mode:'study',count:n}));
    S.questions=[];return res;})()`);
  paths.forEach(r => { if (r.n >= 12 && r.max / r.n > 0.36) flag('pattern', `${r.label}: ${r.max}/${r.n} keys are "${r.top}"`); });
  // run of identical keys in a row (e.g. A,A,A,A,A)
  const runs = await W(`(()=>{const out=[];EXAM_VARIANTS.forEach(v=>{_resetForLaunch({mode:'exam',variant:v.id,label:v.label});buildExamQuestions();_balanceKeys(S.questions);
    let last='',n=0,max=0;S.questions.filter(q=>q.type==='mcq-single').forEach(q=>{const l=q.options.find(o=>o.correct).id;n=l===last?n+1:1;last=l;max=Math.max(max,n);});out.push({v:v.label,max});});S.questions=[];return out;})()`);
  runs.forEach(r => { if (r.max >= 4) flag('pattern', `${r.v}: ${r.max} identical keys in a row`); });

  // ---------- 2. MCQ logic across the whole bank ----------
  const mcq = await W(`(()=>{const out=[];const all=[...SEED_QUESTIONS,...SY801_MCQS];
    const words=t=>String(t).toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(' ').filter(w=>w.length>3);
    const stems=new Map();
    all.forEach(q=>{
      const st=String(q.stem);const up=st.toUpperCase();
      const nWord={2:'TWO',3:'THREE',4:'FOUR'}[q.selectCount];
      if(q.type==='mcq-multi'&&!up.includes('SELECT '+nWord)&&!up.includes(nWord))out.push(q.id+': multi-select stem does not state how many ('+q.selectCount+')');
      if(q.type==='mcq-single'&&/SELECT (TWO|THREE)|WHICH (TWO|THREE)\\b/.test(up))out.push(q.id+': single-answer item asks for several');
      if(q.type==='mcq-multi'&&nWord&&/(TWO|THREE|FOUR)/.test(up)&&!up.includes(nWord))out.push(q.id+': stem count disagrees with selectCount '+q.selectCount);
      q.options.forEach(o=>{if(/^(all|none|both) of the above/i.test(o.text))out.push(q.id+': "'+o.text+'" option');});
      q.options.filter(o=>o.correct).forEach(o=>{const t=o.text.trim();if(t.split(' ').length>=3&&st.toLowerCase().includes(t.toLowerCase()))out.push(q.id+': key text appears verbatim in the stem');});
      if(!q.evidence&&/\\b(exhibit|shown below|the following (log|diagram|output|table))\\b/i.test(st))out.push(q.id+': stem refers to an exhibit that is not shown');
      if(/\\b(option|answer|choice)s?\\s+[A-E]\\b/i.test(q.explanation||''))out.push(q.id+': explanation refers to a letter, which changes after shuffling');
      const k=words(st).sort().join(' ');if(stems.has(k))out.push(q.id+': same stem as '+stems.get(k));stems.set(k,q.id);
      const ww=q.whyWrong||{};Object.keys(ww).forEach(l=>{const o=q.options.find(o=>o.id===l);if(!o)out.push(q.id+': whyWrong key '+l+' has no option');else if(o.correct)out.push(q.id+': whyWrong written for the correct option '+l);});
      if(!q.explanation||q.explanation.length<25)out.push(q.id+': missing or thin explanation');
    });return out;})()`);
  mcq.forEach(m => flag('mcq', m));

  // ---------- 3. PBQ key integrity (the right answer must be selectable and the evidence must support it) ----------
  const pbq = await W(`(()=>{const out=[];[...PBQ_SEEDS,...SY801_PBQS].forEach(q=>{const id=q.id;const t=q.type;
    const has=(arr,v)=>(arr||[]).some(x=>(typeof x==='string'?x:(x.text||x.label||x.id))===v);
    if(t==='pbq-log'){
      if(!has(q.attackTypes,q.correctAttack))out.push(id+': key attack not in the dropdown');
      if(!has(q.remediations,q.correctRemediation))out.push(id+': key remediation not in the dropdown');
      if(!has(q.affectedAssets,q.correctAsset))out.push(id+': key asset not in the dropdown');
      const logs=(q.logs||[]).map(l=>l.msg).join(' ');
      if(!logs.includes(q.attackerIP))out.push(id+': attacker IP '+q.attackerIP+' never appears in the logs');
      const aip=(String(q.correctAsset).match(/[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+|[A-Z]+-[A-Z0-9-]+/)||[])[0];
      if(aip&&!logs.includes(aip))out.push(id+': key asset '+aip+' never appears in the logs');
      const vals=(q.affectedAssets||[]).map(a=>(String(a).match(/^[0-9.]+|^[A-Za-z0-9-]+[.][A-Za-z0-9.-]+/)||[String(a)])[0]);if(new Set(vals).size!==vals.length)out.push(id+': two asset options share an address');
      if(logs.toLowerCase().includes(String(q.correctAttack).toLowerCase()))out.push(id+': logs print the answer');
    }
    if(t==='pbq-firewall'){q.rules.forEach(r=>{if(!['Allow','Deny','Drop','Reject'].includes(r.correct))out.push(id+': rule '+r.id+' key "'+r.correct+'" is not a selectable action');});
      q.rules.filter(r=>!r.locked).forEach(r=>{if(/must|should be|not authori/i.test(r.description||''))out.push(id+': rule label reveals the action');});}
    if(t==='pbq-compliance'){q.pairs.forEach(pr=>{if(!(q.frameworks||[]).includes(pr.correct))out.push(id+': key "'+pr.correct+'" not among the options');});}
    if(t==='pbq-placement'){const z=(q.zones||[]).map(z=>z.id);q.items.forEach(i=>{if(!z.includes(i.correct))out.push(id+': item key zone "'+i.correct+'" does not exist');});}
    if(t==='pbq-sequence'){const v=q.items.filter(i=>!i.invalid).map(i=>i.correctPosition).sort((a,b)=>a-b);if(v.some((x,i)=>x!==i))out.push(id+': step positions are not 0..n-1');}
    if(t==='pbq-vulnscan'){const opts=(q.remediationOptions||[]).map(x=>String(x).toLowerCase());q.findings.filter(f=>!q.correctPriority.includes(f.id)).forEach(f=>{if(!opts.includes(String(f.correctAction).toLowerCase()))out.push(id+': remediation "'+f.correctAction+'" not offered');});
      if(new Set(q.correctPriority).size!==q.correctPriority.length)out.push(id+': duplicate priority');}
    if(t==='pbq-crypto'){q.nodes.forEach(n=>{if(!has(n.options,n.correct))out.push(id+': node "'+n.question+'" key not among its options');});}
    if(t==='pbq-terminal'||t==='pbq-packet'){(q.tasks||[]).forEach(k=>{if(!has(k.options,k.correct))out.push(id+': task key not among its options');});}
  });return out;})()`);
  pbq.forEach(m => flag('pbq', m));

  // ---------- 4. live sitting: every full form and every domain exam answered through the UI ----------
  const sets = await W(`[...EXAM_VARIANTS.map(v=>({cfg:{mode:'exam',variant:v.id,label:v.label}})),...['1.0','2.0','3.0','4.0','5.0'].flatMap(d=>[1,2,3].map(k=>({cfg:{mode:'exam',timeLimit:1800,explain:false,label:'Domain '+d+' exam '+k,launchOpts:{explicitIds:domainExamIds(d,k)}}})))]`);
  for (const s of sets) {
    await W(`_doLaunch(${JSON.stringify(s.cfg)})`);
    const n = await W('S.questions.length');
    let wrongGrade = 0, dup = await W('S.questions.length-new Set(S.questions.map(q=>q.id)).size');
    for (let i = 0; i < n; i++) {
      await W(`goTo(${i})`);
      const info = await W(`(()=>{const q=S.questions[S.currentIdx];return {t:q.type,c:(q.options||[]).filter(o=>o.correct).map(o=>o.id)}})()`);
      if (info.t === 'mcq-single' || info.t === 'mcq-multi') { for (const id of info.c) await p.click(`#content-area .opt-row[data-opt="${id}"]`); }
      else await W(`S.answers[S.questions[S.currentIdx].id]=__oracle(S.questions[S.currentIdx]);renderQ()`);
      if (await W(`computeScore(S.questions[S.currentIdx])`) !== 1) wrongGrade++;
    }
    await W('submitExam()');
    const scaled = +(await W(`document.getElementById('r-score').textContent`));
    if (dup) flag('exam', `${s.cfg.label}: ${dup} duplicate items`);
    if (wrongGrade) flag('exam', `${s.cfg.label}: ${wrongGrade} items not graded correct after clicking the key`);
    if (scaled !== 900) flag('exam', `${s.cfg.label}: all-correct sitting scored ${scaled}, not 900`);
    // review shows the right key for single answers
    await W(`showReview('all')`);
    const rv = await W(`(()=>{let bad=0;S.questions.forEach((q,i)=>{if(q.type!=='mcq-single')return;openReviewItem(i);const shown=document.querySelector('#content-area .opt-row.correct, #content-area .opt-row.correct-missed');if(!shown||shown.dataset.opt!==q.options.find(o=>o.correct).id)bad++;});return bad;})()`);
    if (rv) flag('review', `${s.cfg.label}: ${rv} review items highlight the wrong option`);
    await W('exitReviewMode();restartExam()');
  }

  // ---------- 5. PBQ Lab: every family launches and renders ----------
  const lab = await W(`(()=>{const out=[];pbqFamilies().forEach(f=>{try{launchPbqFamily(f);if(!S.questions.length)out.push(f.type+': lab launched with no items');abandonLiveExam();S.endTime=Date.now();discardExamSnapshot();restartExam();}catch(e){out.push(f.type+': '+e.message);}});return out;})()`);
  lab.forEach(m => flag('lab', m));

  if (errs.length) flag('runtime', errs.slice(0, 5).join(' | '));
  console.log(findings.length ? findings.join('\n') : 'no findings');
  console.log(`audit: ${findings.length} findings across ${paths.length} exam paths, ${sets.length} live sittings`);
  await b.close();
  process.exit(findings.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
