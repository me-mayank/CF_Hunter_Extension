// Pack independent projections into the vacant cells around the main HUD.
// Prefer square-ring neighbors, then the edges of occupied cells. If a narrow
// viewport cannot contain them all, choose the least overlapping visible slot.
const MARGIN = 12;
const GAP = 20;

function overlap(a, b) {
    const x = Math.max(0, Math.min(a.left + a.width + GAP, b.left + b.width + GAP) - Math.max(a.left, b.left));
    const y = Math.max(0, Math.min(a.top + a.height + GAP, b.top + b.height + GAP) - Math.max(a.top, b.top));
    return x * y;
}

export function clampPosition(position, size, viewport) {
    const clamp = (value, extent, dimension) => {
        const max = Math.max(MARGIN, extent - dimension - MARGIN);
        const start = Number.isFinite(value) ? value : (extent - dimension) / 2;
        return Math.max(MARGIN, Math.min(max, start));
    };
    return {
        left: clamp(position.left, viewport.width, size.width),
        top: clamp(position.top, viewport.height, size.height)
    };
}

export function chooseWindowPosition(size, viewport, anchor, occupied = []) {
    const center = { left: (viewport.width - size.width) / 2, top: (viewport.height - size.height) / 2 };
    const origin = anchor || { ...center, ...size };
    const left = origin.left - size.width - GAP;
    const right = origin.left + origin.width + GAP;
    const top = origin.top - size.height - GAP;
    const bottom = origin.top + origin.height + GAP;
    const candidates = anchor ? [
        { left: right, top: origin.top }, { left, top: origin.top },
        { left: right, top: origin.top + origin.height - size.height },
        { left, top: origin.top + origin.height - size.height },
        { left: origin.left, top }, { left: origin.left, top: bottom },
        { left: right, top }, { left, top },
        { left: right, top: bottom }, { left, top: bottom }
    ] : [center];
    const xs = [MARGIN, viewport.width - size.width - MARGIN, origin.left, left, right];
    const ys = [MARGIN, viewport.height - size.height - MARGIN, origin.top, top, bottom];
    for (const rect of occupied) {
        xs.push(rect.left, rect.left - size.width - GAP, rect.left + rect.width + GAP);
        ys.push(rect.top, rect.top - size.height - GAP, rect.top + rect.height + GAP);
    }
    for (const x of xs) for (const y of ys) candidates.push({ left: x, top: y });
    let best = null;
    let bestOverlap = Infinity;
    for (const candidate of candidates) {
        const pos = clampPosition(candidate, size, viewport);
        const rect = { ...pos, ...size };
        const covered = occupied.reduce((sum, other) => sum + overlap(rect, other), 0);
        if (covered < bestOverlap) {
            best = pos;
            bestOverlap = covered;
            if (covered === 0) break;
        }
    }
    return best || clampPosition(center, size, viewport);
}
