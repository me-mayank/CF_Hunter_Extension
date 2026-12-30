import { translateRank, formatNumber } from '../../shared/terminology.js';
import { bringForward, enableDragging, registerWindow, unregisterWindow, setWindowOpen, isWindowVisible, replayWindow } from './floatingWindow.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { SystemHeader } from '../components/SystemHeader.js';
import { systemTokens, typography, ensureSystemFont } from '../components/sharedStyles.js';
import { scrapeLoggedInHandle } from '../scrapers/profileScraper.js';
import { getBackendMode, CF_VERDICT_MAPPING } from '../../shared/constants.js';

const notices = new Map();
const infoWindows = new Map();
let nextNoticeId = 0;
const DISPLAY_MS = 6500;

function makeWindow({ title, onClosed, info = false }) {
    // Use the actual HUD shell, not a second approximation of its visual style.
    ensureSystemFont();
    const frame = new SystemFrame();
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
            :host { display:block; min-width:0; }
            .body { padding:8px 0 4px; font:15px/1.6 var(--sys-font-secondary); color:var(--sys-text); }
            .notice { text-align:center; padding:6px 0 4px; }
            .verdict { font:700 17px/1.35 var(--sys-font-primary); letter-spacing:1px;
                margin:0 0 12px; overflow-wrap:anywhere; text-shadow:0 0 12px var(--sys-glow-subtle); }
            .reward { font:700 30px/1.2 var(--sys-font-primary); letter-spacing:1px; margin:8px 0; }
            .detail { font:14px/1.5 var(--sys-font-secondary); color:var(--sys-text-label); overflow-wrap:anywhere; }
            .info { max-height:50vh; overflow:auto; text-align:left; overflow-wrap:anywhere; }
            .window-footer { display:flex; justify-content:center; margin-top:16px; }
            .acknowledge {
                min-width: min(100%, 180px); padding:8px 16px; background:rgba(0,0,0,.2);
                border:1px solid var(--sys-frame-secondary); color:var(--sys-glow);
                font:600 13px var(--sys-font-secondary); letter-spacing:1px;
                cursor:pointer; text-align:center; transition:background .2s, border-color .2s, box-shadow .2s;
            }
            .acknowledge:hover, .acknowledge:focus-visible {
                background:rgba(196,102,255,.12); border-color:var(--sys-glow);
                box-shadow:0 0 12px var(--sys-glow-subtle); outline:none;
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
    window.setAutoDismiss(!persistent);
}

export function showSystemWindow(title, message, options = {}) {
    const key = options.key ?? 'notice-' + ++nextNoticeId;
    let window = notices.get(key);
    const isNew = !window;
    if (isNew) {
        window = makeWindow({
            title: 'SYSTEM ALERT',
            onClosed: () => notices.delete(key)
        });
        notices.set(key, window);
    }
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
                case 'all':
                    xp();
                    level();
                    showSystemInfo('PREVIEW · HUNTER LEVEL', 'Independent information projection. Drag it, bring it forward, or close it without affecting other windows.');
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
