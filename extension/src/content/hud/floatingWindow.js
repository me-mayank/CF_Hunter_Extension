import { chooseWindowPosition, clampPosition } from './windowLayout.js';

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

export function bringForward(panel) {
    panel.style.zIndex = String(++topLayer);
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
    if (entry.shown === target) return entry.finished;
    entry.shown = target;
    const transition = ++entry.transition;
    if (target) {
        // Preserve dragged positions unless the viewport now makes them invalid.
        const rect = rectOf(panel);
        place(panel, clampPosition(rect, rect, viewport()));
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

function syncWorkspace() {
    return Promise.all([...windows].map(([panel, entry]) => syncVisibility(panel, entry)));
}

export function restoreWorkspace() {
    workspaceHidden = false;
    return syncWorkspace();
}

export function toggleWorkspace() {
    if (workspaceHidden) {
        workspaceHidden = false;
        // If everything was dismissed while hidden, the shortcut can still
        // summon the main HUD, just as it did before multi-window support.
        if (![...windows.values()].some(entry => entry.open) && mainPanel) {
            return setWindowOpen(mainPanel, true);
        }
        return syncWorkspace();
    }
    if ([...windows.values()].some(entry => entry.open)) {
        workspaceHidden = true;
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

export function registerWindow(panel, { main = false, positioned = false, open = true, onOpenChange, onVisibilityChange } = {}) {
    const previous = windows.get(panel);
    if (previous) return previous.finished;
    const entry = { pinned: positioned, open, shown: false, transition: 0,
        finished: Promise.resolve(), onOpenChange, onVisibilityChange };
    windows.set(panel, entry);
    if (main) mainPanel = panel;
    // Visibility-hidden projections remain measurable. This lets new
    // notifications arriving while hidden keep non-overlapping positions.
    panel.style.visibility = 'hidden';
    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    if (!positioned) positionWindow(panel);
    if (typeof ResizeObserver !== 'undefined') {
        sizeObserver ||= new ResizeObserver(entries => {
            for (const { target } of entries) {
                if (!occupiesSpace(target)) continue;
                const rect = rectOf(target);
                place(target, clampPosition(rect, rect, viewport()));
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
            }
        });
    }
    return syncVisibility(panel, entry);
}

export function unregisterWindow(panel) {
    sizeObserver?.unobserve(panel);
    windows.delete(panel);
    if (mainPanel === panel) mainPanel = null;
    const animation = animations.get(panel);
    if (animation) {
        animations.delete(panel);
        animation.cancel();
    }
}

// A complete projection: energy point -> horizontal rift -> separating rails
// -> holographic construction -> digital information resolve. All window
// types use these same keyframes and the SystemFrame construction overlay.
export function animateWindow(panel, opening) {
    const previous = animations.get(panel);
    if (previous) { animations.delete(panel); previous.cancel(); }
    panel.classList.remove('projection-opening', 'projection-closing');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return Promise.resolve();
    const fullyOpen = 'inset(-12px -12px -12px -12px)';
    const rift = 'inset(calc(50% - 1px) -12px calc(50% - 1px) -12px)';
    const point = 'inset(calc(50% - 5px) calc(50% - 5px) calc(50% - 5px) calc(50% - 5px))';
    const frames = opening ? [
        { offset: 0, opacity: 0, clipPath: point },
        { offset: .12, opacity: 1, clipPath: point },
        { offset: .32, opacity: 1, clipPath: rift },
        { offset: .58, opacity: 1, clipPath: fullyOpen },
        { offset: 1, opacity: 1, clipPath: fullyOpen }
    ] : [
        { offset: 0, opacity: 1, clipPath: fullyOpen },
        { offset: .54, opacity: 1, clipPath: rift },
        { offset: .84, opacity: 1, clipPath: rift },
        { offset: 1, opacity: 0, clipPath: point }
    ];
    panel.classList.add(opening ? 'projection-opening' : 'projection-closing');
    const animation = panel.animate(frames, { duration: opening ? 1450 : 1100, easing: 'linear' });
    animations.set(panel, animation);
    return animation.finished.catch(() => {}).then(() => {
        if (animations.get(panel) !== animation) return;
        animations.delete(panel);
        panel.classList.remove('projection-opening', 'projection-closing');
    });
}

export function enableDragging(panel, grip, onMove, onDrop) {
    panel.addEventListener('pointerdown', () => bringForward(panel), { capture: true });
    grip.style.touchAction = 'none';
    grip.onpointerdown = event => {
        if (event.button !== 0 || event.target.closest('button')) return;
        event.preventDefault();
        const rect = rectOf(panel);
        const dx = event.clientX - rect.left, dy = event.clientY - rect.top;
        grip.setPointerCapture(event.pointerId);
        let moved = false;
        grip.onpointermove = move => {
            if (!moved) onMove?.();
            moved = true;
            place(panel, clampPosition({ left: move.clientX - dx, top: move.clientY - dy }, rect, viewport()));
        };
        grip.onlostpointercapture = () => {
            grip.onpointermove = null;
            if (moved) {
                const entry = windows.get(panel);
                if (entry) entry.pinned = true;
                onDrop?.();
            }
        };
    };
}
