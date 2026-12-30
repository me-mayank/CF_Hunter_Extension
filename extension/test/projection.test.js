import { jest } from '@jest/globals';
import { animateWindow } from '../src/content/hud/floatingWindow.js';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import { lineEffect, projectionStyles } from '../src/content/components/projectionEffects.js';

test('the window surface reveals from a line at a restrained pace and collapses back to it without clipping the effect', async () => {
    globalThis.matchMedia = () => ({ matches: false });
    const frames = [];
    const surface = {
        animate: (keyframes, timing) => {
            frames.push({ keyframes, timing });
            return { finished: Promise.resolve(), cancel: jest.fn() };
        }
    };
    const panel = {
        classList: { add: jest.fn(), remove: jest.fn() },
        shadowRoot: { querySelector: jest.fn(() => surface) },
        animate: jest.fn()
    };
    await animateWindow(panel, true);
    await animateWindow(panel, false);
    expect(panel.animate).not.toHaveBeenCalled();
    expect(panel.shadowRoot.querySelector).toHaveBeenCalledWith('[data-projection-surface]');
    expect(frames[0].timing.duration).toBe(PROJECTION_OPEN_MS);
    expect(PROJECTION_OPEN_MS).toBeGreaterThanOrEqual(600);
    expect(PROJECTION_OPEN_MS).toBeLessThanOrEqual(850);
    expect(frames[0].keyframes[0].opacity).toBe(0);
    expect(frames[0].keyframes[1].clipPath).toContain('50% - 1px');
    expect(frames[0].keyframes[2].clipPath).toBe('inset(-12px -12px -12px -12px)');
    expect(frames[1].timing.duration).toBe(PROJECTION_CLOSE_MS);
    expect(PROJECTION_CLOSE_MS).toBeGreaterThanOrEqual(350);
    expect(PROJECTION_CLOSE_MS).toBeLessThanOrEqual(550);
    expect(frames[1].keyframes[2].clipPath).toBe(frames[0].keyframes[1].clipPath);
    expect(frames[1].keyframes.at(-1).clipPath).toBe(frames[0].keyframes[0].clipPath);
    expect(frames[1].keyframes.at(-1).opacity).toBe(0);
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
