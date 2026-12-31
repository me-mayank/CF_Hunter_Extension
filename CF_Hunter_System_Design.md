# CF Hunter System — Technical Architecture & Design

Hunter Progression implementation reference (31 December 2026).
This project overlays original SYSTEM-style RPG feedback on Codeforces without
changing its official data, submissions, forms or rating.

## 1. System boundaries

| Codeforces concept | SYSTEM presentation |
|---|---|
| User / rating | Hunter / rating-derived rank |
| Problem / difficulty | Monster / threat analysis |
| Contest | Gate |
| Accepted first solve | Verified XP, hidden cumulative progression |
| Tags / activity | Skill affinities, active days and streaks |

The Chrome extension is the presentation/runtime layer; the Hunter Engine
is the authority for lifetime statistics; MongoDB remembers verified history.
The engine's companion [technical design](https://github.com/me-mayank/CF_Hunter_System/blob/dev/hunter-progression/docs/design.md)
and OpenAPI specification are the authoritative backend details.

```text
Codeforces DOM ── content script ── SYSTEM projections (isolated Shadow DOM)
       │                │                  ↑
       │                ├─ tab sessionStorage (intent backup, reward preview, workspace)
       │                ├─ chrome.storage.local (cached Hunter profiles)
       │                └─ service worker ── REST ── Hunter Engine
       └─ local public API fallback          SSE       │
                            content script ←───────────┤
                                             BullMQ / Redis
                                                    │
                                       Codeforces public API + MongoDB
```

The service worker owns short backend REST calls and cross-tab notification
claims. The content script owns page observation, pure runtime calculations,
SSE registration/refresh streams and UI. All backend-computed profile fields
are rendered as returned; only the **provisional** reward shares the engine's
reward formula locally for responsiveness.

## 2. Engine and database design

### 2.1 Incremental history merge

Registration or migration of a legacy profile builds the initial checkpoint from
available public submission history. The worker then reads newer submission
pages (100 at a time) until the last processed ID, revisiting outstanding verdicts
where necessary. User info and rating history are still fetched at each worker
sync. Older finalized rejudges and changed problem ratings require a full rebuild
(`POST /hunter/:handle/refresh?rebuild=1`, subject to manual cooldown).

A profile and its checkpoint are saved atomically using a MongoDB revision
check. Persisted checkpoint schema 1 includes:

- last submission ID, pending IDs, and last whole-level target;
- one solved-problem A–Z bitmask per numeric contest, plus exact exceptional keys
  (A1 and A2 are distinct from A);
- 30-bit UTC epoch-day blocks for active days and streaks;
- first-solve difficulty and tag frequency maps, hidden `totalXP`, and the most
  recent 64 verdict receipts.

No raw Codeforces submission history is saved permanently. Space is compact
rather than constant: it grows with distinct contest keys, exceptional problems,
active day blocks, aggregate keys and pending attempts. On repeat AC the profile
may record an active day, but it does not award XP or add another solved problem
or tag count. Concurrent jobs compare revisions so a stale worker cannot replace
a newer checkpoint; replaying a processed receipt does not award twice.
The private checkpoint is not exposed in public Hunter profiles.

### 2.2 Reward and progression

One first accepted solve earns the following XP, calculated at the server using
rating at the actual submission time:

```text
round(clamp(100 × 2^((problemRating − hunterRating) / 400), 10, 500))
```

Before the first rating event, use 800. Fresh unrated solve = 10 guaranteed XP, then reconciled to official difficulty or 25 XP at 30-day expiry; duplicate AC
and non-AC = 0 XP (no penalties). Example: rating 1200, solve 800 → 50 XP;
solve 1200 → 100 XP; solve 1600 → 200 XP.

Verified XP contributes a bounded bonus
`10 × totalXP / (10000 + totalXP)` to both level and Mana scores. XP is not shown
as a permanent profile stat. Level uses five equal 20% pillars: rating,
sustained diversity, contest experience, activity and combat proficiency.
Mana uses 35/15/15/10/25% for those same pillars. Both use sustained diversity:
sum up to ten first solves per 100-point difficulty bucket from 800–3300,
normalized over 260 coverage slots. The descriptive entropy-based diversity
score is separate; one new bucket must not cause a sudden level/Mana jump.
Whole levels are floored, with a compatible previous-level decay hold; Mana is
rounded to a default 0–5000 scale. Peak Mana substitutes max CF rating for
current rating. Engine 1.2.1 preserves the compatible 1.2.0 checkpoint and
level calculation while recalibrating Mana, avoiding a full rebuild on that upgrade.

Combat proficiency aggregates difficulty weights (800 = 1, 1600 = 25,
2300 = 115; extrapolated thereafter) for distinct rated solves. Canonical backend
skill counts map implementation/dp/graphs/math/greedy/binary search to
Strength/Intelligence/Perception/Magic/Agility/Strategy respectively; the
frontend maps additional related tags for problem guidance.

## 3. Extension architecture

Source folder: `extension/` (Manifest V3, plain ES modules, no bundling).
The backend is Node.js/Express with BullMQ/Redis, MongoDB Atlas, and SSE.

| Module | Responsibility |
|---|---|
| `src/content/contentScript.js`, `main.js`, `pageDetector.js` | Initialize the appropriate Codeforces HUD and listen for runtime commands. |
| `src/content/scrapers/` | Read signed-in handle, rating/tags, and relevant DOM information without requesting credentials. |
| `src/content/submissionTracker.js` | Prepare reward previews, capture submission intent, observe judging, reconcile receipts, and refresh profile. |
| `src/background/service_worker.js` | REST message routing, session-based notification claims, context menus, workspace shortcut and browser popup. |
| `src/background/supportReminder.js`, `src/shared/reminderPolicy.js` | Local-only installation engagement threshold and reminder cooldowns; serialized claim for foreground quiet pages or rated practice problems, no backend traffic. |
| `src/api/hunterApiClient.js` | Wrap profile, status, refresh, comparison, health, reward preview and submission verify APIs. |
| `src/content/sse/registrationStream.js` | Content-script-owned SSE stage updates and registration progress. |
| `src/runtime/`, `src/shared/` | Pure threat, gate, comparison, reward calculations, game labels and environment settings. |
| `src/storage/profileCache.js` | Mode-scoped cached profiles in Chrome local storage (15-minute TTL; stale values may render with refresh indication). |
| `src/storage/rewardPreview.js`, `hudState.js`, `workspaceState.js` | Tab-local problem estimates, main HUD state and reload-persistent workspace layout/visibility/notice descriptors. Shared XP receipt content stays in the existing Chrome-local submission registry. |
| `src/content/components/`, `src/content/hud/` | Shared shell/typography; window layout, independent animations, visibility, and notifications. |
| `src/popup/`, `options/` | Extension action popup and backend selection/dev previews. |

The signed-in handle extracted from the page selects public data; it is not
cryptographic authentication or proof of account ownership.

### Runtime analysis

- Monster Threat: compare **problem rating to Codeforces rating**, not Mana.
  The six finite/overflow thresholds from `shared/constants.js` are -400, -150,
  +150, +350, +600 and above (+infinity): Safe Zone, Low Threat, Equal Threat,
  Dangerous, Very Dangerous, Catastrophic. Unrated/unknown data use the
  unclassified path. Monster examples: Goblin (800), Dragon (1600), Arch Demon
  (1800), Monarch Rank (2000+). Display up to three unique mapped required skills
  plus a separate Skills Required information window.
- Gate Analysis: Div. 4 → D, Div. 3 → C, Div. 2 → B, Div. 1+2 → A, Div. 1 and
  world-class/ICPC-style → S; educational/training, gym/simulation, global and
  special rounds use their own classification. Constants and runtime code
  govern the full mapping.
- Relative Hunter Comparison uses percentage difference in Mana Power, not
  a raw rating/Mana subtraction. Skill archetypes and recommendations are
  client-side display labels, not additional progression.

## 4. SYSTEM experience

The shared `SystemFrame`, `SystemGlass`, and `SystemHeader` create independent
holographic projections rather than modal overlays. Main HUD width: 600px on
desktop, responsive to viewport. Information, reward and milestone panels occupy
vacant positions in a square-ring arrangement around the HUD, with vertical or
minimum-overlap fallback on smaller viewports. Each is draggable and separately
closable. No global overlay or inactive-window blur blocks another projection.

Opening: 8px equal-sided energy diamond → thin luminous horizontal rift → rails
and surface expand → information resolves via restrained fade (720ms). Closing:
content fades and rails collapse to a line and point (460ms). No grid build,
large bloom, opening glitch, particle burst or sound effects. Reduced-motion
preferences bypass the projection and idle glitch animation. Window titles are
centred between balanced side tracks.

- `×` closes only its own projection.
- `[i]` summons a separate information window. ACKNOWLEDGE is a prominent
  full-width, chamfered footer control outside the scroll region, using the
  HUD action font. The skill guide uses compact responsive cards and a themed
  scrollbar only if needed.
- Option+S on macOS / Alt+S on Windows or Linux hides/restores all open projections
  with their individual animations, positions and stacking preserved in the
  current document. A deliberately closed main HUD is summoned first, even
  when a secondary projection is still open; acknowledged secondary windows
  are never restored. The SYSTEM nav button restores or raises the main HUD
  before closing it, and animation failures settle to the requested state.
- The main-header diamond opens **FROM THE ARCHITECT**, a single,
  independently draggable wide SYSTEM panel with Mayank Tripathi's LinkedIn,
  GitHub and Codeforces profile links. Fresh installs automatically show it on
  the first visible Codeforces document, via a local installation-only claim
  protected by a worker lock. Updates do not auto-open it; manual reopening
  remains available without network access. The extension's toolbar icon
  continues to open its native popup.
- Structural purple remains saturated (`#9D00FF`); text/icons use legible
  lavender (`#D7A8FF`) in affected areas. Mana number, monster class, Skills
  Required and header actions improve contrast while the bar, glass, frame,
  semantic colours and dimensions remain intact.
- All notification projections (including WA/TLE and XP) stay until manually
  acknowledged/closed or the page is unloaded; no expiry timer. Milestone
  comparisons require the same handle and engine version, and show a whole
  level increase or higher rank tier, not migration/calibration.

For precise presentation rules see [SYSTEM projections](extension/docs/projection-windows.md),
[palette and component design](extension/docs/design_system.md) and the
[UI logic guide](docs/design_system.md).

## 5. Submission feedback and optimistic verification

1. On a problem page, read its challenge rating and the cached Hunter rating
   (fallback to public Codeforces user info if unavailable). Prepare the same
   XP formula locally. Store by lowercase handle/contest/index in
   `cfHunter.rewardPreviews.v1` (128 entries, 24-hour age, tab session).
   Detect evidence of an existing AC; issue a read-only **reward-preview**
   request in parallel, cached for five minutes. Prior solve membership is a
   hint, not an award or reservation; a checkpoint could be stale.
2. Capture the submit form intent (handle, problem identity, time, previous
   submission boundary and the pre-submission solve hint) in a shared registry with a tab-local backup.
   Freeze prior evidence so a late preflight does not count the current AC as
   a prior solve. Bind a specific matching owned submission by ID and watch
   its DOM row, including verdict text, attributes and class changes. Also
   watch pending owned status rows for submissions initiated elsewhere.
   Codeforces recent-submission API polling runs independently as fallback;
   pending verdicts are silent and old final rows are not replayed.
3. On the final verdict, persist the notification by mode/handle/ID/phase in
   `chrome.storage.local` via a service-worker lock to avoid cross-tab
   duplicates and restore unacknowledged notices on navigation. On AC show the prepared XP immediately with a small Estimated
   label, or +0 XP for known previously solved. If reliable metadata is
   unknown, immediately show the verdict without fabricating a number, then
   fill it in when metadata arrives. The browser does not wait for the
   network's first-solve check. Non-AC shows themed feedback and no XP.
4. Batch concurrent submission IDs using `POST /hunter/:handle/submissions/batch`;
   the backend collects and verifies from Codeforces. A busy/cold server may
   return 202 and the client retries with backoff. A stale preflight or stale
   cached rating can produce an estimate mismatch, but never real XP inflation.
5. On the verified receipt, update the same projection (confirmed amount or
   prior solve +0). If it was acknowledged already and a
   numeric estimate differs, show a separate XP CORRECTION. Matching receipts
   do not reopen acknowledged windows. A pending sync is retained/retried on
   navigation; a receipt outside retained history is explicitly reported.
   Read a fresh authoritative profile and update the local cache; the local
   estimate never changes real XP, level or Mana.

All notification deduplication and preview data are browser-session scoped;
in-page projections do not persist across a full page unload. Network failures,
stale data, other tabs and rejudges are reasons for provisional feedback, not
permission to award XP client-side. The backend does not process Codeforces
credentials, source code, or private submission data.

## 6. Environment, API and validation

| Backend mode | URL |
|---|---|
| Local | `http://localhost:3000` |
| Development / staging | `https://cf-hunter-progression-dev.onrender.com` |
| Production | `https://cf-hunter-system.onrender.com` |

Use extension Options to explicitly select Development for testing; cached
profiles are scoped to the backend mode. Never point a test run at production
by accident. Fresh installations default to Production; explicitly saved backend modes are
retained, including the legacy local-backend preference. Select Development
explicitly when testing the development engine. Development preview controls
are enabled only in non-production modes.

API surface: health check, profile, status, refresh, events and compare, plus
`GET /hunter/:handle/reward-preview/:contestId/:index` and
`POST /hunter/:handle/submissions/:id`. See the chosen engine's `/docs`.

Run `npm ci && npm test -- --runInBand` from `extension/`, then load the
unpacked directory via `chrome://extensions`. Choose Development (Render),
reload extension and Codeforces tabs. Tests exercise local previews, live
judging mutation, receipt corrections, acknowledgement, workspace toggling,
projection layout/animation, contrast, native popup fallback and backend
cache isolation. The dev Options UI includes actual component preview windows
which neither persist a reward nor contact the engine. Manual production-release
smoke tests should cover registration, cold backend, first AC, repeat AC, WA/TLE,
multiple windows, shortcut restoration, information and diamond button.

### Cross-page submission tracking and delayed XP

The extension-wide registry in chrome.storage.local is keyed by backend mode
and signed-in handle. It retains candidate form tokens, bound submission IDs,
notices, and acknowledgement tombstones across page navigation and service
worker suspension. The service worker serializes registry writes, coalesces
Codeforces status lookups, batches concurrent verification requests, and
publishes durable notices to the current foreground Codeforces page. An active
page also restores notices and pending intents on navigation/focus. Tracking
pauses when no Codeforces page remains and resumes when the hunter returns.

The DOM still provides immediate local verdict evidence; backend verification
determines XP. The shared rating-reward feed is checked at most every five
minutes per hunter while Codeforces is open (service-worker restart can reset
the in-memory throttle). Supplemental receipts are retained by the engine for
30 days. Once delivered, notices remain local until acknowledgment.
