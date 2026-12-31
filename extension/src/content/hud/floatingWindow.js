import { chooseWindowPosition, clampPosition } from './windowLayout.js';
import { projectionFrames, PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from './projectionMotion.js';
import { savedLayout, saveWorkspaceLayout, saveWorkspaceHidden } from '../../storage/workspaceState.js';

let topLayer = 100000;
const windows = new Map();
const animations = new WeakMap();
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
        z: Number(panel.style.zIndex), pinned: entry.pinned
    });
}

// Called before any panels mount, including when a tab reloads while hidden.
export function initializeWorkspaceVisibility({ hidden = false, maxZ = 0 } = {}) {
    workspaceHidden = hidden === true;
    topLayer = Math.max(topLayer, maxZ);
}

function setWorkspaceHidden(hidden) {
    workspaceHidden = hidden;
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

function syncVisibility(panel, entry) {
    const target = entry.open && !workspaceHidden;
    if (entry.shown === target) {
        // A repeated summon should repair the actual DOM state as well as the
        // logical flag. Do not interrupt an intentional closing animation.
        if (target) {
            panel.style.visibility = 'visible';
            panel.inert = false;
            panel.setAttribute('aria-hidden', 'false');
        } else if (!animations.has(panel)) {
            panel.style.visibility = 'hidden';
            panel.inert = true;
        }
        return entry.finished;
    }
    entry.shown = target;
    const transition = ++entry.transition;
    if (target) {
        // Preserve dragged positions unless the viewport now makes them invalid.
        const rect = rectOf(panel);
        place(panel, clampPosition(rect, rect, viewport()));
        persistLayout(panel, entry);
        panel.style.visibility = 'visible';
    }
    // During the closing animation only this projection stops receiving input.
    panel.inert = !target;
    panel.setAttribute('aria-hidden', String(!target));
    entry.onVisibilityChange?.(target);
    entry.finished = animateWindow(panel, target).then(() => {
        // A second shortcut can reverse the animation before this one finishes.
        if (windows.get(panel) !== entry || entry.transition !== transition) return;
        if (!target) panel.style.visibility = 'hidden';
    });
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
    if ([...windows.values()].some(entry => entry.open)) {
        setWorkspaceHidden(true);
        return syncWorkspace();
    }
    return mainPanel ? setWindowOpen(mainPanel, true) : Promise.resolve();
}

export function replayWindow(panel) {
    const entry = windows.get(panel);
    if (!entry?.shown) return Promise.resolve();
    // Preview playback never reveals a temporarily hidden projection.
    const transition = ++entry.transition;
    entry.finished = animateWindow(panel, true).then(() => {
        if (windows.get(panel) !== entry || entry.transition !== transition) return;
        panel.style.visibility = 'visible';
    });
    return entry.finished;
}

export function registerWindow(panel, { main = false, positioned = false, open = true, onOpenChange, onVisibilityChange, workspaceId } = {}) {
    const previous = windows.get(panel);
    if (previous) return previous.finished;
    const saved = workspaceId && savedLayout(workspaceId);
    const entry = { pinned: saved?.pinned ?? positioned, workspaceId, open, shown: false, transition: 0,
        finished: Promise.resolve(), onOpenChange, onVisibilityChange };
    windows.set(panel, entry);
    if (main) mainPanel = panel;
    // Visibility-hidden projections remain measurable. This lets new
    // notifications arriving while hidden keep non-overlapping positions.
    panel.style.visibility = 'hidden';
    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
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
    if (!record) return;
    animations.delete(panel);
    record.finish(true);
}

// A quick line-to-panel reveal shared by every SYSTEM projection. Animation
// failure must never become a window-state failure. Reversal settles the
// previous transition even if Chromium never settles its Animation.finished.
export function animateWindow(panel, opening) {
    cancelAnimation(panel);
    const classes = ['projection-opening', 'projection-closing'];
    panel.classList.remove(...classes);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return Promise.resolve();
    const surface = panel.shadowRoot?.querySelector('[data-projection-surface]') || panel;
    const duration = opening ? PROJECTION_OPEN_MS : PROJECTION_CLOSE_MS;
    void surface.offsetWidth;
    panel.classList.add(opening ? classes[0] : classes[1]);
    let animation;
    try {
        animation = surface.animate(projectionFrames(opening), { duration, easing: 'linear' });
    } catch {
        panel.classList.remove(...classes);
        return Promise.resolve();
    }
    let resolve, timer, done = false;
    const settled = new Promise(r => { resolve = r; });
    const record = {
        finish(cancel = false) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (cancel) { try { animation.cancel(); } catch {} }
            if (animations.get(panel) === record) {
                animations.delete(panel);
                panel.classList.remove(...classes);
            }
            resolve();
        }
    };
    animations.set(panel, record);
    // CSS classes with fill-mode:both can otherwise strand a projection.
    timer = setTimeout(() => record.finish(true), duration + 250);
    Promise.resolve(animation.finished).then(() => record.finish(), () => record.finish());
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
