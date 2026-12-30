import { jest } from '@jest/globals';
import { PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import { toggleWorkspace, restoreWorkspace, isWindowVisible, unregisterWindow } from '../src/content/hud/floatingWindow.js';

// These tests exercise the actual notification UI wiring and lifetime without
// needing a Chromium extension context. Only the decorative frame/header DOM
// and the DOM primitives are substituted.
class Element {
    constructor() {
        this.style = {};
        this.children = [];
        this.isConnected = true;
        this.classList = { add: jest.fn(), remove: jest.fn() };
        this.events = {};
        this.animate = jest.fn(() => ({ finished: Promise.resolve(), cancel: jest.fn() }));
    }
    appendChild(child) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    setAttribute() {}
    matches() { return false; }
    addEventListener(type, callback) { this.events[type] = callback; }
    getClientRects() { return [{}]; }
    getBoundingClientRect() {
        return { left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0, width: 300, height: 240 };
    }
    remove() { this.isConnected = false; }
    attachShadow() {
        const nodes = new Map();
        const node = selector => {
            if (!nodes.has(selector)) nodes.set(selector, new Element());
            return nodes.get(selector);
        };
        this.shadowRoot = { innerHTML: '', querySelector: node, getElementById: node };
        return this.shadowRoot;
    }
}
jest.unstable_mockModule('../src/content/components/SystemFrame.js', () => ({
    SystemFrame: class {
        constructor() { this.element = new Element(); }
        appendChild(child) { this.element.appendChild(child); }
    }
}));
jest.unstable_mockModule('../src/content/components/SystemHeader.js', () => ({
    SystemHeader: class {
        constructor(_title, options) {
            this.element = new Element();
            this.grip = new Element();
            this.element.close = options.onClose;
        }
    }
}));
jest.unstable_mockModule('../src/content/components/sharedStyles.js', () => ({
    systemTokens: '', typography: '', ensureSystemFont: jest.fn()
}));

const { showSystemWindow, showSystemInfo, showSkillsRequiredInfo } = await import('../src/content/hud/systemWindows.js');
const windows = [];
beforeEach(() => {
    jest.useFakeTimers();
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;
    globalThis.window = { addEventListener: jest.fn() };
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.document = { createElement: () => new Element(), body: new Element() };
});
afterEach(async () => {
    for (const projection of windows.splice(0)) {
        await projection.close();
        unregisterWindow(projection.panel);
    }
    await restoreWorkspace();
    jest.useRealTimers();
});

function track(projection) {
    windows.push(projection);
    return projection;
}

function acknowledge(projection) {
    const shadow = projection.panel.children[0].shadowRoot;
    expect(shadow.innerHTML).toContain('>ACKNOWLEDGE</button>');
    return shadow.querySelector('.acknowledge').onclick();
}

test('acknowledging info closes only that projection and never restores it with the shortcut', async () => {
    const info = track(showSystemInfo('HUNTER LEVEL', 'Level details'));
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 50, persistent: true }));
    await acknowledge(info);
    expect(info.panel.isConnected).toBe(false);
    expect(info.panel.animate.mock.calls.at(-1)[1].duration).toBe(PROJECTION_CLOSE_MS);
    expect(isWindowVisible(xp.panel)).toBe(true);
    await toggleWorkspace();
    await toggleWorkspace();
    expect(info.panel.isConnected).toBe(false);
    expect(isWindowVisible(xp.panel)).toBe(true);
    await acknowledge(xp);
    expect(xp.panel.isConnected).toBe(false);
});

test('a non-XP auto-dismiss timer is suspended while hidden and restarted after restoration', async () => {
    const xp = track(showSystemWindow('WRONG ANSWER', 'No XP earned.'));
    await jest.advanceTimersByTimeAsync(4000);
    await toggleWorkspace();
    await jest.advanceTimersByTimeAsync(20000);
    expect(xp.panel.isConnected).toBe(true);
    expect(xp.panel.style.visibility).toBe('hidden');
    await toggleWorkspace();
    expect(xp.panel.style.visibility).toBe('visible');
    await jest.advanceTimersByTimeAsync(6499);
    expect(xp.panel.isConnected).toBe(true);
    await jest.advanceTimersByTimeAsync(1);
    expect(xp.panel.isConnected).toBe(false);
});

test('a new confirmed notification received during global hide stays hidden until restored', async () => {
    const info = track(showSystemInfo('HUNTER RANK', 'Rank details'));
    await toggleWorkspace();
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { key: 'hidden-xp', xp: 50 }));
    expect(xp.panel.style.visibility).toBe('hidden');
    expect(xp.panel.animate).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(15000);
    expect(xp.panel.isConnected).toBe(true);
    await toggleWorkspace();
    expect(xp.panel.style.visibility).toBe('visible');
    expect(info.panel.style.visibility).toBe('visible');
});


test('skills guide has all six specialties with a single readable scroll region and a distinct acknowledge action', async () => {
    const skills = track(showSkillsRequiredInfo());
    const shadow = skills.panel.children[0].shadowRoot;
    const html = skills.content.innerHTML;
    expect(html.match(/class="skill-item"/g)).toHaveLength(6);
    for (const name of ['STRENGTH', 'MAGIC', 'AGILITY', 'STRATEGY', 'PERCEPTION', 'INTELLIGENCE']) {
        expect(html).toContain('<dt>' + name + '</dt>');
    }
    expect(shadow.innerHTML).not.toContain('max-height:50vh');
    expect(shadow.innerHTML).toContain('scrollbar-color:#b46cff');
    expect(shadow.innerHTML).toContain('min-height:44px');
    expect(shadow.innerHTML).toContain('<div class="window-footer"><button class="acknowledge"');
    expect(html).not.toContain('ACKNOWLEDGE');
    await acknowledge(skills);
    expect(skills.panel.isConnected).toBe(false);
});

test('information and reward acknowledgement use the same angular SYSTEM control', () => {
    const info = track(showSystemInfo('HUNTER LEVEL', 'Level details'));
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 50, persistent: true }));
    for (const projection of [info, xp]) {
        const html = projection.panel.children[0].shadowRoot.innerHTML;
        const buttonStyles = html.slice(html.indexOf('            .acknowledge {'), html.indexOf('            .glitching {'));
        expect(buttonStyles).toContain('font:400 15px/1.4 var(--sys-font-secondary)');
        expect(buttonStyles).toContain('letter-spacing:1px');
        expect(buttonStyles).not.toContain('var(--sys-font-primary)');
        expect(buttonStyles).toContain('color:var(--sys-text)');
        expect(buttonStyles).toContain('background-color:var(--sys-frame-dark)');
        expect(buttonStyles).toContain('background-color:var(--sys-glass-border)');
        expect(buttonStyles).toContain('clip-path:polygon(');
        expect(buttonStyles).toContain('min-height:44px');
        expect(buttonStyles).toContain('.acknowledge:focus-visible');
        expect(buttonStyles).not.toContain('linear-gradient');
    }
});

test('XP notifications never expire, even after hiding and restoring all projections', async () => {
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 50 }));
    await jest.advanceTimersByTimeAsync(120000);
    expect(xp.panel.isConnected).toBe(true);
    expect(isWindowVisible(xp.panel)).toBe(true);
    await toggleWorkspace();
    await jest.advanceTimersByTimeAsync(120000);
    await toggleWorkspace();
    await jest.advanceTimersByTimeAsync(120000);
    expect(xp.panel.isConnected).toBe(true);
    expect(isWindowVisible(xp.panel)).toBe(true);
    await acknowledge(xp);
    expect(xp.panel.isConnected).toBe(false);
});

test('unestimated XP and confirmed zero XP share a persistent window even through a status update', async () => {
    const key = 'submission-persistent-test';
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Verifying first-solve XP…', { key, submissionReward: true }));
    await jest.advanceTimersByTimeAsync(30000);
    expect(xp.panel.isConnected).toBe(true);
    expect(showSystemWindow('SYNC PENDING', 'Verification pending', { key })).toBe(xp);
    await jest.advanceTimersByTimeAsync(30000);
    expect(xp.panel.isConnected).toBe(true);
    expect(showSystemWindow('MONSTER DEFEATED', 'Previously defeated', { key, xp: 0, submissionReward: true })).toBe(xp);
    await jest.advanceTimersByTimeAsync(120000);
    expect(xp.panel.isConnected).toBe(true);
    expect(xp.content.children.some(child => child.textContent === '+0 XP')).toBe(true);
    await acknowledge(xp);
    expect(xp.panel.isConnected).toBe(false);
});

test('an acknowledged submission reward is not recreated by late verification', async () => {
    const key = 'submission-dismissed-test';
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Estimated XP', { key, xp: 50, submissionReward: true }));
    await acknowledge(xp);
    expect(showSystemWindow('MONSTER DEFEATED', 'Confirmed XP', { key, xp: 50, submissionReward: true })).toBeNull();
    expect(xp.panel.isConnected).toBe(false);
    const next = track(showSystemWindow('MONSTER DEFEATED', 'Next reward', { key: 'submission-new-test', xp: 10, submissionReward: true }));
    expect(next.panel.isConnected).toBe(true);
});
