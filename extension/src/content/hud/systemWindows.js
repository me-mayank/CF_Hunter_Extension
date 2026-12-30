import { translateRank, formatNumber } from '../../shared/terminology.js';
import { animateWindow, bringForward, enableDragging } from './floatingWindow.js';
import { playCue } from './audio.js';

let nextToastId = 0;
let toastQueue = [];
let activeToasts = [];
const MAX_VISIBLE_TOASTS = 3;

export function showSystemWindow(title, message) {
    const toast = { id: ++nextToastId, title, message };
    toastQueue.push(toast);
    processToastQueue();
}

function processToastQueue() {
    if (activeToasts.length >= MAX_VISIBLE_TOASTS || toastQueue.length === 0) return;
    
    const toast = toastQueue.shift();
    renderToast(toast);
}

function renderToast(toast) {
    const windowEl = document.createElement('div');
    windowEl.className = 'hunter-system-window system-panel animate-materialize';
    
    // Position it based on active toasts (stacking downwards from top right)
    const offset = 20 + (activeToasts.length * 90);
    windowEl.style.top = `${offset}px`;
    windowEl.style.right = '20px';
    windowEl.style.width = '300px';

    windowEl.style.cssText += 'position:fixed;z-index:2147483646;max-width:calc(100vw - 40px);pointer-events:none;';
    windowEl.setAttribute('role', 'status');
    const shadow = windowEl.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
        <style>
            article { box-sizing:border-box; padding:13px 18px; background:#05121ef5; color:#eaf9ff;
                border:1px solid #35738a; border-left:3px solid #6ee5ff; box-shadow:0 6px 30px #00111dcc;
                font:14px/1.4 monospace; animation:summon .22s ease-out; }
            strong { display:block; font-size:12px; letter-spacing:.12em; margin-bottom:4px; color:#77e5ff; }
            @keyframes summon { from { opacity:0; transform:translateX(12px); } }
            @media (prefers-reduced-motion:reduce) { article { animation:none; } }
        </style>
        <article><strong></strong><span></span></article>`;
    shadow.querySelector('strong').textContent = toast.title;
    shadow.querySelector('span').textContent = toast.message;
    document.body.appendChild(windowEl);

    activeToasts.push({ id: toast.id, el: windowEl });
    playCue(toast.title === 'LEVEL UP' ? 'levelUp' : toast.title === 'REWARD CONFIRMED' ? 'xp' : 'opening');

    // Auto-dismiss
    setTimeout(() => {
        dismissToast(toast.id);
    }, 4000);
}

function dismissToast(id) {
    const index = activeToasts.findIndex(t => t.id === id);
    if (index === -1) return;
    
    const { el } = activeToasts[index];
    el.classList.add('fade-out');
    
    activeToasts.splice(index, 1);
    
    // Reposition remaining
    activeToasts.forEach((t, i) => {
        const offset = 20 + (i * 90);
        t.el.style.top = `${offset}px`;
    });

    setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
        processToastQueue();
    }, 500);
}

export function checkMilestones(oldProfile, newProfile) {
    if (!oldProfile || !newProfile) return;

    // Announce verified level gains.
    const oldLevel = oldProfile.hunterLevel || 0;
    const newLevel = newProfile.hunterLevel || 0;
    if (newLevel > oldLevel) {
        showSystemWindow("LEVEL UP", `Hunter Level increased to ${newLevel}!`);
    }

    // Rule 2: Rank string changed
    const oldRank = oldProfile.hunterRank?.rank || "";
    const newRank = newProfile.hunterRank?.rank || "";
    if (oldRank && newRank && oldRank !== newRank) {
        const translatedRank = translateRank(newProfile.hunterRank.rating);
        showSystemWindow("HUNTER PROMOTION", `Rank upgraded to ${translatedRank.label.toUpperCase()}!`);
    }
}

const infoWindows = new Map();

export function showSystemInfo(title, message) {
    const existing = infoWindows.get(title);
    if (existing) {
        bringForward(existing);
        return;
    }
    const panel = document.createElement('section');
    const offset = (infoWindows.size % 6) * 24;
    panel.style.cssText = 'position:fixed;width:min(320px,94vw);box-sizing:border-box;';
    panel.style.left = Math.max(0, Math.min(innerWidth - 320, innerWidth / 2 + offset)) + 'px';
    panel.style.top = Math.max(0, Math.min(innerHeight - 160, innerHeight / 4 + offset)) + 'px';
    panel.setAttribute('aria-label', title);
    const shadow = panel.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
        <style>
            article { background:#05121ef5; color:#eaf9ff; border:1px solid #35738a;
                box-shadow:0 8px 30px #00111da6; font:13px/1.5 monospace; }
            header { display:flex; justify-content:space-between; align-items:center; color:#77e5ff;
                padding:8px 14px; border-bottom:1px solid #17475c; cursor:grab; letter-spacing:.09em; }
            button { background:transparent; border:0; color:inherit; font:20px monospace; cursor:pointer; }
            .body { padding:14px; max-height:55vh; overflow:auto; }
        </style>
        <article><header><strong></strong><button aria-label="Close">×</button></header><div class="body"></div></article>`;
    shadow.querySelector('strong').textContent = title;
    shadow.querySelector('.body').innerHTML = message;
    document.body.appendChild(panel);
    infoWindows.set(title, panel);
    bringForward(panel);
    enableDragging(panel, shadow.querySelector('header'));
    animateWindow(panel, true);
    playCue('opening');
    shadow.querySelector('button').onclick = async () => {
        infoWindows.delete(title);
        playCue('closing');
        await animateWindow(panel, false);
        panel.remove();
    };
}
