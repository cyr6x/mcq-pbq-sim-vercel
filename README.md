# 22mcq-pbq

A Security+ exam simulator: full-length SY0-701 exam forms, drills, interactive performance-based questions, a CompTIA-style score report, spaced review of misses and full control over your own history. Static site, no framework, no build step.

Live: [22mcq-pbq-sim-vercel22.vercel.app](https://22mcq-pbq-sim-vercel22.vercel.app)

## What it does

- **Five full-length exam forms (A–E)**: 90 questions, 90 minutes, drawn by domain weight from a 480-question bank. Forms share only 3–4 MCQs per pair.
- **Fresh form**: a 90-question exam built from the questions you have answered least (never-answered first), for an honest score that repeats cannot inflate.
- **Exam conditions**: a briefing before each timed exam (the clock starts on Start), standard or pressure timing (75 of 90 minutes), strike-out (Shift+letter), stem highlighting (select text, press H), hints that are recorded in the report, pause and flags.
- **30 exhibit questions**: logs, configs, headers and tables shown with the question, weighted toward Security Operations.
- **24 unique PBQs across the forms** drawn from a 70-scenario pool, with zero cross-form duplication and 5/4/6/5/4 PBQs per form. PBQs are interleaved through the form, not clustered at the front.
- **15 domain exams** — every domain has three disjoint 30-question sets (27 MCQs plus 3 PBQs, 30 minutes each) drawn from a 90-item pool, so a domain can be rehearsed three times without repeats.
- **Nine interactive PBQ families** — firewall ACL configuration, log triage, process sequencing, zone placement, compliance matching, vulnerability prioritisation, cryptography/PKI decisions, terminal forensics and packet-capture analysis.
- **Score report**: scaled score (100-900, linear: 750 needs 81.25% of the marks, PBQs count double; CompTIA does not publish its conversion, so this is the conservative estimate), domain bars and the list of official SY0-701 objectives where marks were lost (items missed out of items seen), plus a one-tap drill of those objectives.
- **Post-exam review inside the exam shell**: filters and read-only item views with option states, explanations, distractor breakdowns and PBQ model solutions.
- **Spaced review**: missed questions come back after 1, 3 and 7 days. Derived from attempt history, so it follows cloud sync.
- **Study mode and drills** with explanations, hints, domain focus, weakest-topic retests and mixed MCQ + PBQ sessions.
- **PBQ Lab** with nine families plus a mixed set, untimed and fully explained.
- **Cram sheet**: searchable ports, acronyms, crypto, PKI, frameworks, governance, risk maths, IR and attack tells, with a flashcard drill.
- **Dashboard**: exam-date countdown, readiness from your last full forms, and one suggested next step.
- **Analytics**: score trend, accuracy for all 28 objectives, pacing per MCQ and PBQ, and attempt history.
- **Your data**: delete any attempt from Analytics → History (one at a time or select several), discard an attempt from its results screen, undo for 8 seconds, export or import JSON, or erase everything. Deletions sync to Supabase as tombstones, so a deleted attempt does not come back from another device.
- **Black (AMOLED, default), Graphite and Paper themes**, optional Supabase sync, a resumable exam snapshot, keyboard shortcuts (`?` lists them) and screen-reader support (axe-core: no WCAG 2.1 AA violations across all screens and themes).

### Cloud sync setup

1. In your Supabase project open **SQL -> New query**, paste `supabase/schema.sql`, and run it. Re-run it after updates; it is safe to run again.
2. In the app open **Settings -> Cloud sync**, paste the project URL and the **publishable** key (Project Settings -> API), then press **Connect**.
3. On another device, paste the sync key shown in Settings into "Sync key from another device".

No Supabase sign-in is involved. Never paste a secret or service-role key into the app; it refuses them.

## Tech stack

Vanilla HTML/CSS/JS: `index.html` (markup), `assets/app.js` (engine and UI), `assets/app.css`, `assets/boot.js` (theme before first paint) and self-hosted IBM Plex fonts (`assets/fonts`, OFL). Static hosting; optional Supabase project for cross-device attempt sync (`supabase/schema.sql`).

Security: `vercel.json` sends a strict Content Security Policy (`script-src 'self'`, no inline scripts or handlers; the UI uses `data-on-*` attributes run by an allow-listed dispatcher with no `eval`), HSTS, `nosniff`, `frame-ancestors 'none'`, a no-referrer policy and a locked-down Permissions-Policy. Rows pulled from Supabase are validated before use.

## Running it

```bash
git clone https://github.com/cyr6x/mcq-pbq-sim-vercel.git
cd mcq-pbq-sim-vercel
python3 -m http.server 8000   # then open http://localhost:8000
```

Opening `index.html` from disk mostly works, but use a local server for anything you want to rely on.

## Deploying

`vercel.json` pins a static build (`outputDirectory: "."`, no build command). Any push to `main` deploys as-is.

## Status

Active. See `PROJECT_STATE.md` for architecture invariants, state keys and the verification checklist.

## Tests

Start a local server (`python3 -m http.server 8000`), then:

```bash
node tests/whitebox.js
```

```bash
node tests/examsim.js
```

```bash
node tests/mobile.js
```

```bash
node tests/cram.js
```

```bash
node tests/audit.js
```

```bash
node tests/conditions.js
```

```bash
node tests/learning.js
```

```bash
node tests/dashboard.js
```

```bash
node tests/csp.js
```

`tests/cloudsync.js` checks cloud sync end to end; it needs a Postgres with `supabase/schema.sql` applied and `node tests/fakerest.js` running (`npm i pg`).

`csp.js` starts its own server with the `vercel.json` headers, walks every screen and fails on any CSP violation or inline handler. `conditions.js` covers the briefing, timing, strike-out, highlighting and hints; `learning.js` the score report, spaced review and weak-spot drill; `dashboard.js` the dashboard and accessibility basics.

`mobile.js` checks the phone layout on a Galaxy S24+ sized screen (portrait and landscape) and the desktop layout.

`audit.js` launches every exam path and sits every full form and domain exam through the UI, checking answer-position patterns, item logic and PBQ keys (takes several minutes).

`whitebox.js` checks engine and layout invariants in headless Chromium; `examsim.js` takes a full 90-item exam through the UI. Both need Playwright with Chromium, and `BASE_URL` overrides the page URL. `tests/` is excluded from the Vercel deploy.
