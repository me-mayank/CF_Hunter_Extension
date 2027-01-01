import { chooseWindowPosition, clampPosition } from './windowLayout.js';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from './projectionMotion.js';
import { savedLayout, saveWorkspaceLayout, saveWorkspaceHidden } from '../../storage/workspaceState.js';

let topLayer = 100000;
const windows = new Map();
const animations = new WeakMap();
const transitionClasses = ['projection-opening', 'projection-closing'];
// Allow one or two frames to paint before cleaning up the CSS timeline.
export const PROJECTION_SETTLE_GRACE_MS = 50;
let mainPanel = null;
let resizeRegistered = false;
let sizeObserver;
let workspaceHidden = false;
const viewport = () => ({ width: innerWidth, height: innerHeight });
const rectOf = panel => {
    const rect = panel.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
};
const measurable = panel => panel.isConnected && panel.getClientRects().length > 0;
const occupiesSpace = panel => windows.get(panel)?.open && measurable(panel);
function place(panel, position) {
    panel.style.left = position.left + 'px';
    panel.style.top = position.top + 'px';
}

function persistLayout(panel, entry = windows.get(panel)) {
    if (!entry?.workspaceId || (!entry.open && panel !== mainPanel)) return;
    saveWorkspaceLayout(entry.workspaceId, {
        left: parseFloat(panel.style.left), top: parseFloat(panel.style.top),
        z: Number(panel.style.zIndex), pinned: entry.pinned,
        alertVisible: entry.alertVisible
    });
}

// Called before any panels mount, including when a tab reloads while hidden.
export function initializeWorkspaceVisibility({ hidden = false, maxZ = 0 } = {}) {
    workspaceHidden = hidden === true;
    topLayer = Math.max(topLayer, maxZ);
}

function setWorkspaceHidden(hidden) {
    workspaceHidden = hidden;
    // A deliberate workspace toggle takes precedence over a prior notification
    // interrupt. A future, genuinely new verdict can still reveal itself.
    for (const entry of windows.values()) entry.alertVisible = false;
    saveWorkspaceHidden(hidden);
}

export function bringForward(panel) {
    panel.style.zIndex = String(++topLayer);
    persistLayout(panel);
}

export function positionWindow(panel) {
    const rect = rectOf(panel);
    const occupied = [...windows.keys()].filter(other => other !== panel && occupiesSpace(other)).map(rectOf);
    const anchor = mainPanel && mainPanel !== panel && occupiesSpace(mainPanel) ? rectOf(mainPanel) : null;
    const size = { width: rect.width, height: rect.height };
    place(panel, chooseWindowPosition(size, viewport(), anchor, occupied));
}

// A logical window can be opened or dismissed independently of the workspace.
// Hiding the workspace preserves its open windows, DOM, position and z-order.
export function isWorkspaceHidden() {
    return workspaceHidden;
}

export function isWindowOpen(panel) {
    return !!windows.get(panel)?.open;
}

export function isWindowVisible(panel) {
    return !!windows.get(panel)?.shown;
}

function applyVisibility(panel, visible) {
    panel.style.visibility = visible ? 'visible' : 'hidden';
    panel.inert = !visible;
    panel.setAttribute('aria-hidden', String(!visible));
}

const shouldShow = entry => entry.open && (!workspaceHidden || entry.alertVisible);

function syncVisibility(panel, entry) {
    const target = shouldShow(entry);
    // A backgrounded browser can defer a timer despite the CSS timeline
    // having completed. Repair expired transitions before acting on input.
    finishExpiredAnimation(panel);
    if (entry.shown === target) {
        if (!animations.has(panel)) {
            panel.classList.remove(...transitionClasses);
            applyVisibility(panel, target);
        }
        return entry.finished;
    }
    entry.shown = target;
    const transition = ++entry.transition;
    if (target) {
        const rect = rectOf(panel);
        place(panel, clampPosition(rect, rect, viewport()));
        persistLayout(panel, entry);
        panel.style.visibility = 'visible';
    }
    // Closing stops interaction immediately, but leaves the surface visible
    // for its collapse. Animation state is never the logical source of truth.
    panel.inert = !target;
    panel.setAttribute('aria-hidden', String(!target));
    entry.onVisibilityChange?.(target);
    entry.finished = animateWindow(panel, target).then(() => {
        if (windows.get(panel) !== entry || entry.transition !== transition) return;
        applyVisibility(panel, target);
    });
    // Reversals/reduced motion settle synchronously, including visibility.
    if (!animations.has(panel)) applyVisibility(panel, target);
    return entry.finished;
}

export function setWindowOpen(panel, open) {
    const entry = windows.get(panel);
    if (!entry) return Promise.resolve();
    if (entry.open !== open) {
        entry.open = open;
        entry.onOpenChange?.(open);
    }
    return syncVisibility(panel, entry);
}

// The nav button summons the main HUD even when another projection is open.
// If a higher projection covers it, the first click brings it to the front,
// rather than accidentally closing a HUD the user cannot see.
export function toggleMainWindow(panel) {
    if (!windows.has(panel)) return Promise.resolve();
    if (workspaceHidden || !isWindowOpen(panel)) {
        bringForward(panel);
        setWorkspaceHidden(false);
        const opening = setWindowOpen(panel, true);
        return Promise.all([opening, syncWorkspace()]);
    }
    if (recoverStalledOpening(panel)) {
        bringForward(panel);
        return windows.get(panel).finished;
    }
    const rect = rectOf(panel);
    const covered = [...windows.keys()].some(other => {
        if (other === panel || !isWindowVisible(other) || !measurable(other)) return false;
        if (Number(other.style.zIndex || 0) <= Number(panel.style.zIndex || 0)) return false;
        const r = rectOf(other);
        return r.left < rect.left + rect.width && r.left + r.width > rect.left &&
            r.top < rect.top + rect.height && r.top + r.height > rect.top;
    });
    if (covered || panel.style.visibility !== 'visible' || panel.inert) {
        bringForward(panel);
        return setWindowOpen(panel, true);
    }
    return setWindowOpen(panel, false);
}

function syncWorkspace() {
    return Promise.all([...windows].map(([panel, entry]) => syncVisibility(panel, entry)));
}

export function restoreWorkspace() {
    setWorkspaceHidden(false);
    return syncWorkspace();
}

export function toggleWorkspace() {
    // A dismissed main HUD otherwise cannot be summoned with the shortcut
    // while a secondary XP/info window remains open.
    if (mainPanel && !isWindowOpen(mainPanel)) {
        setWorkspaceHidden(false);
        bringForward(mainPanel);
        const opening = setWindowOpen(mainPanel, true);
        return Promise.all([opening, syncWorkspace()]);
    }
    if (workspaceHidden) return restoreWorkspace();
    // Do not mistake a retry of an overdue summon for a request to dismiss
    // the workspace. If any opening is stranded, reveal the intended panes.
    let repaired = false;
    for (const panel of windows.keys()) {
        if (recoverStalledOpening(panel)) repaired = true;
    }
    if (repaired) return syncWorkspace();
    if ([...windows.values()].some(entry => entry.open)) {
        setWorkspaceHidden(true);
        return syncWorkspace();
    }
    return mainPanel ? setWindowOpen(mainPanel, true) : Promise.resolve();
}

export function replayWindow(panel) {
    const entry = windows.get(panel);
    if (!entry?.shown) return Promise.resolve();
    finishExpiredAnimation(panel);
    // Preview playback never reveals a temporarily hidden projection.
    const transition = ++entry.transition;
    entry.finished = animateWindow(panel, true).then(() => {
        if (windows.get(panel) !== entry || entry.transition !== transition) return;
        applyVisibility(panel, true);
    });
    return entry.finished;
}

export function registerWindow(panel, { main = false, positioned = false, open = true, onOpenChange, onVisibilityChange, workspaceId, forceAlert = false } = {}) {
    const previous = windows.get(panel);
    if (previous) return previous.finished;
    const saved = workspaceId && savedLayout(workspaceId);
    const entry = { pinned: saved?.pinned ?? positioned, workspaceId, open, shown: false, transition: 0,
        alertVisible: workspaceHidden && (forceAlert || saved?.alertVisible === true),
        finished: Promise.resolve(), onOpenChange, onVisibilityChange };
    windows.set(panel, entry);
    if (main) mainPanel = panel;
    // Hidden projections remain measurable for non-overlapping placement
    // when the full workspace is restored.
    applyVisibility(panel, false);
    if (saved) {
        place(panel, clampPosition(saved, rectOf(panel), viewport()));
        panel.style.zIndex = String(saved.z);
        topLayer = Math.max(topLayer, saved.z);
    } else {
        if (!positioned) positionWindow(panel);
        bringForward(panel);
    }
    persistLayout(panel, entry);
    if (typeof ResizeObserver !== 'undefined') {
        sizeObserver ||= new ResizeObserver(entries => {
            for (const { target } of entries) {
                if (!occupiesSpace(target)) continue;
                const rect = rectOf(target);
                place(target, clampPosition(rect, rect, viewport()));
                persistLayout(target);
            }
        });
        sizeObserver.observe(panel);
    }
    if (!resizeRegistered) {
        resizeRegistered = true;
        // Visibility changes and BFCache restores can interrupt the browser's
        // animation clock. On return, commit any pending window states.
        globalThis.document?.addEventListener?.('visibilitychange', recoverProjections);
        window.addEventListener('pageshow', recoverProjections);
        window.addEventListener('focus', recoverProjections);
        window.addEventListener('resize', () => {
            for (const [other, state] of windows) {
                if (!occupiesSpace(other)) continue;
                if (other === mainPanel || state.pinned) {
                    const rect = rectOf(other);
                    place(other, clampPosition(rect, rect, viewport()));
                } else {
                    positionWindow(other);
                }
                persistLayout(other, state);
            }
        });
    }
    return syncVisibility(panel, entry);
}

export function unregisterWindow(panel) {
    sizeObserver?.unobserve(panel);
    windows.delete(panel);
    if (mainPanel === panel) mainPanel = null;
    cancelAnimation(panel);
}

function cancelAnimation(panel) {
    const record = animations.get(panel);
    if (record) record.finish();
    else panel.classList.remove(...transitionClasses);
}

function finishExpiredAnimation(panel) {
    const record = animations.get(panel);
    if (record && Date.now() >= record.deadline) record.finish();
}

// An overdue opening can still look closed when the browser resumes just
// before its deferred timer runs. A user retry should reveal it, not open
// and immediately collapse it. Normal, timely toggles remain unchanged.
export function recoverStalledOpening(panel) {
    const entry = windows.get(panel);
    const record = animations.get(panel);
    if (!entry?.shown || !record?.opening || Date.now() < record.deadline) return false;
    record.finish();
    applyVisibility(panel, true);
    return true;
}

// Recovery is event-driven: no polling and no backend work. A full visibility
// change or page restoration settles every transition; an ordinary focus
// event only needs to settle expired work.
export function recoverProjections(event) {
    const force = event?.type === 'visibilitychange' || event?.type === 'pageshow';
    for (const [panel, entry] of windows) {
        if (force) cancelAnimation(panel);
        else finishExpiredAnimation(panel);
        if (!animations.has(panel)) {
            panel.classList.remove(...transitionClasses);
            applyVisibility(panel, shouldShow(entry));
        }
    }
}

// CSS drives all visual effects on the same timeline. The controller owns
// the final window state and never awaits Animation.finished or animationend.
// A subsequent input during an active transition snaps to its NEW requested
// state instead of starting another potentially stale point/line reveal.
export function animateWindow(panel, opening) {
    const interrupted = animations.has(panel);
    cancelAnimation(panel);
    if (interrupted || globalThis.document?.hidden ||
        globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
        return Promise.resolve();
    }
    const duration = opening ? PROJECTION_OPEN_MS : PROJECTION_CLOSE_MS;
    let resolve, timer, done = false;
    const settled = new Promise(r => { resolve = r; });
    const record = {
        opening,
        deadline: Date.now() + duration + PROJECTION_SETTLE_GRACE_MS,
        finish() {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (animations.get(panel) === record) {
                animations.delete(panel);
                panel.classList.remove(...transitionClasses);
            }
            resolve();
        }
    };
    animations.set(panel, record);
    try {
        panel.classList.add(transitionClasses[opening ? 0 : 1]);
        // Timers are purely cleanup; CSS opening animations have no forwards
        // fill, so their natural end reveals the normal surface even if the
        // document's event loop is busy. No browser animation promise needed.
        timer = setTimeout(() => record.finish(), duration + PROJECTION_SETTLE_GRACE_MS);
    } catch {
        record.finish();
    }
    return settled;
}

// Delegate to the actual header host, including headers replaced during the
// main HUD's loading/analysis transitions. Inspect the composed path rather
// than event.target (which may be retargeted through several shadow roots).
export function enableDragging(panel, onMove, onDrop) {
    let activePointer = null;
    panel.addEventListener('pointerdown', event => {
        bringForward(panel);
        if (event.button !== 0 || event.isPrimary === false || activePointer !== null) return;
        const path = event.composedPath();
        const bandIndex = path.findIndex(node => node.hasAttribute?.('data-system-drag-band'));
        if (bandIndex < 0) return;
        if (path.slice(0, bandIndex).some(node =>
            node.matches?.('button, a, input, select, textarea, [role="button"], [contenteditable="true"]'))) return;
        const grip = path[bandIndex];
        const rect = rectOf(panel);
        const dx = event.clientX - rect.left, dy = event.clientY - rect.top;
        try { panel.setPointerCapture(event.pointerId); } catch { return; }
        activePointer = event.pointerId;
        event.preventDefault();
        grip.style.cursor = 'grabbing';
        let moved = false;
        panel.onpointermove = move => {
            if (move.pointerId !== activePointer) return;
            if (!moved) onMove?.();
            moved = true;
            place(panel, clampPosition({ left: move.clientX - dx, top: move.clientY - dy }, rect, viewport()));
        };
        panel.onlostpointercapture = lost => {
            if (lost.pointerId !== activePointer) return;
            activePointer = null;
            panel.onpointermove = null;
            panel.onlostpointercapture = null;
            grip.style.cursor = 'grab';
            if (moved) {
                const entry = windows.get(panel);
                if (entry) entry.pinned = true;
                persistLayout(panel, entry);
                onDrop?.();
            }
        };
    }, { capture: true });
}
