# SYSTEM Design System

Current shared components and foreground/accessibility rules (8.10.02, 1 January 2027). See also
[SYSTEM projections](projection-windows.md) for window lifetime and motion,
and [technical architecture](../../CF_Hunter_System_Design.md) for progression.

## 1. Palette

The in-page SYSTEM shade is dark glass with violet rails, subtle glow and cyan
travel accents. The popup is its own browser surface. Preserve the in-page palette
and use semantic danger, skill, and rank colours for information.

| Token | Value / role |
|---|---|
| `--sys-frame-primary`, `--sys-outer-frame` | `#9D00FF`, saturated structural rails/markers |
| `--sys-frame-secondary` | `rgba(157,0,255,.35)`, secondary decoration |
| `--sys-glass-bg` | `rgba(10,10,15,.75)`, dark transparent glass |
| `--sys-frame-dark` | `rgba(12,22,38,.92)`, controls |
| `--sys-glow`, `--sys-glass-border` | `#C466FF` |
| `--sys-glow-subtle` | `rgba(196,102,255,.2)` |
| `--sys-text`, `--sys-text-label`, `--sys-text-muted` | `#E0F2FE`, `#C7D4DF`, `#8092A7` |
| `--sys-text-violet` | `#D7A8FF`, legible foreground distinct from structural saturation |
| `--sys-color-level`, `--sys-color-mana` | `#58F27E`, `#AE69FF` |
| `--sys-color-danger`, `--sys-color-warning` | `#FF6666`, `#FFB454` |

The violet foreground reaches approximately 4.8:1 contrast against the
brightest nominal white-through-glass background (before gradient darkening),
compared with 1.7:1 for structural purple. Use it for the monster class, required
skills heading, information button, Threat Analysis Mana number and shared
header controls; the Mana bar keeps its original colour. The magic skill pill
in Threat Analysis uses a brighter violet `#C2B2FF`. Do not globally lighten
the rails, reduce transparency or add heavy bloom just to make text readable.
Keep skill/threat colours distinct and use visible hover/focus states.

## 2. Typography

- One bundled typeface: Share Tech Mono, with a consistent Courier New /
  monospace fallback. Both primary and secondary typography tokens resolve to
  the same face. Use it in all HUDs, dialogs, navigation, popup and options;
  form controls inherit the same font. No remote fonts.
- Shared type scale: tier 1 (38px bold), tier 2 (18px medium), tier 3
  (14px regular/muted), with component-specific smaller labels as needed.
- Use uppercase in-character labels, restrained letter spacing and numeric
  formatting via shared terminology utilities where appropriate. Headings are
  centred with equal-width left/right action tracks. Do not add filler copy.
- ACKNOWLEDGE and other controls use the shared SYSTEM typeface, not a
  visually inconsistent conventional browser button. Keyboard focus and clear hit areas matter.

## 3. Components and motion

- `SystemFrame`: SVG angular corner/rail chrome, travelling accent lines,
  600px maximum main width, responsive height. `SystemGlass`: dark translucent
  surface and subtle gradients, no backdrop blur between windows.
- `SystemHeader`: balanced centered title, close, information where appropriate,
  and a compact, angular FROM THE ARCHITECT button opening the independent
  Architect note. On narrower HUDs its visible label shortens to ARCHITECT,
  with the title remaining centred. Each independent
  window closes separately. `systemWindows.js` composes the shared frame and
  header for notices and information.
- `floatingWindow.js` / `windowLayout.js`: drag, stacking, square-ring placement
  and shared hide/restore management. Compact windows stay responsive.
- `projectionEffects.js` / `projectionMotion.js`: an 8px equal-sided diamond,
  a luminous rift/line, rails and restrained content fade, 720ms opening and
  460ms closing. No large particles, sweep, opening glitch, grid or sound.
  Reduced motion bypasses projection and idle-glitch effects.
- Dedicated centered ACKNOWLEDGE action in a full-width footer, angular focus treatment, independent
  information projections, thin scroll track when required. Body content scrolls
  without hiding the action. No dismissal timers.
- Workspace shortcut: Option+S / Alt+S hides/restores existing projections,
  preserving their positions, stack and acknowledgement state across page
  reloads and same-tab Codeforces navigation. The browser-tab session snapshot
  stores open-window descriptors, coordinates, stacking and hidden state;
  profile/mode changes do not restore another hunter's snapshot. Information
  markup is rebuilt from the extension catalog. Shared submission rewards use
  the existing Chrome-local registry (only their layout is stored per tab).
  Acknowledgement is recorded before the close animation; submission acknowledgements
  survive refresh and revised XP may appear under a separate correction key.
  If the main HUD was explicitly closed, the next shortcut summons it first.
  The SYSTEM button raises a covered main panel before toggling it closed.
  Rejected or stalled animations settle to the requested visibility.
- Architect note: main-width (600px maximum), same frame and independent
  acknowledgement action; author Mayank Tripathi and three external profile
  links. Fresh installs claim a one-time local welcome on the first visible
  Codeforces document; the main-header FROM THE ARCHITECT button reopens it on
  demand. The profile action diamond beside RE-ANALYZE opens Razorpay directly. The optional
  “Want more features?” button opens the Razorpay contribution page in a separate tab;
  “Rate on Chrome Web Store” opens the extension's review page.
- SYSTEM UPGRADE reminder: voluntary contribution and rating actions, neutral
  wording and small “Don't show this for 30 days” snooze, with NOT NOW / close
  using the normal 14-day cooldown. First eligibility is 14 days after
  initialization plus 20 distinct positive, verified first-solve receipts.
  Production only, foreground home/profile or problem pages with a published
  difficulty rating, and no other secondary
  projections. The installation-scoped schedule is in Chrome local storage;
  reminder windows are intentionally transient on navigation/refresh so they
  cannot follow the player into an active contest or unrated problem. Development preview does not write
  a real schedule.
  All Architect profile links and support actions reuse the angular SYSTEM
  control styling shared with ACKNOWLEDGE.
- Hunter profile photos prefer the current Codeforces profile image, then API
  and existing profile data; a local placeholder is used only when needed.
  The combined SYSTEM | QUEST nav aligns to native menu text and adapts to font
  changes; QUEST remains accessible independently on unsupported analysis pages.
- Daily Quest: each analysis frame has a synchronized compact quest entry; an
  exact assigned problem shows objective status. The independent objective ledger
  uses [0/1]/[1/1], segmented progress, compact ENGAGE/CLOSE controls and green
  completion. CLOSE uses the shared bright contour rather than the decorative
  secondary token. See [Daily Quest](daily-quests.md).
- Recovery: one finite CSS timeline, no retained forward opening mask, bounded
  transition cleanup, overdue retry recovery and latest-intent reversal.
  Focus/visibility/pageshow repair suspended transitions without polling.

## 4. Terminology

Source of truth: `src/shared/constants.js` and `src/shared/terminology.js`.

| Rating | Hunter rank label |
|---|---|
| 0–1199 | E-Rank |
| 1200–1399 | D-Rank |
| 1400–1599 | C-Rank |
| 1600–1899 | B-Rank |
| 1900–2099 | A-Rank |
| 2100–2299 | S-Rank |
| 2300–2399 | National Hunter |
| 2400–2599 | Monarch Candidate |
| 2600–2999 | Monarch |
| 3000+ | Shadow Monarch |

Missing rating can be unclassified/unranked. Skill guidance maps math/geometry/
number theory → Magic; DP → Intelligence; graphs/trees → Perception;
implementation/brute force → Strength; greedy/two pointers → Agility;
binary search/data structures → Strategy. Actual affinity counts are supplied
by the engine; the broader frontend mapping guides problem-solving.

## 5. Reward UX and data integrity

The HUD never claims global clear rates or attempt counts that it cannot obtain.
Verified XP uses rating difference, not fixed rewards per threat tier:
`round(clamp(100 × 2^((problemRating − hunterRating) / 400), 10, 500))`.
Fresh unrated first solve = 10 guaranteed XP, later reconciled to the official reward (or 25 total XP after 30 days); duplicate AC or failed verdict = 0 with no penalties.
The browser prepares an estimate and labels it Estimated; the server is the
authority for verified XP/level/Mana. An engine receipt updates the existing
window or shows an XP CORRECTION if a numeric estimate already acknowledged
differs. No "Verifying first-solve XP…" wait screen. Do not show a guessed
number when the problem metadata is unknown. XP remains transient, and general
submission and delayed-reward notices are persisted across navigation until explicit acknowledgement/close.
