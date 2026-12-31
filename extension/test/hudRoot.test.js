import { jest } from '@jest/globals';
import { isWindowVisible, unregisterWindow, restoreWorkspace } from '../src/content/hud/floatingWindow.js';
import { loadHUDState } from '../src/storage/hudState.js';
import { registerWorkspaceShortcut } from '../src/content/hud/workspaceShortcut.js';

class Element {
    constructor(tag) {
        this.tag = tag;
        this.style = {};
        this.children = [];
        this.attributes = {};
        this.isConnected = true;
        this.classList = { add: jest.fn(), remove: jest.fn() };
    }
    appendChild(child) { this.children.push(child); }
    setAttribute(key, value) { this.attributes[key] = value; }
    attachShadow() { return this.shadowRoot = new Element('shadow'); }
    addEventListener() {}
    querySelector() { return null; }
    getClientRects() { return [{}]; }
    getBoundingClientRect() {
        return { left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0, width: 600, height: 400 };
    }
    animate() { return { finished: Promise.resolve(), cancel() {} }; }
}
jest.unstable_mockModule('../src/content/components/SystemFrame.js', () => ({
    SystemFrame: class {
        constructor() { this.element = new Element('frame'); this.shadowRoot = this.element.attachShadow(); }
        appendChild(el) { this.element.appendChild(el); }
    }
}));
jest.unstable_mockModule('../src/content/components/sharedStyles.js', () => ({ systemTokens: '', ensureSystemFont: jest.fn(), SYSTEM_FONT_STACK: "'Share Tech Mono', 'Courier New', monospace" }));
const { initHUD, alignSystemBadge } = await import('../src/content/hud/hudRoot.js');

test('saved collapsed main HUD can be opened by either SYSTEM button or browser shortcut', async () => {
    const nav = new Element('nav');
    const events = new Map();
    const state = new Map([['hunter_system_hud_state', JSON.stringify({ collapsed: true, left: 'broken', top: 'broken' })]]);
    const messages = [];
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;
    globalThis.window = { innerWidth, innerHeight, addEventListener: jest.fn() };
    globalThis.matchMedia = () => ({ matches: true });
    globalThis.document = {
        createElement: tag => new Element(tag), body: new Element('body'), head: new Element('head'),
        getElementById: () => null, querySelector: () => nav,
        addEventListener: (type, listener) => events.set(type, listener)
    };
    globalThis.sessionStorage = {
        getItem: key => state.get(key), setItem: (key, value) => state.set(key, value)
    };
    globalThis.chrome = { runtime: { onMessage: { addListener: fn => messages.push(fn) } } };
    const hud = initHUD('PROBLEM');
    try {
        const group = nav.children[0].children[0];
        const badge = group.children[0];
        expect(group.attributes).toMatchObject({ role: 'group', 'aria-label': 'Hunter System controls' });
        const click = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
        expect(badge.tag).toBe('button');
        expect(badge.children[0].textContent).toBe('SYSTEM');
        const badgeStyles = document.head.children.find(node => node.textContent?.includes('.hunter-system-nav-control > button')).textContent;
        expect(badgeStyles).toMatch(/\.hunter-system-nav-control > button > span\s*\{[^}]*animation: periodic-text-glitch 3s infinite;/);
        expect(badgeStyles).toContain('.hunter-system-nav-control > button:hover > span, .hunter-system-nav-control > button:focus-visible > span');
        expect(badgeStyles).toContain('@media(prefers-reduced-motion:reduce)');
        expect(nav.children[0].className).toBe('hunter-system-nav-item');
        expect(isWindowVisible(hud.container)).toBe(false);
        expect(hud.container.style.left).not.toBe('broken');
        badge.onclick(click);
        expect(isWindowVisible(hud.container)).toBe(true);
        expect(badge.attributes['aria-expanded']).toBe('true');
        expect(JSON.parse(state.get('hunter_system_hud_state')).collapsed).toBe(false);
        events.get('hunter-system-minimize')();
        expect(isWindowVisible(hud.container)).toBe(false);
        registerWorkspaceShortcut();
        messages[0]({ type: 'TOGGLE_HUD', at: Date.now() });
        expect(isWindowVisible(hud.container)).toBe(true);
        expect(badge.attributes['aria-expanded']).toBe('true');
        badge.onclick(click);
        expect(isWindowVisible(hud.container)).toBe(false);
        expect(badge.attributes['aria-expanded']).toBe('false');
    } finally {
        unregisterWindow(hud.container);
        await restoreWorkspace();
    }
});

test('malformed or non-object stored window state does not break main HUD initialization', () => {
    for (const value of ['"bad state"', '42', '[]', '{']) {
        globalThis.sessionStorage = { getItem: () => value };
        expect(loadHUDState()).toBeNull();
    }
    globalThis.sessionStorage = { getItem: () => '{"collapsed":"false","left":42,"top":null}' };
    expect(loadHUDState()).toEqual({ collapsed: false, left: null, top: null });
});

test('SYSTEM badge centers against native nav text at different font scales without pulling wrapped rows together', () => {
    const badge = { style: {}, getBoundingClientRect: () => ({ top: 139 + (parseFloat(badge.style.top) || 0), height: 26 }) };
    const reference = { getBoundingClientRect: () => ({ top: 135, height: 20 }) };
    alignSystemBadge(badge, reference);
    expect(badge.style.top).toBe('-7px');
    alignSystemBadge(badge, reference);
    expect(badge.style.top).toBe('-7px');
    reference.getBoundingClientRect = () => ({ top: 145, height: 30 });
    alignSystemBadge(badge, reference);
    expect(badge.style.top).toBe('8px');
    reference.getBoundingClientRect = () => ({ top: 95, height: 20 });
    alignSystemBadge(badge, reference);
    expect(badge.style.top).toBe('0px');
});
