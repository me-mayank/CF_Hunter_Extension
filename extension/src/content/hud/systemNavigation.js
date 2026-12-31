import { ensureSystemFont, SYSTEM_FONT_STACK } from '../components/sharedStyles.js';
import { launcherGlitchStyles } from '../components/systemControlStyles.js';

// Align the entire segmented control against the native Codeforces nav row.
export function alignSystemBadge(badge, reference) {
    badge.style.top = '0px';
    if (!reference) return;
    const buttonRect = badge.getBoundingClientRect();
    const nativeRect = reference.getBoundingClientRect();
    if (!buttonRect.height || !nativeRect.height) return;
    const offset = nativeRect.top + nativeRect.height / 2 - buttonRect.top - buttonRect.height / 2;
    if (Math.abs(offset) < Math.max(buttonRect.height, nativeRect.height)) {
        badge.style.top = offset + 'px';
    }
}

let control;
let align = () => {};

function createNavigation() {
    ensureSystemFont();
    const style = document.createElement('style');
    style.textContent = `
        .hunter-system-nav-item { display:inline-flex; align-items:center; vertical-align:middle; line-height:normal; }
        .hunter-system-nav-control {
            position:relative; z-index:2147483000; display:inline-flex; flex-wrap:nowrap;
            align-items:stretch; height:26px; box-sizing:border-box; padding:0; margin:0;
            vertical-align:middle; white-space:nowrap;
            border:1px solid rgba(0,153,255,.55); border-left:4px solid #0099ff;
            background:rgba(0,153,255,.08); box-shadow:0 0 10px rgba(0,153,255,.15);
        }
        .hunter-system-nav-control > button {
            appearance:none; position:relative; display:inline-flex; align-items:center; justify-content:center;
            box-sizing:border-box; flex:0 0 auto; height:100%; padding:0 11px; margin:0;
            border:0; border-radius:0; background:transparent; color:#007abd;
            font:700 13px ${SYSTEM_FONT_STACK}; letter-spacing:1.5px; line-height:normal;
            cursor:pointer; text-decoration:none; white-space:nowrap;
            transition:background .15s, color .15s;
        }
        .hunter-system-nav-control > button + button { border-left:1px solid rgba(0,153,255,.55); }
        .hunter-system-nav-control > button:hover,
        .hunter-system-nav-control > button[aria-expanded="true"] { background:rgba(0,153,255,.15); }
        .hunter-system-nav-control > button:focus-visible { outline:1px solid #0099ff; outline-offset:-2px; }
        .hunter-system-nav-control > button > span { text-shadow:0 0 4px rgba(0,153,255,.35); }
        .hunter-system-nav-control > button[data-complete="true"] { color:#218047; }
        .hunter-system-nav-control > button[data-complete="true"] > span { text-shadow:0 0 4px rgba(33,128,71,.3); }
        .hunter-system-nav-control.hunter-system-nav-fallback { position:fixed; bottom:20px; right:20px; }
        ${launcherGlitchStyles('.hunter-system-nav-control > button')}
    `;
    document.head.appendChild(style);

    const group = document.createElement('div');
    group.id = 'hunter-system-nav-control';
    group.className = 'hunter-system-nav-control';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Hunter System controls');
    const nav = document.querySelector('.menu-list.main-menu-list');
    if (nav) {
        const li = document.createElement('li');
        li.className = 'hunter-system-nav-item';
        li.appendChild(group);
        nav.appendChild(li);
        const reference = nav.querySelector('li > a');
        align = () => alignSystemBadge(group, reference);
        window.addEventListener('resize', align);
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(align);
            observer.observe(nav);
            observer.observe(group);
            if (reference) observer.observe(reference);
        }
        document.fonts?.ready.then(align);
    } else {
        // A single fixed control even on Codeforces layouts without a menu.
        group.className += ' hunter-system-nav-fallback';
        document.body.appendChild(group);
    }
    return group;
}

// Analysis registers on supported pages; quests register on every signed-in
// page. Both append to the same UI and retain independent click handlers.
export function mountSystemNavigationSegment(button) {
    if (!control) control = createNavigation();
    control.appendChild(button);
    align();
    return control;
}
