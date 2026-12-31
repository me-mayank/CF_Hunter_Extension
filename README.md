# CF Hunter System

CF Hunter System brings a *Solo Leveling*-inspired RPG overlay to Codeforces. Your rating determines your Hunter Rank, your solved problems reveal your skill affinities, and each contest becomes a Dungeon Gate with a threat level tailored to your profile.

**800+ downloads on the Chrome Web Store**

[![Use it now on the Chrome Web Store](https://img.shields.io/badge/USE%20IT%20NOW-Chrome%20Web%20Store-007C91?style=for-the-badge)](https://chromewebstore.google.com/detail/gjaikjfoofcifpnmonagdcgfcecolkbo?utm_source=item-share-cb)

<https://chromewebstore.google.com/detail/gjaikjfoofcifpnmonagdcgfcecolkbo?utm_source=item-share-cb>

## Your first hunt

Install the extension using the banner above, then open your [Codeforces profile](https://codeforces.com/profile). Use `Alt+S` (`Option+S` on macOS) to hide all open SYSTEM projections together, then press it again to restore them. If the main HUD was closed, the shortcut summons it first. The top-right diamond opens the Note from the Architect; new installations show that note automatically on their first Codeforces visit.

| Open on Codeforces | What you can see |
| --- | --- |
| Your profile | **Hunter Analysis** shows your rank, level, Mana Power, and strongest problem-solving topics. |
| Another coder’s profile | **Hunter Comparison** lets you compare their stats with yours. |
| A problem | **Monster Analysis** gives the problem a Monster Rank and estimates how tough the fight will be for you. |
| A contest | **Gate Analysis** compares the contest’s difficulty with your Hunter Profile before you enter. |

## Run the extension from source

1. Clone this repository with `git clone https://github.com/me-mayank/CF_Hunter_Extension.git`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder that contains `manifest.json`.
4. For branch testing, explicitly select **Development (Render)** in the extension options (fresh installs default to Production). If running the matching development engine on your Mac, select **Local (localhost:3000)** instead.
5. Reload your Codeforces tab and register your own handle from the Hunter profile. Submit a problem while signed in. A final verdict opens a notification that stays until ACKNOWLEDGE or × (or page navigation). A first accepted solve shows its estimated XP immediately, then reconciles with the verified reward. A repeat solve confirms +0 XP.

## Technical documentation

- [System architecture and progression](CF_Hunter_System_Design.md)
- [Extension PRD](Hunter_extension_prd.md) and [implementation handoff](Hunter_extension_implementation_plan.md)
- [UI design system](extension/docs/design_system.md) and [projection behaviour](extension/docs/projection-windows.md)
- Test from `extension/`: `npm ci && npm test -- --runInBand`.

Built by [Mayank Tripathi](https://github.com/me-mayank).
