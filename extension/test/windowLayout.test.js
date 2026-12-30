import { chooseWindowPosition, clampPosition } from '../src/content/hud/windowLayout.js';

function intersects(a, b) {
    return a.left < b.left + b.width && a.left + a.width > b.left &&
        a.top < b.top + b.height && a.top + a.height > b.top;
}

test('new projections fill different vacant cells surrounding the main HUD', () => {
    const viewport = { width: 1440, height: 900 };
    const anchor = { left: 530, top: 200, width: 380, height: 500 };
    const size = { width: 330, height: 180 };
    const occupied = [anchor];
    for (let i = 0; i < 4; i++) {
        const point = chooseWindowPosition(size, viewport, anchor, occupied);
        const rect = { ...point, ...size };
        expect(occupied.some(other => intersects(rect, other))).toBe(false);
        expect(rect.left).toBeGreaterThanOrEqual(12);
        expect(rect.top).toBeGreaterThanOrEqual(12);
        expect(rect.left + rect.width).toBeLessThanOrEqual(viewport.width - 12);
        expect(rect.top + rect.height).toBeLessThanOrEqual(viewport.height - 12);
        occupied.push(rect);
    }
    expect(occupied.some(rect => rect.left > anchor.left + anchor.width)).toBe(true);
    expect(occupied.some(rect => rect.left < anchor.left)).toBe(true);
});

test('status pages without a main HUD center the first projection', () => {
    expect(chooseWindowPosition({ width: 300, height: 180 }, { width: 1000, height: 800 }, null)).toEqual({ left: 350, top: 310 });
});

test('small screens choose a vacant vertical slot if one fits; clamp if space is exhausted', () => {
    const viewport = { width: 400, height: 760 };
    const size = { width: 320, height: 160 };
    const anchor = { left: 12, top: 12, width: 376, height: 440 };
    const rect = { ...chooseWindowPosition(size, viewport, anchor, [anchor]), ...size };
    expect(intersects(rect, anchor)).toBe(false);
    expect(rect.top + rect.height).toBeLessThanOrEqual(viewport.height - 12);
    expect(clampPosition({ left: 900, top: 900 }, size, viewport)).toEqual({ left: 68, top: 588 });
});
