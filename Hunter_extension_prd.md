# Hunter System — Extension PRD

Version: 1.1 — Hunter Progression
Status: Implemented design and release criteria, updated 31 December 2026
Scope: **Chrome Extension (frontend/runtime) ONLY.** The backend (Hunter Engine) is already built and deployed. This document defines the client that consumes it.

Backend modes: Production (default for new installations) `https://cf-hunter-system.onrender.com`, Development `https://cf-hunter-progression-dev.onrender.com`, Local `http://localhost:3000`. Select Development explicitly in Options when testing. See [current system design](CF_Hunter_System_Design.md).

---

## 1. Purpose of This Document

The Hunter Engine is deployed in separate production and development environments. This PRD defines the **Chrome Extension** that turns Codeforces into the Hunter System's holographic overlay, consuming that backend's REST + SSE API. It is derived from the extension-facing sections of the three original source docs (`product_prd.md`, `backend_engine_prd.md`, `storage.md`) plus the backend's actual, deployed API surface.

The backend is the single source of truth for anything expensive or historical (Hunter Rank, Level, Mana, Combat Proficiency, Skill Affinities, etc.). The extension renders engine-owned values and computes lightweight, page-local presentation values. Its local XP estimate is provisional and can never override verified progression.

---

## 2. Product Framing (recap)

> The webpage is reality. The SYSTEM is another layer of reality projected on top of it.

- Extension never redesigns Codeforces — it overlays a holographic HUD.
- Every Codeforces user → **Hunter**. Every problem → **Monster**. Every contest → **Gate**. Every submission → **Battle**.
- Design philosophy: **Extension → Display. Backend → Think. Database → Remember.**

Gate classification mapping (from source docs, used for display labels only):

| Codeforces Contest Type | Gate Classification |
|---|---|
| Div 4 | D-Rank Gate |
| Div 3 | C-Rank Gate |
| Div 2 | B-Rank Gate |
| Div 1+2 | A-Rank Gate |
| Div 1 / ICPC | S-Rank Gate |
| Educational | Training Gate |
| Gym | Simulation Gate |
| Global Round | National Gate |

(Special rounds, other patterns and unknown types are handled by the classification constants.)

---

## 3. Goals

1. Render a persistent, non-intrusive holographic HUD on top of Codeforces pages.
2. Fetch and display Hunter Profiles from the deployed backend — never recompute backend-owned metrics client-side.
3. Perform only page-local, instantaneous calculations client-side (Monster threat, Gate classification, live comparisons) as defined in the Responsibility Matrix (§6).
4. Turn "Hunter registration" into an in-character SYSTEM experience (via the backend's SSE stage events), not a generic loading spinner.
5. Work entirely from public, unauthenticated data — no login, no write access to Codeforces itself.
6. Degrade gracefully when the backend is slow/cold (Render free-tier cold starts) or unavailable.

## 4. Non-Goals

- Do not duplicate or override authoritative Hunter Profile metrics. The pure XP formula is intentionally mirrored only for a provisional reward preview.
- No modification of Codeforces DOM content itself (text, forms, submission actions) — only an overlay.
- Use the documented API contract for the selected backend; no client-only award or undocumented write access.
- No account linking / OAuth — Hunter identity is just the Codeforces handle visible on the page.

---

## 5. Architecture

```text
Codeforces page → content script (DOM, HUD, submission tracker, SSE)
                        ├─ page sessionStorage (submission intent, XP previews)
                        ├─ chrome.storage.local (mode-scoped profile cache)
                        └─ background service worker → REST → selected Hunter Engine
                            chrome.storage.session (notification claims)
```

Backend REST calls use the Manifest V3 service worker. Long-lived registration/
refresh SSE is owned by the content script, avoiding worker lifetime issues.
Live Codeforces verdict detection and public API fallback also run in the content
script. See the architecture and source map in [the technical design](CF_Hunter_System_Design.md).

---

## 6. Responsibility Matrix (backend vs. extension — from product_prd.md, reconfirmed)

| Feature | Backend (already built) | Extension (this build) |
|---|---|---|
| Hunter Rank / Level / Mana / Combat Proficiency / Skill Affinities / Active Days / Contest Experience / Monster Distribution / Combat Record / Achievements / Hunter Statistics | ✅ | ❌ (display only) |
| Hunter Comparison (diff math) | ❌ | ✅ |
| Monster Analysis / Threat Level / Threat Color | ❌ | ✅ |
| Gate Analysis / Gate Classification / Gate Status | ❌ | ✅ |
| Recommended Hunter Rank / Estimated Difficulty | ❌ | ✅ |
| HUD Rendering / Scan Animation / SYSTEM Windows / Notifications | ❌ | ✅ |
| First-solve XP, hidden progression, duplicate detection | Authoritative | Estimated preview and receipt reconciliation only |

The extension's only "intelligence" is: **current page + Hunter Profile (already computed) → instantaneous, disposable, page-scoped presentation logic.** Disposable reward previews and submission intents may be stored in the tab session; they are not authoritative progression.

---

## 7. Functional Requirements

### 7.1 Hunter Profile Retrieval

- On first detecting a Codeforces handle on a page (own profile, someone else's profile, a submission author, etc.), the extension calls:
  - `GET {selectedBackend}/hunter/{handle}`
- Possible responses (per the deployed API):
  - `200` → Hunter Profile ready. Cache in `chrome.storage.local` with a short TTL (e.g. 15 min) keyed by backend mode and handle, and render the HUD.
  - `202 { status: "PROCESSING", jobId }` → Show the "Unknown Hunter Detected — Register this Hunter? [ Analyze ]" SYSTEM prompt (§7.3) if this is a first-time registration, or a lightweight "still analyzing" indicator if a job is already in flight.
  - `404` → Handle isn't a real Codeforces user; show a neutral "not found" state, don't retry automatically.
  - `429` / network error / cold-start timeout → Show a "SYSTEM temporarily unreachable" state with a manual retry action; never spin forever (see §9 Non-Functional Requirements on Render cold starts).

### 7.2 Registration Trigger

- Only triggered by explicit user action (clicking "Analyze"), never automatically in bulk — the extension must not silently mass-request unknown handles (e.g. don't auto-register every name on a contest standings page).
- On confirmation, the extension does not call a separate "register" endpoint — registration is implicit: re-calling `GET /hunter/{handle}` after the user confirms is sufficient, since the backend already returns `PROCESSING` + creates the job on first request. The extension should not spam repeated `GET` calls; it opens the SSE stream instead (§7.4).

### 7.3 Registration Experience (SYSTEM narrative, tied to real SSE events)

Instead of a spinner, render the following as a sequential SYSTEM narrative, one line active at a time, driven by real SSE stage events from `GET /hunter/{handle}/events`:

```
Synchronizing with Hunter Association...
Collecting Battle Records...
Analyzing Combat History...
Computing Weightage...
Computing Hunter Level...
Computing Mana...
Building Skill Profile...
Registering Hunter...
Hunter Successfully Registered.
```

Each line must only advance when the corresponding backend SSE event actually arrives — never fake/timer-based progress. If the SSE connection drops, fall back to polling `GET /hunter/{handle}/status` at a reasonable interval (e.g. every 3–5s) until `READY`/`FAILED`.

### 7.4 Realtime Progress (SSE)

- Open the content-script-owned SSE connection against `GET /hunter/{handle}/events` while a job is `PROCESSING`.
- Close the connection on receiving `READY`, `FAILED`, or losing visibility of the tab (reopen if the user returns and the job is still in flight).
- On `READY`, the final SSE payload contains the complete profile — use it directly rather than issuing an extra `GET /hunter/{handle}` call.

### 7.5 Persistent SYSTEM HUD

- A single, persistent, draggable, collapsible, floating HUD panel injected into every Codeforces page (via a Shadow DOM root to avoid CSS collisions with the host page).
- Modes: **Threat Analysis, Hunter Analysis, Gate Analysis, Hunter Status, Quest Mode.** Mode is selected based on page type (see §7.7) but user can manually switch.
- Main HUD position/state use tab-local sessionStorage; individual projections stay independent in the current document.
- Only one HUD instance exists per tab at a time.

### 7.6 SYSTEM windows and instant reward feedback

- All projections share a frame, glass, centred header and independent
  720ms/460ms diamond-to-line opening/closing motion. Main HUD width remains
  600px on desktop. Auxiliary panels take vacant square-ring positions, adapt
  to small screens and never globally blur/block other windows. No sound.
- Each window has its own close control. Information and reward notices have
  a conspicuous full-width ACKNOWLEDGE footer. No automatic dismissal timer.
  Option+S (macOS)/Alt+S restores or hides the current set with their animations
  and positions; dismissed windows stay dismissed. Full page unload removes
  projections. Main-header diamond opens the extension's native action popup
  with a standalone fallback.
- Prepare XP locally when the problem opens with a rating-based calculation and
  tab-session cache; preflight the read-only prior-solve checkpoint in parallel.
  Track live accepted/wrong-answer/etc. verdicts from owned submission rows,
  independent of the Codeforces API fallback. Show estimated XP on AC without
  waiting for the engine (or +0 for known duplicate); when metadata is missing,
  show the verdict without an invented amount.
- Signal only the submission ID to the engine. The authoritative receipt
  confirms/adjusts the existing window. If an already acknowledged numeric
  estimate differs, show a correction; matching verification does not reopen it.
  Failed verdicts earn no XP and no penalty. XP is transient, not a permanent
  HUD stat. Refresh cached profile only from the engine.
- A whole level gain or higher rank tier in same-handle, same-engine-version
  profiles yields a milestone; a migration/calibration must not masquerade as
  an earned promotion. Achievement systems remain future work.

See [projection specification](extension/docs/projection-windows.md).

### 7.7 Page Detection & Live Runtime Calculations

The extension computes the following presentation-only analysis locally from page data and the cached Hunter Profile. Separate asynchronous reward preflight and submission verification may call the backend.

**Monster Analysis** (on a problem page):
```
Problem Rating (scraped from page) − Hunter Rating (from profile) = Threat Difference
→ map to Monster Threat Level (Safe Zone / Low Threat / Equal Threat / Dangerous / Very Dangerous / Catastrophic)
→ map to a display color
→ display Recommended Hunter Rank / Estimated Difficulty
```

**Gate Analysis** (on a contest page):
```
Contest Type (scraped/inferred) → Gate Classification (table in §2)
Contest Status (upcoming/running/finished, scraped) → Gate Status
Time until start (scraped) → "Time Until Gate Opens"
→ Recommended Hunter Rank for this Gate
```

**Relative Hunter Comparison** (when two Hunter Profiles are available, e.g. via the backend's `GET /hunter/{handleA}/compare/{handleB}` endpoint returning both raw profiles):
```
Mana Difference, Hunter Level Difference, Combat Proficiency Difference, Relative Threat
```
All diffing math happens client-side; the backend only supplies the two raw profiles side-by-side.

**Threat Classification** — shared helper used by Monster Analysis; a pure function of `(problemRating, hunterRating)`.

**HUD Rendering** — layout, animations, scan effects, panel transitions, glitch effects: presentation-only, no backend involvement.

### 7.8 Universal Scan

A "scan" affordance (e.g. right-click context menu entry or an in-HUD button) that lets the user request an analysis of whatever entity they're currently looking at: a Hunter, a Monster (problem), a Gate (contest), a Rank, an Achievement, or a Tag.

- Lightweight scans (Monster/Gate/Threat/Tag) use only page data + cached profile — instant, client-side.
- Deep scans (unregistered Hunter, or an outdated profile) trigger the registration/refresh flow against the backend (§7.1–7.4).

---

## 8. UX States Summary

| State | Trigger | Extension behavior |
|---|---|---|
| Unknown Hunter | `202` on first `GET` for a never-seen handle | Show "Unknown Hunter Detected" prompt with `[ Analyze ]` |
| Processing | Job in flight | Show SYSTEM registration narrative via SSE (§7.3) |
| Ready | `200` with profile | Render full HUD content for the active mode |
| Outdated | Cached profile older than TTL, or backend marks `OUTDATED` | Re-fetch in background; show last-known data with a subtle "refreshing" indicator, don't block the UI |
| Not Found | `404` | Neutral empty state, no retry loop |
| Backend Unreachable | Network error / timeout / cold start | "SYSTEM temporarily unreachable" state + manual retry; see §9 |

---

## 9. Non-Functional Requirements

- **Manifest V3** compliant (service worker background, no persistent background page).
- **Performance:** HUD injection and page-local calculations must not visibly delay Codeforces page rendering. Defer HUD mount until after the page's main content is interactive.
- **Render.com cold starts:** the backend is on a free/hobby tier and may cold-start (multi-second delay) after inactivity. The extension must show a distinct "waking up the SYSTEM..." state for slow-but-eventually-successful requests, distinguished from a genuine failure, with a reasonable timeout (e.g. 15–20s) before offering manual retry.
- **Permissions:** `host_permissions` for `https://codeforces.com/*` (content script injection) and `https://cf-hunter-system.onrender.com/*` (API calls from the service worker). No broader host permissions requested.
- **Privacy:** only publicly visible Codeforces handles are ever sent to the backend; no scraping of private account data, no analytics/telemetry beyond what's needed for the product to function.
- **Resilience:** if the backend is down, previously cached profiles (within TTL) should still render so the extension isn't fully broken by a transient outage.

---

## 10. API Surface Consumed (backend already live — for reference)

| Method | Path | Used for |
|---|---|---|
| `GET` | `/hunter/:handle` | Profile fetch / registration trigger |
| `GET` | `/hunter/:handle/status` | Lightweight status poll (SSE fallback) |
| `POST` | `/hunter/:handle/refresh` | Manual "force refresh" action in the HUD (rate-limited backend-side) |
| `GET` | `/hunter/:handle/reward-preview/:contestId/:index` | Read-only rating and prior-solve checkpoint hint |
| `POST` | `/hunter/:handle/submissions/:id` | Authoritative verdict/reward receipt or 202 processing |
| `GET` | `/hunter/:handle/events` | SSE registration/refresh progress |
| `GET` | `/hunter/:handleA/compare/:handleB` | Relative Hunter Comparison raw data |
| `GET` | `/healthz` | Extension startup check / "SYSTEM online" indicator |

The extension must treat this as a fixed contract — if a response shape doesn't match what's documented in the backend's Swagger docs (`/docs` on the deployed URL), that's a backend-side bug to report, not something to patch around client-side.

---

## 11. Resolved design decisions and remaining validation

- Gate patterns and threat thresholds are implemented in `shared/constants.js`.
- SSE belongs to the content script; see the implementation handoff.
- Milestones use whole-level gains or rank-tier promotions, with handle and
  engine-version checks.
- The backend uses public Codeforces data, not OAuth or account ownership
  authentication. The extension cannot create/edit Codeforces submissions.
- XP preview and authoritative first-solve reconciliation are implemented.
  Stale metadata/other tabs/cold backend may require correction. Actual
  browser, production and database/concurrency smoke testing remain release
  checks; no claim that every page/form/browser combination has been tested.

---

## 12. Success Criteria

- Visiting any Codeforces profile, problem, or contest page shows the persistent SYSTEM HUD without altering the underlying page content.
- A never-before-seen handle can be registered end-to-end from the extension, with real (not fake) progress narration, ending in a rendered Hunter Profile.
- Problem pages show correct, instant Threat/Monster analysis with no perceptible delay.
- The extension never duplicates a backend-owned computation (Hunter Level, Mana, etc.) — those numbers always come verbatim from the API.
- A cold backend (Render sleep) results in a clear, distinct "waking up" state rather than an ambiguous failure or infinite spinner.
- An accepted first solve shows immediate estimated XP and reconciles to a verified receipt; a duplicate earns zero. A WA appears on the live verdict without refreshing. Notifications require explicit dismissal.
