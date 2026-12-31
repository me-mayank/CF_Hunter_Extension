import { jest } from '@jest/globals';
import { animateWindow, PROJECTION_SETTLE_GRACE_MS } from '../src/content/hud/floatingWindow.js';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS, projectionFrames } from '../src/content/hud/projectionMotion.js';
import { lineEffect, projectionStyles } from '../src/content/components/projectionEffects.js';

test('the entire point-to-panel sequence uses finite CSS animations without a Web Animation promise', async () => {
    jest.useFakeTimers();
    try {
        globalThis.matchMedia = () => ({ matches: false });
        const classes = new Set();
        const panel = {
            classList: { add: (...names) => names.forEach(name => classes.add(name)),
                remove: (...names) => names.forEach(name => classes.delete(name)) },
            animate: jest.fn(() => { throw new Error('Web Animation API unavailable'); })
        };
        const opening = animateWindow(panel, true);
        expect([...classes]).toEqual(['projection-opening']);
        await jest.advanceTimersByTimeAsync(PROJECTION_OPEN_MS + PROJECTION_SETTLE_GRACE_MS);
        await opening;
        expect(classes.size).toBe(0);
        const closing = animateWindow(panel, false);
        expect([...classes]).toEqual(['projection-closing']);
        await jest.advanceTimersByTimeAsync(PROJECTION_CLOSE_MS + PROJECTION_SETTLE_GRACE_MS);
        await closing;
        expect(classes.size).toBe(0);
        expect(panel.animate).not.toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
        const openFrames = projectionFrames(true);
        const closeFrames = projectionFrames(false);
        expect(PROJECTION_OPEN_MS).toBeGreaterThanOrEqual(600);
        expect(PROJECTION_OPEN_MS).toBeLessThanOrEqual(850);
        expect(PROJECTION_CLOSE_MS).toBeGreaterThanOrEqual(350);
        expect(PROJECTION_CLOSE_MS).toBeLessThanOrEqual(550);
        expect(openFrames[0].opacity).toBe(0);
        expect(openFrames[1].clipPath).toContain('50% - 1px');
        expect(openFrames[2].clipPath).toBe('inset(-12px -12px -12px -12px)');
        expect(closeFrames[2].clipPath).toBe(openFrames[1].clipPath);
        expect(closeFrames.at(-1).clipPath).toBe(openFrames[0].clipPath);
        expect(closeFrames.at(-1).opacity).toBe(0);
        expect(projectionStyles).toContain('@keyframes surface-reveal');
        expect(projectionStyles).toContain('@keyframes surface-dismiss');
    } finally { jest.useRealTimers(); }
});

test('the opening surface, content, rails, point and line never retain a forward animation fill', () => {
    expect(projectionStyles).toContain('[data-projection-surface] { opacity:1; clip-path:none; }');
    for (const effect of ['surface', 'seed', 'line', 'content', 'top', 'bottom']) {
        expect(projectionStyles).toMatch(new RegExp('animation:' + effect + '-reveal ' + PROJECTION_OPEN_MS + 'ms (?:linear )?backwards;'));
        expect(projectionStyles).not.toMatch(new RegExp(effect + '-reveal[^;]*(?:both|forwards)'));
    }
});

test('the effect adds only a small energy point and a subtle line with a clean content fade', () => {
    expect(lineEffect).toBe('<div class="projection-seed" aria-hidden="true"></div><div class="projection-line" aria-hidden="true"></div>');
    expect(projectionStyles).toContain('width:8px; height:8px');
    expect(projectionStyles).toContain('.projection-seed::before');
    expect(projectionStyles).toContain('transform:rotate(45deg)');
    expect(projectionStyles).not.toContain('border-radius:50%');
    expect(projectionStyles).toContain('animation:seed-reveal ' + PROJECTION_OPEN_MS + 'ms');
    expect(projectionStyles).toContain('animation:seed-dismiss ' + PROJECTION_CLOSE_MS + 'ms');
    expect(projectionStyles).toContain('animation:line-reveal ' + PROJECTION_OPEN_MS + 'ms');
    expect(projectionStyles).toContain('animation:line-dismiss ' + PROJECTION_CLOSE_MS + 'ms');
    expect(projectionStyles).toContain('animation:top-dismiss ' + PROJECTION_CLOSE_MS + 'ms');
    expect(projectionStyles).toContain('animation:content-reveal ' + PROJECTION_OPEN_MS + 'ms');
    expect(projectionStyles).not.toMatch(/energy-(core|particles|ring|bloom)|spark-(in|out)|grid-build|scan-resolve|content-resolve|drop-shadow/);
});

test('reduced motion bypasses projection animations', async () => {
    globalThis.matchMedia = () => ({ matches: true });
    const panel = { classList: { remove: jest.fn() }, animate: jest.fn() };
    await animateWindow(panel, true);
    expect(panel.animate).not.toHaveBeenCalled();
});
