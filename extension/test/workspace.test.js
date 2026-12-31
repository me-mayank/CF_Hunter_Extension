import { jest } from '@jest/globals';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import {
    registerWindow, unregisterWindow, toggleWorkspace, toggleMainWindow, restoreWorkspace, setWindowOpen,
    isWorkspaceHidden, isWindowOpen, isWindowVisible, bringForward
} from '../src/content/hud/floatingWindow.js';
import { createWorkspaceShortcutHandler, isWorkspaceShortcut, isQuestShortcut } from '../src/content/hud/workspaceShortcut.js';

let registered = [];
beforeEach(() => {
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;
    globalThis.window = { addEventListener: jest.fn() };
});
afterEach(async () => {
    for (const panel of registered) unregisterWindow(panel);
    registered = [];
    await restoreWorkspace();
});

function mockPanel({ left = 100, top = 100, width = 300, height = 200, defer = false } = {}) {
    const panel = {
        style: { left: left + 'px', top: top + 'px' },
        isConnected: true,
        classList: { add: jest.fn(), remove: jest.fn() },
        setAttribute: jest.fn(),
        getClientRects: () => [{}],
        getBoundingClientRect: () => ({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top), width, height }),
        animations: [],
        animate: jest.fn((frames, timing) => {
            let finish, cancel;
            const finished = defer ? new Promise((resolve, reject) => { finish = resolve; cancel = reject; }) : Promise.resolve();
            const animation = { finished, finish: () => finish?.(), cancel: () => cancel?.(new Error('Cancelled')), frames, timing };
            panel.animations.push(animation);
            return animation;
        })
    };
    registered.push(panel);
    return panel;
}

test('workspace toggle animates every open projection and restores position, stacking and content identity', async () => {
    const main = mockPanel({ left: 420, top: 150, width: 600, height: 500 });
    const xp = mockPanel();
    const info = mockPanel();
    const onMainOpenChange = jest.fn();
    const visibility = jest.fn();
    await registerWindow(main, { main: true, positioned: true, onOpenChange: onMainOpenChange });
    await registerWindow(xp, { onVisibilityChange: visibility });
    await registerWindow(info);
    bringForward(info);
    const panels = [main, xp, info];
    const positions = panels.map(({ style }) => [style.left, style.top, style.zIndex]);

    const hidden = toggleWorkspace();
    expect(isWorkspaceHidden()).toBe(true);
    // Each window immediately starts its own closing effect; no DOM teardown.
    for (const panel of panels) {
        expect(panel.animations.at(-1).timing.duration).toBe(PROJECTION_CLOSE_MS);
        expect(panel.style.visibility).toBe('visible');
        expect(panel.inert).toBe(true);
        expect(isWindowOpen(panel)).toBe(true);
    }
    await hidden;
    expect(panels.every(panel => panel.style.visibility === 'hidden')).toBe(true);
    expect(onMainOpenChange).not.toHaveBeenCalled();

    await toggleWorkspace();
    expect(isWorkspaceHidden()).toBe(false);
    expect(panels.every(panel => isWindowVisible(panel) && !panel.inert)).toBe(true);
    expect(panels.map(({ style }) => [style.left, style.top, style.zIndex])).toEqual(positions);
    for (const panel of panels) expect(panel.animations.at(-1).timing.duration).toBe(PROJECTION_OPEN_MS);
    expect(visibility.mock.calls).toEqual([[true], [false], [true]]);
    expect(onMainOpenChange).not.toHaveBeenCalled();
});

test('a dismissed main HUD can be summoned while other projections remain open', async () => {
    const main = mockPanel();
    const xp = mockPanel();
    const onOpenChange = jest.fn();
    await registerWindow(main, { main: true, positioned: true, open: false, onOpenChange });
    await registerWindow(xp);
    // First shortcut summons the main; subsequent shortcuts still hide and
    // restore the entire workspace. Independent acknowledged windows stay shut.
    await toggleWorkspace();
    expect(isWindowVisible(xp)).toBe(true);
    expect(isWindowVisible(main)).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    await setWindowOpen(xp, false);
    unregisterWindow(xp);
    await toggleWorkspace();
    expect(isWindowVisible(main)).toBe(false);
    await toggleWorkspace();
    expect(isWindowVisible(main)).toBe(true);
    expect(isWindowVisible(xp)).toBe(false);
});

test('SYSTEM badge restores a hidden main and brings a covered main to the front before toggling it closed', async () => {
    const main = mockPanel({ left: 100, top: 100 });
    const info = mockPanel({ left: 110, top: 110 });
    await registerWindow(main, { main: true, positioned: true });
    await registerWindow(info, { positioned: true });
    bringForward(main);
    bringForward(info);
    await toggleMainWindow(main);
    expect(isWindowVisible(main)).toBe(true);
    expect(Number(main.style.zIndex)).toBeGreaterThan(Number(info.style.zIndex));
    await toggleMainWindow(main);
    expect(isWindowVisible(main)).toBe(false);
    expect(isWindowVisible(info)).toBe(true);
    await toggleMainWindow(main);
    expect(isWindowVisible(main)).toBe(true);
    await toggleWorkspace();
    expect(isWorkspaceHidden()).toBe(true);
    await toggleMainWindow(main);
    expect(isWindowVisible(main)).toBe(true);
    expect(isWindowVisible(info)).toBe(true);
});

test('animation factory failure cannot prevent opening and closing the SYSTEM', async () => {
    const main = mockPanel();
    main.animate.mockImplementation(() => { throw new Error('Animation unavailable'); });
    await registerWindow(main, { main: true, positioned: true });
    expect(main.style.visibility).toBe('visible');
    await toggleWorkspace();
    expect(main.style.visibility).toBe('hidden');
    await toggleMainWindow(main);
    expect(main.style.visibility).toBe('visible');
    expect(main.inert).toBe(false);
});

test('stalled animation has a bounded fallback and late completion cannot hide a reopened panel', async () => {
    jest.useFakeTimers();
    try {
        const main = mockPanel({ defer: true });
        const opening = registerWindow(main, { main: true, positioned: true });
        await jest.advanceTimersByTimeAsync(PROJECTION_OPEN_MS + 250);
        await opening;
        expect(main.style.visibility).toBe('visible');
        const closing = toggleWorkspace();
        const stale = main.animations.at(-1);
        const reopening = toggleMainWindow(main);
        main.animations.at(-1).finish();
        stale.finish();
        await Promise.all([closing, reopening]);
        expect(main.style.visibility).toBe('visible');
        expect(main.inert).toBe(false);
        expect(jest.getTimerCount()).toBe(0);
    } finally { jest.useRealTimers(); }
});

test('notifications arriving while hidden wait for the workspace to be restored', async () => {
    const main = mockPanel();
    await registerWindow(main, { main: true, positioned: true });
    await toggleWorkspace();
    const xp = mockPanel();
    const visibility = jest.fn();
    await registerWindow(xp, { onVisibilityChange: visibility });
    expect(isWindowOpen(xp)).toBe(true);
    expect(xp.style.visibility).toBe('hidden');
    expect(xp.animate).not.toHaveBeenCalled();
    expect(visibility).not.toHaveBeenCalled();
    await toggleWorkspace();
    expect(xp.style.visibility).toBe('visible');
    expect(visibility).toHaveBeenCalledWith(true);
    expect(xp.animations.at(-1).timing.duration).toBe(PROJECTION_OPEN_MS);
});

test('a rapid second shortcut cancels closing without a stale completion hiding the restored window', async () => {
    const main = mockPanel({ defer: true });
    const first = registerWindow(main, { main: true, positioned: true });
    main.animations[0].finish();
    await first;
    const closing = toggleWorkspace();
    const reopening = toggleWorkspace();
    main.animations.at(-1).finish();
    await Promise.all([closing, reopening]);
    expect(main.style.visibility).toBe('visible');
    expect(main.inert).toBe(false);
    expect(isWindowVisible(main)).toBe(true);
});

test('physical Option+S/Alt+S is recognized even when macOS emits a special character', () => {
    expect(isWorkspaceShortcut({ altKey: true, code: 'KeyS', key: 'ß' })).toBe(true);
    expect(isWorkspaceShortcut({ altKey: true, code: 'KeyS', key: 's' })).toBe(true);
    expect(isWorkspaceShortcut({ altKey: true, ctrlKey: true, code: 'KeyS' })).toBe(false);
    expect(isWorkspaceShortcut({ altKey: true, shiftKey: true, code: 'KeyS' })).toBe(false);
    expect(isWorkspaceShortcut({ altKey: false, code: 'KeyS' })).toBe(false);
});

test('duplicate browser command and DOM event are handled only once per physical shortcut', () => {
    const toggle = jest.fn();
    let now = 1000;
    const handle = createWorkspaceShortcutHandler(toggle, () => now);
    handle('command');
    now += 20;
    handle('keyboard');
    expect(toggle).toHaveBeenCalledTimes(1);
    now += 20;
    handle('command');
    expect(toggle).toHaveBeenCalledTimes(2);
    now += 400;
    handle('keyboard');
    expect(toggle).toHaveBeenCalledTimes(3);
});

test('late delivery of a browser command is paired using its dispatch timestamp', () => {
    const toggle = jest.fn();
    let now = 1000;
    const handle = createWorkspaceShortcutHandler(toggle, () => now);
    handle('keyboard');
    now += 600;
    handle('command', 1010); // worker message arrived late, physical press did not
    expect(toggle).toHaveBeenCalledTimes(1);
    handle('keyboard');
    expect(toggle).toHaveBeenCalledTimes(2);
});

test('physical Option/Alt+Q is independent of the workspace shortcut and rejects extra modifiers', () => {
    expect(isQuestShortcut({ altKey: true, code:'KeyQ', key:'œ' })).toBe(true);
    expect(isQuestShortcut({ altKey: true, code:'KeyQ', key:'q' })).toBe(true);
    expect(isQuestShortcut({ altKey: true, code:'KeyS' })).toBe(false);
    expect(isWorkspaceShortcut({ altKey: true, code:'KeyQ' })).toBe(false);
    for (const extra of ['ctrlKey', 'metaKey', 'shiftKey']) {
        expect(isQuestShortcut({ altKey: true, code:'KeyQ', [extra]:true })).toBe(false);
    }
    expect(isQuestShortcut({ altKey: false, code:'KeyQ' })).toBe(false);
});
