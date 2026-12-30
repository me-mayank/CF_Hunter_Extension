import { jest } from '@jest/globals';
import { animateWindow } from '../src/content/hud/floatingWindow.js';

test('all projections open through point, rift and full screen, then collapse through a line', async () => {
    globalThis.matchMedia = () => ({ matches: false });
    const frames = [];
    const panel = {
        classList: { add: jest.fn(), remove: jest.fn() },
        animate: (keyframes, timing) => {
            frames.push({ keyframes, timing });
            return { finished: Promise.resolve(), cancel: jest.fn() };
        }
    };
    await animateWindow(panel, true);
    await animateWindow(panel, false);
    expect(frames[0].timing.duration).toBe(1450);
    expect(frames[0].keyframes[1].clipPath).toContain('50% - 5px');
    expect(frames[0].keyframes[2].clipPath).toContain('50% - 1px');
    expect(frames[0].keyframes[3].clipPath).toBe('inset(-12px -12px -12px -12px)');
    expect(frames[1].timing.duration).toBe(1100);
    expect(frames[1].keyframes[1].clipPath).toBe(frames[0].keyframes[2].clipPath);
    expect(frames[1].keyframes.at(-1).opacity).toBe(0);
});

test('reduced motion bypasses projection animations', async () => {
    globalThis.matchMedia = () => ({ matches: true });
    const panel = { classList: { remove: jest.fn() }, animate: jest.fn() };
    await animateWindow(panel, true);
    expect(panel.animate).not.toHaveBeenCalled();
});
