# Project State

## Objective
SY0-701 Security+ exam simulator: five full-length exam forms, drills, interactive PBQ practice, post-exam review and analytics. Deployed as a single static page.

## Stack
- frontend: vanilla HTML/CSS/JS, no build step: `index.html` (markup), `assets/app.js`, `assets/app.css`, `assets/boot.js`, `assets/fonts/` (IBM Plex, OFL)
- backend: none (static hosting); optional Supabase for cross-device sync
- database: browser localStorage (authoritative); Supabase `sim_attempts` + `sim_deleted` (tombstones) via `sim_push`/`sim_pull`/`sim_forget`/`sim_delete`/`sim_deleted_keys` RPCs (optional mirror)
- auth: none; a random sync key scopes cloud rows (only its sha256 is stored)
- deployment: Vercel static (`vercel.json`, outputDirectory `.`)
- repo: `cyr6x/mcq-pbq-sim-vercel`

## Architecture Facts
- `assets/app.js` holds the engine + shell (classic script). `const S` is a lexical global (not on `window`); tests must use `window.eval`.
- No inline handlers: markup uses `data-on-click|change|input|keydown|focus|blur="fn(args);fn2()"`. `_parseActions` parses literals, object/array literals, `this.x`, `event.x` and calls to names in the `ACTIONS` allow-list. **Add any new handler function to `ACTIONS`** or it is refused (tests/csp.js catches this).
- Screen system: `.screen.active`. Hash router `route()` reads `location.hash`; `ROUTES` maps hashes to screens. The exam screen is a full-screen flow protected from routing while live (`isExamLive()`).
- Question bank: `SEED_V1` (15) + `BULK_MCQS` (255) + `DOMAIN_EXPANSION_MCQ` (180) + `EXHIBIT_MCQ` (30, with `evidence`) = **480 MCQs** (92/96/95/104/93 per domain); `PBQ_SEEDS` = **70 PBQs across 9 families** (30 original + 40 in `DOMAIN_EXPANSION_PBQ`, pushed onto the array at load; at least 9 PBQs per domain) (`pbq-firewall`, `pbq-log`, `pbq-sequence`, `pbq-placement`, `pbq-compliance`, `pbq-vulnscan`, `pbq-crypto`, `pbq-terminal`, `pbq-packet`).
- Exam forms: `EXAM_VARIANTS` = A–E with deterministic seeds. `EXAM_PBQ_DISTRIBUTION = [5,4,6,5,4]` (24 PBQs allocated). `partitionPBQsByForm(pool, 5)` returns five disjoint PBQ slices (zero cross-form overlap, type variety maximised per form); cached by `pbqForms()`.
- Form order: `buildStrictExamOrder(pbqs, mcqs, variantId)` interleaves PBQs into the 90 items using seeded per-PBQ segments (one PBQ per segment, never at index 0 or 89), so PBQs are scattered rather than clustered. Exam = 90 items / 5400 s.
- Review: post-exam review runs **inside `#exam-screen`**. `showReview(filter)` sets `S.reviewMode`, `#exam-screen[data-review-mode="true"]` and `data-ephase="review"`; `renderExamReview(f)` paints the grid from `#exam-review-phase`; `openReviewItem(i)` sets `data-ephase="item"` and renders the read-only item with `renderReviewChrome()`.
- Attempt data: `attempts` records `{mode,variant,label,at,score,correct,total,dur,items[],key}`, stored in `sy0701_attempts_v2` (capped 200). `sy0701_stats` is derived per question and is rebuilt from attempts after cloud merge.
- Snapshot/resume: `sy0701_exam_snapshot` autosaves every 5 s; resume restores questions, index, answers, flags, timer, variant and clears review chrome.
- Preferences: `appPrefs` (`amber`, `red`, `focusNotice`, `autoAdvance`), `sy0701_panels`, theme in `appTheme`.
- Icons: inline SVG sprite (`<symbol id="i-*">`) at top of `<body>`; `.ico` class inherits stroke.
- Cloud sync: settings panel → dynamic `import()` of `@supabase/supabase-js` only when configured; local data is never deleted by connecting; uploads are idempotent via `client_key`; RLS scopes rows to `auth.uid()`.

## Round 2026-12-14: item-writing pass against CompTIA's published style
- Benchmarked against CompTIA's own V7 practice page, ITExams and FigigExams screenshots: CompTIA uses short scenarios, "Which of the following...", same-category options of similar length. Our difficulty matched; our wording and option lengths did not.
- **Answer-length cue removed**: the key was the longest option in 55% of single-answer MCQs (253/480 had the key at least as long as every distractor). ~370 option edits across all five domains; now longest 9%, shortest 31%, mean key/distractor length 1.00. Throwaway distractors (invented acronym expansions, wrong-category options) replaced with same-category near misses (e.g. SOAR vs SIEM/XDR/UEBA; EDR vs DLP/SIEM/NIDS; control categories now Managerial/Technical/Operational/Physical).
- **CompTIA phrasing**: question sentences converted to "Which of the following..." (94% of MCQs) and BEST added where the scenario supports a judgement (qualifier share 27% -> 42%). Stems, keys and explanations otherwise unchanged.
- **Scope**: r024 (fileless) rewritten to rootkit; r228 reframed to on-host indicators; Adware distractors -> Bloatware; r061 drops the NIST SP 800-61 reference; dx042/dx044 drop OV/EV.
- **Fresh form** (`launchFreshForm`/`freshFormIds`): a 90-item exam at domain weights from the least-answered questions (never-answered first) plus one least-seen PBQ per domain; counts as a full-length sitting. Card shows how many MCQs remain unanswered.
- Tests: whitebox 170 (adds length-cue, phrasing, retired-term and fresh-form guards); audit exhibit rule no longer trips on "Which of the following log sources".

## Round 2026-12-09: deletion, PBQ scope review, SY0-801 removed, accessibility
- **SY0-801 preview removed** (V8 content returns as its own exam once multi-exam support lands). Old attempts recorded on the 801 track stay in history tagged "Retired SY0-801, not counted" and are excluded from stats.
- **Attempt deletion**: `deleteAttempts(keys)` removes attempts, rebuilds stats and shows an 8 s undo toast (`undoDelete`, `_commitUndo`). Tombstones live in `sy0701_deleted` (key → 0 unsent / 1 confirmed, capped 2000). Entry points: trash button per history row, Select mode with bulk delete (`histToggleAll`/`histSelect`/`histPick`/`histDeleteSelected`), "Don't count this attempt" on results (`deleteLastAttempt`), Settings → Import JSON (`importProgress`, validated through `_cleanRemoteRow`, 5 MB cap) and Erase all.
- **Cloud**: `cloudSync` sends unsent tombstones via `sim_delete` (≤500 per call; pending-undo keys held back), pushes, pulls, reads `sim_deleted_keys` and filters the merge. `sim_push` refuses tombstoned keys server-side, so another device cannot resurrect them. Old schema (RPC 404/PGRST202) degrades to local-only deletion with a "re-run schema.sql" notice.
- **PBQ scope review (all 70)**: every PBQ objective verified against `OBJ701`; references normalised to `Objective X.Y - <official title>`. Retagged 12 PBQs to their true objective (IR → 4.8, forensics → 4.9, vuln mgmt → 4.3, pentest → 5.5). Sequence PBQs curated to five valid steps so the right-sizer no longer drops containment, CAB approval etc. Out-of-scope content replaced: fileless (→ logic bomb), SOC 2, kubectl/NetworkPolicy, NIST SP 800-61, EV/OV certificates, ITIL, community cloud, disposal zone. Six PBQs rewritten (pbq005, 026, 040, 058, 059, 066). Explanations now only reference displayed items. `PBQ_OUT_OF_SCOPE` is empty; domain counts 14/10/16/17/13.
- **Accessibility**: labelled every PBQ select, focusable labelled log/evidence regions, strike button moved beside (not inside) the option row (`.opt-cell`), valid roles on drag zones, `dl` markup fixed, AA contrast fixes for Paper code panels, status colours, Graphite danger and text on accent (`--on-accent`).
- **Performance/SEO**: `app.js` loaded with `defer`, meta description, theme-color, SVG favicon. Lighthouse: mobile 94/100/100/100, desktop 100/100/100/100.

## Per-Domain Exams (added 2026-11)
- Every domain runs **three disjoint 30-question exams** (`Domain N · Exam 1/2/3`): 27 MCQs + 3 PBQs, 30-minute timer, no explanations until review.
- Pooling: `_domainExamPools()` groups each domain's 90 MCQs by sub-objective, gives each objective a proportional quota for the 81 slots that will be used (27 x 3), trims the remainder from the largest objectives, and deals the result round-robin across the three exams. Objective order rotates each rank so the modulo-3 deal cannot send the same objectives to the same exam every cycle. PBQs are grouped by engine type and dealt the same way, so each exam gets a mix of families. All three exams in a domain use **90 distinct MCQs and 9 distinct PBQs**; pools are cached for the page lifetime, so ordering is stable across launches and re-renders.
- Launch path: `launchDomainExam(d,k)` builds an explicit id list (`domainExamIds`) with the three PBQs spliced in at positions 8, 17 and 26, then calls `launchSession({mode:'exam',timeLimit:1800,explain:false,label:'Domain N · Exam k',launchOpts:{explicitIds}})`. The exam branch of `buildExamQuestions` now honours `launchOpts.explicitIds` (fixed-id exam sets) before falling back to `EXAM_VARIANTS`, so domain sets get exam-mode scoring, pass/fail, post-exam review and the scaled score, while still drawing an exact pre-computed list. Because a label is supplied, `_syncTrackChrome()` shows the set name in the top bar.
- Dashboard/analytics "full-length" counts now require `mode==='exam' && total===90`, so a 30-item domain set is not counted as a full-length sitting.
- UI: `renderSets()` renders one section per domain plus three cards each (15 cards total) via `domainExamSections()`; the dashboard has a `Domain exams` quick card. Card copy states 27 MCQs / 3 PBQs / 30 min.
- The old single "Domain 1-5 · 30 questions" drill cards were removed from `EXAM_SETS`; the study-mode domain filter still exists for free-form drills.
- Content provenance: the 180 new MCQs and 40 new PBQs were written for this page against the published SY0-701 objective list (no dump content). New items use ids `dx001`-`dx180` and `pbq031`-`pbq070`; every item carries `obj` and a `reference` of the form `Objective X.Y - <topic>`.

## Answer-Pattern Fix + Live Audit (2026-12-04)
- Bug: the domain-exam branch of `buildExamQuestions()` returned before `_shuffleQuestion`, so domain exams showed stored order, and 57% of stored keys were "A". Domain exams now shuffle; stored keys in `BULK_MCQS`/`DOMAIN_EXPANSION_MCQ` sit at a pseudo-random position per question (whyWrong remapped).
- `_balanceKeys(S.questions)` runs in `_doLaunch()` after every build: single-answer keys are spread evenly across the letters in random order, and runs of four identical letters are broken up.
- Eight single-answer stems that said "Which two/three..." (options are pairs) now say "Which pair/set...", so they no longer read like multi-selects.
- `tests/audit.js`: launches every exam path (5 forms, 15 domain exams, 4 drills), sits all 20 forms and domain exams through the UI with the keys, and checks: key-letter share <= 36% and no run of 4, multi-select stem/count agreement, all/none-of-the-above, key text in stem, exhibit references, letter references in explanations, duplicate stems, whyWrong keys, PBQ keys selectable and supported by the evidence, grading = 1 after clicking the key, 900 for an all-correct sitting, review highlighting, PBQ Lab launch for every family.

## Cram Sheet Coverage Pass (2026-12-04)
- Ten sections added after mapping the cram sheet against every SY0-701 objective: physical security & deception (1.2), data types & classification (3.3), architecture & infrastructure incl. fail-open/closed, active/passive, inline/tap, firewall types (3.1-3.2), resilience & recovery testing (3.4), vulnerability management (4.3), assessments & penetration testing (5.5), access control/passwords/PAM (4.6), malware/indicators/specialist attacks (2.4), security operations & automation (4.1, 4.4, 4.5, 4.7), risk management & governance detail (5.1-5.4). Post-quantum row removed earlier as out of scope.

## Full Content Audit (2026-12-04)
Every MCQ and PBQ was read against the SY0-701 objectives.
- **Out of scope, replaced**: r042 and dx042 (post-quantum cryptography is SY0-601/SY0-801, not 701), s004 (offensive C2 tradecraft), s013 (CMMC/DFARS/FedRAMP), s014 (COBIT/SOX 404), dx166 (audit sampling technique). Cram sheet post-quantum row removed. r159 COBIT distractor -> ISO 31000.
- **Vendor/over-specific detail neutralised**: s001 (AWS/CloudTrail), s002 (NIST SP 800-131A, named curves), s005 (Azure AD, Kerberoasting), s010 (Windows event IDs), s011 (blue-green jargon), pbq011 and pbq048 (AWS service names), pbq007 (FIPS 140-3).
- **Wrong or ambiguous keys fixed**: dx160 (financial-reporting controls are SOC 1; reworded to a SOC 2 Type II question), dx113 (masking vs tokenization), dx108 (stem pointed at passive IDS), dx011 (quarantine preventive vs corrective), dx024 (ITIL change category), dx159 (HIPAA BAA -> MOA vs MOU), dx074 (out-of-scope distractors).
- **PBQs**: pbq002 rebuilt (logs no longer name the attack; one source keyed as DoS not DDoS; no "[SYN] ESTABLISHED", source port 22 or "A (reverse lookup)"; remediation no longer printed in the log). Firewall rule labels in pbq001/008/015/022/041/042 no longer reveal the action. pbq009 evidence now proves credential stuffing (breach-corpus match) and has distinct asset IPs. pbq016 lure is a .docm from a link. pbq029 `last` no longer shows an attacker root login. pbq031/032 logs no longer label the answer. pbq004 re-keyed (active scanner is a legitimate internal control). pbq025 rebuilt on 701 zero trust control plane / data plane (was CISA pillars), now objective 1.2. pbq033 Competitor -> Shadow IT (701 actor list). pbq021 opinion nodes replaced. Ambiguous zone items fixed in pbq043, 044, 062, 064, 068.
- **Kept after review**: vulnerability-scan rankings (justified by asset criticality, exposure and exploit status), both packet captures, terminal triage pbq037/050, sequence PBQs.
- **Tests**: whitebox 159/159 adds out-of-scope term, firewall-label leak, log self-labelling and pbq002 DoS assertions.

## Cram Sheet (2026-12-02)
- New route `#/ref` (`screen-ref`, `renderRef()`), sidebar entry "Cram sheet" and phone tab "Cram" (Study moved under More). Data in `REF_SECTIONS` (12 sections, 230+ rows: ports, crypto, PKI, acronyms, standards/frameworks/regulations, governance and agreements, risk and resilience, incident response and forensics, control categories/types, identity and access, wireless/network, attack quick ID). Each row's first cell is the flashcard front.
- Search filters live without losing focus (`refSearch` re-renders only `#ref-body`); section chips; flashcard drill (`refDeal/refFlip/refStep`) with Back / Still learning / Got it. Tables stack into labelled cards under 640px.
- `tests/cram.js` 31/31 (row integrity, spot-checked facts, routing and nav highlight, search focus, empty state, chip filter, flashcards, no overflow, desktop and phone).

## Mobile UX + Answer-Balance Pass (2026-12-02)
- **Compact exam layout** (`#exam-screen[data-layout="compact"]`, `applyExamLayout()`, `PREFS.examLayout` = auto | compact | full; auto = width <= 760 or height <= 520). Top bar keeps only the menu button, `#xm-count` (n / 90), a flag marker and the timer (score pill in review). `.xhead`, brand, pause/fullscreen/settings/home icons and the edge arrows are hidden. Fixed bottom bar `#x-bottom`: Prev, Flag, answered-count (opens item review), Next (reads "Review" on the last item); hidden on the review grid and in post-exam review, which keeps its own `.xfoot`. Exam menu sheet `#x-sheet` (button or M key; Escape closes): progress, optional domain line, Pause, Navigator, Fullscreen, Settings, Show/Hide domain, Leave & save (Exit review in review), End exam/Finish session. Swipe left/right on the question card moves between items (ignored on tables, evidence panes, form controls, slow or mostly vertical gestures). Evidence tables keep one line per row and scroll sideways. S24+ measurements: question starts at 72px instead of 258px (portrait) and 62px instead of 233px (landscape); Next is reachable in portrait.
- **Domain/objective hidden in live exams** on every screen (`#exam-screen[data-meta="off"]`, `PREFS.examMeta` default false, toggle in the sheet and Settings). Study mode and review always show them.
- **Phone app navigation**: bottom tab bar `#tabbar` (Home, Exams, Study, Stats, More) at <= 940px replaces the floating burger; More opens the existing sidebar with a tap-outside scrim. Desktop keeps the sidebar and full exam chrome.
- **Answer-length giveaway removed**: on the live version the correct option was noticeably the longest (>= 1.2x every alternative) in 47% of single-answer MCQs; now 26% (chance is 25%). Items where a phrase answer was >= 1.5x longer than every distractor went from 106 to 0 (10 remain, all single-term names). 138 MCQs had distractors rewritten to the same level of plausible detail or the key tightened; joke distractors removed. PBQ decision options: 45 crypto/terminal/packet decision sets rebuilt as near-miss choices (no "ROT13", "key in a desk drawer", "public spreadsheet"); strong length giveaways 16 -> 2.
- **PBQ scope**: pbq012 rebuilt around objective 5.4 privacy concepts (right to be forgotten, controller vs processor, owner vs custodian, data inventory) instead of CCPA/FERPA/GLBA/PIPEDA; pbq005 swaps CMMC/FedRAMP for ISO 27001/NIST CSF; pbq055 swaps the HIPAA business associate agreement for a business partners agreement; pbq066 (ITIL change types) and pbq040 (community/edge deployment models) added to `PBQ_OUT_OF_SCOPE` (Lab only). FIPS 140-3/curve/Argon2id detail replaced with exam-level wording.
- **Bug fixed**: `_fixCount()` rewrote any digit equal to the trimmed count, turning "10.20.6.40" into "10.20.six.40" in pbq042 (live since the previous release). It now rewrites only spelled-out counts. Placement trimming now keeps every not-applicable item, so "Two items do not belong" stays true (pbq004, 011, 018, 025 previously kept one).
- **Tests**: new `tests/mobile.js` 114/114 (S24+ 384x832 portrait and 832x384 landscape with touch: tab bar, More drawer, compact chrome present/absent, question top <= 80px, 38px touch targets, Prev/Next/Flag/answered count, swipe both ways, sheet open/Escape/domain toggle/pause, every PBQ fits the width, last-item Review, live grid hides grading, results width, post-exam review bar; 1440px desktop: full layout, M opens the sheet, arrow keys, compact opt-in, domain hidden in exams but shown in study). `tests/whitebox.js` 155/155 adds scenario-text integrity, not-applicable counts, out-of-scope laws, out-of-scope set and length-giveaway ceilings. `tests/examsim.js` 123/123, `tests/cloudsync.js` 23/23.

## Realism + Cloud Sync Pass (2026-11-25, exam-prep focus: SY0-701 only)
- **MCQs**: 199 short recall stems in `BULK_MCQS` (r000-r254) rewritten as original 2-3 sentence scenarios; the bank's median stem is now scenario length (tests assert >= 22 words and none under 12). Keys fixed: r041 (sandbox detonation is Analysis, not Containment), r124 (memory-leak reboot loop is Resource exhaustion, not Race condition), r094 (trade secret -> Restricted), r118 (COPE stem made unambiguous), r010/r114 options rebuilt. 19 multi-selects had throwaway distractors ("Cafeteria menus", "Cable management", "Gut feeling", "holiday"); all replaced with plausible ones (plus dx027). A Form A read-through fixed four more: s008 made vendor-neutral (was AWS accounts/SCP/CMK), "Record-level" -> field-level encryption, an SSO-integration gap no longer keyed as Federation, "Secure enclave / TPM" -> "Secure enclave".
- **PBQs**: `rightSizePBQ()` runs over `PBQ_SEEDS` at load and caps each PBQ at `PBQ_MAX_DECISIONS = 6` scored decisions. Placement/compliance keep round-robin coverage of zones/frameworks; sequence keeps evenly spaced steps and renumbers `correctPosition`; vulnscan keeps the 3-item priority queue plus 3 remediations; firewall locks extra rules at their correct action. Counts stated in scenarios follow the trim ("twelve requirements" -> "six"). `pbqDecisions(q)` and `q._trimmedFrom` support the tests. Before: 30 PBQs at 7-12 decisions; after: all 4-6.
- **Scope**: `PBQ_OUT_OF_SCOPE` marks pbq058 (audit evidence methods) as beyond objective 5.5. Exams draw from `PBQ_EXAM_POOL` (69 PBQs); the Lab still shows pbq058 with a "Beyond SY0-701 scope" tag. Borderline but kept: pbq066 (ITIL change types), pbq040 ("community" cloud).
- **PBQ placement**: `PREFS.pbqFirst` (default true; Settings -> "PBQ placement in exams"). Full forms and domain exams put PBQs first when on, else the previous seeded interleave. Basis: candidate reports; CompTIA does not publish item order.
- **Cloud sync rebuilt** (`supabase/schema.sql`; `cloudRpc`/`cloudSync`/`cloudConnect` in `index.html`). No Supabase Auth and no client library. The app generates a 256-bit sync key (`sk_` + 43 base64url chars). Table `public.sim_attempts` is keyed by `sha256(sync key)`, RLS on, all table privileges revoked from anon/authenticated. The browser calls only `sim_push(p_key, p_rows)` (idempotent, <= 200 rows, constraint-checked), `sim_pull(p_key)` (latest 500) and `sim_forget(p_key)` through `/rest/v1/rpc/*` with the publishable key in `apikey` (legacy JWT anon keys also sent as Bearer). Auto-sync on load, after every attempt and on `online`; offline attempts stay local. Secret keys and non-supabase.co URLs are refused; the project is verified before config is saved. Settings shows the sync key (copy to another device), Sync now, Turn off on this device, Delete cloud copy. The old `attempts` table / anonymous sign-in design is retired.
- **Owner step**: run `supabase/schema.sql` in the target project's SQL editor, then paste URL + publishable key in Settings. The project is in another Supabase account and no credentials were shared, so the live project was not touched.
- **Tests**: `tests/whitebox.js` 149/149 (adds PBQ placement in both modes, decision cap, out-of-scope exclusion, stem length, distractor and count checks); `tests/examsim.js` 123/123 (PBQs now lead Form A); new `tests/cloudsync.js` 23/23 with `tests/fakerest.js` (two browser profiles syncing through the real schema on Postgres 16 as role `anon`; wrong key, secret key, bad URL, offline, isolation between keys, delete). SQL also exercised directly: 13 positive/negative checks (no direct table access, invalid key, check constraints, idempotent retry, non-array payload, helper not callable, only hashes stored); re-running the schema is idempotent.

## Polish + Bug-Fix Pass (2026-11-25)
- **Premium layer**: one token-driven CSS block appended at the end of the stylesheet (`PREMIUM LAYER`), with per-theme values for slate, light and AMOLED (`--accent-2`, `--grad-accent`, `--hairline`, `--highlight`, `--glass`, `--card-grad`, `--lift`, `--ring-track`). Glass sidebar, exam top bar and navigator drawer; gradient accents on the brand mark, primary buttons, eyebrow dots and Full Exam cards; tinted icon tiles and lift on quick cards; selected answers get an accent ring and a filled letter; amber/red timer pill states; modal and pause blur with entrance motion. `prefers-reduced-motion` disables the new motion.
- **Exam progress rail**: `#x-progress-fill` under the exam top bar tracks answered / total from `updateNavigator()`; hidden in review.
- **Results hero**: `setResultRing(p, passed, ofText, markDeg, kicker)` drives a conic `.score-ring` (animated through the registered `--p` property) with a tick at the pass mark (750 for exams, 70% for study). `#results-screen[data-outcome]` tints the hero glow.
- **Bugs fixed**:
  1. Mid-exam Item Review grid showed Correct / Incorrect / % per item while the exam was live (answer-key leak). It now shows only Answered / Incomplete until submission.
  2. Results tiles counted skipped items as both Incorrect and Skipped. Incorrect now excludes skipped, so Correct + Partial + Incorrect + Skipped = total (same rule as `reviewMetrics()`).
  3. Results page was a column flexbox with `justify-content:center` and overflow, which clipped the top of the score card and left-aligned the content. It is now a centred block layout.
  4. "Retake Exam" went to the dashboard; it now relaunches the same config (`retakeExam()` from `S.lastCfg`, which is also saved in the snapshot). "Home" opened the unrouted legacy welcome screen; it is now "Dashboard" (`backToDashboardFromReview()`).
  5. Untimed study sessions (`timeRemaining 0`) painted every navigator chip as "time running out" and turned the timer red.
  6. Keyboard `P` could pause but not resume (the handler returned early while paused). Keys are also ignored while a modal is open (Escape still closes it), and `P` does not resume behind the in-exam settings layer.
  7. Hint button promised a "-10% score penalty" that was never applied, and the hint vanished on the next re-render. Copy is now "rules out one wrong option"; the eliminated option is stored in `S.hintPick` and re-shown.
  8. Snapshot `elapsedMs` included paused time, so a resumed exam billed pauses as working time.
  9. Analytics pass rate and attempt colours used raw >= 75 while the engine passes at raw >= 70 (750 scaled), so a 72-74% run read PASS on results and FAIL in analytics. All thresholds now follow `calcScaledScore()`; dashboard copy states the 70% raw / 750 rule.
  10. Dashboard "Weakest domains" rows were nested inside a 3-column grid, squeezing each row into the 76 px label column (and overflowing by 71 px on phones).
  11. Log-triage PBQ selects had inline `min-width:360px`, overflowing 390 px phones by 12 px.
  12. Study summary tiles now show Correct / Partial / Incorrect / Skipped, the second card is titled "Objectives to Revisit", and the "Open study mode" button exits review first.
  13. Dashboard stat captions corrected: "Questions · served across all sessions" (it counts skipped items) and "Mastered · seen 2+ times, right last time".
- **Tests committed** in `tests/` (excluded from Vercel by `.vercelignore`). Run with a local server: `python3 -m http.server 8000`, then `node tests/whitebox.js` (142 assertions) and `node tests/examsim.js [screenshot-dir]` (123 assertions, full 90-item Form A driven through the UI). `BASE_URL` overrides the page URL. Requires Playwright + Chromium.

## Modernisation Pass (2026-12-09)
- Security: CSP and headers in `vercel.json`; scripts and CSS external; dispatcher replaces 107 inline handlers; Google Fonts replaced by self-hosted Plex; `_cleanRemoteRow`/`_cleanItem` validate synced rows; legacy JWT keys whose role is not `anon` are refused.
- Forms: `mcqForms()` deals MCQs to the five forms by domain weight from one seeded deck per domain; overlap 3–4 per pair (was 15–20); 410 of 480 MCQs used. `_formTargets` gives per-form domain targets.
- Exhibits: 30 `ex0xx` MCQs; `renderEvidence` supports `text` (pre) as well as log/table/terminal/packet; evidence renders between stem and options.
- Exam conditions: exam-mode launches go through `openBriefing` → `startBriefed`; `PREFS.timing` (`standard`|`pressure` = 75/90); `S.struck`, `S.hl`, hints and timing are in the snapshot; attempts store `timing`, per-item `obj` and `h` (hint).
- Report: `OBJ701` (28 official titles), `renderObjectiveReport`, `_resultStats` (tiles keyed by `data-k`).
- Learning: `srsState()` replays attempts (1/3/7 days); `dueReviewIds`, `launchDueReview`, `objectiveStats`, `weakObjectives`, `launchWeakSpot`.
- Dashboard: `PREFS.examDate`, `nextBestAction()`, readiness SVG; analytics `objectiveMapHtml`, `pacingHtml`.
- Design: tokens at the end of `assets/app.css` (DESIGN SYSTEM v2). Default theme `amoled` (Black); `slate` = Graphite; `light` = Paper.
- Accessibility: one h1 per screen with focus on route change, skip link, `#timer-sr` announcements, focus on each new question stem.
- Tests: `conditions.js` 29, `learning.js` 20, `dashboard.js` 27, `csp.js` 38, plus whitebox 162, examsim 125, mobile 114, cram 31, cloudsync 25, audit 0 findings.

## Current Feature / Task
Modernisation pass done (see above). Next: other CompTIA exams, then monetisation and operations (see Next Actions).

## Implemented
- Five full-length forms (A–E) with 5/4/6/5/4 PBQs and zero cross-form duplication; each form carries distinct PBQ types.
- PBQs interleaved through all 90 items via seeded segments; first and last slots are always MCQ.
- 9 PBQ engines: firewall ACL, log triage, sequence ordering, zone placement, compliance matching, vulnerability triage, crypto decision tree, terminal forensics, packet analysis. Optional `evidence` exhibits (`log`, `terminal`, `packet`, `table`) render above any PBQ interaction.
- Post-exam review in `#exam-screen`: score summary (scaled `XXX / 900`, Correct, Partial, Incorrect, Incomplete, Flagged), filters (All, Incorrect & Incomplete, Flagged, PBQs, Correct), grid → item navigation, read-only options with green/red/dashed-green states, full explanation + remapped `whyWrong` breakdown, PBQ model solutions, sticky `.xfoot` Prev/Next/Back-to-grid bar (fixed on <760 px), and Back to Dashboard / Score Summary / New Exam controls.
- Review mode hides timer and pause, shows a score pill in the top bar, routes the “Grid” button back to the review grid, and never triggers the Leave Exam modal.
- Multi-select fixes: `r130` restored as a valid select-three, 50 multi-select items audited to `selectCount == correct count`, cap enforcement, in-place re-render (no scroll jump), read-only in review.
- Markdown-bold stems (`**SELECT TWO.**`) rendered through an escape-then-format `fmt()` helper; no raw asterisks remain.
- `whyWrong` keys are remapped to post-shuffle option letters in `buildExamQuestions()`.
- Firewall defaults are seeded on first interaction and at submit, so untouched-but-valid rules grade correctly.
- Sequence PBQ uses 0-based `correctPosition`, a real invalid-zone model (`{order, invalidId}`), and ↑/↓/Not-a-step buttons instead of drag-only.
- Mobile tap fallbacks: zone selects on placement, per-row priority selects on vulnerability triage, remediation select on log triage.
- PBQ Lab: 9 families plus Mixed PBQ Lab; `launchPbqFamily()` is type-based and cannot throw.
- Auto-advance is an explicit setting (default **off**); MCQ/PBQ interactions preserve scroll.
- Results and history accuracy use the same full-credit rule (`score >= 0.999`); partial PBQ credit is a separate metric.

## Verified
- 2026-12-09, headless Chromium: whitebox 161/161 (adds PBQ scope assertions: objective in OBJ701, domain match, official reference title, banned out-of-scope terms, no trimmed sequences), examsim 125, mobile 114, cram 31, conditions 29, learning 20, dashboard 27, history 33 (new: delete/undo/select/discard/import/erase), csp 36, cloudsync 44 (Postgres 16 + PostgREST stand-in, incl. tombstones, legacy schema and erase-all), audit 0 findings. axe-core 4.10: 0 WCAG 2.1 AA violations over 19 screens × 3 themes × 2 viewports.
- 2026-11-25, real headless Chromium (Playwright): `tests/whitebox.js` 142/142 — bank integrity (450 MCQs, 70 PBQs, 90 per domain, key counts, no duplicate ids/stems/options), all 74 PBQs (incl. 801) score 1.0 with the oracle and 0 blank and render live + review, all 514 MCQs render/grade, five forms (90 unique, 5/4/6/5/4 PBQs, first/last MCQ, domain weights within ±2, no cross-form PBQ), all-correct = 900 PASS, blank tiles sum to 90, live review hides grading, 15 domain exams (30 items, 3 PBQs, 1800 s, disjoint), three 801 forms, study mode, keyboard, reload + resume, retake/dashboard actions, pass-threshold consistency, XSS escaping, no horizontal overflow at 1440 and 390 px. `tests/examsim.js` 123/123 — Form A taken end to end through the UI (clicks, multi-select cap, PBQ selects, flags, pause/resume by button and key, mid-exam review, end-exam modal, results vs independent recomputation, attempt record, 90-item read-only review walk, filters, dashboard/analytics). Zero console errors besides blocked CDN fetches in the sandbox.
- Both inline script blocks parse (`node --check`).
- jsdom whitebox suites: 41 assertions on domain exams (`/tmp/t4/test_domains.js`) — bank totals (450/70), 90 MCQs per domain, answer-key parity, no duplicate stems, 15 exam sets of exactly 30 items with 3 interleaved PBQs, disjointness across the three exams in each domain, every set launched and rendered, timer 1800, full-credit scoring, all 40 new PBQs rendered and scored, five full forms and the 801 preview still intact.
- 47-assertion full regression suite (`/tmp/t4/test_regress.js`) — every one of the 450 MCQs and 70 PBQs rendered and graded, all routes, sets-screen clicks (Full Exam A, Domain 3 · Exam 2), snapshot round-trip, results labelling, 801 track and drills, PBQ lab.
- Earlier 156-assertion suite covered boot, `selectCount` parity, `whyWrong` keys, partitioning, post-exam review filters/navigation/model solutions, multi-select cap/read-only, XSS escaping, routes/themes and a randomized fuzz submit/review pass; those invariants are unchanged by this feature.
- Cloud sync fallback/validation paths exercised locally; live Supabase project not available in this environment.

## Known Issues
- Cloud sync is verified against the real schema on Postgres 16 through a PostgREST stand-in, not against a hosted Supabase project (no network or credentials here). The first live connect is the remaining check.
- A sync key is a bearer secret by design: whoever holds it can read and append that history.
- Bulk MCQ stems were rewritten in one pass and keys reviewed by one reviewer; the 180 dx items and 15 seed items were only spot-checked via a Form A read-through.
- Real-browser E2E now runs in headless Chromium (see `tests/`); there is still no Safari/Firefox or physical-device pass.
- Firewall PBQ defaults are seeded at submit (by design), so an unvisited firewall item counts as answered and can earn partial credit.
- Domain-exam content: the 180 new MCQs and 40 new PBQs are original but written quickly against the objective list; they are not peer-reviewed for exam realism. The three exams per domain are disjoint by construction, but the pool is fixed, so a fourth sitting repeats content.

## Security Notes
- Only the Supabase anon key is entered in the browser (by design). Never add a service-role key.
- RLS is required; without it rows would be readable by other anon sessions.
- Answer data and attempts are stored unencrypted in localStorage (single-user device assumption).
- `esc()` is applied before every interpolation; `fmt()` escapes first, then converts `**bold**` and newlines only.
- Imported attempt data from Supabase is treated as display-only.

## Do Not Change
- Question object shapes (`mcq-single`, `mcq-multi` with `selectCount`, `pbq-*`) and the `computeScore` contract (PBQ score 0…1, partial credit preserved).
- `S` field names used by snapshot/restore and `recordAttempt`.
- Exam flow guards (`isExamLive`, `route()` exam lock, beforeunload) and the review guards (`S.reviewMode`, `S.reviewPhase`).
- Static deploy config (`vercel.json`, no build).

## Important Files
- `index.html`: markup and dialogs.
- `assets/app.js`: engine, UI, dispatcher. `assets/app.css`: styles (design system v2 at the end).
- `tests/serve.js`: static server that applies `vercel.json` headers and gzip (used by `tests/csp.js` and Lighthouse runs).
- `tests/history.js`: attempt deletion, undo, selection, discard, import, erase.
- `supabase/schema.sql`: attempts + tombstone tables, RLS, five SECURITY DEFINER RPCs. Idempotent; re-run after updates.
- `vercel.json`: static no-build configuration.

## Decisions
- Local-first analytics; cloud is an optional mirror → works offline, no mandatory backend.
- Seeded partitions/orders instead of random per launch → repeatable, auditable exam forms.
- PBQs interleaved (not front-loaded) → matches current CompTIA delivery where performance items appear throughout the form.
- Post-exam review reuses the exam shell instead of a separate page → one navigator, one item renderer, no duplicated review code.
- Inline SVG icons instead of an icon dependency → single-file deploy stays intact.

## Next Actions
1. Verify cloud sync against the real Supabase project (run `supabase/schema.sql`, paste URL and publishable key in Settings).
2. Multi-exam support (Network+, A+, CySA+): split banks per exam, exam registry with blueprint weights and objective titles.
3. Monetisation and operations: accounts, payments, content licensing review, error monitoring, backups.
4. Optional content QA: expand `whyWrong` coverage beyond the current subset.

## Round 2026-12-16: honest scoring
- `calcScaledScore` is now linear (`100 + raw*8`), so 750 needs 81.25% of the marks (`PASS_PCT`). The old curve passed at 70% and read about 35 points high.
- Study results, domain bars and history colours use `PASS_PCT`; the readiness card states the margin in questions (about 9 points each).
- An exam ended with under a quarter of questions answered is not recorded (results button reads "Not counted"), so abandoned sittings cannot skew objectives or trends.
- Verified: whitebox 172/0, examsim 125/0, conditions 29/0, history 33/0, dashboard 27/0, learning 20/0, cram 31/0, csp 36/0, mobile 114/0, audit 0 findings. cloudsync not re-run (sync code unchanged).
