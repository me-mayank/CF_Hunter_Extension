<div align="center">
  <img src="logo_128x128.png" width="96" alt="CF Hunter System logo"/>
  <h1>CF Hunter System</h1>
  <p>A competitive programming RPG for Codeforces, inspired by Solo Leveling.</p>
  <a href="https://chromewebstore.google.com/detail/gjaikjfoofcifpnmonagdcgfcecolkbo"><img src="https://img.shields.io/badge/INSTALL-Chrome%20Web%20Store-007C91?style=for-the-badge" alt="Install on the Chrome Web Store"/></a>
</div>

Problems become monsters, contests become gates, and your problem-solving journey
shapes your Hunter Level, Mana Power and Skill Affinities. The SYSTEM adds an
original holographic interface without changing Codeforces' ratings, submissions
or contest rules.

**Development source:** extension 8.10.02 (manifest `8.10.2`), paired with
[Hunter Engine 1.2.2](https://github.com/me-mayank/CF_Hunter_System).
This README describes `dev/daily-quests` as of 1 January 2027, not necessarily
the currently published Chrome Web Store release.

## Your first hunt

Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/gjaikjfoofcifpnmonagdcgfcecolkbo),
sign in to [Codeforces](https://codeforces.com/), and visit your profile to
initialize the Hunter checkpoint. Fresh installations show **FROM THE ARCHITECT**
on their first visible Codeforces visit.

| Where | SYSTEM experience |
| --- | --- |
| Your profile | Hunter Rank, Level, current/peak Mana, profile picture, skill archetype, monsters defeated, dungeons cleared and rank progress. |
| Another hunter's profile | Relative Mana comparison and a SYSTEM recommendation. |
| Problem | Monster classification, rating-relative threat, required skills and assigned quest objective status. |
| Contest | Gate analysis and challenge assessment. |
| Any Codeforces page while signed in | Daily Quest access and final-verdict notifications for tracked submissions, even when judging finishes after navigation. |

| Control | Behaviour |
| --- | --- |
| SYSTEM | Summon, raise or toggle contextual analysis where supported. |
| QUEST / Option+Q (macOS) / Alt+Q (Windows/Linux) | Independently toggle the Daily Quest window. |
| Option+S / Alt+S | Hide or restore open projections; summon the main HUD first if individually closed. |
| Title band / × / ACKNOWLEDGE | Drag, close independently or acknowledge a notification. |
| FROM THE ARCHITECT | Read the signed creator's note and access profiles, optional support and rating links. |

SYSTEM and QUEST share one navigation control; Hunter, Monster and Gate
analysis also include a synchronized quest entry. Open windows, positions,
stacking and visibility restore on same-tab refresh/navigation; unacknowledged
submission notices follow the signed-in hunter across tabs.
The interface uses bundled Share Tech Mono, hollow angular controls, independently
draggable projections, and fail-safe point-to-panel animations with reduced-motion
support.

## Daily Quest

- Up to three distinct problems unsolved according to the last synchronized
  checkpoint, targeting ratings `R−100`, `R` and `R+200`, rounded and individually
  clamped to **800–2500**. Nearby valid ratings fill gaps where available.
- ACD Ladders is the primary curated source; Codeforces is the fallback.
  Constructive algorithms, mathematics and number theory receive preference
  within each source, without showing solution tags.
- Automatic lazy generation on the first visible daily visit, without a popup.
  Quests are device-local, account/mode-scoped, shared across browser tabs and
  replaced on local-day rollover at next access.
- Matching verified AC clears the objective. Standard first-solve XP applies:
  no added currency, bonus quest XP, penalty or server-side quest progress.
  A checkpoint can lag very recent Codeforces solves.

[Daily Quest implementation](extension/docs/daily-quests.md)

## Engineering

The extension uses Manifest V3, Vanilla JavaScript, Shadow DOM, browser storage
and a service worker. The separate Node.js engine uses Express REST/SSE,
MongoDB Atlas, BullMQ and Redis.

- **Checkpoint-based incremental computation:** process new/revisited submissions
  rather than permanently retaining every raw submission.
- **Bitmasked storage:** solved A–Z masks per contest, exact exceptional keys,
  compact active-day masks, aggregate counts and bounded verdict receipts.
  Designed for the **512 MB MongoDB Atlas M0 storage budget**, including
  metadata and indexes. This is a design constraint, not a measured capacity
  guarantee for unlimited hunters.
- **Optimistic UI and authoritative verification:** display an estimated XP
  award immediately where possible, then reconcile with the engine receipt.
  Repeat AC earns zero XP. A recent eligible unrated first solve earns 10 XP,
  followed by a published-difficulty adjustment or 25 total XP at 30-day
  expiry. Multiple concurrent verdicts use batch verification.
- **Mathematical progression:** reward is relative to rating at submission time,
  capped at 10–500 XP, with sustained difficulty coverage and a bounded XP bonus
  to limit artificial level/Mana growth.
- **Low-overhead quests:** bounded shared catalogue, lazy refresh, RAM cache,
  solved-checkpoint filtering, request cap and retry backoff. No server-side
  individual quests, progress records or quest-generation Redis jobs.
- **Client-side workspace:** account/mode-scoped caches, durable receipt
  deduplication, independent window persistence, and fail-safe interrupted-animation
  recovery. Local UI actions do not add engine work.

The extension does not ask for Codeforces credentials or send source code to
the engine. Public handles are not authenticated account ownership.

## Run from source

1. Clone the repository and select the development branch:

   ```bash
   git clone https://github.com/me-mayank/CF_Hunter_Extension.git
   cd CF_Hunter_Extension
   git switch dev/daily-quests
   ```

2. Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and
   choose the `extension/` folder containing `manifest.json`.
3. Select **Local (localhost:3000)** in Options for an isolated matching engine,
   or **Development (Render)** if the development service is running. Fresh
   installs default to Production. Do not test with production data.
4. Reload the extension and Codeforces tabs after changes. Run the matching
   [engine branch](https://github.com/me-mayank/CF_Hunter_System/tree/dev/daily-quests)
   before testing its new API features.

### Tests

```bash
cd extension
npm ci
npm test -- --runInBand
```

The latest extension regression run passed 168 tests across 19 suites, covering
progression feedback, queued submissions, quest UI and verified completion,
persistence, controls and interrupted-animation recovery. Live browser smoke
testing and isolated engine deployment validation remain release requirements.
Deploy the matching engine before publishing the extension.

## Documentation

- [Technical architecture and progression](CF_Hunter_System_Design.md)
- [UI/analysis rules](docs/design_system.md)
- [Shared visual design system](extension/docs/design_system.md)
- [Window lifecycle and controls](extension/docs/projection-windows.md)
- [Daily Quest](extension/docs/daily-quests.md)
- [Engine architecture and API](https://github.com/me-mayank/CF_Hunter_System/blob/dev/daily-quests/docs/design.md)
- [Original PRD](Hunter_extension_prd.md) and [implementation plan](Hunter_extension_implementation_plan.md)
  (historical planning references; current code/design takes precedence).

## From the Architect

Built by **Mayank Tripathi** — [LinkedIn](https://www.linkedin.com/in/mayank-tripathi-ba4917327/) ·
[GitHub](https://github.com/me-mayank) · [Codeforces](https://codeforces.com/profile/me_mayank20).

- Feedback or bugs: [mayanktripathi1120@gmail.com](mailto:mayanktripathi1120@gmail.com)
- [Report an issue](https://github.com/me-mayank/CF_Hunter_Extension/issues)
- [Want more features?](https://pages.razorpay.com/SupportCFHunterSystemExtension) — optional support
- [Rate on the Chrome Web Store](https://chromewebstore.google.com/detail/cf-hunter-system/gjaikjfoofcifpnmonagdcgfcecolkbo/reviews)

The inspiration was fictional. The engineering wasn't.
