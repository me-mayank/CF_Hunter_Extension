# Daily quest

The **SYSTEM | QUEST** control shares a single cyan outline, font, alignment
and text-glitch effect on Hunter, Monster and Gate analysis pages. Its two
segments toggle their own windows independently. The QUEST segment remains
available on other Codeforces pages for signed-in hunters, even where no
contextual analysis is supported. One fixed control is used when no native
menu is present.

Every analysis frame contains a compact DAILY QUEST module with the current
hunter's local completion count and an OPEN/CLOSE action, synchronized with
the navigation and the existing keyboard shortcut. Matching assigned problem
pages display a DAILY QUEST OBJECTIVE marker, with incomplete/cleared status
based on verified local completion. Both contest and problemset URLs match by
contest ID and problem index; unrelated/gym problems do not match. The module
survives replacement of loading and analysis content. It reads the same daily
record: no extra engine request, Redis command or database entry is needed.

The first visible daily visit automatically requests a quest in the background; no automatic quest
popup interrupts practice or contests. Open the independent projection with
the button or Option+Q (macOS) / Alt+Q (Windows/Linux). The same control
closes the quest independently; reopening reuses the existing projection and
dragged position in the current tab. The shared workspace shortcut (Option/Alt+S)
still hides/restores all logically open panels. Only open windows are restored
on page reload. Its layout and open/hidden state use the existing workspace.

- A quest contains up to three unsolved-by-checkpoint, rated problems near the
  user's current Codeforces rating, with direct Codeforces problem links.
  ACD Ladders is the primary catalogue, Codeforces is the fallback. The
  backend prefers constructive algorithms, math, and number theory without
  revealing tags as solution hints. New assignments must be 800–2500; an
  already saved legacy quest remains intact until local-day rollover. Target
  ratings are R−100, R, R+200 rounded/clamped; nearby eligible ratings fill gaps.
  See the [engine design](https://github.com/me-mayank/CF_Hunter_System/blob/dev/daily-quests/docs/design.md#daily-quests-optional-lazy-read-path) for catalogue bounds and source preference.
- Store only the current local-day quest under
  `hunter-daily-quest/<backend mode>/<lowercase handle>` in
  `chrome.storage.local`. Tabs and the service worker share the same saved
  record; the browser lock manager prevents simultaneous generation. Local
  day rollover replaces the previous record on next access. No cross-device quest sync.
- Before generation a 90-second pending retry marker is saved. Failure
  records an applicable cooldown (including bounded Retry-After). Return to a visible page or use
  the Retry control once the cooldown expires; successful quests are reused
  for the entire day, even when the page reloads.
- A matching tracked same-local-day accepted submission clears a target only when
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

The projection retains the original SYSTEM glass, purple/cyan frame, shared
colour tokens, font and drag/close behaviour. Its interior is an objective
ledger: aligned check markers, problem names and difficulty, per-target
[0/1] or [1/1] indicators, and compact ENGAGE actions (104–124px wide,
38px high) with hollow angular outlines and transparent interiors. A segmented progress meter shows the number of cleared
objectives; green denotes completion. A centred secondary CLOSE button
remains outside the scrolling content and uses the same bright angular outline
as the other SYSTEM buttons. On narrow screens actions wrap below
their target without overflowing the panel. No quest data or XP logic changes
are required for the presentation.

All SYSTEM window title bands can be dragged across their full width; interactive header controls are excluded from drag capture.
