// Whitebox suite: runs the page's own engine in Chromium and checks invariants.
const BASE = process.env.BASE_URL || 'http://localhost:8000/index.html';
const { chromium } = require('playwright');
const path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };
const section = s => console.log('# ' + s);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript({ path: path.join(__dirname, 'oracle.js') });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|net::|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('dialog', d => d.accept());
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload(); await p.waitForTimeout(600);
  const W = src => p.evaluate(s => window.eval(s), src);

  section('bank integrity');
  const bank = await W(`(()=>{
    const ids=new Set(),dup=[],bad=[],perDom={};
    const stems=new Map(),dupStem=[];
    SEED_QUESTIONS.forEach(q=>{
      if(ids.has(q.id))dup.push(q.id);ids.add(q.id);
      perDom[q.domain]=(perDom[q.domain]||0)+1;
      const c=(q.options||[]).filter(o=>o.correct).length;
      if(!q.stem||!q.options||q.options.length<2)bad.push(q.id+':shape');
      if(q.type==='mcq-single'&&c!==1)bad.push(q.id+':single has '+c);
      if(q.type==='mcq-multi'&&c!==(q.selectCount||2))bad.push(q.id+':multi '+c+'/'+q.selectCount);
      if(new Set(q.options.map(o=>o.id)).size!==q.options.length)bad.push(q.id+':dup opt id');
      if(new Set(q.options.map(o=>o.text.trim().toLowerCase())).size!==q.options.length)bad.push(q.id+':dup opt text');
      if(!DOMAINS[q.domain])bad.push(q.id+':domain '+q.domain);
      if(q.obj&&q.obj.split('.')[0]+'.0'!==q.domain)bad.push(q.id+':obj/domain '+q.obj+'/'+q.domain);
      if(!q.explanation)bad.push(q.id+':no explanation');
      const k=q.stem.trim().toLowerCase(); if(stems.has(k))dupStem.push(q.id+'='+stems.get(k)); stems.set(k,q.id);
    });
    const pids=new Set(),pdup=[];
    PBQ_SEEDS.forEach(q=>{if(pids.has(q.id)||ids.has(q.id))pdup.push(q.id);pids.add(q.id);});
    return {n:SEED_QUESTIONS.length,p:PBQ_SEEDS.length,dup,bad,perDom,dupStem,pdup};
  })()`);
  ok(bank.n === 480, 'MCQ bank 480 (450 + 30 exhibit), got ' + bank.n);
  ok(bank.p === 70, 'PBQ bank 70, got ' + bank.p);
  ok(!bank.dup.length && !bank.pdup.length, 'unique ids ' + bank.dup.concat(bank.pdup));
  ok(['1.0:92','2.0:96','3.0:95','4.0:104','5.0:93'].every(x => bank.perDom[x.split(':')[0]] === +x.split(':')[1]), 'per-domain counts (90 + exhibits) ' + JSON.stringify(bank.perDom));
  ok(!bank.bad.length, 'MCQ shape issues: ' + bank.bad.slice(0, 20).join(', ') + (bank.bad.length > 20 ? ` (+${bank.bad.length - 20})` : ''));
  ok(!bank.dupStem.length, 'duplicate stems: ' + bank.dupStem.join(', '));

  section('every PBQ: oracle = 1.0, blank = 0, renders live + review');
  const pbqRes = await W(`(()=>{
    const out=[];
    const all=[...PBQ_SEEDS];
    S.mode='exam';
    all.forEach(q0=>{
      const q=_shuffleQuestion(q0);
      S.questions=[q];S.currentIdx=0;S.answers={};S.reviewMode=false;
      let err='';
      try{renderQ();}catch(e){err='render:'+e.message;}
      const blank=computeScore(q);
      S.answers[q.id]=__oracle(q);
      const full=computeScore(q);
      S.reviewMode=true;
      try{renderQ();}catch(e){err+=' review:'+e.message;}
      const hasSol=!!document.querySelector('#content-area .qreview-verdict');
      S.reviewMode=false;
      if(err||blank!==0||Math.abs(full-1)>1e-9||!hasSol)out.push({id:q.id,type:q.type,err,blank,full,hasSol});
    });
    S.questions=[];S.answers={};
    return {n:all.length,out};
  })()`);
  ok(pbqRes.n === 70, 'PBQ count = 70, got ' + pbqRes.n);
  ok(!pbqRes.out.length, 'PBQ oracle/blank/render problems: ' + JSON.stringify(pbqRes.out.slice(0, 8)));

  section('every MCQ: render + review + oracle');
  const mcqRes = await W(`(()=>{
    const out=[];
    [...SEED_QUESTIONS].forEach(q0=>{
      const q=_shuffleQuestion(q0);
      S.questions=[q];S.currentIdx=0;S.answers={};S.reviewMode=false;
      try{renderQ();}catch(e){out.push(q.id+':'+e.message);return;}
      if(document.querySelectorAll('#content-area .opt-row').length!==q.options.length)out.push(q.id+':opt count');
      if(/\\*\\*/.test(document.getElementById('content-area').textContent))out.push(q.id+':raw **');
      S.answers[q.id]=__oracle(q);
      if(computeScore(q)!==1)out.push(q.id+':oracle '+computeScore(q));
      if(q.whyWrong){const cor=q.options.filter(o=>o.correct).map(o=>o.id);
        Object.keys(q.whyWrong).forEach(k=>{if(cor.includes(k))out.push(q.id+':whyWrong on correct '+k); if(!q.options.some(o=>o.id===k))out.push(q.id+':whyWrong key '+k);});}
    });
    S.questions=[];S.answers={};
    return out;
  })()`);
  ok(!mcqRes.length, 'MCQ problems: ' + mcqRes.slice(0, 15).join(', ') + (mcqRes.length > 15 ? ` (+${mcqRes.length - 15})` : ''));

  section('five full forms');
  const forms = await W(`(()=>{
    const res=[];const allP=new Set();let cross=0;
    EXAM_VARIANTS.forEach(v=>{
      _resetForLaunch({mode:'exam',variant:v.id,label:v.label});buildExamQuestions();
      const ids=S.questions.map(q=>q.id);const p=S.questions.filter(q=>q.type.startsWith('pbq'));
      p.forEach(q=>{if(allP.has(q.id))cross++;allP.add(q.id);});
      const dom={};S.questions.filter(q=>!q.type.startsWith('pbq')).forEach(q=>dom[q.domain]=(dom[q.domain]||0)+1);
      res.push({id:v.id,n:ids.length,uniq:new Set(ids).size,pbq:p.length,first:S.questions[0].type,last:S.questions[89].type,dom,t:S.timeRemaining});
    });
    S.questions=[];
    return {res,cross};
  })()`);
  const distr = [5, 4, 6, 5, 4];
  forms.res.forEach((f, i) => {
    ok(f.n === 90 && f.uniq === 90, `form ${f.id}: 90 unique (${f.n}/${f.uniq})`);
    ok(f.pbq === distr[i], `form ${f.id}: ${distr[i]} PBQs, got ${f.pbq}`);
    ok(f.first.startsWith('pbq') && !f.last.startsWith('pbq'), `form ${f.id}: PBQs open the form by default`);
    ok(f.t === 5400, `form ${f.id}: 5400 s`);
    const w = { '1.0': 12, '2.0': 22, '3.0': 18, '4.0': 28, '5.0': 20 }, mc = 90 - f.pbq;
    Object.entries(w).forEach(([d, pc]) => ok(Math.abs((f.dom[d] || 0) - mc * pc / 100) <= 2, `form ${f.id} domain ${d} ${f.dom[d]} vs ~${(mc * pc / 100).toFixed(1)}`));
  });
  ok(forms.cross === 0, 'no PBQ shared across forms');

  section('PBQ placement setting');
  const place = await W(`(()=>{const r={};
    PREFS.pbqFirst=true;_resetForLaunch({mode:'exam',variant:3,label:'C'});buildExamQuestions();
    const n=S.questions.filter(q=>q.type.startsWith('pbq')).length;
    r.first=S.questions.slice(0,n).every(q=>q.type.startsWith('pbq'));
    PREFS.pbqFirst=false;_resetForLaunch({mode:'exam',variant:3,label:'C'});buildExamQuestions();
    const idx=S.questions.map((q,i)=>q.type.startsWith('pbq')?i:-1).filter(i=>i>=0);
    r.spread=idx.length===n&&idx[0]>0&&idx[idx.length-1]<89&&idx[idx.length-1]-idx[0]>40;
    r.domInter=!domainExamIds('4.0',1).slice(0,3).every(id=>/^pbq/.test(id));
    PREFS.pbqFirst=true;r.domFirst=domainExamIds('4.0',1).slice(0,3).every(id=>/^pbq/.test(id));
    S.questions=[];return r;})()`);
  ok(place.first, 'pbqFirst=true: all PBQs lead the form');
  ok(place.spread, 'pbqFirst=false: PBQs spread through the form');
  ok(place.domFirst && place.domInter, 'domain exams follow the setting in both modes');

  section('realism: PBQ size, scope, MCQ stems, distractors');
  const real = await W(`(()=>{
    const over=PBQ_SEEDS.filter(q=>pbqDecisions(q)>PBQ_MAX_DECISIONS).map(q=>q.id+':'+pbqDecisions(q));
    const under=PBQ_SEEDS.filter(q=>pbqDecisions(q)<3).map(q=>q.id);
    const oosInForms=pbqForms().flat().filter(q=>q.outOfScope).map(q=>q.id);
    const oosInDomain=['1.0','2.0','3.0','4.0','5.0'].flatMap(d=>[1,2,3].flatMap(k=>domainExamIds(d,k))).filter(id=>PBQ_OUT_OF_SCOPE[id]);
    const wc=s=>String(s).split('**').filter((_,i)=>i%2===0).join(' ').trim().split(' ').filter(Boolean).length;
    const stems=SEED_QUESTIONS.map(q=>wc(q.stem)).sort((a,b)=>a-b);
    const shortStems=SEED_QUESTIONS.filter(q=>!q.evidence&&wc(q.stem)<12).map(q=>q.id);
    const joke=SEED_QUESTIONS.filter(q=>q.options.some(o=>/cafeteria|lunch|menu|cable management|office supply|parking|gut feeling|holiday|power distribution|marketing materials/i.test(o.text))).map(q=>q.id);
    const countWords=PBQ_SEEDS.filter(q=>q._trimmedFrom&&new RegExp('(^|[^a-z])'+_NUMW[q._trimmedFrom]+'([^a-z]|$)','i').test(q.scenario||'')).map(q=>q.id);
    return {over,under,oosInForms,oosInDomain,median:stems[stems.length>>1],shortStems,joke,countWords};})()`);
  ok(!real.over.length, 'no PBQ above the decision cap: ' + real.over.join(','));
  ok(!real.under.length, 'no PBQ trimmed below 3 decisions: ' + real.under.join(','));
  ok(!real.oosInForms.length && !real.oosInDomain.length, 'out-of-scope PBQs never drawn into exams');
  ok(real.median >= 22, 'MCQ median stem is scenario length (>=22 words), got ' + real.median);
  ok(!real.shortStems.length, 'no MCQ stem under 12 words: ' + real.shortStems.join(','));
  ok(!real.joke.length, 'no throwaway distractors: ' + real.joke.join(','));
  ok(!real.countWords.length, 'PBQ scenario counts match trimmed items: ' + real.countWords.join(','));

  section('exhibit MCQs');
  const exh = await W(`(()=>{const bad=[];let n=0;
    SEED_QUESTIONS.filter(q=>q.evidence).forEach(q=>{n++;const c=document.createElement('div');renderEvidence(q,c);
      const b=c.querySelector('.pbq-evidence-b');if(!b||b.textContent.trim().length<40)bad.push(q.id);
      if(q.options.filter(o=>o.correct).length!==1)bad.push(q.id+':key');});
    const used=new Set(mcqForms().flat().map(q=>q.id));
    const inForms=SEED_QUESTIONS.filter(q=>q.evidence&&used.has(q.id)).length;
    return {n,bad,inForms};})()`);
  ok(exh.n >= 30, 'at least 30 exhibit MCQs, got ' + exh.n);
  ok(!exh.bad.length, 'every exhibit renders and has one key: ' + exh.bad.join(','));
  ok(exh.inForms >= 20, 'exhibits appear in the full forms (' + exh.inForms + ')');

  section('content integrity: scenario text, scope, answer-length giveaways');
  const ci = await W(`(()=>{
    const glued=PBQ_SEEDS.filter(q=>/[0-9.](one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[.0-9]/i.test(q.scenario||'')).map(q=>q.id);
    const W2N={one:1,two:2,three:3};
    const claims=PBQ_SEEDS.map(q=>{const m=(q.scenario||'').match(/(One|Two|Three)\s+\w+\s+(?:are|is|do|does)\s+[^.]*(Not Applicable|Invalid Step)/i);
      if(!m)return null;const have=q.type==='pbq-placement'?q.items.filter(i=>i.correct==='na').length:q.items.filter(i=>i.invalid).length;
      return W2N[m[1].toLowerCase()]===have?null:q.id+' says '+m[1]+' has '+have;}).filter(Boolean);
    const laws=/\b(CCPA|CPRA|FERPA|GLBA|PIPEDA|CMMC|FedRAMP)\b/;
    const lawHits=PBQ_EXAM_POOL.filter(q=>laws.test(JSON.stringify(q))).map(q=>q.id);
    const oos=Object.keys(PBQ_OUT_OF_SCOPE).sort().join(',');
    const clearMcq=SEED_QUESTIONS.filter(q=>q.type==='mcq-single').filter(q=>{const L=q.options.map(o=>o.text.length),c=q.options.findIndex(o=>o.correct);
      const other=Math.max(...L.filter((_,i)=>i!==c));return L[c]>=1.5*other&&q.options[c].text.split(' ').length>=4;}).map(q=>q.id);
    let clearPbq=0;PBQ_SEEDS.forEach(q=>(q.tasks||q.nodes||[]).forEach(t=>{const o=(t.options||[]).map(x=>typeof x==='string'?x:(x.text||x.label));
      const c=o.indexOf(t.correct);if(c<0)return;const other=Math.max(...o.filter((_,i)=>i!==c).map(x=>x.length));if(o[c].length>=1.5*other)clearPbq++;}));
    return {glued,claims,lawHits,oos,clearMcq,clearPbq};})()`);
  ok(!ci.glued.length, 'no number word glued into IPs/ports: ' + ci.glued.join(','));
  ok(!ci.claims.length, 'not-applicable/invalid counts match scenario text: ' + ci.claims.join('; '));
  ok(!ci.lawHits.length, 'no out-of-scope laws/programmes in exam PBQs: ' + ci.lawHits.join(','));
  ok(ci.oos === '' && await W(`PBQ_SEEDS.filter(q=>q.outOfScope).length`) === 0, 'no out-of-scope PBQs remain (all rewritten to SY0-701 objectives): ' + ci.oos);
  const tags = await W(`(()=>{const bad=[];PBQ_SEEDS.forEach(q=>{
      if(!OBJ701[q.obj])bad.push(q.id+':obj '+q.obj);
      if(q.domain!==q.obj[0]+'.0')bad.push(q.id+':domain '+q.domain);
      if(q.reference&&q.reference.indexOf('Objective '+q.obj+' - '+OBJ701[q.obj])!==0)bad.push(q.id+':ref '+q.reference);});
    const words=/\\b(fileless|data at disposal|SOC 2|community cloud|NetworkPolicy|kubectl|securityContext|NIST SP 800-61|EV certificate|OV certificate|ITIL|reperformance)\\b/i;
    const hits=PBQ_SEEDS.filter(q=>words.test(JSON.stringify(q))).map(q=>q.id+':'+JSON.stringify(q).match(words)[0]);
    const seqGaps=PBQ_SEEDS.filter(q=>q.type==='pbq-sequence'&&q._trimmedFrom).map(q=>q.id);
    return {bad,hits,seqGaps};})()`);
  ok(!tags.bad.length, 'every PBQ is tagged with a real SY0-701 objective matching its domain and reference: ' + tags.bad.join('; '));
  ok(!tags.hits.length, 'no SY0-601/801-only or beyond-depth terms in PBQs: ' + tags.hits.join(', '));
  ok(!tags.seqGaps.length, 'ordering PBQs are curated, not trimmed (no missing process steps): ' + tags.seqGaps.join(','));
  // MCQ item-writing guards: no answer-length cue, CompTIA phrasing, no retired malware terms
  const style = await W(`(()=>{const sg=SEED_QUESTIONS.filter(q=>q.type==='mcq-single');let lon=0,sho=0,strict=[];
    sg.forEach(q=>{const L=q.options.map(o=>o.text.length),k=q.options.find(o=>o.correct).text.length;if(k===Math.max(...L))lon++;if(k===Math.min(...L))sho++;});
    SEED_QUESTIONS.forEach(q=>{const k=Math.min(...q.options.filter(o=>o.correct).map(o=>o.text.length)),d=Math.max(...q.options.filter(o=>!o.correct).map(o=>o.text.length));if(k>d&&k>16)strict.push(q.id);});
    const wof=SEED_QUESTIONS.filter(q=>/which of the following/i.test(q.stem)).length/SEED_QUESTIONS.length;
    const retired=SEED_QUESTIONS.filter(q=>/\\b(fileless|adware|ITIL|EV certificate|OV certificate|NIST SP 800-61)\\b/i.test(q.stem+JSON.stringify(q.options))).map(q=>q.id);
    return {lon:lon/sg.length,sho:sho/sg.length,strict,wof,retired};})()`);
  ok(style.lon <= 0.30, 'correct answer is the longest option in <=30% of single-answer MCQs, got ' + Math.round(style.lon*100) + '%');
  ok(style.sho <= 0.40, 'correct answer is the shortest option in <=40% of single-answer MCQs, got ' + Math.round(style.sho*100) + '%');
  ok(style.strict.length <= 3, 'correct answer strictly longer than every distractor in <=3 MCQs: ' + style.strict.join(','));
  ok(style.wof >= 0.85, 'CompTIA "Which of the following" phrasing in >=85% of MCQs, got ' + Math.round(style.wof*100) + '%');
  ok(!style.retired.length, 'no retired (SY0-601) terms in MCQ stems/options: ' + style.retired.join(','));
  const fresh = await W(`(()=>{const seenIds=SEED_QUESTIONS.slice(0,300).map(q=>q.id);
    const saved=localStorage.getItem(ATTEMPTS_KEY);
    localStorage.setItem(ATTEMPTS_KEY,JSON.stringify([{mode:'study',at:Date.now(),score:50,correct:1,total:300,key:'fx',items:seenIds.map(id=>({id,ok:true}))}]));
    const r=freshFormIds(), idx=_qIndex(), qs=r.ids.map(id=>idx[id]);
    const pb=qs.filter(q=>q&&String(q.type).startsWith('pbq')).length, mc=qs.filter(q=>q&&q.options);
    const reused=mc.filter(q=>seenIds.includes(q.id)).length, dom={};mc.forEach(q=>dom[q.domain]=(dom[q.domain]||0)+1);
    if(saved===null)localStorage.removeItem(ATTEMPTS_KEY);else localStorage.setItem(ATTEMPTS_KEY,saved);
    return {n:r.ids.length,uniq:new Set(r.ids).size,missing:qs.filter(q=>!q).length,pb,reused,dom};})()`);
  ok(fresh.n === 90 && fresh.uniq === 90 && !fresh.missing, 'fresh form: 90 unique, resolvable items');
  ok(fresh.pb === 5, 'fresh form: one PBQ per domain, got ' + fresh.pb);
  ok(fresh.reused === 0, 'fresh form: no already-answered MCQs while unseen ones remain, reused ' + fresh.reused);
  ok(fresh.dom['4.0'] > fresh.dom['1.0'] && fresh.dom['2.0'] > fresh.dom['1.0'], 'fresh form follows domain weights ' + JSON.stringify(fresh.dom));
  ok(ci.clearMcq.length <= 5, 'phrase-answer MCQs where the key is 1.5x longer than every distractor: ' + ci.clearMcq.join(','));
  ok(ci.clearPbq <= 3, 'PBQ decisions where the key is 1.5x longer: ' + ci.clearPbq);

  section('SY0-701 scope and answer leaks');
  const sc = await W(`(()=>{
    const pool=[...SEED_QUESTIONS,...PBQ_EXAM_POOL];
    const bad=/\\b(quantum|post-quantum|Shor|CMMC|FedRAMP|DFARS|COBIT|FERPA|GLBA|PIPEDA|CCPA|Kerberoast\\w*|CloudTrail|GuardDuty|AWS|Azure AD|FIPS ?140|SP 800-131A)\\b/i;
    const scope=pool.filter(q=>bad.test(JSON.stringify(q))).map(q=>q.id);
    const leakRules=PBQ_EXAM_POOL.filter(q=>q.type==='pbq-firewall').flatMap(q=>q.rules.filter(r=>!r.locked&&/must|should be|not authori[sz]ed|bypasses/i.test(r.description||'')).map(r=>q.id+':'+r.description));
    const leakLogs=PBQ_EXAM_POOL.filter(q=>q.type==='pbq-log').filter(q=>{const txt=(q.logs||[]).map(l=>l.msg).join(' ').toLowerCase();
      return txt.includes(String(q.correctAttack).toLowerCase())||/possible c2|stuffing pattern|layer-7 ddos|geoip block applied/.test(txt);}).map(q=>q.id);
    const pbq2=PBQ_SEEDS.find(q=>q.id==='pbq002');const srcs=new Set((pbq2.logs||[]).filter(l=>/WEB:|IDS:/.test(l.msg)&&!/customer/.test(l.msg)).map(l=>(l.msg.match(/198\\.51\\.100\\.\\d+/)||[])[0]).filter(Boolean));
    return {scope,leakRules,leakLogs,pbq2Single:srcs.size===1&&!/ddos/i.test(pbq2.correctAttack)};})()`);
  ok(!sc.scope.length, 'no out-of-scope terms in exam content: ' + sc.scope.join(','));
  ok(!sc.leakRules.length, 'firewall rule labels do not reveal the action: ' + sc.leakRules.join('; '));
  ok(!sc.leakLogs.length, 'log PBQs do not print their own answer: ' + sc.leakLogs.join(','));
  ok(sc.pbq2Single, 'pbq002: single attack source keyed as DoS, not DDoS');

  section('full-credit and blank exams via the engine');
  for (const v of [1, 3]) {
    const r = await W(`(()=>{_doLaunch({mode:'exam',variant:${v},label:'Full Exam'});
      S.questions.forEach(q=>S.answers[q.id]=__oracle(q));submitExam();
      return {scaled:+document.getElementById('r-score').textContent,pf:document.getElementById('r-pf').textContent,
        stats:Object.fromEntries([...document.querySelectorAll('#r-stats .r-stat')].map(x=>[x.dataset.k,+x.querySelector('.r-stat-n').textContent||0]))};})()`);
    ok(r.scaled === 900 && /^Pass$/.test(r.pf), `form ${v} all-correct → 900 Pass (${r.scaled} ${r.pf})`);
    ok(r.stats.correct === 90 && r.stats.wrong === 0, `form ${v} all-correct stats ${JSON.stringify(r.stats)}`);
    await W(`exitReviewMode();restartExam()`);
  }
  const blank = await W(`(()=>{_doLaunch({mode:'exam',variant:2,label:'Full Exam B'});submitExam();
    const m=reviewMetrics();
    return {scaled:+document.getElementById('r-score').textContent,stats:Object.fromEntries([...document.querySelectorAll('#r-stats .r-stat')].map(x=>[x.dataset.k,+x.querySelector('.r-stat-n').textContent||0])),m};})()`);
  ok(blank.scaled < 750, 'blank exam fails: ' + blank.scaled);
  ok(blank.stats.correct + (blank.stats.partial||0) + blank.stats.wrong + blank.stats.skipped === 90, 'results tiles sum to 90: ' + JSON.stringify(blank.stats));
  ok(blank.stats.wrong === blank.m.incorrect && blank.stats.skipped === blank.m.incomplete, `results Incorrect/Unanswered match review metrics (${blank.stats.wrong}/${blank.stats.skipped} vs ${blank.m.incorrect}/${blank.m.incomplete})`);
  await W(`exitReviewMode();restartExam()`);

  section('mid-exam review must not leak correctness');
  const leak = await W(`(()=>{_doLaunch({mode:'exam',variant:1,label:'Full Exam A'});
    const q=S.questions.find(q=>q.type==='mcq-single');S.answers[q.id]=q.options.find(o=>!o.correct).id;
    openExamReview();const t=document.getElementById('exam-review-phase').textContent;
    const r={correct:/\\bCorrect\\b/.test(t),incorrect:/\\bIncorrect\\b/.test(t),pct:/\\d+%/.test(t),cls:!!document.querySelector('#exam-review-phase .xrev-item.incorrect, #exam-review-phase .xrev-item.correct')};
    closeExamReview();return r;})()`);
  ok(!leak.correct && !leak.incorrect && !leak.pct && !leak.cls, 'live review grid hides grading ' + JSON.stringify(leak));
  const navLeak = await W(`document.querySelectorAll('#q-grid .q-chip.correct, #q-grid .q-chip.incorrect').length`);
  ok(navLeak === 0, 'navigator hides grading while live');
  await W(`abandonLiveExam();S.endTime=Date.now();restartExam()`);

  section('domain exams');
  const dx = await W(`(()=>{const out=[];
    ['1.0','2.0','3.0','4.0','5.0'].forEach(d=>{const seen=new Set();
      for(let k=1;k<=3;k++){const ids=domainExamIds(d,k);
        _doLaunch({mode:'exam',timeLimit:1800,explain:false,label:'D',launchOpts:{explicitIds:ids}});
        const n=S.questions.length,pb=S.questions.filter(q=>q.type.startsWith('pbq')).length;
        const wrongDom=S.questions.filter(q=>q.domain!==d).length;let overlap=0;
        ids.forEach(id=>{if(seen.has(id))overlap++;seen.add(id);});
        out.push({d,k,n,pb,wrongDom,overlap,t:S.timeRemaining,ex:S.showExplanations});
        abandonLiveExam();S.endTime=Date.now();}
    });S.questions=[];S.endTime=null;return out;})()`);
  dx.forEach(x => ok(x.n === 30 && x.pb === 3 && x.wrongDom === 0 && x.overlap === 0 && x.t === 1800 && !x.ex, 'domain exam ' + JSON.stringify(x)));

  section('SY0-801 removed');
  const g801 = await W(`({sy801:typeof SY801_MCQS, launch:typeof launchSY801, route:!!ROUTES['#/sy801'], nav:!!document.querySelector('[data-route="#/sy801"]'), title:document.title})`);
  ok(g801.sy801 === 'undefined' && g801.launch === 'undefined' && !g801.route && !g801.nav && !/801/.test(g801.title), 'no SY0-801 module ' + JSON.stringify(g801));

  section('study mode');
  const st = await W(`(()=>{_doLaunch({mode:'study',count:20,explain:true});
    const n=S.questions.length;const danger=document.querySelectorAll('#q-grid .danger-unanswered').length;
    const timer=document.getElementById('timer').textContent;const wrapRed=document.getElementById('timer-wrap').classList.contains('red');
    const q=S.questions.find(q=>q.type==='mcq-single');const i=S.questions.indexOf(q);goTo(i);
    const hint=document.querySelector('#content-area .hint-btn');const hintText=hint?hint.textContent:'';
    if(hint)hint.click();
    const hintShown=document.querySelector('#content-area .hint-panel.visible')?.textContent||'';
    document.querySelector('#content-area .opt-row[data-opt="'+q.options.find(o=>o.correct).id+'"]').click();
    const exp=!!document.querySelector('#content-area .review-explanation');
    const hintAfter=document.querySelector('#content-area .hint-panel.visible')?.textContent||'';
    return {n,danger,timer,wrapRed,exp,hintText,hintShown,hintAfter};})()`);
  ok(st.n === 20, 'study 20 items');
  ok(st.timer === '∞', 'untimed study shows ∞');
  ok(st.danger === 0, 'untimed study: no "time running out" chips, got ' + st.danger);
  ok(!st.wrapRed, 'untimed study: timer not red');
  ok(st.exp, 'study shows explanation after answering');
  ok(!/penalty/i.test(st.hintText), 'hint button does not promise a penalty that is never applied: ' + st.hintText);
  ok(st.hintShown && st.hintAfter === st.hintShown, 'hint stays visible after answering');
  await W(`submitExam()`); await p.waitForTimeout(200);
  const att = await W(`JSON.parse(localStorage.getItem('sy0701_attempts_v2')||'[]').slice(-1)[0]`);
  ok(att && att.mode === 'study' && att.total === 20, 'study attempt recorded');
  await W(`exitReviewMode&&exitReviewMode();restartExam()`);

  section('keyboard');
  await W(`_doLaunch({mode:'exam',variant:4,label:'Full Exam D'})`);
  await p.keyboard.press('ArrowRight'); ok(await W(`S.currentIdx`) === 1, 'ArrowRight next');
  await p.keyboard.press('f'); ok(await W(`S.flags.size`) === 1, 'F flags');
  const qt = await W(`S.questions[1].type`);
  if (qt === 'mcq-single') { await p.keyboard.press('1'); ok(await W(`S.answers[S.questions[1].id]===S.questions[1].options[0].id`), '1 picks first option'); }
  await p.keyboard.press('p'); ok(await W(`S.pauseStart!==null`), 'P pauses');
  await p.keyboard.press('ArrowRight'); ok(await W(`S.currentIdx`) === 1, 'no navigation while paused');
  await p.keyboard.press('p'); ok(await W(`S.pauseStart===null`), 'P resumes');
  await W(`openModal('modal-end')`); await p.keyboard.press('ArrowRight');
  ok(await W(`S.currentIdx`) === 1, 'arrow keys do not move the exam behind an open modal');
  await W(`closeModal('modal-end')`);

  section('snapshot + reload resume');
  await W(`S.answers[S.questions[0].id]=__oracle(S.questions[0]);goTo(5);togglePause();`);
  await p.waitForTimeout(1200);
  await W(`saveExamSnapshot()`);
  const before = await W(`({idx:S.currentIdx,t:S.timeRemaining,flags:S.flags.size,ans:Object.keys(S.answers).length,paused:S.pausedMs+(Date.now()-S.pauseStart)})`);
  p.removeAllListeners('dialog'); p.on('dialog', d => d.accept());
  await p.reload(); await p.waitForTimeout(600);
  await W(`location.hash='#/exam'`); await p.waitForTimeout(200);
  await W(`launchSession({mode:'exam',variant:1,label:'Full Exam A'})`); await p.waitForTimeout(100);
  ok(await W(`document.getElementById('modal-resume').classList.contains('open')`), 'resume modal after reload');
  await W(`resumeFromModal()`);
  const after = await W(`({idx:S.currentIdx,t:S.timeRemaining,flags:S.flags.size,ans:Object.keys(S.answers).length,label:S.sessionLabel,elapsed:Date.now()-S.startTime})`);
  ok(after.idx === before.idx && after.t === before.t && after.flags === before.flags && after.ans === before.ans && after.label === 'Full Exam D', 'resume restores state ' + JSON.stringify([before, after]));
  ok(after.elapsed < 1000, 'paused time is not billed as working time after resume (elapsed ' + after.elapsed + 'ms)');
  await W(`abandonLiveExam();S.endTime=Date.now();discardExamSnapshot();restartExam()`);

  section('results actions');
  const ra = await W(`(()=>{_doLaunch({mode:'exam',variant:2,label:'Full Exam B'});submitExam();
    retakeExam();startBriefed();const r={live:isExamLive(),label:S.sessionLabel,variant:S.examVariant,n:S.questions.length,t:S.timeRemaining};
    abandonLiveExam();S.endTime=Date.now();restartExam();
    _doLaunch({mode:'exam',timeLimit:1800,explain:false,label:'Domain 2 · Exam 1',launchOpts:{explicitIds:domainExamIds('2.0',1)}});submitExam();
    retakeExam();startBriefed();r.dl=S.sessionLabel;r.dn=S.questions.length;r.dt=S.timeRemaining;
    abandonLiveExam();S.endTime=Date.now();submitExam();backToDashboardFromReview();
    r.dash=document.getElementById('screen-dashboard').classList.contains('active');r.rm=S.reviewMode;return r;})()`);
  ok(ra.live && ra.label === 'Full Exam B' && ra.variant === 2 && ra.n === 90 && ra.t === 5400, 'Retake relaunches the same full form ' + JSON.stringify(ra));
  ok(ra.dl === 'Domain 2 · Exam 1' && ra.dn === 30 && ra.dt === 1800, 'Retake relaunches the same domain exam');
  ok(ra.dash && !ra.rm, 'Dashboard button leaves review and routes home');

  section('pass threshold consistency');
  const pr = await W(`(()=>{localStorage.setItem('sy0701_attempts_v2',JSON.stringify([{mode:'exam',at:Date.now(),key:'t1',total:90,correct:74,score:82,dur:3000,items:[]}]));
    location.hash='#/analytics';route();const t=document.getElementById('analytics-root').textContent;
    return {scaled:calcScaledScore(82),hundred:/100%/.test(t),s81:calcScaledScore(81),s70:calcScaledScore(70),s0:calcScaledScore(0),s100:calcScaledScore(100)};})()`);
  ok(pr.scaled >= 750 && pr.hundred, 'a raw-82 exam (scaled ' + pr.scaled + ') counts as a pass in analytics');
  ok(pr.s81 < 750 && pr.s70 === 660 && pr.s0 === 100 && pr.s100 === 900, 'linear scale: 81% fails, 70% = 660, 0 = 100, 100 = 900 ' + JSON.stringify(pr));
  const ab = await W(`(()=>{localStorage.removeItem('sy0701_attempts_v2');_doLaunch({mode:'exam',variant:2,label:'Full Exam B'});
    S.questions.slice(0,10).forEach(q=>{if(q.type==='mcq-single')S.answers[q.id]=q.options[0].id;});submitExam();
    const n=JSON.parse(localStorage.getItem('sy0701_attempts_v2')||'[]').length;const b=document.getElementById('r-discard');
    return {n,dis:b.disabled,lab:b.textContent.trim()};})()`);
  ok(ab.n === 0 && ab.dis && /Not counted/.test(ab.lab), 'an exam ended with under a quarter answered is not recorded ' + JSON.stringify(ab));
  await W(`exitReviewMode();restartExam()`);
  await W(`localStorage.removeItem('sy0701_attempts_v2')`);

  section('XSS / escaping');
  const x = await W(`(()=>{const q={id:'xss1',type:'mcq-single',domain:'1.0',obj:'1.1',stem:'<img src=x onerror=window.__x=1> **bold**',options:[{id:'A',text:'<b>a</b>',correct:true},{id:'B',text:'b'}],explanation:'<script>x</script>'};
    S.mode='study';S.questions=[q];S.currentIdx=0;S.answers={xss1:'A'};S.showExplanations=true;S.reviewMode=false;renderQ();
    const r={img:!!document.querySelector('#content-area img'),bold:!!document.querySelector('#content-area .q-stem strong'),x:window.__x};S.questions=[];return r;})()`);
  ok(!x.img && x.bold && !x.x, 'stems escaped, **bold** formatted');

  section('routes: no errors and no horizontal overflow (desktop + phone)');
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await p.setViewportSize(vp);
    for (const h of ['#/', '#/exam', '#/study', '#/lab', '#/review', '#/analytics', '#/settings']) {
      await W(`location.hash=${JSON.stringify(h)}`); await p.waitForTimeout(150);
      const ov = await p.evaluate(() => { const a = document.querySelector('.screen.active'); return a.scrollWidth - a.clientWidth; });
      ok(ov <= 1, `${h} @${vp.width}: horizontal overflow ${ov}px`);
    }
    await W(`_doLaunch({mode:'exam',variant:5,label:'Full Exam E'})`);
    for (let i = 0; i < 90; i++) {
      const isP = await W(`S.questions[${i}].type.startsWith('pbq')`);
      if (!isP && i % 15) continue;
      await W(`goTo(${i})`);
      const ov = await p.evaluate(() => { const c = document.getElementById('content-area'); return c.scrollWidth - c.clientWidth; });
      ok(ov <= 1, `exam item ${i + 1} @${vp.width}: horizontal overflow ${ov}px`);
    }
    await W(`abandonLiveExam();S.endTime=Date.now();restartExam()`);
  }

  ok(errs.length === 0, 'console errors: ' + errs.slice(0, 5).join(' | '));
  console.log(`whitebox: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
