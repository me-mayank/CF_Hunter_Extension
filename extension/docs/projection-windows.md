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

- 0–20%: a thin luminous line expands horizontally.
- 20–76%: the rails and window surface smoothly expand from the line.
- 52–100%: text and controls fade into view without translation or flicker.
- Close: information fades, the surface contracts vertically, and the line shrinks away.

Opening takes 420ms and closing 260ms. The line has only a small glow; the
projection uses no particle burst, rings, bloom, grid, scan sweep or opening
glitch. The existing purple frame and dimensions are unchanged. Sound playback
and sound controls remain disabled.
The reduced-motion preference bypasses projection and idle glitch animation.

## Controls and reward notifications

- × closes only its own projection. The main HUD can be summoned again from SYSTEM.
- [i] opens a separate information projection, which stays open until closed.
- ACKNOWLEDGE closes the information or reward projection that owns the button.
  A high-contrast, full-width dark-glass control with the SYSTEM frame
  palette, clipped corners and HUD action/label typography remains in a dedicated
  footer outside the scrollable information area. Skills Required uses compact responsive skill cards;
  if the information cannot fit, only the body scrolls with a thin themed track.
- Option+S (macOS) or Alt+S (Windows/Linux) hides all open projections together,
  with their individual closing animations. Press again to reopen those same
  projections at their original positions and stacking order. Permanently
  acknowledged/closed projections are not restored. The keyboard command also
  summons the main HUD if it is individually closed and no other windows are open.
- The main HUD uses its original 600px desktop width, constrained to the viewport
  on smaller displays.
- Accepted submission feedback displays an explicitly provisional XP estimate,
  followed by the engine's authoritative first-solve receipt in the same window
  if still visible. Duplicate solves show +0 XP; other verdicts show themed feedback.
  XP is not a permanent visible stat. Notifications dismiss after 6.5 seconds,
  pause while hovered/focused/dragged or the workspace is hidden, and can be
  dismissed using ACKNOWLEDGE or ×.
- The development Options page has actual component previews; these do not change
  the persisted profile or contact the engine. Preview Skills Required opens the real
  skill-guide component; Replay opening restarts its projection animation.
