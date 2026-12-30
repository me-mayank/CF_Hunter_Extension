import { chooseWindowPosition, clampPosition } from './windowLayout.js';

let topLayer = 100000;
const windows = new Map();
const animations = new WeakMap();
let mainPanel = null;
let resizeRegistered = false;
let sizeObserver;
const viewport = () => ({ width: innerWidth, height: innerHeight });
const rectOf = panel => {
    const rect = panel.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
};
const visible = panel => panel.isConnected && panel.getClientRects().length > 0;
function place(panel, position) {
    panel.style.left = position.left + 'px';
    panel.style.top = position.top + 'px';
}

export function bringForward(panel) {
    panel.style.zIndex = String(++topLayer);
}

export function positionWindow(panel) {
    const rect = rectOf(panel);
    const occupied = [...windows.keys()].filter(other => other !== panel && visible(other)).map(rectOf);
    const anchor = mainPanel && mainPanel !== panel && visible(mainPanel) ? rectOf(mainPanel) : null;
    const size = { width: rect.width, height: rect.height };
    place(panel, chooseWindowPosition(size, viewport(), anchor, occupied));
}

export function registerWindow(panel, { main = false, positioned = false } = {}) {
    windows.set(panel, { pinned: positioned });
    if (main) mainPanel = panel;
    if (!positioned) positionWindow(panel);
    if (typeof ResizeObserver !== 'undefined') {
        sizeObserver ||= new ResizeObserver(entries => {
            for (const { target } of entries) {
                if (!visible(target)) continue;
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
                if (!visible(other)) continue;
                if (other === mainPanel || state.pinned) {
                    const rect = rectOf(other);
                    place(other, clampPosition(rect, rect, viewport()));
                } else {
                    positionWindow(other);
                }
            }
        });
    }
}

export function unregisterWindow(panel) {
    sizeObserver?.unobserve(panel);
    windows.delete(panel);
    if (mainPanel === panel) mainPanel = null;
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
