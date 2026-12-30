import { jest } from '@jest/globals';
import { animateWindow } from '../src/content/hud/floatingWindow.js';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import { lineEffect, projectionStyles } from '../src/content/components/projectionEffects.js';

test('the window surface quickly reveals from a line and collapses back to it without clipping the line effect', async () => {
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
    expect(PROJECTION_OPEN_MS).toBeLessThanOrEqual(450);
    expect(frames[0].keyframes[0].opacity).toBe(0);
    expect(frames[0].keyframes[1].clipPath).toContain('50% - 1px');
    expect(frames[0].keyframes[2].clipPath).toBe('inset(-12px -12px -12px -12px)');
    expect(frames[1].timing.duration).toBe(PROJECTION_CLOSE_MS);
    expect(PROJECTION_CLOSE_MS).toBeLessThanOrEqual(300);
    expect(frames[1].keyframes[1].clipPath).toBe(frames[0].keyframes[1].clipPath);
    expect(frames[1].keyframes.at(-1).clipPath).toBe(frames[0].keyframes[0].clipPath);
    expect(frames[1].keyframes.at(-1).opacity).toBe(0);
});

test('the effect is a single subtle line with a clean content fade, not a cinematic energy build', () => {
    expect(lineEffect).toBe('<div class="projection-line" aria-hidden="true"></div>');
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
