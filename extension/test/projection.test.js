import { jest } from '@jest/globals';
import { animateWindow } from '../src/content/hud/floatingWindow.js';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import { energyEffects, surfaceEffects, projectionStyles } from '../src/content/components/projectionEffects.js';

test('energy glow is not clipped: only the surface opens from a core and rift, then contracts to a core', async () => {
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
    expect(frames[0].keyframes[1].opacity).toBe(0);
    expect(frames[0].keyframes[1].clipPath).toContain('50% - 4px');
    expect(frames[0].keyframes[2].clipPath).toContain('50% - 2px');
    expect(frames[0].keyframes[3].clipPath).toBe('inset(-12px -12px -12px -12px)');
    expect(frames[1].timing.duration).toBe(PROJECTION_CLOSE_MS);
    expect(frames[1].keyframes[2].clipPath).toBe(frames[0].keyframes[2].clipPath);
    expect(frames[1].keyframes[3].clipPath).toBe(frames[0].keyframes[1].clipPath);
    expect(frames[1].keyframes.at(-1).opacity).toBe(0);
});

test('the unmasked effects include a nucleus, converging sparks, expanding rift and closing dispersion', () => {
    expect(energyEffects).toContain('class="energy-core"');
    expect(energyEffects).toContain('class="energy-bloom"');
    expect(energyEffects).toContain('class="energy-particles"');
    expect(energyEffects).toContain('class="projection-rift"');
    expect(surfaceEffects).toContain('class="projection-grid"');
    expect(surfaceEffects).toContain('class="projection-scan"');
    expect(projectionStyles).toContain('animation:spark-in ' + PROJECTION_OPEN_MS + 'ms');
    expect(projectionStyles).toContain('animation:spark-out ' + PROJECTION_CLOSE_MS + 'ms');
    expect(projectionStyles).toContain('animation:rail-top-close ' + PROJECTION_CLOSE_MS + 'ms');
});

test('reduced motion bypasses projection animations', async () => {
    globalThis.matchMedia = () => ({ matches: true });
    const panel = { classList: { remove: jest.fn() }, animate: jest.fn() };
    await animateWindow(panel, true);
    expect(panel.animate).not.toHaveBeenCalled();
});
