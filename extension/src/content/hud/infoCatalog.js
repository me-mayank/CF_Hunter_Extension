import { SUPPORT_URL, REVIEW_URL } from '../../shared/reminderPolicy.js';

// Only identifiers, never HTML, are written to workspace storage.
// Restoring a panel always loads the current extension-authored content.
const info = new Map([
    ["HUNTER LEVEL", { title: "HUNTER LEVEL", message: "Your Hunter Level is a comprehensive measure of your overall experience and endurance. It is an evenly balanced aggregate of:<br><br>◆ <b>20% Rating</b><br>◆ <b>20% Combat Proficiency</b> (Total Solves)<br>◆ <b>20% Contest Experience</b><br>◆ <b>20% Problem Diversity</b> (up to 10 unique solves per difficulty bucket)<br>◆ <b>20% Active Days</b><br><br>Verified first solves add a gradual progression bonus. Whole levels are earned only by crossing the next threshold." }],
    ["MANA POWER", { title: "MANA POWER", message: "Mana Power is your raw combat potential. Rather than just Codeforces Rating, it is a weighted aggregate of your overall capabilities:<br><br>◆ <b>35% Rating</b><br>◆ <b>25% Combat Proficiency</b> (Total Solves)<br>◆ <b>15% Contest Experience</b><br>◆ <b>15% Problem Diversity</b><br>◆ <b>10% Active Days</b><br><br>Verified first solves add a progression bonus. Peak Mana uses your peak Codeforces rating." }],
    ["HUNTER RANK", { title: "HUNTER RANK", message: "Rank represents your standing, mapped directly from your Codeforces Rating:<br><br>◆ <b>E-Rank</b>: < 1200 (Newbie)<br>◆ <b>D-Rank</b>: 1200 - 1399 (Pupil)<br>◆ <b>C-Rank</b>: 1400 - 1599 (Specialist)<br>◆ <b>B-Rank</b>: 1600 - 1899 (Expert)<br>◆ <b>A-Rank</b>: 1900 - 2099 (Candidate Master)<br>◆ <b>S-Rank</b>: 2100 - 2399 (Master)<br>◆ <b>National Level</b>: 2400+ (Grandmaster+)" }],
    ["HUNTER CLASS", { title: "HUNTER CLASS", message: "Your Hunter Class is derived from your Primary Affinity:<br><br>◆ <b>STRENGTH</b> → Fighter-Type<br>◆ <b>MAGIC</b> → Mage-Type<br>◆ <b>AGILITY</b> → Assassin-Type<br>◆ <b>STRATEGY</b> → Commander-Type<br>◆ <b>PERCEPTION</b> → Ranger-Type<br>◆ <b>INTELLIGENCE</b> → Scholar-Type" }],
    ["PRIMARY AFFINITY", { title: "PRIMARY AFFINITY", message: "The System categorizes Codeforces tags into Combat Specialties:<br><br>◆ <b>STRENGTH</b>: implementation, brute force, constructive algorithms, math<br>◆ <b>MAGIC</b>: dp, graphs, trees, math<br>◆ <b>AGILITY</b>: greedy, sortings, two pointers, binary search<br>◆ <b>STRATEGY</b>: data structures, divide and conquer, geometry, strings<br>◆ <b>PERCEPTION</b>: dfs and similar, shortest paths, dsu<br>◆ <b>INTELLIGENCE</b>: number theory, combinatorics, probabilities, bitmasks" }],
    ['FROM THE ARCHITECT', { title: 'FROM THE ARCHITECT', wide: true, message: `
        <div class="architect-note">
            <p class="welcome">Welcome, Player.</p>
            <p>I built CF Hunter System to make the journey of improving at competitive programming a little more rewarding. Every problem solved is a step forward.</p>
            <p>The SYSTEM may be keeping score, but the real character development is happening on your side of the screen.</p>
            <p>Keep solving, keep levelling up, and make the progress your own.</p>
            <div class="architect-signature">
                <span class="architect-name">— Mayank Tripathi</span>
            </div>
            <section class="architect-section" aria-labelledby="architect-channels">
                <h2 class="architect-section-heading" id="architect-channels">Architect's Channels</h2>
                <div class="architect-links">
                    <a class="system-action" href="https://www.linkedin.com/in/mayank-tripathi-ba4917327/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
                    <a class="system-action" href="https://github.com/me-mayank" target="_blank" rel="noopener noreferrer">GitHub</a>
                    <a class="system-action" href="https://codeforces.com/profile/me_mayank20" target="_blank" rel="noopener noreferrer">Codeforces</a>
                </div>
            </section>
            <section class="architect-section" aria-labelledby="architect-evolution">
                <h2 class="architect-section-heading" id="architect-evolution">Shape the SYSTEM</h2>
                <div class="architect-actions">
                    <a class="architect-support system-action" href="${SUPPORT_URL}" target="_blank" rel="noopener noreferrer" title="Opens the Razorpay contribution page" aria-label="Want more features? Open the Razorpay contribution page">Want more features?</a>
                    <a class="architect-rating system-action" href="${REVIEW_URL}" target="_blank" rel="noopener noreferrer">Rate on Chrome Web Store</a>
                </div>
            </section>
        </div>
    ` }],
    ['SKILLS REQUIRED', { title: 'SKILLS REQUIRED', message: `
        <div class="skill-guide">
            <p class="guide-lead">Codeforces tags map to these Hunter Combat Specialties.</p>
            <dl class="skill-list">
                <div class="skill-item"><dt>STRENGTH</dt><dd>Implementation, brute force, constructive algorithms, math</dd></div>
                <div class="skill-item"><dt>MAGIC</dt><dd>DP, graphs, trees, math</dd></div>
                <div class="skill-item"><dt>AGILITY</dt><dd>Greedy, sortings, two pointers, binary search</dd></div>
                <div class="skill-item"><dt>STRATEGY</dt><dd>Data structures, divide and conquer, geometry, strings</dd></div>
                <div class="skill-item"><dt>PERCEPTION</dt><dd>DFS and similar, shortest paths, DSU</dd></div>
                <div class="skill-item"><dt>INTELLIGENCE</dt><dd>Number theory, combinatorics, probabilities, bitmasks</dd></div>
            </dl>
            <p class="guide-note">On the monster panel, <strong>solid</strong> borders match your affinities; <strong>dashed</strong> borders indicate untrained areas.</p>
        </div>` }],
    ['SYSTEM REWARD', { title: 'SYSTEM REWARD', message: 'Only the first verified accepted solution earns XP. Its amount depends on the difficulty relative to your rating at submission. XP contributes to Hunter Level and Mana Power; it is not a permanent displayed stat.' }],
    ['LEVEL_REWARD', { title: 'HUNTER LEVEL', message: 'Whole levels are earned when accumulated progression crosses the next threshold. Verified first solves contribute gradually alongside rating, combat experience, diversity and active days.' }],
    ['RANK_REWARD', { title: 'HUNTER RANK', message: 'Your Hunter Rank advances when your Codeforces rating crosses a Hunter Rank tier.' }],
]);

export const getInfoDefinition = id => info.get(id);
export function getInfoId(title, message) {
    for (const [id, item] of info) if (item.title === title && item.message === message) return id;
    return info.has(title) ? title : undefined;
}
