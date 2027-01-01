import { jest } from '@jest/globals';
import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import {
    registerWindow, unregisterWindow, toggleWorkspace, toggleMainWindow, restoreWorkspace, setWindowOpen,
    isWorkspaceHidden, isWindowOpen, isWindowVisible, bringForward, recoverProjections, replayWindow, PROJECTION_SETTLE_GRACE_MS
} from '../src/content/hud/floatingWindow.js';
import { createWorkspaceShortcutHandler, isWorkspaceShortcut, isQuestShortcut } from '../src/content/hud/workspaceShortcut.js';

let registered = [];
const events = new Map();
const settle = async promise => {
    await jest.advanceTimersByTimeAsync(PROJECTION_OPEN_MS + PROJECTION_SETTLE_GRACE_MS);
    return promise;
};
beforeEach(() => {
    jest.useFakeTimers();
    globalThis.document = { hidden: false, addEventListener: (name, fn) => events.set(name, fn) };
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;
    globalThis.window = { addEventListener: (name, fn) => events.set(name, fn) };
});
afterEach(async () => {
    for (const panel of registered) unregisterWindow(panel);
    registered = [];
    await restoreWorkspace();
    jest.useRealTimers();
});

function mockPanel({ left = 100, top = 100, width = 300, height = 200 } = {}) {
    const panel = {
        style: { left: left + 'px', top: top + 'px' },
        isConnected: true,
        classes: new Set(),
        classList: { add: (...names) => names.forEach(name => panel.classes.add(name)),
            remove: (...names) => names.forEach(name => panel.classes.delete(name)) },
        setAttribute: jest.fn(),
        getClientRects: () => [{}],
        getBoundingClientRect: () => ({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top), width, height }),
        animate: jest.fn(() => { throw new Error('Unexpected dependency on Web Animations API'); })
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
    await settle(registerWindow(main, { main: true, positioned: true, onOpenChange: onMainOpenChange }));
    await settle(registerWindow(xp, { onVisibilityChange: visibility }));
    await settle(registerWindow(info));
    bringForward(info);
    const panels = [main, xp, info];
    const positions = panels.map(({ style }) => [style.left, style.top, style.zIndex]);

    const hidden = toggleWorkspace();
    expect(isWorkspaceHidden()).toBe(true);
    // Each window immediately starts its own closing effect; no DOM teardown.
    for (const panel of panels) {
        expect([...panel.classes]).toEqual(['projection-closing']);
        expect(panel.style.visibility).toBe('visible');
        expect(panel.inert).toBe(true);
        expect(isWindowOpen(panel)).toBe(true);
    }
    await settle(hidden);
    expect(panels.every(panel => panel.style.visibility === 'hidden')).toBe(true);
    expect(onMainOpenChange).not.toHaveBeenCalled();

    const shown = toggleWorkspace();
    for (const panel of panels) expect([...panel.classes]).toEqual(['projection-opening']);
    await settle(shown);
    expect(isWorkspaceHidden()).toBe(false);
    expect(panels.every(panel => isWindowVisible(panel) && !panel.inert)).toBe(true);
    expect(panels.map(({ style }) => [style.left, style.top, style.zIndex])).toEqual(positions);
    for (const panel of panels) expect(panel.classes.size).toBe(0);
    expect(visibility.mock.calls).toEqual([[true], [false], [true]]);
    expect(onMainOpenChange).not.toHaveBeenCalled();
});

test('a dismissed main HUD can be summoned while other projections remain open', async () => {
    const main = mockPanel();
    const xp = mockPanel();
    const onOpenChange = jest.fn();
    await settle(registerWindow(main, { main: true, positioned: true, open: false, onOpenChange }));
    await settle(registerWindow(xp));
    // First shortcut summons the main; subsequent shortcuts still hide and
    // restore the entire workspace. Independent acknowledged windows stay shut.
    await settle(toggleWorkspace());
    expect(isWindowVisible(xp)).toBe(true);
    expect(isWindowVisible(main)).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    await settle(setWindowOpen(xp, false));
    unregisterWindow(xp);
    await settle(toggleWorkspace());
    expect(isWindowVisible(main)).toBe(false);
    await settle(toggleWorkspace());
    expect(isWindowVisible(main)).toBe(true);
    expect(isWindowVisible(xp)).toBe(false);
});

test('SYSTEM badge restores a hidden main and brings a covered main to the front before toggling it closed', async () => {
    const main = mockPanel({ left: 100, top: 100 });
    const info = mockPanel({ left: 110, top: 110 });
    await settle(registerWindow(main, { main: true, positioned: true }));
    await settle(registerWindow(info, { positioned: true }));
    bringForward(main);
    bringForward(info);
    await settle(toggleMainWindow(main));
    expect(isWindowVisible(main)).toBe(true);
    expect(Number(main.style.zIndex)).toBeGreaterThan(Number(info.style.zIndex));
    await settle(toggleMainWindow(main));
    expect(isWindowVisible(main)).toBe(false);
    expect(isWindowVisible(info)).toBe(true);
    await settle(toggleMainWindow(main));
    expect(isWindowVisible(main)).toBe(true);
    await settle(toggleWorkspace());
    expect(isWorkspaceHidden()).toBe(true);
    await settle(toggleMainWindow(main));
    expect(isWindowVisible(main)).toBe(true);
    expect(isWindowVisible(info)).toBe(true);
});

test('animation API unavailable cannot prevent opening or closing the SYSTEM', async () => {
    const main = mockPanel();
    await settle(registerWindow(main, { main: true, positioned: true }));
    expect(main.style.visibility).toBe('visible');
    await settle(toggleWorkspace());
    expect(main.style.visibility).toBe('hidden');
    await settle(toggleMainWindow(main));
    expect(main.style.visibility).toBe('visible');
    expect(main.inert).toBe(false);
    expect(main.animate).not.toHaveBeenCalled();
});

test('no animationend or finished event is required for a complete projection', async () => {
    const main = mockPanel();
    const opening = registerWindow(main, { main: true, positioned: true });
    expect([...main.classes]).toEqual(['projection-opening']);
    await settle(opening);
    expect(main.classes.size).toBe(0);
    expect(main.style.visibility).toBe('visible');
    expect(jest.getTimerCount()).toBe(0);
});

test('returning from a suspended tab repairs stale masks even before a delayed timer can run', async () => {
    const main = mockPanel();
    const xp = mockPanel();
    const open = Promise.all([registerWindow(main, { main: true }), registerWindow(xp)]);
    // Set wall clock without firing timers, simulating a suspended event loop.
    jest.setSystemTime(Date.now() + 60000);
    events.get('focus')({ type: 'focus' });
    await open;
    for (const panel of [main, xp]) {
        expect(panel.classes.size).toBe(0);
        expect(panel.style.visibility).toBe('visible');
        expect(panel.inert).toBe(false);
    }
    expect(jest.getTimerCount()).toBe(0);
    const closing = toggleWorkspace();
    document.hidden = true;
    events.get('visibilitychange')({ type: 'visibilitychange' });
    await closing;
    expect(main.style.visibility).toBe('hidden');
    expect(xp.style.visibility).toBe('hidden');
    document.hidden = false;
    const restoring = toggleWorkspace();
    events.get('pageshow')({ type: 'pageshow' });
    await restoring;
    expect(main.style.visibility).toBe('visible');
    expect(xp.style.visibility).toBe('visible');
    expect(jest.getTimerCount()).toBe(0);
});

test('an expired mask is repaired by a repeated open operation, even without a lifecycle event', async () => {
    const main = mockPanel();
    const first = registerWindow(main, { main: true });
    jest.setSystemTime(Date.now() + 60000);
    await setWindowOpen(main, true);
    await first;
    expect(main.classes.size).toBe(0);
    expect(main.style.visibility).toBe('visible');
    expect(main.setAttribute).toHaveBeenLastCalledWith('aria-hidden', 'false');
    expect(jest.getTimerCount()).toBe(0);
});

test.each(['SYSTEM button', 'workspace shortcut'])('retrying an overdue opening via %s repairs it instead of closing it', async source => {
    const main = mockPanel();
    const opening = registerWindow(main, { main: true });
    jest.setSystemTime(Date.now() + 60000);
    const toggle = () => source === 'SYSTEM button' ? toggleMainWindow(main) : toggleWorkspace();
    await toggle();
    await opening;
    expect(main.classes.size).toBe(0);
    expect(main.style.visibility).toBe('visible');
    expect(main.inert).toBe(false);
    expect(isWindowVisible(main)).toBe(true);
    // It is now fully open; a deliberate subsequent press closes normally.
    await settle(toggle());
    expect(main.style.visibility).toBe('hidden');
    expect(jest.getTimerCount()).toBe(0);
});

test('ordinary projections arriving while hidden wait for the workspace to be restored', async () => {
    const main = mockPanel();
    await settle(registerWindow(main, { main: true, positioned: true }));
    await settle(toggleWorkspace());
    const xp = mockPanel();
    const visibility = jest.fn();
    await settle(registerWindow(xp, { onVisibilityChange: visibility }));
    expect(isWindowOpen(xp)).toBe(true);
    expect(xp.style.visibility).toBe('hidden');
    expect(xp.animate).not.toHaveBeenCalled();
    expect(visibility).not.toHaveBeenCalled();
    await settle(toggleWorkspace());
    expect(xp.style.visibility).toBe('visible');
    expect(visibility).toHaveBeenCalledWith(true);
    expect(xp.classes.size).toBe(0);
});

test('new verdict alerts interrupt a hidden or closing workspace without revealing its other windows', async () => {
    const main = mockPanel();
    const info = mockPanel();
    await settle(registerWindow(main, { main: true, positioned: true }));
    await settle(registerWindow(info));
    const hiding = toggleWorkspace();
    const alerts = Array.from({ length: 4 }, () => mockPanel());
    const opening = alerts.map(panel => registerWindow(panel, { forceAlert: true }));
    expect(alerts.every(panel => panel.classes.has('projection-opening'))).toBe(true);
    await settle(Promise.all([hiding, ...opening]));
    expect(isWorkspaceHidden()).toBe(true);
    expect(isWindowVisible(main)).toBe(false);
    expect(isWindowVisible(info)).toBe(false);
    expect(alerts.every(panel => isWindowVisible(panel) && !panel.inert)).toBe(true);
    recoverProjections({ type: 'focus' });
    expect(alerts.every(panel => isWindowVisible(panel))).toBe(true);
    await settle(toggleWorkspace());
    expect(isWindowVisible(main)).toBe(true);
    await settle(toggleWorkspace());
    expect(alerts.every(panel => !isWindowVisible(panel))).toBe(true);
    const next = mockPanel();
    await settle(registerWindow(next, { forceAlert: true }));
    expect(isWindowVisible(next)).toBe(true);
    expect(isWindowVisible(main)).toBe(false);
    expect(alerts.every(panel => !isWindowVisible(panel))).toBe(true);
});

test('a rapid second shortcut supersedes a closing transition without a stale completion hiding the restored window', async () => {
    const main = mockPanel();
    await settle(registerWindow(main, { main: true, positioned: true }));
    const closing = toggleWorkspace();
    expect([...main.classes]).toEqual(['projection-closing']);
    const reopening = toggleWorkspace();
    await Promise.all([closing, reopening]);
    expect(main.classes.size).toBe(0);
    expect(main.style.visibility).toBe('visible');
    expect(main.inert).toBe(false);
    expect(isWindowVisible(main)).toBe(true);
    await jest.advanceTimersByTimeAsync(3000);
    expect(main.style.visibility).toBe('visible');
    expect(jest.getTimerCount()).toBe(0);
});

test('rapid interleaved workspace shortcuts and independent window toggles leave every pane in its latest requested state', async () => {
    const main = mockPanel();
    const quest = mockPanel();
    const xp = mockPanel();
    await settle(Promise.all([registerWindow(main, { main: true }), registerWindow(quest), registerWindow(xp)]));
    const pending = [];
    for (let i = 0; i < 80; i++) {
        pending.push(toggleWorkspace());
        pending.push(setWindowOpen(quest, i % 2 === 0));
        pending.push(toggleMainWindow(main));
        await jest.advanceTimersByTimeAsync(13);
    }
    pending.push(restoreWorkspace(), setWindowOpen(main, true), setWindowOpen(quest, true));
    await settle(Promise.all(pending));
    for (const panel of [main, quest, xp]) {
        expect(panel.classes.size).toBe(0);
        expect(panel.style.visibility).toBe('visible');
        expect(panel.inert).toBe(false);
        expect(isWindowVisible(panel)).toBe(true);
    }
    expect(jest.getTimerCount()).toBe(0);
});

test('replay, close and unregister cannot allow stale animation cleanup to affect a removed window', async () => {
    const info = mockPanel();
    await settle(registerWindow(info));
    const replay = replayWindow(info);
    const close = setWindowOpen(info, false);
    unregisterWindow(info);
    await settle(Promise.all([replay, close]));
    expect(info.classes.size).toBe(0);
    expect(isWindowVisible(info)).toBe(false);
    expect(info.style.visibility).toBe('hidden');
    expect(jest.getTimerCount()).toBe(0);
});

test('a hidden document never starts an animation that could be left pending', async () => {
    document.hidden = true;
    const panel = mockPanel();
    await registerWindow(panel);
    expect(panel.classes.size).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    document.hidden = false;
    recoverProjections({ type: 'visibilitychange' });
    expect(panel.style.visibility).toBe('visible');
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
