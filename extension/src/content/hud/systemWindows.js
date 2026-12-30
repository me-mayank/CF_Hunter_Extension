import { translateRank, formatNumber } from '../../shared/terminology.js';
import { bringForward, enableDragging, registerWindow, unregisterWindow, setWindowOpen, isWindowVisible, replayWindow } from './floatingWindow.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { SystemHeader } from '../components/SystemHeader.js';
import { systemTokens, typography, ensureSystemFont } from '../components/sharedStyles.js';
import { scrapeLoggedInHandle } from '../scrapers/profileScraper.js';
import { getBackendMode, CF_VERDICT_MAPPING } from '../../shared/constants.js';

const notices = new Map();
// Acknowledging a submission reward is final for the current document, even
// if its authoritative receipt arrives after the closing animation.
const dismissedRewards = new Set();
const infoWindows = new Map();
let nextNoticeId = 0;
const DISPLAY_MS = 6500;

function makeWindow({ title, onClosed, info = false }) {
    // Use the actual HUD shell, not a second approximation of its visual style.
    ensureSystemFont();
    const frame = new SystemFrame({ compact: true });
    const panel = frame.element;
    panel.className = 'hunter-system-window';
    panel.style.cssText = 'position:fixed;width:clamp(270px,28vw,380px);max-width:calc(100vw - 24px);max-height:90vh;visibility:hidden;';

    panel.setAttribute('role', info ? 'dialog' : 'region');
    panel.setAttribute('aria-label', title);

    let timer;
    let closing = false;
    let paused = false;
    let dragging = false;
    let autoDismiss = false;
    let shown = false;
    const close = async () => {
        if (closing) return;
        closing = true;
        clearTimeout(timer);
        onClosed?.();
        try { await setWindowOpen(panel, false); }
        catch { /* animation may be interrupted by navigation */ }
        finally { unregisterWindow(panel); panel.remove(); }
    };
    const restartTimer = () => {
        clearTimeout(timer);
        if (autoDismiss && shown && !paused && !closing) timer = setTimeout(close, DISPLAY_MS);
    };
    const setAutoDismiss = enabled => {
        autoDismiss = enabled;
        restartTimer();
    };
    const onVisibilityChange = visible => {
        shown = visible;
        // Hiding the workspace suspends notification lifetime. On restoration,
        // the user has a fresh reading interval before automatic dismissal.
        if (!visible) dragging = false;
        paused = visible && (panel.matches(':hover') || panel.matches(':focus-within'));
        restartTimer();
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
    const refreshPause = () => {
        paused = dragging || panel.matches(':hover') || panel.matches(':focus-within');
        restartTimer();
    };
    enableDragging(panel, header.grip, () => {
        dragging = true;
        refreshPause();
        glitch();
    }, () => {
        dragging = false;
        refreshPause();
    });
    if (!info) {
        panel.addEventListener('pointerenter', () => { paused = true; clearTimeout(timer); });
        panel.addEventListener('pointerleave', refreshPause);
        panel.addEventListener('focusin', () => { paused = true; clearTimeout(timer); });
        panel.addEventListener('focusout', () => queueMicrotask(refreshPause));
    }
    let opening;
    function replay() {
        opening = replayWindow(panel);
        restartTimer();
        return opening;
    }
    function open() {
        opening = registerWindow(panel, { onVisibilityChange });
        return opening;
    }
    return {
        panel, content, close, setAutoDismiss, open, setExplanation, replay,
        glitchAfterOpening: () => (opening || Promise.resolve()).then(() => {
            if (!closing && isWindowVisible(panel)) glitch();
        })
    };
}

function updateNotice(window, title, message, { color, xp, detail, explanation, persistent = false } = {}) {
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
    // XP windows are acknowledgement-only, including +0 XP and the
    // verifying state where a numeric estimate is not available yet.
    // Once persistent, an in-place receipt/status update cannot restart
    // the generic notification timer.
    window.persistent ||= persistent || window.submissionReward || Number.isFinite(xp);
    window.setAutoDismiss(!window.persistent);
}

export function showSystemWindow(title, message, options = {}) {
    const key = options.key ?? 'notice-' + ++nextNoticeId;
    if (dismissedRewards.has(key)) return null;
    let window = notices.get(key);
    const isNew = !window;
    if (isNew) {
        window = makeWindow({
            title: 'SYSTEM ALERT',
            onClosed: () => {
                notices.delete(key);
                if (window.submissionReward) dismissedRewards.add(key);
            }
        });
        notices.set(key, window);
    }
    window.submissionReward ||= options.submissionReward === true;
    updateNotice(window, title, message, options);
    if (isNew) window.open();
    return window;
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

export function showSystemInfo(title, message) {
    const existing = infoWindows.get(title);
    if (existing) {
        bringForward(existing.panel);
        return existing;
    }
    const window = makeWindow({
        title,
        info: true,
        onClosed: () => infoWindows.delete(title)
    });
    // These descriptions are authored by the extension, never API/user HTML.
    window.content.innerHTML = message;
    infoWindows.set(title, window);
    window.open();
    return window;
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
                { key: 'preview-xp', persistent: true, xp: 50, detail: 'Preview · first solve', color: CF_VERDICT_MAPPING.OK.color });
            const level = () => showSystemWindow('LEVEL UP', 'Preview · Hunter Level 12 → 13',
                { key: 'preview-level', persistent: true, color: 'var(--sys-color-level)' });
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
