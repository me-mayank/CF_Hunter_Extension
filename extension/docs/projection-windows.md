# SYSTEM projections

All in-page SYSTEM windows use the same SystemFrame, SystemGlass, SystemHeader,
projection animation and stacking manager. Main analysis, independently
summoned information panels and XP/verdict/level-up windows are projections,
not browser toasts or modal overlays.

## Spatial layout

New projections occupy vacant square-ring cells around the main HUD, preferring
adjacent positions, followed by any other available space. On narrower screens,
the layout tries vertical positions and falls back to minimum-overlap placement
if the viewport cannot fit every window simultaneously. Windows can be dragged
independently and brought forward by interacting with them. No global backdrop,
inactive-window blur, or overlay blocks the other projections.

## Projection timeline

- 0–16%: an equal-sided diamond of energy appears at the centre.
- 12–30%: the point becomes a thin luminous horizontal line.
- 30–80%: the rails and window surface smoothly expand from the line.
- 54–100%: text and controls fade into view without translation or flicker.
- Close: information fades, the surface contracts vertically, and the line
  contracts into a small point that fades away.

Opening takes 720ms and closing 460ms. The point and line have a small local
glow; the projection uses no particle burst, rings, large bloom, grid, scan sweep
or opening glitch. The existing purple frame and dimensions are unchanged.
Sound playback and sound controls remain disabled.
The reduced-motion preference bypasses projection and idle glitch animation.

The reveal and collapse run on one CSS timeline (surface mask, energy
point, line, rails and content), with no Web Animations API promise or
animation-end event required to settle window state. Opening animations use
backwards-only fill: the resting surface is fully visible and unmasked.
The window controller clears transition classes at the nominal duration
plus a 50ms paint allowance (770ms opening, 510ms closing). A reversal
during an active transition immediately commits the latest requested
state rather than replaying the interrupted sequence. Retrying an overdue
opening repairs it instead of interpreting the summon as a close. A superseded
transition cannot hide a subsequently reopened panel. Visibility changes,
page restoration and focus repair interrupted/expired transitions before
they can strand a window. Animations are skipped in hidden documents.
These safeguards apply to the main analysis, daily quest, Architect note,
information and reward projections. No polling or server work is added.

## Controls and reward notifications

- Window titles are centred between equal-width side tracks so action buttons
  and decorations cannot offset them; long headings wrap within their own track.
- × closes only its own projection. The main HUD can be summoned again from SYSTEM.
- [i] opens a separate information projection, which stays open until closed.
- The main-header FROM THE ARCHITECT action opens the independent Architect
  note locally. It shares the hollow angular SYSTEM button shape, with cyan
  hover/focus and a restrained reduced-motion-aware text glitch. Its label
  becomes ARCHITECT on narrower HUDs; at the smallest widths the centred title
  occupies a separate row. The profile diamond beside RE-ANALYZE still opens
  the Razorpay contribution page directly.
- Readable lavender foreground (`#D7A8FF`) distinguishes controls, Threat Analysis
  monster classification, required skills and Mana value from structural purple.
  The original rail colours, glass, typography and Mana bar are unchanged.
- ACKNOWLEDGE closes the information or reward projection that owns the button.
  A high-contrast, compact hollow control with the SYSTEM frame
  palette, clipped corners and HUD action/label typography remains in a dedicated
  footer outside the scrollable information area. Skills Required uses compact responsive skill cards;
  if the information cannot fit, only the body scrolls with a thin themed track.
- Option+S (macOS) or Alt+S (Windows/Linux) hides all open projections together,
  with their individual closing animations. Press again to reopen those same
  projections at their original positions and stacking order. Permanently
  acknowledged/closed projections are not restored. The keyboard command also
  summons the main HUD if it is individually closed, even when other windows are open.
- The main HUD uses its original 600px desktop width, constrained to the viewport
  on smaller displays.
- Opening a problem prepares the shared difficulty-versus-rating XP estimate
  in a bounded, tab-local session cache. A read-only first-solve preflight checks
  the engine checkpoint in parallel, independently of the submission.
  On AC, show the prepared estimate immediately (or +0 XP for a known prior solve);
  do not wait on the backend. If no reliable rating/difficulty is available,
  show the verdict immediately and fill the amount when metadata arrives.
  The engine independently verifies the submitted ID and updates the same window
  with the authoritative receipt. If the estimate was already acknowledged and
  differs from the receipt, only then open an XP CORRECTION. Other verdicts
  show themed feedback. The preview never modifies actual Mana, level or XP.
  Live judging is observed on the page (including verdict attributes, text and
  class changes); a visible final verdict does not wait for the API fallback.
  The tracker also watches successive submissions and personal submission
  tables without replaying final historical rows.
  XP is not a permanent visible stat. All SYSTEM notifications, including
  failed verdicts, pending/confirmed rewards, level-up and synchronization
  messages, remain open until ACKNOWLEDGE or ×. There is no expiry timer. A full page unload removes the DOM, but the tab-session workspace rebuilds open layouts and the Chrome-local registry restores unacknowledged submission notices.
  A newly detected submission verdict or reward forces its own SYSTEM ALERT
  open on the active Codeforces page, even while the workspace is hidden; the
  main HUD, Daily Quest and information windows stay hidden. This also applies
  to verdicts detected by the existing API fallback when Codeforces' visible
  submission row remains queued. An unacknowledged alert retains its visibility,
  layout and stable receipt key across same-tab navigation. An explicit
  workspace hide suppresses already-seen alerts until restored; new verdicts
  can still interrupt it. An acknowledged submission notice is not recreated by
  matching verification, though profile synchronization still completes. The
  visibility override adds no backend or Codeforces API requests.
- The development Options page has actual component previews; these do not change
  the persisted profile or contact the engine. Preview Skills Required opens the real
  skill-guide component; Replay opening restarts its projection animation.


## Daily Quest and workspace

The connected SYSTEM | QUEST nav and analysis quest entry share a single quest
controller; Option/Alt+Q toggles its independent draggable projection.
Option/Alt+S hides/restores the workspace. Quest progress and matched problem
status reuse the current local record, not a new engine request. The ledger uses
the same finite animation, shared frame and bright CLOSE outline. See
[Daily Quest](daily-quests.md). All header bands drag across their full width
except nested interactive controls; account/mode changes isolate workspaces.
The support reminder is intentionally transient and is not restored on navigation.
