# CF Hunter System — Technical Architecture & Design

Implementation reference — extension 8.10.02 (manifest 8.10.2), Hunter Engine 1.2.2;
`dev/daily-quests`, updated 1 January 2027. Branch features are not a claim of
production deployment or Web Store approval.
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
| Daily practice | Up to three local-day quest objectives |

The Chrome extension is the presentation/runtime layer; the Hunter Engine
is the authority for lifetime statistics; MongoDB remembers verified history.
The engine's companion [technical design](https://github.com/me-mayank/CF_Hunter_System/blob/dev/daily-quests/docs/design.md)
and OpenAPI specification are the authoritative backend details.

```text
Codeforces DOM ── content script ── SYSTEM projections (isolated Shadow DOM)
       │                │                  ↑
       │                ├─ tab sessionStorage (intent backup, reward preview, workspace)
       │                ├─ chrome.storage.local (profiles, tracked receipts, daily quests, preferences)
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

**Storage budget:** designed for the 512 MB MongoDB Atlas M0 budget, including
indexes and metadata. HunterJob records expire after 48 hours. The shared
PendingProblem metadata cache has a seven-day orphan TTL, and resolved keys are
cleaned. The quest catalogue is one bounded shared document. No individual
quest state is stored server-side. Actual capacity depends on profile count,
distinct solves, indexes and workload; measure deployed usage rather than
claiming a hard guarantee.

### Delayed difficulty reconciliation

A recent unrated contest first AC immediately sets solved membership and earns
10 XP. Only a sparse pending record (canonical key, original submission ID,
historical hunter rating, expiry, original tags) remains in the checkpoint.
An indexed pending field acts as a problem-to-hunters inverted lookup, while
PendingProblem caches shared public metadata. A deduplicated low-priority
BullMQ sweep at minutes 15 and 45 checks distinct due keys in one Codeforces
problemset snapshot, with four-hour negative caching and at most 50 hunters
reconciled per sweep. No per-user history replay is needed. Reconciliation
atomically awards only the remaining difference, updates rating/tag statistics,
and removes the pending record. At expiry, unresolved rewards finalize at
25 total XP. The 30-day policy is measured from the original submission;
it is not a guarantee about when Codeforces assigns ratings. Backlogs/outages
can delay cleanup. Supplemental receipts are retained for 30 days.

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
| `src/background/service_worker.js` and `submissionRegistry.js` | REST message routing, durable cross-tab notification claims, status lookup/batched verification, context menus, keyboard commands and popup. |
| `src/background/supportReminder.js`, `src/shared/reminderPolicy.js` | Local-only installation engagement threshold and reminder cooldowns; serialized claim for foreground quiet pages or rated practice problems, no backend traffic. |
| `src/api/hunterApiClient.js` | Profile, status, refresh, comparison, health, reward preview, single/batch verification, delayed rewards and quest generation. |
| `src/background/dailyQuest.js`, `src/storage/dailyQuest.js` | Device-local account/mode/date-scoped quest, locking, retry and verified completion. |
| `src/content/profileIdentity.js` | Match viewed hunter identity; prefer DOM/API/cache photo candidates, filter URLs and use a packaged fallback. |
| `src/content/sse/registrationStream.js` | Content-script-owned SSE stage updates and registration progress. |
| `src/runtime/`, `src/shared/` | Pure threat, gate, comparison, reward calculations, game labels and environment settings. |
| `src/storage/profileCache.js` | Mode-scoped cached profiles in Chrome local storage (15-minute TTL; stale values may render with refresh indication). |
| `src/storage/rewardPreview.js`, `hudState.js`, `workspaceState.js` | Tab-local problem estimates, main HUD state and reload-persistent workspace layout/visibility/notice descriptors. Shared XP receipt content stays in the existing Chrome-local submission registry. |
| `src/content/components/`, `src/content/hud/` | Shared shell/font/angular controls, window layout, fault-tolerant animation, notifications, shared SYSTEM/QUEST navigation and analysis quest entry. |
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
centred between balanced side tracks. All reveal effects use one finite CSS
timeline and no retained forwards opening mask, with 770ms/510ms cleanup
deadlines. Rapid reversals apply the latest requested state; an overdue
summon repairs the opening instead of closing it. Focus, visibilitychange and
pageshow recover suspended transitions. No polling or engine work is added.

- `×` closes only its own projection.
- `[i]` summons a separate information window. ACKNOWLEDGE is a centered,
  chamfered footer control outside the scroll region, using the
  HUD action font. The skill guide uses compact responsive cards and a themed
  scrollbar only if needed.
- Option+S on macOS / Alt+S on Windows or Linux hides/restores all open projections
  with their individual animations, positions and stacking preserved in the
  same tab across refresh/navigation. A deliberately closed main HUD is summoned first, even
  when a secondary projection is still open; acknowledged secondary windows
  are never restored. The SYSTEM nav button restores or raises the main HUD
  before closing it, and animation failures settle to the requested state.
- New submission verdict and XP alerts bypass workspace-hidden state without
  summoning unrelated projections, including when the existing API fallback
  detects a final verdict before Codeforces updates the page. Per-alert
  visibility is retained in tab-session layout; an explicit workspace hide
  suppresses already-seen alerts, and acknowledgement prevents duplicate
  reopens. No additional API polling or backend work is required.
- The responsive **FROM THE ARCHITECT** header button opens a single,
  independently draggable wide SYSTEM panel with Mayank Tripathi's LinkedIn,
  GitHub and Codeforces profile links. Fresh installs automatically show it on
  the first visible Codeforces document, via a local installation-only claim
  protected by a worker lock. Updates do not auto-open it; manual reopening
  remains available without network access. The extension's toolbar icon
  continues to open its native popup. The note is a signed digital letter
  with a fourth-wall-breaking welcome, labeled external links, optional
  Razorpay support and Web Store rating actions. The separate diamond
  beside RE-ANALYZE opens Razorpay directly. The header button shortens to
  ARCHITECT at compact widths and uses the shared angular outline/cyan hover.
- Optional SYSTEM UPGRADE reminder: first eligible after 14 days and 20
  distinct positive verified first solves; normally 14-day intervals with
  a 30-day snooze. Production only, visible focused quiet home/profile or
  rated practice problem pages, with no other secondary panels. All reminder
  eligibility, scheduling and claims are local. The reminder is transient
  and does not restore on navigation.
- Full header dragging excludes interactive controls. The combined nav
  control aligns to native Codeforces links at different font sizes.
- Structural purple remains saturated (`#9D00FF`); text/icons use legible
  lavender (`#D7A8FF`) in affected areas. Mana number, monster class, Skills
  Required and header actions improve contrast while the bar, glass, frame,
  semantic colours and dimensions remain intact.
- All notification projections (including WA/TLE and XP) stay until manually
  acknowledged/closed; no expiry timer. Refresh rebuilds ordinary open panels
  from the tab workspace and submission notices from Chrome local storage. Milestone
  comparisons require the same handle and engine version, and show a whole
  level increase or higher rank tier, not migration/calibration.

For precise presentation rules see [SYSTEM projections](extension/docs/projection-windows.md),
[palette and component design](extension/docs/design_system.md) and the
[UI logic guide](docs/design_system.md).

## 5. Daily Quest

The backend generates at most three distinct checkpoint-unsolved targets near
rating R: round and clamp R−100, R, R+200 individually to 800–2500 (unrated
baseline 800). Search the nearest eligible rating without going below the
lower target or above min(2500, rounded/clamped R + 400). At each rating use
ACD Ladders first (prefer constructive algorithms, math, number theory), then
Codeforces fallback with the same focus preference. A daily seed and
three-bit focus mask support variety without returning solution tags.

One shared bounded catalogue snapshot contains 18 bands, up to 100 ACD +
50 CF per band, or up to 100 CF where no ACD ladder exists. Cached in RAM,
refreshed lazily after 24 hours with one in-flight refresh per process, stale
valid data remains usable while refreshing; backoff protects upstream
outages. The endpoint makes a selective hunter checkpoint read and is capped
at eight concurrent requests per process. No history sync, additional
Redis job, quest progress table, currency or quest XP.

The first visible daily page schedules generation with jitter. The service
worker locks by mode/handle, persists a pending retry marker before network
access, validates the result, and saves under
`hunter-daily-quest/<mode>/<handle>` in Chrome local storage. The same record
is reused across tabs until local-day rollover on next access. Failure uses
a Retry-After or local cooldown. No quest history or cross-device sync.
A matching verified tracked same-local-day AC updates local objective
completion through the ordinary verification receipt. Repeat AC is still
worth zero XP, even if a stale checkpoint suggested a recently solved target.

The connected SYSTEM | QUEST nav displays progress; every contextual analysis
has a synchronized quest entry. Exact assigned contest/problemset routes
show objective status (not unrelated/Gym routes). Other signed-in CF pages
retain QUEST access independently. Option/Alt+Q controls the single quest
projection and Option/Alt+S controls the workspace. The quest ledger shares
SYSTEM glass/font/frame, compact outlined ENGAGE and bright CLOSE actions.

See [Daily Quest](extension/docs/daily-quests.md) and the
[engine implementation](https://github.com/me-mayank/CF_Hunter_System/blob/dev/daily-quests/docs/design.md).

## 6. Submission feedback and optimistic verification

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
   the backend collects and verifies from Codeforces. Batch returns per-ID
   PROCESSING/VERIFIED/OUTSIDE_RECENT_HISTORY results; single-ID requests may
   return 202. The client retries with backoff. A stale preflight or stale
   cached rating can produce an estimate mismatch, but never real XP inflation.
5. On the verified receipt, update the same projection (confirmed amount or
   prior solve +0). If it was acknowledged already and a
   numeric estimate differs, show a separate XP CORRECTION. Matching receipts
   do not reopen acknowledged windows. A pending sync is retained/retried on
   navigation; a receipt outside retained history is explicitly reported.
   Read a fresh authoritative profile and update the local cache; the local
   estimate never changes real XP, level or Mana.

Reward previews and ordinary layouts are tab-session scoped. The durable shared
submission registry is Chrome-local and scoped to backend mode and signed-in
hunter. Unacknowledged notices rebuild on navigation; tracked intents and
acknowledged/finished tombstones have a 30-day retention policy. The document
DOM is recreated after unload, not preserved. Network failures,
stale data, other tabs and rejudges are reasons for provisional feedback, not
permission to award XP client-side. The backend does not process Codeforces
credentials, source code, or private submission data.

## 7. Environment, API and validation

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

API surface: health, profile, status, refresh (including explicit `?rebuild=1`),
events and compare, plus:
- `GET /hunter/:handle/reward-preview/:contestId/:index`
- `POST /hunter/:handle/submissions/:id`
- `POST /hunter/:handle/submissions/batch` (up to 64 distinct positive IDs)
- `GET /hunter/:handle/difficulty-rewards`
- `GET /hunter/:handle/daily-quest?date=YYYY-MM-DD`

See the chosen engine's `/docs` and the versioned backend design.

Run `npm ci && npm test -- --runInBand` from `extension/`, then load the
unpacked directory via `chrome://extensions`. Choose Development (Render),
reload extension and Codeforces tabs. Tests exercise local previews, live
judging mutation, receipt corrections, acknowledgement, workspace toggling,
projection layout/animation, contrast, native popup fallback and backend
cache isolation. The dev Options UI includes actual component preview windows
which neither persist a reward nor contact the engine. Manual production-release
smoke tests should cover registration, cold backend, first AC, repeat AC, WA/TLE,
multiple windows, shortcut restoration, Architect button, daily quest and
late rating reconciliation. Latest extension regression run: 168/168 tests
(19 suites). Live browser/isolated deployment testing remains required; deploy
the engine before publishing the extension.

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
