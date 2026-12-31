# Backend Change Requests for Threat/Hunter Analysis Refactor

Historical request tracker, reconciled against engine 1.2.2 on 1 January 2027. See the [current technical design](https://github.com/me-mayank/CF_Hunter_System/blob/dev/daily-quests/docs/design.md) for the actual contract.

## 1. Expand Skill Affinities Map with "Insight"
**Status:** PROPOSED  
**Component:** `engine/skillAffinities.js`

**Justification:** The UI is designed to render whichever tags the backend returns. The Codeforces problemset contains tags related to `binary search`, `math`, etc. We propose updating the backend `skillAffinities` engine to compute a 7th skill, "Insight", mapping specific problem tags to it to further flesh out the RPG gamification.

**Proposed Change:**
Return `"Insight": <score>` alongside the existing 6 skill affinities.

## 2. Add Peak Mana Power
**Status:** IMPLEMENTED as `peakManaPower` (derived using maximum CF rating, not a separately recorded all-time Mana maximum)

**Component:** Hunter Profile Schema

**Justification:** The Hunter Analysis screen wants to display a Hunter's highest-ever recorded Mana Power to show how far they might have fallen or their historic peak. At the time of the request, the API only returned `manaPower` (current).

**Resolution:**
The original proposal is superseded by `peakManaPower`; the frontend consumes the existing field.

## 3. Add Dungeon Clears
**Status:** IMPLEMENTED as `contestsParticipated`

**Component:** Hunter Profile Schema

**Justification:** The Hunter Analysis screen requires a count of "Dungeon Clears" (i.e. Contests Participated). At the time of the request, the API returned a derived contest-experience score but not the count. The implemented count is the number of rated contests in rating history.

**Resolution:**
The public profile exposes `contestsParticipated`, displayed as dungeons cleared.
