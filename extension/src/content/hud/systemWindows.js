import { translateRank, formatNumber } from '../../shared/terminology.js';
import { bringForward, enableDragging, registerWindow, unregisterWindow, setWindowOpen, isWindowVisible, replayWindow, restoreWorkspace } from './floatingWindow.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { SystemHeader } from '../components/SystemHeader.js';
import { systemTokens, typography, ensureSystemFont } from '../components/sharedStyles.js';
import { scrapeLoggedInHandle } from '../scrapers/profileScraper.js';
import { getBackendMode, CF_VERDICT_MAPPING } from '../../shared/constants.js';

const notices = new Map();
// Acknowledging a submission notice is final for the current document, even
// if its authoritative receipt arrives after the closing animation.
const dismissedSubmissions = new Set();
const infoWindows = new Map();
let nextNoticeId = 0;

function makeWindow({ title, onClosed, info = false, wide = false }) {
    // Use the actual HUD shell, not a second approximation of its visual style.
    ensureSystemFont();
    const frame = new SystemFrame({ compact: true });
    const panel = frame.element;
    panel.className = 'hunter-system-window';
    panel.style.cssText = 'position:fixed;width:' + (wide ? 'min(600px, calc(100vw - 24px))' : 'clamp(270px,28vw,380px)') +
        ';max-width:calc(100vw - 24px);max-height:90vh;visibility:hidden;';

    panel.setAttribute('role', info ? 'dialog' : 'region');
    panel.setAttribute('aria-label', title);

    // Every SYSTEM projection is explicitly dismissed by its own controls.
    // No automatic close timer, even for failed verdicts or level-up notices.
    let closing = false;
    const close = async () => {
        if (closing) return;
        closing = true;
        onClosed?.();
        try { await setWindowOpen(panel, false); }
        catch { /* animation may be interrupted by navigation */ }
        finally { unregisterWindow(panel); panel.remove(); }
    };
    const body = document.createElement('div');
    const shadow = body.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
        <style>
            ${systemTokens}
            ${typography}
            :host { display:flex; flex-direction:column; min-width:0; min-height:0; }
            #header { flex-shrink:0; }
            .body { padding:8px 0 4px; font:15px/1.6 var(--sys-font-secondary); color:var(--sys-text); }
            .notice { text-align:center; padding:6px 0 4px; }
            .verdict { font:700 17px/1.35 var(--sys-font-primary); letter-spacing:1px;
                margin:0 0 12px; overflow-wrap:anywhere; text-shadow:0 0 12px var(--sys-glow-subtle); }
            .reward { font:700 30px/1.2 var(--sys-font-primary); letter-spacing:1px; margin:8px 0; }
            .detail { font:14px/1.5 var(--sys-font-secondary); color:var(--sys-text-label); overflow-wrap:anywhere; }
            /* A single, themed scroll surface only when the content really cannot
               fit. Header and acknowledge action stay outside the scroll region. */
            .info {
                min-height:0; flex:0 1 auto; max-height:max(84px, calc(90dvh - 148px));
                overflow-y:auto; overflow-x:hidden; text-align:left; overflow-wrap:anywhere;
                overscroll-behavior:contain; scrollbar-width:thin;
                scrollbar-color:#b46cff rgba(157,0,255,.08);
                padding:2px 2px 4px 0;
            }
            .info::-webkit-scrollbar { width:5px; }
            .info::-webkit-scrollbar-track { background:rgba(157,0,255,.08); border-radius:6px; }
            .info::-webkit-scrollbar-thumb {
                background:linear-gradient(180deg,#d4a0ff,#9d00ff); border-radius:6px;
            }
            .info:focus-visible { outline:1px solid var(--sys-glow); outline-offset:-1px; }
            .skill-guide { font:14px/1.45 var(--sys-font-secondary); }
            .skill-guide p { margin:0; }
            .skill-guide .guide-lead { color:var(--sys-text-label); margin-bottom:10px; }
            .skill-list {
                display:grid; grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));
                gap:8px; margin:0 0 12px;
            }
            .skill-item {
                min-width:0; padding:7px 8px; background:rgba(157,0,255,.065);
                border:1px solid rgba(196,102,255,.18); border-left:2px solid #b46cff;
            }
            .skill-item dt {
                margin:0 0 4px; font-size:12px; line-height:1.3; letter-spacing:.65px;
                font-weight:700; color:#e8caff;
            }
            .skill-item dd { margin:0; font-size:12.5px; line-height:1.4; color:var(--sys-text); }
            .skill-guide .guide-note {
                color:var(--sys-text-label); font-size:12.5px; line-height:1.45;
            }
            .architect-note { padding: 6px 8px 10px; line-height: 1.7; }
            .architect-note p { margin: 0 0 14px; }
            .architect-note .welcome { font: 700 18px/1.4 var(--sys-font-primary); color: var(--sys-text); letter-spacing: 1px; }
            .architect-signature { padding: 14px 0 10px; border-top: 1px solid var(--sys-frame-secondary); }
            .architect-name { font: 700 20px/1.45 var(--sys-font-primary); color: var(--sys-text); }
            .architect-links { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 2px; }
            .architect-links a {
                flex: 1 1 120px; min-width: 0; padding: 8px 10px; text-align: center;
                border: 1px solid var(--sys-frame-secondary); background: rgba(157, 0, 255, .06);
                color: var(--sys-text-violet); text-decoration: none; font: 14px/1.4 var(--sys-font-secondary);
            }
            .architect-links a:hover, .architect-links a:focus-visible {
                color: var(--sys-text); border-color: var(--sys-glow); outline: none; text-shadow: 0 0 8px var(--sys-glow);
            }
            .architect-support {
                display:flex; flex-direction:column; align-items:center; justify-content:center;
                gap:3px; box-sizing:border-box; min-height:52px; margin-top:12px; padding:9px 12px;
                border:1px solid var(--sys-glow); background:rgba(157,0,255,.13);
                box-shadow:inset 0 0 12px var(--sys-glow-subtle);
                color:var(--sys-text); text-decoration:none; text-align:center;
                font:700 15px/1.4 var(--sys-font-secondary); letter-spacing:1px;
                transition:background .15s, box-shadow .15s;
            }
            .architect-support span {
                font:400 12px/1.4 var(--sys-font-secondary);
                letter-spacing:0; color:var(--sys-text-label);
            }
            .architect-support:hover, .architect-support:focus-visible {
                background:rgba(157,0,255,.23); box-shadow:inset 0 0 24px var(--sys-glow-subtle);
                outline:1px solid var(--sys-text); outline-offset:2px;
            }
            .window-footer {
                display:flex; flex-shrink:0; justify-content:center; margin-top:12px;
                padding-top:12px; border-top:var(--sys-border-inner) solid var(--sys-frame-secondary);
            }
            /* A miniature SYSTEM frame: dark glass, fine purple rails and
               chamfered corners, not a conventional filled web button. */
            .acknowledge {
                appearance:none; position:relative; isolation:isolate;
                width:100%; min-height:44px; padding:10px 14px;
                background:transparent; border:0; border-radius:0;
                color:var(--sys-text);
                /* Match the HUD action/label font instead of the title font. */
                font:400 15px/1.4 var(--sys-font-secondary); letter-spacing:1px;
                text-shadow:0 0 8px var(--sys-glow-subtle);
                cursor:pointer; text-align:center; overflow-wrap:anywhere;
            }
            .acknowledge::before, .acknowledge::after {
                content:''; position:absolute; pointer-events:none;
                transition:background-color .15s, box-shadow .15s;
            }
            .acknowledge::before {
                inset:0; z-index:-2;
                background-color:var(--sys-glass-border);
                clip-path:polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px),
                    calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);
            }
            .acknowledge::after {
                inset:1px; z-index:-1;
                background-color:var(--sys-frame-dark);
                clip-path:polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px),
                    calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
                box-shadow:inset 0 0 12px var(--sys-glow-subtle);
            }
            .acknowledge:hover::before, .acknowledge:focus-visible::before {
                background-color:var(--sys-text);
            }
            .acknowledge:hover::after, .acknowledge:focus-visible::after {
                box-shadow:inset 0 0 24px var(--sys-frame-secondary);
            }
            .acknowledge:active::after {
                box-shadow:inset 0 0 30px var(--sys-frame-secondary);
            }
            .acknowledge:focus-visible {
                outline:1px solid var(--sys-text); outline-offset:3px;
            }
            @media(prefers-reduced-motion:reduce) {
                .acknowledge::before, .acknowledge::after { transition:none; }
            }
            .glitching { animation:notice-glitch .2s steps(3); }
            @keyframes notice-glitch {
                25% { transform:translateX(-2px); filter:drop-shadow(2px 0 #ff6666) drop-shadow(-2px 0 #00ffff); }
                75% { transform:translateX(2px); filter:drop-shadow(-2px 0 #ff6666) drop-shadow(2px 0 #00ffff); }
            }
            @media(prefers-reduced-motion:reduce) { .glitching { animation:none; } }
        </style>
        <div id="header"></div>
        <div class="body ${info ? 'info' : 'notice'}"></div>
        <div class="window-footer"><button class="acknowledge" type="button">ACKNOWLEDGE</button></div>`;
    shadow.querySelector('.acknowledge').onclick = close;
    let explanation = {
        title: 'SYSTEM REWARD',
        message: 'Only the first verified accepted solution earns XP. Its amount depends on the difficulty relative to your rating at submission. XP contributes to Hunter Level and Mana Power; it is not a permanent displayed stat.'
    };
    const header = new SystemHeader(title, {
        onClose: close,
        onInfo: info ? undefined : () => showSystemInfo(explanation.title, explanation.message)
    });
    const setExplanation = value => { if (value) explanation = value; };
    shadow.getElementById('header').appendChild(header.element);
    const content = shadow.querySelector('.body');
    if (!info) content.setAttribute('role', 'status');
    else {
        // Overflow remains keyboard accessible, including on smaller screens.
        content.setAttribute('tabindex', '0');
        content.setAttribute('aria-label', title + ' details');
    }
    frame.appendChild(body);
    // All chrome, traveling glow, purple glass, and corners come from SystemFrame.
    // Let each window be independently draggable and brought forward.
    document.body.appendChild(panel);
    bringForward(panel);
    header.grip.style.cursor = 'grab';
    const glitch = () => {
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            content.classList.add('glitching');
            setTimeout(() => content.classList.remove('glitching'), 220);
        }
    };
    enableDragging(panel, header.grip, glitch);
    let opening;
    function replay() {
        opening = replayWindow(panel);
        return opening;
    }
    function open() {
        opening = registerWindow(panel);
        return opening;
    }
    return {
        panel, content, close, open, setExplanation, replay,
        glitchAfterOpening: () => (opening || Promise.resolve()).then(() => {
            if (!closing && isWindowVisible(panel)) glitch();
        })
    };
}

function updateNotice(window, title, message, { color, xp, detail, explanation } = {}) {
    window.setExplanation(explanation);
    const content = window.content;
    content.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'verdict';
    heading.textContent = title;
    heading.style.color = color || 'var(--sys-glow)';
    content.appendChild(heading);
    if (Number.isFinite(xp)) {
        const reward = document.createElement('div');
        reward.className = 'reward';
        reward.style.color = 'var(--sys-color-level)';
        reward.textContent = '+' + formatNumber(xp) + ' XP';
        content.appendChild(reward);
    }
    if (message || detail) {
        const description = document.createElement('div');
        description.className = 'detail';
        description.textContent = detail || message;
        content.appendChild(description);
    }

}

export function showSystemWindow(title, message, options = {}) {
    const key = options.key ?? 'notice-' + ++nextNoticeId;
    if (dismissedSubmissions.has(key)) return null;
    let window = notices.get(key);
    const isNew = !window;
    if (isNew) {
        window = makeWindow({
            title: 'SYSTEM ALERT',
            onClosed: () => {
                notices.delete(key);
                if (window.submissionNotice) dismissedSubmissions.add(key);
                window.onAcknowledge?.();
            }
        });
        notices.set(key, window);
    }
    window.submissionNotice ||= options.submissionNotice === true;
    if (options.onAcknowledge) window.onAcknowledge = options.onAcknowledge;
    updateNotice(window, title, message, options);
    if (isNew) window.open();
    return window;
}

export function dismissSystemWindow(key) {
    const window = notices.get(key);
    if (!window) return;
    window.onAcknowledge = null;
    window.close();
}

export function getMilestones(oldProfile, newProfile) {
    // Calibration is not a reward. Never compare different engine versions,
    // or cached data belonging to a different Hunter.
    if (!oldProfile?.handle || !newProfile?.handle ||
        oldProfile.handle?.toLowerCase() !== newProfile.handle?.toLowerCase() ||
        !oldProfile.metadata?.engineVersion ||
        oldProfile.metadata.engineVersion !== newProfile.metadata?.engineVersion) return [];
    const milestones = [];
    const oldLevel = oldProfile.hunterLevel || 0;
    const newLevel = newProfile.hunterLevel || 0;
    if (newLevel > oldLevel) {
        milestones.push({
            title: 'LEVEL UP',
            message: 'Hunter Level ' + oldLevel + ' → ' + newLevel,
            options: { color: 'var(--sys-color-level)', explanation: {
                title: 'HUNTER LEVEL',
                message: 'Whole levels are earned when accumulated progression crosses the next threshold. Verified first solves contribute gradually alongside rating, combat experience, diversity and active days.'
            } }
        });
    }
    const oldRank = translateRank(oldProfile.hunterRank?.rating);
    const newRank = translateRank(newProfile.hunterRank?.rating);
    if (Number.isFinite(oldRank.tier) && newRank.tier > oldRank.tier) {
        milestones.push({ title: 'HUNTER PROMOTION', message: 'Rank upgraded to ' + newRank.label.toUpperCase() + '!',
            options: { color: 'var(--sys-color-level)', explanation: {
                title: 'HUNTER RANK',
                message: 'Your Hunter Rank advances when your Codeforces rating crosses a Hunter Rank tier.'
            } } });
    }
    return milestones;
}

export function checkMilestones(oldProfile, newProfile) {
    const signedIn = scrapeLoggedInHandle()?.toLowerCase();
    if (!signedIn || signedIn !== newProfile?.handle?.toLowerCase()) return;
    for (const { title, message, options } of getMilestones(oldProfile, newProfile)) {
        showSystemWindow(title, message, options);
    }
}

export function showSystemInfo(title, message, { wide = false, reveal = false } = {}) {
    if (reveal) restoreWorkspace();
    const existing = infoWindows.get(title);
    if (existing) {
        bringForward(existing.panel);
        return existing;
    }
    const window = makeWindow({
        title,
        info: true,
        wide,
        onClosed: () => infoWindows.delete(title)
    });
    // These descriptions are authored by the extension, never API/user HTML.
    window.content.innerHTML = message;
    infoWindows.set(title, window);
    window.open();
    return window;
}

export function showArchitectNote({ reveal = true } = {}) {
    return showSystemInfo('FROM THE ARCHITECT', `
        <div class="architect-note">
            <p class="welcome">Welcome, Player.</p>
            <p>I built CF Hunter System to make the journey of improving at competitive programming a little more rewarding. Every problem solved is a step forward.</p>
            <p>The SYSTEM may be keeping score, but the real character development is happening on your side of the screen.</p>
            <p>Keep solving, keep levelling up, and make the progress your own.</p>
            <div class="architect-signature">
                <div class="architect-name">Mayank Tripathi</div>
                <div class="architect-links">
                    <a href="https://www.linkedin.com/in/mayank-tripathi-ba4917327/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
                    <a href="https://github.com/me-mayank" target="_blank" rel="noopener noreferrer">GitHub</a>
                    <a href="https://codeforces.com/profile/me_mayank20" target="_blank" rel="noopener noreferrer">Codeforces</a>
                </div>
                <a class="architect-support" href="https://pages.razorpay.com/SupportCFHunterSystemExtension" target="_blank" rel="noopener noreferrer">
                    ◆ FUEL THE SYSTEM
                    <span>Optional support via Razorpay</span>
                </a>
            </div>
        </div>
    `, { wide: true, reveal });
}

// The first visible Codeforces document after a fresh install consumes the
// welcome marker. Manual opens never depend on storage or server availability.
let architectRegistered = false;
export function registerArchitectNote() {
    if (architectRegistered) return;
    architectRegistered = true;
    document.addEventListener('hunter-system-architect-note', () => showArchitectNote());
    let checking = false, checked = false;
    const welcome = async () => {
        if (checking || checked || document.hidden) return;
        checking = true;
        try {
            const claimed = await chrome.runtime.sendMessage({ type: 'CLAIM_ARCHITECT_WELCOME' });
            if (claimed) showArchitectNote({ reveal: false });
            checked = true;
        } catch (error) {
            console.warn('Hunter System: architect welcome check deferred', error);
        } finally { checking = false; }
    };
    document.addEventListener('visibilitychange', welcome);
    welcome();
}

export function showSkillsRequiredInfo() {
    return showSystemInfo('SKILLS REQUIRED', `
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
        </div>`);
}

// Developer previews exercise the real projection components, without creating
// a submission, changing a profile, or sending anything to the engine.
export function registerProjectionPreviews() {
    chrome.runtime.onMessage.addListener((request, _sender, respond) => {
        if (request.type !== 'PREVIEW_SYSTEM_WINDOW') return;
        getBackendMode().then(mode => {
            if (mode === 'production') { respond({ ok: false }); return; }
            const xp = () => showSystemWindow(CF_VERDICT_MAPPING.OK.text, 'Preview only',
                { key: 'preview-xp', xp: 50, detail: 'Preview · first solve', color: CF_VERDICT_MAPPING.OK.color });
            const level = () => showSystemWindow('LEVEL UP', 'Preview · Hunter Level 12 → 13',
                { key: 'preview-level', color: 'var(--sys-color-level)' });
            switch (request.action) {
                case 'xp': xp(); break;
                case 'level': level(); break;
                case 'skills': showSkillsRequiredInfo(); break;
                case 'all':
                    xp();
                    level();
                    showSkillsRequiredInfo();
                    break;
                case 'opening': if (notices.has('preview-xp')) notices.get('preview-xp').replay(); else xp(); break;
                case 'glitch': (notices.get('preview-xp') || xp()).glitchAfterOpening(); break;
                default: respond({ ok: false }); return;
            }
            respond({ ok: true });
        }).catch(() => respond({ ok: false }));
        return true;
    });
}
