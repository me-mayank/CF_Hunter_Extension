let topLayer = 100000;

export function bringForward(panel) {
    panel.style.zIndex = String(++topLayer);
}

export function animateWindow(panel, opening) {
    const frames = [{ opacity: 0, clipPath: 'inset(48% 12%)' }, { opacity: 1, clipPath: 'inset(0)' }];
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
    return panel.animate(opening ? frames : frames.reverse(), { duration, easing: 'ease-out' }).finished;
}

export function enableDragging(panel, grip, onMove, onDrop) {
    panel.addEventListener('pointerdown', () => bringForward(panel), { capture: true });
    grip.style.touchAction = 'none';
    grip.onpointerdown = event => {
        if (event.button !== 0 || event.target.closest('button')) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        const dx = event.clientX - rect.left, dy = event.clientY - rect.top;
        grip.setPointerCapture(event.pointerId);
        let moved = false;
        grip.onpointermove = move => {
            if (!moved) onMove?.();
            moved = true;
            panel.style.left = Math.max(0, Math.min(innerWidth - rect.width, move.clientX - dx)) + 'px';
            panel.style.top = Math.max(0, Math.min(innerHeight - grip.offsetHeight, move.clientY - dy)) + 'px';
        };
        grip.onlostpointercapture = () => {
            grip.onpointermove = null;
            if (moved) onDrop?.();
        };
    };
}
