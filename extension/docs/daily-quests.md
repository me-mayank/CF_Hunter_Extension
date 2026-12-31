# Daily quest

The **QUEST** navigation button appears for signed-in hunters on Codeforces
pages, whether or not the main analysis HUD is supported. The first visible
visit automatically requests a quest in the background; no automatic quest
popup interrupts practice or contests. Open the independent projection with
the button; its layout and open/hidden state use the existing workspace.

- A quest contains up to three unsolved-by-checkpoint, rated problems near the
  user's current Codeforces rating, with direct Codeforces problem links.
  ACD Ladders is the primary catalogue, Codeforces is the fallback. The
  backend prefers constructive algorithms, math, and number theory without
  revealing tags as solution hints. New assignments must be 800–2500; an
  already saved legacy quest remains intact until local midnight.
- Store only the current local-day quest under
  `hunter-daily-quest/<backend mode>/<lowercase handle>` in
  `chrome.storage.local`. Tabs and the service worker share the same saved
  record; the browser lock manager prevents simultaneous generation. Local
  day rollover replaces the previous record. No cross-device quest sync.
- A failed request records a retry cooldown. Return to a visible page or use
  the Retry control once the cooldown expires; successful quests are reused
  for the entire day, even when the page reloads.
- A matching same-local-day accepted submission clears a target only when
  the existing backend submission receipt is VERIFIED. The UI and service
  worker reuse the already tracked contest/problem identity, and local
  storage changes update other tabs. Never award extra XP, never call the
  engine for quest completion. Previously defeated problems remain worth
  zero XP as usual; a lagging checkpoint can occasionally suggest a problem
  that was solved just before assignment.
- No quest progress is sent to the server. Guests and unregistered hunters
  cannot generate a quest; the latter can initialize their profile through
  the existing analysis flow.
- Deploy the new engine before publishing the extension.

The projection uses an equal, proportional action column (104–136px on
ordinary layouts), 40px-high ENGAGE actions with 14px text, and a compact
secondary CLOSE button rather than a full-width footer. At narrow viewports
the controls wrap below their target without overflowing the glass panel.
